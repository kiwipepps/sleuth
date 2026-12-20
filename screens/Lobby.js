import React, { useState, useEffect } from 'react';
import { View, StyleSheet, ScrollView, Modal, Pressable, Share, KeyboardAvoidingView, Platform, FlatList } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import { Ionicons } from '@expo/vector-icons';
import { Alert } from '../utils/alert';
import { encodeGameCode } from '../utils/gameCode';
import { attachPackNames } from '../utils/packs';
import { supabase } from '../supabase';
import {
    TopBar, Txt, Label, Stamp, Card, Button, Fact, Field, Avatar, IconButton, Loading, tap,
} from '../components/ui';
import { colors, fonts, space, radius } from '../theme';

// Operation briefing: join code, rules, who's in, and the host's Start button.
export default function Lobby({ gameId, isHost, onBack, userId }) {
    const insets = useSafeAreaInsets();
    const [game, setGame] = useState(null);
    const [participants, setParticipants] = useState([]);
    const [friends, setFriends] = useState([]);
    const [loading, setLoading] = useState(true);
    const [starting, setStarting] = useState(false);
    const [inviteOpen, setInviteOpen] = useState(false);
    const [qrOpen, setQrOpen] = useState(false);

    useEffect(() => {
        fetchInitialData();
        const sub = supabase.channel(`lobby-${gameId}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'game_participants', filter: `game_id=eq.${gameId}` },
                (p) => addParticipant(p.new))
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_participants', filter: `game_id=eq.${gameId}` },
                (p) => setParticipants(prev => prev.map(x => x.id === p.new.id ? { ...x, is_ready: p.new.is_ready } : x)))
            // DELETE events can't be filtered by game_id, so match on the row id
            .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'game_participants' },
                (p) => {
                    setParticipants(prev => prev.filter(x => x.id !== p.old.id));
                })
            .subscribe();
        return () => supabase.removeChannel(sub);
    }, [gameId]);

    const fetchInitialData = async () => {
        try {
            const [{ data: g }, { data: parts }] = await Promise.all([
                supabase.from('games').select('*').eq('id', gameId).single(),
                supabase.from('game_participants').select('id, user_id, is_ready, joined_at, profiles(username, avatar_url)').eq('game_id', gameId),
            ]);
            if (g) await attachPackNames(g);
            setGame(g);
            setParticipants(parts || []);
            if (isHost) {
                const [{ data: a }, { data: b }] = await Promise.all([
                    supabase.from('friends').select('profiles!friends_friend_id_fkey(id, username, avatar_url)').eq('user_id', userId).eq('status', 'accepted'),
                    supabase.from('friends').select('profiles!friends_user_id_fkey(id, username, avatar_url)').eq('friend_id', userId).eq('status', 'accepted'),
                ]);
                const all = [...(a || []), ...(b || [])].map(f => f.profiles).filter(Boolean);
                setFriends([...new Map(all.map(f => [f.id, f])).values()].sort((x, y) => x.username.localeCompare(y.username)));
            }
        } catch (e) {
            console.error('Lobby fetch error:', e);
        } finally {
            setLoading(false);
        }
    };

    const addParticipant = async (row) => {
        setParticipants(prev => prev.some(p => p.id === row.id) ? prev : [...prev, { ...row, profiles: { username: '…' } }]);
        const { data: profile } = await supabase.from('profiles').select('username, avatar_url').eq('id', row.user_id).single();
        setParticipants(prev => prev.map(p => p.id === row.id ? { ...p, profiles: profile } : p));
    };

    const invite = async (profileId) => {
        if (participants.some(p => p.user_id === profileId)) return;
        const { data, error } = await supabase.from('game_participants').insert([{ game_id: gameId, user_id: profileId, is_ready: false }]).select();
        if (error) return Alert.alert('Error', error.message || 'Could not invite that agent.');
        if (!data?.length) Alert.alert('Not allowed', 'Invites can only be sent while the operation is in the lobby.');
    };

    const remove = (p) => {
        Alert.alert('Remove agent?', `Remove ${p.profiles?.username || 'this agent'} from the operation?`, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Remove', style: 'destructive', onPress: async () => {
                setParticipants(prev => prev.filter(x => x.id !== p.id));
                const { data, error } = await supabase.from('game_participants').delete().eq('id', p.id).select();
                if (error || !data?.length) { fetchInitialData(); Alert.alert('Error', 'Could not remove that agent.'); }
            } },
        ]);
    };

    const leave = () => {
        Alert.alert('Leave operation?', 'You can rejoin by scanning the code again while it’s in the lobby.', [
            { text: 'Stay', style: 'cancel' },
            { text: 'Leave', style: 'destructive', onPress: async () => {
                await supabase.from('game_participants').delete().eq('game_id', gameId).eq('user_id', userId);
                onBack();
            } },
        ]);
    };

    const shareLink = () => {
        Share.share({ message: `Join my Sleuth operation "${game.game_name}": ${encodeGameCode(gameId)}` }).catch(() => {});
    };

    const handleStart = () => {
        const ready = participants.filter(p => p.is_ready === true).length;
        if (ready < 2) return Alert.alert('Not enough agents', 'You need at least 2 agents who have joined. Pending invites don’t count.');
        const pending = participants.length - ready;
        if (pending > 0) {
            return Alert.alert('Start without pending agents?',
                `${pending} invited agent${pending === 1 ? ' hasn’t' : 's haven’t'} accepted yet. They’ll be dropped from this operation.`,
                [{ text: 'Wait', style: 'cancel' }, { text: 'Start', onPress: start }]);
        }
        Alert.alert('Start the operation?', 'Missions go out to every agent and the clock starts.', [
            { text: 'Not yet', style: 'cancel' }, { text: 'Start', onPress: start },
        ]);
    };

    const start = async () => {
        setStarting(true);
        const { error } = await supabase.rpc('start_game', { p_game_id: gameId });
        setStarting(false);
        // On success the games UPDATE subscription (app/lobby.js) moves everyone to Play
        if (error) Alert.alert('Could not start', error.message || 'Failed to deal missions.');
    };

    if (loading || !game) return <Loading />;

    const sorted = [...participants].sort((a, b) =>
        (b.user_id === game.host_id) - (a.user_id === game.host_id) || (b.is_ready === true) - (a.is_ready === true));
    const readyCount = participants.filter(p => p.is_ready === true).length;
    const deadline = game.end_time ? new Date(game.end_time) : null;

    return (
        <View style={[styles.container, { paddingTop: insets.top }]}>
            <TopBar onBack={onBack} backLabel="Back to operations" right={<Stamp tone="muted">Lobby</Stamp>} />
            <View style={styles.titleBlock}>
                <Label>Operation briefing{game.mission_packs?.name ? ` · ${game.mission_packs.name}` : ''}</Label>
                <Txt variant="title" style={{ fontSize: 26 }} numberOfLines={2}>{game.game_name}</Txt>
            </View>

            <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
                <Card style={styles.qrCard}>
                    <Pressable onPress={() => { tap(); setQrOpen(true); }} accessibilityRole="button" accessibilityLabel="Show the join code full screen" style={styles.qrBox}>
                        <QRCode value={encodeGameCode(gameId)} size={76} color={colors.bg} backgroundColor={colors.text} />
                    </Pressable>
                    <View style={{ flex: 1, gap: 8 }}>
                        <Txt variant="small" color={colors.textDim}>Agents scan this with their phone camera to join. Tap it to make it bigger.</Txt>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                            {isHost && <Button title="Invite friends" small variant="outline" onPress={() => setInviteOpen(true)} />}
                            <Button title="Share link" small variant="secondary" onPress={shareLink} />
                        </View>
                    </View>
                </Card>

                <View style={styles.group}>
                    <Label>Rules of engagement</Label>
                    <View style={styles.grid}>
                        <Fact label="Missions each" value={game.mission_limit} />
                        <Fact label="Reports each" value={game.callout_limit} />
                    </View>
                    <View style={styles.grid}>
                        <Fact label="Debrief" value={deadline ? deadline.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }).toUpperCase() : '—'} />
                        <Fact label="Live intel feed" value={game.live_feed ? 'ON' : 'OFF'} valueColor={game.live_feed ? colors.accent : colors.muted} />
                    </View>
                </View>

                <View style={styles.group}>
                    <Label>Agents · {readyCount} ready</Label>
                    {sorted.map(p => {
                        const host = p.user_id === game.host_id;
                        const pending = p.is_ready !== true;
                        const name = p.profiles?.username || 'Agent';
                        return (
                            <View key={p.id} style={[styles.agent, pending && styles.agentPending]}>
                                <View style={[styles.initial, host && { backgroundColor: colors.accent }]}>
                                    <Txt style={{ fontFamily: fonts.heavy, fontSize: 13 }} color={host ? colors.accentText : pending ? colors.muted : colors.text}>
                                        {name.charAt(0).toUpperCase()}
                                    </Txt>
                                </View>
                                <Txt style={{ flex: 1, fontFamily: fonts.semibold }} color={pending ? colors.muted : colors.text} numberOfLines={1}>
                                    {name}{p.user_id === userId ? ' (you)' : ''}
                                </Txt>
                                <Txt variant="label" style={{ fontSize: 11 }} color={host ? colors.accent : pending ? colors.muted : colors.success}>
                                    {host ? 'HOST' : pending ? 'PENDING' : 'READY'}
                                </Txt>
                                {isHost && !host && (
                                    <Pressable onPress={() => remove(p)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${name}`}>
                                        <Ionicons name="close" size={18} color={colors.muted} />
                                    </Pressable>
                                )}
                            </View>
                        );
                    })}
                </View>
            </ScrollView>

            <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
                {isHost ? (
                    <>
                        <Button title="Start operation" onPress={handleStart} loading={starting} style={{ height: 56 }} />
                        <Txt variant="caption" style={{ textAlign: 'center' }}>
                            {participants.length > readyCount ? 'Pending agents are dropped when the operation starts.' : 'You need at least 2 agents to start.'}
                        </Txt>
                    </>
                ) : (
                    <>
                        <View style={styles.waiting}>
                            <Ionicons name="hourglass-outline" size={18} color={colors.accent} />
                            <Txt color={colors.textDim}>Waiting for the host to start…</Txt>
                        </View>
                        <Button title="Leave operation" variant="dangerText" small onPress={leave} />
                    </>
                )}
            </View>

            <InviteSheet visible={inviteOpen} onClose={() => setInviteOpen(false)} friends={friends}
                participants={participants} onInvite={invite} hostId={game.host_id} />

            <Modal visible={qrOpen} transparent animationType="fade" onRequestClose={() => setQrOpen(false)}>
                <Pressable style={styles.qrFull} onPress={() => setQrOpen(false)} accessibilityRole="button" accessibilityLabel="Close">
                    <Label>Scan to join</Label>
                    <View style={styles.qrFullBox}>
                        <QRCode value={encodeGameCode(gameId)} size={260} color={colors.bg} backgroundColor={colors.text} />
                    </View>
                    <Txt variant="heading" style={{ textAlign: 'center' }}>{game.game_name}</Txt>
                    <Txt variant="small">Tap anywhere to close</Txt>
                </Pressable>
            </Modal>
        </View>
    );
}

function InviteSheet({ visible, onClose, friends, participants, onInvite, hostId }) {
    const [query, setQuery] = useState('');
    const [results, setResults] = useState([]);

    const search = async (text) => {
        setQuery(text);
        const q = text.trim().toLowerCase();
        if (q.length < 2) return setResults([]);
        const { data } = await supabase.from('profiles').select('id, username, avatar_url').ilike('username', `%${q}%`).neq('id', hostId).limit(10);
        setResults(data || []);
    };

    const list = query.trim().length >= 2 ? results : friends;
    const status = (id) => {
        const p = participants.find(x => x.user_id === id);
        return !p ? null : p.is_ready === true ? 'Joined' : 'Invited';
    };

    return (
        <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
            <KeyboardAvoidingView style={styles.sheet} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <View style={styles.sheetHead}>
                    <View style={{ flex: 1, gap: 4 }}>
                        <Label>Recruit</Label>
                        <Txt variant="title" style={{ fontSize: 24 }}>Invite agents</Txt>
                    </View>
                    <IconButton icon="close" label="Close" onPress={onClose} size={44} />
                </View>
                <View style={{ paddingHorizontal: space.xl }}>
                    <Field placeholder="Search any username" value={query} onChangeText={search} autoCapitalize="none" autoCorrect={false} />
                </View>
                <FlatList
                    data={list}
                    keyExtractor={(i) => i.id}
                    contentContainerStyle={{ padding: space.xl, gap: 8 }}
                    keyboardShouldPersistTaps="handled"
                    ListHeaderComponent={<Label style={{ marginBottom: 4 }}>{query.trim().length >= 2 ? 'Results' : 'Your network'}</Label>}
                    ListEmptyComponent={<Txt variant="small">{query.trim().length >= 2 ? 'No agents found.' : 'No friends yet. Search above, or add friends from the Friends tab.'}</Txt>}
                    renderItem={({ item }) => {
                        const s = status(item.id);
                        return (
                            <View style={styles.agent}>
                                <Avatar uri={item.avatar_url} name={item.username} size={32} />
                                <Txt style={{ flex: 1, fontFamily: fonts.semibold }} numberOfLines={1}>{item.username}</Txt>
                                {s ? <Txt variant="caption" color={s === 'Joined' ? colors.success : colors.accent}>{s}</Txt>
                                    : <Button title="Invite" small onPress={() => onInvite(item.id)} />}
                            </View>
                        );
                    }}
                />
            </KeyboardAvoidingView>
        </Modal>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    titleBlock: { paddingHorizontal: space.xl, paddingTop: space.md, gap: 4 },
    body: { padding: space.xl, paddingTop: space.lg, gap: 20, paddingBottom: 30 },
    group: { gap: 8 },
    grid: { flexDirection: 'row', gap: 8 },
    qrCard: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 14 },
    qrBox: { padding: 4, borderRadius: 10, backgroundColor: colors.text },
    agent: { minHeight: 48, borderRadius: radius.md, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
    agentPending: { backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'dashed', borderColor: '#3A3B40' },
    initial: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#3A3B40', alignItems: 'center', justifyContent: 'center' },
    footer: { paddingHorizontal: space.xl, paddingTop: 12, gap: 8, borderTopWidth: 1, borderTopColor: colors.divider },
    waiting: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', height: 48 },
    qrFull: { flex: 1, backgroundColor: 'rgba(17,18,20,0.97)', alignItems: 'center', justifyContent: 'center', gap: 18, padding: space.xl },
    qrFullBox: { padding: 16, borderRadius: radius.xl, backgroundColor: colors.text },
    sheet: { flex: 1, backgroundColor: colors.bg },
    sheetHead: { flexDirection: 'row', alignItems: 'center', padding: space.xl, paddingBottom: space.md },
});
