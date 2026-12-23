import React, { useState, useEffect } from 'react';
import { View, StyleSheet, ScrollView, Share } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../supabase';
import { TopBar, Txt, Label, Card, Button, Loading, EmptyState } from '../components/ui';
import { colors, fonts, space, radius } from '../theme';
import { ordinal } from '../utils/cases';
import { attachPackNames } from '../utils/packs';
import { StampIn, RiseIn, FadeUp } from '../components/motion';

// Results: podium, how a tie was broken, every agent's declassified missions, and the case log.
export default function DebriefScreen({ gameId, onBack }) {
    const insets = useSafeAreaInsets();
    const [game, setGame] = useState(null);
    const [results, setResults] = useState([]);
    const [events, setEvents] = useState([]);
    const [closedAt, setClosedAt] = useState(null);
    const [myParticipant, setMyParticipant] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        (async () => {
            try {
                // Make sure an expired game is marked completed, so everyone's missions become visible
                await supabase.rpc('complete_game_if_expired', { p_game_id: gameId });
                const { data: { user } } = await supabase.auth.getUser();
                const [{ data: g }, { data: parts }, { data: standings }, { data: ev }] = await Promise.all([
                    supabase.from('games').select('id, game_name, is_local, end_time, host_id, pack_id').eq('id', gameId).single(),
                    supabase.from('game_participants')
                        .select('id, user_id, manual_name, profiles(username), user_missions(id, completed, status, created_at, mission_library(task_description))')
                        .eq('game_id', gameId),
                    supabase.from('game_results').select('participant_id, place, missions_completed, missions_failed, catches, recorded_at').eq('game_id', gameId),
                    supabase.from('game_events').select('*').eq('game_id', gameId).order('created_at', { ascending: false }).limit(50),
                ]);
                if (g) await attachPackNames(g);
                setGame(g);
                setEvents(ev || []);   // empty if the feed table isn't set up yet
                const byP = Object.fromEntries((standings || []).map(r => [r.participant_id, r]));
                setClosedAt(standings?.[0]?.recorded_at || g?.end_time);
                const rows = (parts || []).map(p => {
                    const r = byP[p.id];
                    const missions = [...(p.user_missions || [])].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
                    return {
                        id: p.id,
                        userId: p.user_id,
                        name: (g?.is_local ? p.manual_name : p.profiles?.username) || 'Agent',
                        score: r ? r.missions_completed : missions.filter(m => m.completed).length,
                        failed: r ? r.missions_failed : missions.filter(m => m.status === 'failed').length,
                        catches: r ? r.catches : 0,
                        place: r ? r.place : null,
                        total: missions.length,
                        missions,
                    };
                }).sort((a, b) => (a.place ?? 99) - (b.place ?? 99) || b.score - a.score || b.catches - a.catches || a.failed - b.failed);
                rows.forEach((r, i) => { if (r.place == null) r.place = i + 1; });
                setResults(rows);
                setMyParticipant(rows.find(r => r.userId === user?.id) || null);
            } catch (e) {
                console.error('Error fetching debrief:', e);
            } finally {
                setLoading(false);
            }
        })();
    }, [gameId]);

    if (loading) return <Loading />;

    const share = () => {
        const lines = results.slice(0, 5).map(r => `${ordinal(r.place)} ${r.name} · ${r.score}/${r.total} missions · ${r.catches} caught`);
        Share.share({ message: `Sleuth debrief: ${game?.game_name}\n${lines.join('\n')}` }).catch(() => {});
    };

    const podium = [results[1], results[0], results[2]];   // 2nd, 1st, 3rd
    const tie = tieNote(results);
    const closed = closedAt ? new Date(closedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : '';

    return (
        <View style={[styles.container, { paddingTop: insets.top }]}>
            <TopBar onBack={onBack} icon="close" backLabel="Close debrief" right={<Label>Case closed{closed ? ` · ${closed}` : ''}</Label>} />
            <View style={styles.titleBlock}>
                <Txt variant="title" style={{ fontSize: 28 }}>Debrief</Txt>
                <Txt variant="small">{[game?.game_name, game?.mission_packs?.name].filter(Boolean).join(' · ')}</Txt>
            </View>

            {results.length === 0 ? (
                <EmptyState title="No agent files" body="Nobody was dealt missions in this operation." />
            ) : (
                <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
                    <View style={styles.podium}>
                        {podium.map((r, i) => r ? <Step key={r.id} r={r} first={i === 1} height={i === 1 ? 92 : i === 0 ? 66 : 48} delay={i === 1 ? 300 : i === 0 ? 150 : 0} me={r.id === myParticipant?.id} /> : <View key={i} style={{ flex: 1 }} />)}
                    </View>
                    {tie ? <Txt variant="caption">{tie}</Txt> : null}
                    {myParticipant && myParticipant.place > 3 && (
                        <Txt variant="small">You placed {ordinal(myParticipant.place)} · {myParticipant.score}/{myParticipant.total} missions · {myParticipant.catches} caught</Txt>
                    )}

                    <View style={{ gap: 10 }}>
                        <Label style={{ fontSize: 11 }}>Declassified files</Label>
                        {results.map(r => (
                            <Card key={r.id} style={styles.file}>
                                <View style={styles.fileHead}>
                                    <Txt style={{ fontFamily: fonts.bold, fontSize: 15, flex: 1 }} numberOfLines={1}>
                                        {ordinal(r.place)}  {r.name}{r.id === myParticipant?.id ? ' (you)' : ''}
                                    </Txt>
                                    <Txt style={styles.fileScore} color={r.place === 1 ? colors.accent : colors.muted}>{r.score}/{r.total} · {r.catches} caught</Txt>
                                </View>
                                {r.missions.map(m => {
                                    const icon = m.status === 'failed' ? 'close' : m.completed ? 'checkmark' : 'ellipse';
                                    const markColor = m.status === 'failed' ? colors.danger : m.completed ? colors.success : colors.borderStrong;
                                    const state = m.status === 'failed' ? 'failed' : m.completed ? 'completed' : 'not done';
                                    return (
                                        <View key={m.id} style={styles.missionRow} accessible accessibilityLabel={`${state}: ${m.mission_library?.task_description}`}>
                                            <Ionicons name={icon} size={icon === 'ellipse' ? 6 : 15} color={markColor} style={{ width: 16, marginTop: icon === 'ellipse' ? 7 : 2, textAlign: 'center' }} />
                                            <Txt style={[styles.missionText, !m.completed && { color: colors.muted }, m.status === 'failed' && { textDecorationLine: 'line-through' }]}>
                                                {m.mission_library?.task_description}
                                            </Txt>
                                        </View>
                                    );
                                })}
                            </Card>
                        ))}
                    </View>

                    {events.length > 0 && (
                        <View style={styles.log}>
                            <Label style={{ fontSize: 11 }}>Case log</Label>
                            {events.map(e => (
                                <Txt key={e.id} style={styles.logLine} color={e.kind === 'agent_exposed' ? colors.danger : e.kind === 'false_report' ? colors.muted : colors.textDim}>
                                    {new Date(e.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}  {
                                        e.kind === 'mission_completed' ? `${e.actor_name} completed a mission`
                                            : e.kind === 'agent_exposed' ? `${e.target_name} was exposed by ${e.actor_name}`
                                            : `${e.actor_name} made a wrong call on ${e.target_name}`}
                                </Txt>
                            ))}
                        </View>
                    )}
                </ScrollView>
            )}

            <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
                <Button title="Share result" variant="secondary" icon="share-outline" style={styles.footerBtn} onPress={share} />
                <Button title="Done" style={styles.footerBtn} onPress={onBack} />
            </View>
        </View>
    );
}

function Step({ r, first, height, delay, me }) {
    return (
        <View style={styles.step} accessible accessibilityLabel={`${ordinal(r.place)} place, ${r.name}${me ? ' (you)' : ''}, ${r.score} of ${r.total} missions, ${r.catches} caught`}>
            {first && <StampIn delay={850}><View style={styles.topAgent}><Txt style={styles.topAgentText}>TOP AGENT</Txt></View></StampIn>}
            <View style={[styles.avatar, first && styles.avatarFirst]}>
                <Txt style={{ fontFamily: fonts.heavy, fontSize: first ? 18 : 16 }} color={first ? colors.accentText : colors.text}>{r.name.charAt(0).toUpperCase()}</Txt>
            </View>
            <Txt style={{ fontFamily: first ? fonts.bold : fonts.semibold, fontSize: 13 }} numberOfLines={1}>{r.name}{me ? ' ★' : ''}</Txt>
            <RiseIn height={height} delay={delay} style={[styles.block, first && styles.blockFirst]}>
                <Txt style={{ fontFamily: fonts.monoSemibold, fontSize: first ? 22 : 18, lineHeight: first ? 28 : 24 }} color={first ? colors.accent : colors.text}>{r.place}</Txt>
                <Txt style={{ fontSize: 11 }} color={first ? '#D9C08A' : colors.muted}>{r.score}/{r.total}{r.catches ? ` · ${r.catches} caught` : ''}</Txt>
            </RiseIn>
        </View>
    );
}

// Explain how first place was decided when the top two had the same missions.
function tieNote(rows) {
    const [a, b] = rows;
    if (!a || !b || a.score !== b.score) return null;
    if (a.place === b.place) return `Dead heat: ${a.name} and ${b.name} share first place.`;
    if (a.catches !== b.catches) return `Tie on missions: ${a.name} wins on catches (${a.catches} vs ${b.catches}).`;
    if (a.failed !== b.failed) return `Tie on missions and catches: ${a.name} wins with fewer failed (${a.failed} vs ${b.failed}).`;
    return null;
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    titleBlock: { paddingHorizontal: space.xl, paddingTop: space.sm, gap: 2 },
    body: { padding: space.xl, paddingTop: space.lg, gap: 16, paddingBottom: 30 },
    podium: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, minHeight: 190 },
    step: { flex: 1, alignItems: 'center', gap: 6 },
    topAgent: { backgroundColor: colors.accent, borderRadius: 3, paddingHorizontal: 6, paddingVertical: 2, transform: [{ rotate: '-4deg' }] },
    topAgentText: { fontFamily: fonts.monoSemibold, fontSize: 10, letterSpacing: 2, color: colors.accentText },
    avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#3A3B40', alignItems: 'center', justifyContent: 'center' },
    avatarFirst: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent },
    block: { width: '100%', borderTopLeftRadius: 10, borderTopRightRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', gap: 2 },
    blockFirst: { backgroundColor: '#2A2416', borderColor: colors.accent },
    file: { padding: 14, gap: 8, borderRadius: radius.lg },
    fileHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    fileScore: { fontFamily: fonts.mono, fontSize: 12 },
    missionRow: { flexDirection: 'row', gap: 8 },
    missionText: { flex: 1, fontSize: 13, lineHeight: 18 },
    log: { borderRadius: radius.lg, backgroundColor: '#16171A', padding: 14, gap: 6 },
    logLine: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 17 },
    footer: { flexDirection: 'row', gap: 10, paddingHorizontal: space.xl, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.divider },
    footerBtn: { flex: 1, height: 54 },
});
