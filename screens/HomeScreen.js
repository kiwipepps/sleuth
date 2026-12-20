import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, ScrollView, RefreshControl, StyleSheet } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from '../utils/alert';
import { supabase } from '../supabase';
import TutorialModal from '../components/TutorialModal';
import {
    Screen, Header, IconButton, Label, LinkLabel, Card, Panel, Stamp, Txt, Button, EmptyState, Loading,
} from '../components/ui';
import { colors, space } from '../theme';
import { splitCases, closedLine } from '../utils/cases';
import { attachPackNames } from '../utils/packs';

// Operations home. Sections: invites, in the field (active), lobby, and recently
// closed cases (last 7 days, 3 at most; older ones live in Profile > Case files).
export default function HomeScreen({ onCreatePress, onJoinGame, sessionUser }) {
    const router = useRouter();
    const [userId, setUserId] = useState(null);
    const [username, setUsername] = useState('');
    const [games, setGames] = useState([]);       // games I host or have accepted
    const [invites, setInvites] = useState([]);   // games I've been invited to but not accepted
    const [progress, setProgress] = useState({}); // gameId -> { done, total } for my missions
    const [results, setResults] = useState({});   // gameId -> { mine, winner, recordedAt }
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadError, setLoadError] = useState(null);
    const [isTutorialVisible, setTutorialVisible] = useState(false);
    const now = useNow(games.some(g => g.status === 'active'));
    const archived = useRef(new Set());

    useEffect(() => {
        (async () => {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;
            setUserId(user.id);
            const { data: p } = await supabase.from('profiles').select('username').eq('id', user.id).maybeSingle();
            if (p?.username) setUsername(p.username);
        })();
        checkFirstLaunch();
    }, []);

    // Refresh whenever Home comes back into view (after joining, finishing a game...)
    useFocusEffect(useCallback(() => {
        if (userId) fetchUserGames(userId);
    }, [userId]));

    const checkFirstLaunch = async () => {
        try {
            if ((await AsyncStorage.getItem('hasSeenTutorial')) === null) {
                setTutorialVisible(true);
                await AsyncStorage.setItem('hasSeenTutorial', 'true');
            }
        } catch (e) { /* not critical */ }
    };

    // game_results links games and players too (its key is game + player), so every
    // games <-> game_participants embed must name the foreign key it means.
    const GAME_FIELDS = '*, game_participants!game_participants_game_id_fkey(count)';

    const fetchUserGames = async (me) => {
        try {
            const [{ data: hosted, error: hostedError }, { data: joined, error: joinedError }] = await Promise.all([
                supabase.from('games').select(GAME_FIELDS).eq('host_id', me),
                supabase.from('game_participants').select(`is_ready, games!game_participants_game_id_fkey(${GAME_FIELDS})`).eq('user_id', me),
            ]);

            if (hostedError || joinedError) throw hostedError || joinedError;
            setLoadError(null);
            const seen = new Map();
            const invitesList = [];
            (hosted || []).forEach(g => seen.set(g.id, g));
            (joined || []).forEach(r => {
                const g = r.games;
                if (!g || seen.has(g.id)) return;
                if (r.is_ready !== true) {
                    if (g.status !== 'completed') invitesList.push(g);
                } else {
                    seen.set(g.id, g);
                }
            });
            await attachPackNames([...seen.values(), ...invitesList]);
            const list = [...seen.values()].sort((a, b) => new Date(b.end_time || 0) - new Date(a.end_time || 0));
            setInvites(invitesList);
            setGames(list);

            // My mission progress in active games
            const activeIds = list.filter(g => g.status === 'active').map(g => g.id);
            if (activeIds.length) {
                const { data: ms } = await supabase.from('user_missions')
                    .select('game_id, completed').eq('user_id', me).in('game_id', activeIds);
                const p = {};
                (ms || []).forEach(m => {
                    p[m.game_id] = p[m.game_id] || { done: 0, total: 0 };
                    p[m.game_id].total += 1;
                    if (m.completed) p[m.game_id].done += 1;
                });
                setProgress(p);
            } else setProgress({});

            // Results for finished games: my place, and the winner for local games
            const doneIds = list.filter(g => g.status === 'completed').map(g => g.id);
            if (doneIds.length) {
                const { data: rs } = await supabase.from('game_results')
                    .select('game_id, user_id, display_name, place, catches, missions_completed, recorded_at')
                    .in('game_id', doneIds);
                const r = {};
                (rs || []).forEach(x => {
                    r[x.game_id] = r[x.game_id] || { recordedAt: x.recorded_at };
                    if (x.user_id === me) r[x.game_id].mine = x;
                    if (x.place === 1 && !r[x.game_id].winner) r[x.game_id].winner = x;
                });
                setResults(r);
            } else setResults({});
        } catch (error) {
            console.error('Error fetching games:', error.message);
            setLoadError(error.message || 'Unknown error');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    // The server ends expired games every minute; this nudges it straight away.
    const nudgeExpired = (gameId) => {
        if (archived.current.has(gameId)) return;
        archived.current.add(gameId);
        supabase.rpc('complete_game_if_expired', { p_game_id: gameId })
            .then(() => userId && fetchUserGames(userId));
    };

    const routeFor = (g) => g.status === 'active' ? 'play' : g.status === 'completed' ? 'debrief' : 'lobby';
    const open = (g) => onJoinGame(g.id, routeFor(g), g.host_id);

    const handleDeleteGame = (game) => {
        Alert.alert('Shred this operation?', `"${game.game_name}" will be deleted for everyone. This can't be undone.`, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: async () => {
                const { error } = await supabase.from('games').delete().eq('id', game.id);
                if (error) return Alert.alert('Error', 'Could not delete the operation.');
                setGames(prev => prev.filter(g => g.id !== game.id));
            } },
        ]);
    };

    const handleAcceptInvite = async (game) => {
        const { data, error } = await supabase.from('game_participants')
            .update({ is_ready: true }).eq('game_id', game.id).eq('user_id', userId).select();
        if (error || !data?.length) return Alert.alert('Invite unavailable', 'This invitation is no longer available.');
        setInvites(prev => prev.filter(i => i.id !== game.id));
        open(game);
    };

    const handleDeclineInvite = async (gameId) => {
        const { error } = await supabase.from('game_participants').delete().eq('game_id', gameId).eq('user_id', userId);
        if (error) return Alert.alert('Error', 'Could not decline the invitation.');
        setInvites(prev => prev.filter(i => i.id !== gameId));
    };

    if (loading) return <Loading />;

    const active = games.filter(g => g.status === 'active');
    const lobby = games.filter(g => g.status !== 'active' && g.status !== 'completed');
    const { recent } = splitCases(games.filter(g => g.status === 'completed'), results, now);
    const nothing = !invites.length && !active.length && !lobby.length && !recent.length;

    return (
        <Screen>
            <Header
                kicker={username ? `Agent file · ${username}` : 'Agent file'}
                title="Operations"
                right={<>
                    <IconButton icon="document-text-outline" label="Field manual: how to play" onPress={() => router.push('/manual')} />
                    <IconButton icon="scan-outline" label="Scan to join" onPress={() => router.push('/scan')} />
                </>}
            />
            <ScrollView
                contentContainerStyle={styles.list}
                showsVerticalScrollIndicator={false}
                refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.accent}
                    onRefresh={() => { setRefreshing(true); fetchUserGames(userId); }} />}
            >
                {invites.length > 0 && (
                    <Section label={`Incoming · ${invites.length}`}>
                        {invites.map(g => (
                            <Card key={g.id} style={{ borderColor: colors.accent }}>
                                <View style={styles.row}>
                                    <View style={styles.grow}>
                                        <Txt variant="subheading" numberOfLines={1}>{g.game_name}</Txt>
                                        <Txt variant="small">{g.status === 'active' ? 'Under way · agents waiting' : 'Lobby · waiting for agents'}</Txt>
                                    </View>
                                    <Stamp tilt={-3}>Invite</Stamp>
                                </View>
                                <View style={styles.row}>
                                    <Button title="Decline" variant="secondary" small style={styles.grow} onPress={() => handleDeclineInvite(g.id)} />
                                    <Button title={g.status === 'active' ? 'Join game' : 'Enter lobby'} small style={styles.grow} onPress={() => handleAcceptInvite(g)} />
                                </View>
                            </Card>
                        ))}
                    </Section>
                )}

                {active.length > 0 && (
                    <Section label="In the field">
                        {active.map(g => {
                            const left = new Date(g.end_time).getTime() - now;
                            if (left <= 0) nudgeExpired(g.id);
                            const mine = progress[g.id];
                            return (
                                <Card key={g.id} onLongPress={g.host_id === userId ? () => handleDeleteGame(g) : undefined} longPressLabel="Delete operation">
                                    <View style={styles.row}>
                                        <View style={styles.grow}>
                                            <Txt variant="heading" numberOfLines={1}>{g.game_name}</Txt>
                                            <Txt variant="small">{meta(g, userId)}</Txt>
                                        </View>
                                        <Stamp tilt={-4}>Active</Stamp>
                                    </View>
                                    <View style={styles.row}>
                                        <Panel style={styles.grow}>
                                            <Txt variant="stat" color={colors.accent}>{formatLeft(left)}</Txt>
                                            <Txt variant="caption">until debrief</Txt>
                                        </Panel>
                                        <Panel style={styles.grow}>
                                            {mine ? <>
                                                <Txt variant="stat">{mine.done} / {mine.total}</Txt>
                                                <Txt variant="caption">missions done</Txt>
                                            </> : <>
                                                <Txt variant="stat">{count(g)}</Txt>
                                                <Txt variant="caption">agents</Txt>
                                            </>}
                                        </Panel>
                                    </View>
                                    <Button title={g.is_local ? 'Open operation' : 'Open my missions'} onPress={() => open(g)} />
                                </Card>
                            );
                        })}
                    </Section>
                )}

                {lobby.length > 0 && (
                    <Section label="Assembling">
                        {lobby.map(g => (
                            <Card key={g.id} style={styles.compact} onPress={() => open(g)}
                                onLongPress={g.host_id === userId ? () => handleDeleteGame(g) : undefined} longPressLabel="Delete operation"
                                accessibilityLabel={`${g.game_name}, lobby`}>
                                <View style={styles.grow}>
                                    <Txt variant="subheading" numberOfLines={1}>{g.game_name}</Txt>
                                    <Txt variant="small">Lobby · {count(g)} {count(g) === 1 ? 'agent' : 'agents'}{g.host_id === userId ? ' · you host' : ''}</Txt>
                                </View>
                                <Stamp tone="muted">Lobby</Stamp>
                            </Card>
                        ))}
                    </Section>
                )}

                {recent.length > 0 && (
                    <Section label="Case closed · last 7 days" right={<LinkLabel onPress={() => router.push('/profile')}>All files</LinkLabel>}>
                        {recent.map(g => (
                            <Card key={g.id} variant="dashed" style={styles.compact} onPress={() => open(g)}
                                accessibilityLabel={`${g.game_name}, case closed`}>
                                <View style={styles.grow}>
                                    <Txt variant="subheading" color={colors.textDim} numberOfLines={1}>{g.game_name}</Txt>
                                    <Txt variant="small">{closedLine(results[g.id])}</Txt>
                                </View>
                                <Stamp tone="danger" tilt={3}>Closed</Stamp>
                            </Card>
                        ))}
                    </Section>
                )}

                {loadError && (
                    <Card style={{ borderColor: colors.danger }}>
                        <Txt variant="subheading">Couldn’t load your operations</Txt>
                        <Txt variant="small">{loadError}</Txt>
                        <Button title="Try again" variant="secondary" small onPress={() => fetchUserGames(userId)} />
                    </Card>
                )}

                {nothing && !loadError && (
                    <EmptyState title="No open files" body="Start a new operation, or scan a host's code to join theirs." />
                )}

                <Button title="New operation" icon="add" variant="dashed" onPress={onCreatePress} style={{ height: 54, marginTop: space.sm }} />
                {games.some(g => g.host_id === userId && g.status !== 'completed') && (
                    <Txt variant="caption" style={{ textAlign: 'center' }}>Hold an operation you host to delete it.</Txt>
                )}
            </ScrollView>

            <TutorialModal visible={isTutorialVisible} onClose={() => setTutorialVisible(false)} />
        </Screen>
    );
}

function Section({ label, right, children }) {
    return (
        <View style={{ gap: 12 }}>
            <Label right={right}>{label}</Label>
            {children}
        </View>
    );
}

// Ticks every second while something on screen is counting down.
function useNow(ticking) {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        setNow(Date.now());
        if (!ticking) return;
        const t = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(t);
    }, [ticking]);
    return now;
}

const count = (g) => g.game_participants?.[0]?.count ?? 0;

function meta(g, me) {
    const bits = [g.mission_packs?.name, `${count(g)} agents`, g.is_local ? 'one phone' : null, g.host_id === me ? 'you host' : null];
    return bits.filter(Boolean).join(' · ');
}

function formatLeft(ms) {
    if (ms <= 0) return '00:00:00';
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400);
    const pad = (n) => String(n).padStart(2, '0');
    const hms = `${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
    return d > 0 ? `${d}d ${hms.slice(0, 5)}` : hms;
}

const styles = StyleSheet.create({
    list: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: 40, gap: 24 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    grow: { flex: 1, gap: 4 },
    compact: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16 },
});
