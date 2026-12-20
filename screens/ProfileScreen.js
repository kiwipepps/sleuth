import React, { useState, useCallback } from 'react';
import { View, ScrollView, StyleSheet, Pressable, Modal, KeyboardAvoidingView, Platform, ActivityIndicator, RefreshControl } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { decode } from 'base64-arraybuffer';
import { Ionicons } from '@expo/vector-icons';
import { Alert } from '../utils/alert';
import { supabase } from '../supabase';
import { sendPasswordReset } from '../utils/passwordReset';
import { splitCases, closedLine } from '../utils/cases';
import { Screen, Header, Label, Card, Panel, Stamp, Txt, Button, Field, Avatar, Loading, tap } from '../components/ui';
import { colors, space, radius } from '../theme';

const PROFILE = 'id, username, first_name, last_name, avatar_url';

// Agent file: your identity, your record across games, every closed case, account settings.
export default function ProfileScreen() {
    const router = useRouter();
    const [user, setUser] = useState(null);
    const [profile, setProfile] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [cases, setCases] = useState([]);       // finished games, newest first
    const [results, setResults] = useState({});   // gameId -> { mine, winner, recordedAt }
    const [record, setRecord] = useState({ played: 0, wins: 0, missions: 0, catches: 0 });
    const [showAll, setShowAll] = useState(false);
    const [editing, setEditing] = useState(false);
    const [newUsername, setNewUsername] = useState('');

    useFocusEffect(useCallback(() => { load(); }, []));

    const load = async () => {
        const { data: { user: u } } = await supabase.auth.getUser();
        if (!u) return;
        setUser(u);
        try {
            const authAvatar = u.user_metadata?.avatar_url || null;
            let { data: p } = await supabase.from('profiles').select(PROFILE).eq('id', u.id).maybeSingle();
            if (!p) {
                // No profile row (signup trigger didn't run): create one with a unique-ish name.
                const base = u.email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 10) || 'agent';
                ({ data: p } = await supabase.from('profiles')
                    .insert([{ id: u.id, username: `${base}_${u.id.slice(0, 4)}`, avatar_url: authAvatar }])
                    .select(PROFILE).single());
            } else if (!p.avatar_url && authAvatar) {
                p.avatar_url = authAvatar;
                supabase.from('profiles').update({ avatar_url: authAvatar }).eq('id', u.id);
            }
            setProfile(p);
            await loadCases(u.id);
        } catch (e) {
            console.error('Error loading profile:', e);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    // Finished games I played in (my results) plus local games I hosted.
    const loadCases = async (me) => {
        const [{ data: mine }, { data: hosted }] = await Promise.all([
            supabase.from('game_results')
                .select('game_id, user_id, display_name, place, catches, missions_completed, recorded_at, games(id, game_name, end_time, status, host_id, is_local)')
                .eq('user_id', me),
            supabase.from('games').select('id, game_name, end_time, status, host_id, is_local').eq('host_id', me).eq('status', 'completed'),
        ]);
        const games = new Map();
        const r = {};
        (mine || []).forEach(x => {
            if (!x.games) return;
            games.set(x.game_id, x.games);
            r[x.game_id] = { recordedAt: x.recorded_at, mine: x };
        });
        (hosted || []).forEach(g => games.set(g.id, g));

        const needWinner = [...games.keys()].filter(id => !r[id]?.mine);
        if (needWinner.length) {
            const { data: winners } = await supabase.from('game_results')
                .select('game_id, display_name, place, recorded_at').in('game_id', needWinner).eq('place', 1);
            (winners || []).forEach(w => {
                r[w.game_id] = r[w.game_id] || { recordedAt: w.recorded_at };
                r[w.game_id].winner = r[w.game_id].winner || w;
            });
        }

        const mineRows = (mine || []).filter(x => x.games);
        setRecord({
            played: mineRows.length,
            wins: mineRows.filter(x => x.place === 1).length,
            missions: mineRows.reduce((s, x) => s + (x.missions_completed || 0), 0),
            catches: mineRows.reduce((s, x) => s + (x.catches || 0), 0),
        });
        setResults(r);
        setCases(splitCases([...games.values()], r).all);
    };

    const saveUsername = async () => {
        const name = newUsername.trim().toLowerCase();
        if (name.length < 3 || name.length > 15) return Alert.alert('Invalid length', 'Usernames are 3 to 15 characters.');
        if (!/^[a-z0-9_]+$/.test(name)) return Alert.alert('Invalid characters', 'Use lowercase letters, numbers and underscores only.');
        const { error } = await supabase.from('profiles').update({ username: name }).eq('id', user.id);
        if (error) return Alert.alert(error.code === '23505' ? 'Taken' : 'Error', error.code === '23505' ? 'That username is already in use.' : 'Could not update your username.');
        setProfile(p => ({ ...p, username: name }));
        setEditing(false);
    };

    const resetPassword = () => {
        Alert.alert('Reset password', `Send a reset link to ${user.email}?`, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Send', onPress: async () => {
                const { error } = await sendPasswordReset(user.email);
                Alert.alert(error ? 'Error' : 'Sent', error ? error.message : 'Check your email for the reset link.');
            } },
        ]);
    };

    const pickImage = async () => {
        const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.5, base64: true });
        if (res.canceled) return;
        const asset = res.assets[0];
        setUploading(true);
        try {
            const ext = asset.uri.split('.').pop();
            const path = `${user.id}/${Date.now()}.${ext}`;
            const { error } = await supabase.storage.from('avatars').upload(path, decode(asset.base64),
                { contentType: asset.mimeType || `image/${ext === 'jpg' ? 'jpeg' : ext}`, upsert: true });
            if (error) throw error;
            const { data } = supabase.storage.from('avatars').getPublicUrl(path);
            await supabase.auth.updateUser({ data: { avatar_url: data.publicUrl } });
            await supabase.from('profiles').update({ avatar_url: data.publicUrl }).eq('id', user.id);
            setProfile(p => ({ ...p, avatar_url: data.publicUrl }));
        } catch (e) {
            Alert.alert('Error', 'Could not upload your photo.');
        } finally {
            setUploading(false);
        }
    };

    const signOut = () => {
        Alert.alert('Sign out?', 'You can sign back in any time.', [
            { text: 'Cancel', style: 'cancel' },
            // Only this device, so other phones stay signed in
            { text: 'Sign out', style: 'destructive', onPress: () => supabase.auth.signOut({ scope: 'local' }) },
        ]);
    };

    // In-app account deletion (required by the App Store).
    const deleteAccount = () => {
        Alert.alert('Delete your account?',
            "This permanently deletes your profile, friends, and the operations you host. It can't be undone.", [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete account', style: 'destructive', onPress: async () => {
                const { error } = await supabase.rpc('delete_my_account');
                if (error) return Alert.alert("Couldn't delete account", error.message);
                await supabase.auth.signOut({ scope: 'local' });
            } },
        ]);
    };

    if (loading || !profile) return <Loading />;

    const fullName = [profile.first_name, profile.last_name].filter(Boolean).join(' ');
    const shown = showAll ? cases : cases.slice(0, 5);

    return (
        <Screen>
            <Header kicker="Agent file" title="Profile" />
            <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}
                refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.accent} onRefresh={() => { setRefreshing(true); load(); }} />}>

                <Card style={styles.idCard}>
                    <Pressable onPress={() => { tap(); pickImage(); }} disabled={uploading} accessibilityRole="button" accessibilityLabel="Change profile photo">
                        <Avatar uri={profile.avatar_url} name={profile.username} size={84} />
                        <View style={styles.camBadge}>
                            {uploading ? <ActivityIndicator size="small" color={colors.accentText} /> : <Ionicons name="camera" size={14} color={colors.accentText} />}
                        </View>
                    </Pressable>
                    <View style={{ flex: 1, gap: 6 }}>
                        <Label>Codename</Label>
                        <Txt variant="heading" numberOfLines={1}>{profile.username}</Txt>
                        {fullName ? <Txt variant="small" numberOfLines={1}>{fullName}</Txt> : null}
                        <Stamp tilt={-3} style={{ marginTop: 4 }}>{record.wins > 0 ? `${record.wins} ${record.wins === 1 ? 'win' : 'wins'}` : 'Recruit'}</Stamp>
                    </View>
                </Card>

                <View style={{ gap: 10 }}>
                    <Label>Service record</Label>
                    <View style={styles.statGrid}>
                        <Stat value={record.played} label="games" />
                        <Stat value={record.wins} label="wins" accent />
                        <Stat value={record.missions} label="missions" />
                        <Stat value={record.catches} label="catches" />
                    </View>
                </View>

                <View style={{ gap: 10 }}>
                    <Label>Case files · {cases.length}</Label>
                    {cases.length === 0 ? (
                        <Txt variant="small">Finished operations are filed here.</Txt>
                    ) : shown.map(g => (
                        <Card key={g.id} variant="dashed" style={styles.caseRow}
                            onPress={() => router.push({ pathname: '/debrief', params: { gameId: g.id } })}
                            accessibilityLabel={`${g.game_name}, case file`}>
                            <View style={{ flex: 1, gap: 2 }}>
                                <Txt variant="subheading" color={colors.textDim} numberOfLines={1}>{g.game_name}</Txt>
                                <Txt variant="small">{closedLine(results[g.id])} · {dateOf(g, results[g.id])}</Txt>
                            </View>
                            {results[g.id]?.mine?.place === 1 ? <Stamp tone="success" tilt={3}>Won</Stamp> : <Ionicons name="chevron-forward" size={18} color={colors.muted} />}
                        </Card>
                    ))}
                    {cases.length > 5 && (
                        <Button title={showAll ? 'Show fewer' : `Show all ${cases.length}`} variant="ghost" small onPress={() => setShowAll(s => !s)} />
                    )}
                </View>

                <View style={{ gap: 10 }}>
                    <Label>Account</Label>
                    <Card style={{ padding: 0, gap: 0 }}>
                        <Row icon="at" label="Username" value={profile.username} onPress={() => { setNewUsername(profile.username); setEditing(true); }} />
                        <Row icon="mail-outline" label="Email" value={user.email} />
                        <Row icon="key-outline" label="Reset password" onPress={resetPassword} />
                        <Row icon="log-out-outline" label="Sign out" onPress={signOut} last />
                    </Card>
                    <Button title="Delete account" variant="dangerText" small onPress={deleteAccount} style={{ alignSelf: 'center' }} />
                </View>
            </ScrollView>

            <Modal visible={editing} transparent animationType="fade" onRequestClose={() => setEditing(false)}>
                <KeyboardAvoidingView style={styles.modalWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                    <Card style={{ width: '100%' }}>
                        <Txt variant="heading">New codename</Txt>
                        <Field value={newUsername} onChangeText={setNewUsername} autoCapitalize="none" autoCorrect={false} maxLength={15} autoFocus />
                        <Txt variant="caption">3 to 15 characters: lowercase letters, numbers, underscores.</Txt>
                        <View style={{ flexDirection: 'row', gap: 10 }}>
                            <Button title="Cancel" variant="secondary" style={{ flex: 1 }} onPress={() => setEditing(false)} />
                            <Button title="Save" style={{ flex: 1 }} onPress={saveUsername} />
                        </View>
                    </Card>
                </KeyboardAvoidingView>
            </Modal>
        </Screen>
    );
}

function Stat({ value, label, accent }) {
    return (
        <Panel style={styles.stat}>
            <Txt variant="stat" color={accent ? colors.accent : undefined}>{value}</Txt>
            <Txt variant="caption">{label}</Txt>
        </Panel>
    );
}

function Row({ icon, label, value, onPress, last }) {
    const inner = (
        <View style={[styles.row, !last && styles.rowBorder]}>
            <Ionicons name={icon} size={18} color={colors.muted} />
            <Txt style={{ flex: 1 }}>{label}</Txt>
            {value ? <Txt variant="small" numberOfLines={1} style={{ maxWidth: '55%' }}>{value}</Txt> : null}
            {onPress ? <Ionicons name="chevron-forward" size={16} color={colors.muted} /> : null}
        </View>
    );
    if (!onPress) return inner;
    return <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" style={({ pressed }) => pressed && { backgroundColor: colors.raised }}>{inner}</Pressable>;
}

function dateOf(g, r) {
    const t = r?.recordedAt || g.end_time;
    return t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
}

const styles = StyleSheet.create({
    list: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: 60, gap: 24 },
    idCard: { flexDirection: 'row', alignItems: 'center', gap: 18 },
    camBadge: { position: 'absolute', right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.surface },
    statGrid: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, alignItems: 'flex-start', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    caseRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 52 },
    rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
    modalWrap: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: space.xl },
});
