import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, Modal, ScrollView, Pressable, KeyboardAvoidingView, Platform, AccessibilityInfo } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Alert } from '../utils/alert';
import { supabase } from '../supabase';
import { attachPackNames } from '../utils/packs';
import {
    TopBar, Txt, Label, Stamp, Card, Panel, Button, Field, IconButton, Loading, EmptyState, tap,
} from '../components/ui';
import { colors, fonts, space, radius } from '../theme';
import { StampIn, FadeUp } from '../components/motion';

const RED_BG = '#1A0F10';

export default function PlayScreen({ gameId, onBack, onGameEnd, userId }) {
    // Send everyone to the debrief once, however the game ends
    const endedRef = useRef(false);
    const goToDebrief = () => {
        if (endedRef.current) return;
        endedRef.current = true;
        (onGameEnd || onBack)();
    };

    const insets = useSafeAreaInsets();
    const [loading, setLoading] = useState(true);
    const [gameData, setGameData] = useState(null);
    const [participants, setParticipants] = useState([]);
    const [activeParticipant, setActiveParticipant] = useState(null);
    const [missions, setMissions] = useState([]);
    const [isBriefingMode, setIsBriefingMode] = useState(true);  // local: "pass the phone" screen
    const [globalStats, setGlobalStats] = useState({ total: 0, completed: 0, failed: 0 });
    const [events, setEvents] = useState([]);
    const [feedAvailable, setFeedAvailable] = useState(true);
    const [userCalloutCount, setUserCalloutCount] = useState(0);
    const [reportOpen, setReportOpen] = useState(false);
    const [pendingAccusation, setPendingAccusation] = useState(null);
    const [isSelectingFailure, setIsSelectingFailure] = useState(false);
    const [waitingReports, setWaitingReports] = useState({});
    const [justChanged, setJustChanged] = useState(null);   // mission id whose stamp should land   // local: participantId -> unanswered reports
    const now = useNow();

    useEffect(() => { if (gameId) fetchInitialData(); }, [gameId, userId]);

    // Every player moves on when the game ends
    useEffect(() => {
        if (!gameId) return;
        const sub = supabase.channel(`play-status-${gameId}`)
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` },
                (p) => { if (p.new.status === 'completed') goToDebrief(); })
            .subscribe();
        return () => supabase.removeChannel(sub);
    }, [gameId]);

    useEffect(() => {
        if (!gameData) return;
        const sub = supabase.channel(`intel-${gameId}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_outs', filter: `game_id=eq.${gameId}` },
                async (p) => {
                    if (gameData.is_local) return fetchWaitingReports();
                    // Online: if someone reports ME, show the alert straight away
                    const me = participants.find(x => x.user_id === userId);
                    if (me && p.new.target_id === me.id) {
                        const report = await fetchPendingAccusation(me.id);
                        if (report) showAccusation(report);
                    }
                })
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'user_missions', filter: `game_id=eq.${gameId}` },
                () => fetchGlobalStats())
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'game_events', filter: `game_id=eq.${gameId}` },
                (p) => setEvents(prev => prev.some(e => e.id === p.new.id) ? prev : [p.new, ...prev].slice(0, 40)))
            .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'game_events' },
                (p) => setEvents(prev => prev.filter(e => e.id !== p.old.id)))
            .subscribe();
        return () => supabase.removeChannel(sub);
    }, [gameData, participants]);

    // Backstop in case a realtime message is missed
    useEffect(() => {
        if (gameData?.status !== 'active') return;
        const t = setInterval(() => { fetchGlobalStats(); fetchEvents(); if (gameData?.is_local) fetchWaitingReports(); }, 20000);
        return () => clearInterval(t);
    }, [gameData?.status]);

    // A local game that hasn't been revealed yet
    useEffect(() => {
        if (gameData?.status !== 'lobby') return;
        const t = setTimeout(() => fetchInitialData({ silent: true }), 3000);
        return () => clearTimeout(t);
    }, [gameData]);

    const msLeft = gameData?.end_time ? new Date(gameData.end_time).getTime() - now : null;
    useEffect(() => {
        if (gameData?.status === 'active' && msLeft !== null && msLeft <= 0) handleForceComplete();
    }, [msLeft !== null && msLeft <= 0, gameData?.status]);

    const handleForceComplete = async () => {
        const { data: status } = await supabase.rpc('complete_game_if_expired', { p_game_id: gameId });
        // The phone's clock can run slightly ahead of the server's; try again shortly.
        if (status === 'active') return setTimeout(handleForceComplete, 5000);
        goToDebrief();
    };

    const endEarly = () => {
        Alert.alert('End the operation now?', 'It ends for every agent and goes straight to the debrief.', [
            { text: 'Keep playing', style: 'cancel' },
            { text: 'End now', style: 'destructive', onPress: async () => {
                const { error } = await supabase.from('games').update({ status: 'completed' }).eq('id', gameId);
                if (error) return Alert.alert('Error', error.message);
                goToDebrief();
            } },
        ]);
    };

    async function fetchPendingAccusation(participantId) {
        const { data } = await supabase.from('call_outs')
            .select('*, game_participants!caller_id(id, manual_name, profiles(username))')
            .eq('target_id', participantId).eq('is_resolved', false).order('created_at').limit(1);
        return data?.[0] || null;
    }

    const showAccusation = (report) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        const who = report.game_participants?.profiles?.username || report.game_participants?.manual_name || 'An agent';
        AccessibilityInfo.announceForAccessibility(`Incoming report. ${who} says they caught you.`);
        setPendingAccusation(report);
    };

    async function fetchInitialData({ silent = false } = {}) {
        if (!silent) setLoading(true);
        try {
            const { data: game, error: gErr } = await supabase.from('games').select('*').eq('id', gameId).single();
            if (gErr) throw gErr;
            const { data: parts, error: pErr } = await supabase.from('game_participants').select('*, profiles(username)').eq('game_id', gameId).order('joined_at');
            if (pErr) throw pErr;
            if (game.status === 'completed') return goToDebrief();
            await attachPackNames(game);
            setGameData(game);
            setParticipants(parts);
            fetchGlobalStats();
            fetchEvents(game);

            if (game.is_local) {
                setIsBriefingMode(true);
                setActiveParticipant(null);
                fetchWaitingReports();
            } else {
                const me = parts.find(p => p.user_id === userId);
                setActiveParticipant(me);
                setIsBriefingMode(false);
                if (me) {
                    fetchMissions(me.id);
                    fetchUserCalloutCount(me.id);
                    const report = await fetchPendingAccusation(me.id);
                    if (report) showAccusation(report);
                }
            }
        } catch (e) {
            console.error(e.message);
        } finally {
            setLoading(false);
        }
    }

    // One phone: who has a report waiting for them to answer
    async function fetchWaitingReports() {
        const { data } = await supabase.from('call_outs').select('target_id').eq('game_id', gameId).eq('is_resolved', false);
        const counts = {};
        (data || []).forEach(r => { counts[r.target_id] = (counts[r.target_id] || 0) + 1; });
        setWaitingReports(counts);
    }

    async function fetchGlobalStats() {
        const { data, error } = await supabase.rpc('get_game_stats', { p_game_id: gameId });
        if (!error && data) setGlobalStats({ total: data.total || 0, completed: data.completed || 0, failed: data.failed || 0 });
    }

    async function fetchEvents(game = gameData) {
        if (game && !game.live_feed) return;
        const { data, error } = await supabase.from('game_events').select('*').eq('game_id', gameId)
            .order('created_at', { ascending: false }).limit(40);
        if (error) { setFeedAvailable(false); return; }   // feed not set up on the server yet
        setFeedAvailable(true);
        setEvents(data || []);
    }

    async function fetchMissions(participantId) {
        const { data } = await supabase.from('user_missions')
            .select('id, mission_library(task_description), completed, status, created_at')
            .eq('participant_id', participantId).order('created_at').order('id');
        setMissions(data || []);
        return data || [];
    }

    async function fetchUserCalloutCount(participantId) {
        const { count } = await supabase.from('call_outs').select('*', { count: 'exact', head: true }).eq('caller_id', participantId);
        setUserCalloutCount(count || 0);
    }

    const setCompleted = async (mission, value) => {
        const { data, error } = await supabase.from('user_missions').update({ completed: value }).eq('id', mission.id).select();
        if (error || !data?.length) return Alert.alert('Error', 'That change was blocked. Try again.');
        if (value) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); setJustChanged(mission.id); }
        setMissions(prev => prev.map(m => m.id === mission.id ? { ...m, completed: value } : m));
        fetchGlobalStats();
    };

    const markComplete = (mission) => {
        Alert.alert('Mission complete?', 'Only mark it if you really pulled it off. It all comes out in the debrief.', [
            { text: 'Not yet', style: 'cancel' },
            { text: 'Done it', onPress: () => setCompleted(mission, true) },
        ]);
    };

    const undoComplete = (mission) => {
        Alert.alert('Undo this mission?', 'It goes back to active.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Undo', onPress: () => setCompleted(mission, false) },
        ]);
    };

    const submitReport = async (target, description) => {
        if (userCalloutCount >= gameData?.callout_limit) return Alert.alert('No reports left', 'You’ve used all your reports.');
        const { error } = await supabase.rpc('file_callout', {
            p_game_id: gameId, p_caller_id: activeParticipant.id, p_target_id: target.id, p_description: description,
        });
        if (error) return Alert.alert('Report failed', error.message);
        setUserCalloutCount(c => c + 1);
        setReportOpen(false);
        if (gameData.is_local) fetchWaitingReports();
        Alert.alert('Report filed', gameData.is_local
            ? `${nameOf(target)} gets a “Report waiting” marker on their name and answers it when they next pick up the phone.`
            : `${nameOf(target)} has been asked if you caught them.`);
    };

    const handleConfirmHandover = async () => {
        if (!activeParticipant) return;
        tap();
        await fetchUserCalloutCount(activeParticipant.id);
        await fetchMissions(activeParticipant.id);
        const report = await fetchPendingAccusation(activeParticipant.id);
        setIsBriefingMode(false);
        if (report) showAccusation(report);
    };

    const handleResolveAccusation = async (caught) => {
        const { data, error } = await supabase.from('call_outs')
            .update({ is_resolved: true, status: caught ? 'accepted' : 'incorrect' })
            .eq('id', pendingAccusation.id).select();
        if (error || !data?.length) return Alert.alert('Error', 'Could not answer the report. Try again.');
        setPendingAccusation(null);
        const fresh = await fetchMissions(activeParticipant.id);
        if (caught && fresh.some(m => !m.completed && m.status !== 'failed')) {
            setIsSelectingFailure(true);   // the next waiting report shows after they pick
            return;
        }
        if (caught) Alert.alert('Caught!', 'You had no active missions left to lose, so nothing changes.');
        // Another report may be waiting
        const next = await fetchPendingAccusation(activeParticipant.id);
        if (next) showAccusation(next);
    };

    const handleMarkMissionFailed = async (missionId) => {
        const { data, error } = await supabase.from('user_missions').update({ status: 'failed', completed: false }).eq('id', missionId).select();
        if (error || !data?.length) return Alert.alert('Error', 'Could not mark that mission failed.');
        setIsSelectingFailure(false);
        setJustChanged(missionId);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        await fetchMissions(activeParticipant.id);
        fetchGlobalStats();
        const next = await fetchPendingAccusation(activeParticipant.id);
        if (next) showAccusation(next);
    };

    const openAgent = (agent) => { tap(); setMissions([]); setActiveParticipant(agent); setIsBriefingMode(true); };
    const hideAgent = () => { tap(); setMissions([]); setActiveParticipant(null); setIsBriefingMode(true); fetchWaitingReports(); };

    const nameOf = (p) => (gameData?.is_local ? p?.manual_name : p?.profiles?.username) || 'Agent';

    if (loading) return <Loading />;
    if (!gameData) {
        return (
            <View style={[styles.container, { paddingTop: insets.top }]}>
                <EmptyState icon="alert-circle-outline" title="Operation not found" body="It may have been deleted.">
                    <Button title="Back to operations" variant="secondary" onPress={onBack} />
                </EmptyState>
            </View>
        );
    }

    const isHost = gameData.host_id === userId;
    const active = gameData.status === 'active';
    const reportsLeft = Math.max(0, gameData.callout_limit - userCalloutCount);
    const local = gameData.is_local;
    const showingMissions = local ? (activeParticipant && !isBriefingMode) : true;
    const intel = <IntelPanel stats={globalStats} events={events} liveFeed={gameData.live_feed && feedAvailable} />;

    const timer = (
        <View style={styles.topRight}>
            <View style={styles.timer} accessibilityLabel={`Time left ${formatLeft(msLeft)}`}>
                <Ionicons name="time-outline" size={16} color={colors.accent} />
                <Txt style={styles.timerText}>{active ? formatLeft(msLeft) : gameData.status === 'lobby' ? 'NOT STARTED' : 'ENDED'}</Txt>
            </View>
            {isHost && active && <IconButton icon="stop" label="End the operation now" tone="danger" size={40} onPress={endEarly} />}
        </View>
    );

    // ---------- one phone: overview (nobody holding the phone)
    if (local && !activeParticipant) {
        return (
            <View style={[styles.container, { paddingTop: insets.top }]}>
                <TopBar onBack={onBack} backLabel="Back to operations" right={timer} />
                <View style={styles.titleBlock}>
                    <Label>{gameData.game_name} · one phone</Label>
                    <Txt variant="title" style={{ fontSize: 26 }}>Who’s up?</Txt>
                </View>
                <ScrollView contentContainerStyle={styles.body}>
                    <Txt variant="small">Tap your name, check you’re alone, then read your missions. Hide them before you pass the phone on.</Txt>
                    <View style={{ gap: 8 }}>
                        {participants.map(p => {
                            const waiting = waitingReports[p.id] || 0;
                            return (
                                <Card key={p.id} onPress={() => openAgent(p)} style={[styles.agentRow, waiting > 0 && styles.agentWaiting]}
                                    accessibilityLabel={`Open ${nameOf(p)}'s missions${waiting ? `, ${waiting} report waiting` : ''}`}>
                                    <View style={[styles.initial, waiting > 0 && { backgroundColor: colors.dangerFill }]}>
                                        <Txt style={{ fontFamily: fonts.heavy, fontSize: 14 }} color={waiting ? '#fff' : colors.text}>{nameOf(p).charAt(0).toUpperCase()}</Txt>
                                    </View>
                                    <View style={{ flex: 1, gap: 2 }}>
                                        <Txt variant="subheading">{nameOf(p)}</Txt>
                                        {waiting > 0 && <Txt variant="caption" color="#E8A0A3">Pick up the phone</Txt>}
                                    </View>
                                    {waiting > 0
                                        ? <Stamp tone="danger" tilt={-4}>{waiting > 1 ? `${waiting} reports` : 'Report waiting'}</Stamp>
                                        : <Ionicons name="lock-closed-outline" size={18} color={colors.muted} />}
                                </Card>
                            );
                        })}
                    </View>
                    {intel}
                </ScrollView>
            </View>
        );
    }

    // ---------- one phone: hand-over screen
    if (local && isBriefingMode) {
        return (
            <View style={[styles.container, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 20) }]}>
                <TopBar onBack={hideAgent} icon="close" backLabel="Cancel" right={timer} />
                <View style={styles.passBox}>
                    <View style={styles.passRing}><Ionicons name="phone-portrait-outline" size={48} color={colors.accent} /></View>
                    <Label>Eyes only</Label>
                    <Txt variant="title" style={{ textAlign: 'center' }}>Pass the phone to {activeParticipant.manual_name}</Txt>
                    <Txt variant="small" style={{ textAlign: 'center' }}>Everyone else, look away.</Txt>
                </View>
                <View style={{ paddingHorizontal: space.xl }}>
                    <Button title={`I’m ${activeParticipant.manual_name}`} onPress={handleConfirmHandover} style={{ height: 56 }} />
                </View>
                <ExposedAlert report={pendingAccusation} local name={nameOf} onAnswer={handleResolveAccusation} />
            </View>
        );
    }

    // ---------- my missions (online player, or the local agent holding the phone)
    const done = missions.filter(m => m.completed).length;
    return (
        <View style={[styles.container, { paddingTop: insets.top }]}>
            <TopBar onBack={local ? hideAgent : onBack} icon={local ? 'eye-off-outline' : 'chevron-back'}
                backLabel={local ? 'Hide my missions' : 'Back to operations'} right={timer} />
            <View style={styles.titleBlock}>
                <Label>{gameData.game_name} · eyes only</Label>
                <Txt variant="title" style={{ fontSize: 26 }}>{local ? `${activeParticipant.manual_name}’s missions` : 'Your missions'}</Txt>
            </View>

            {missions.length > 0 && (
                <View style={styles.progress} accessible accessibilityLabel={`${done} of ${missions.length} missions done`}>
                    {missions.map(m => (
                        <View key={m.id} style={[styles.progressBar, m.completed && { backgroundColor: colors.accent }, m.status === 'failed' && { backgroundColor: colors.danger }]} />
                    ))}
                </View>
            )}

            <ScrollView contentContainerStyle={[styles.body, { gap: 10 }]} showsVerticalScrollIndicator={false}>
                {missions.length === 0 && <Txt variant="small">No missions dealt yet.</Txt>}
                {missions.map((m, i) => (
                    <FadeUp key={m.id} delay={i * 60}>
                        <MissionCard index={i} mission={m} active={active} animate={justChanged === m.id}
                            onComplete={() => markComplete(m)} onUndo={() => undoComplete(m)} />
                    </FadeUp>
                ))}
                <View style={{ height: 6 }} />
                {intel}
                {local && <Button title="Hide my missions" icon="eye-off-outline" variant="secondary" onPress={hideAgent} style={{ marginTop: 6 }} />}
            </ScrollView>

            {active && activeParticipant && (
                <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
                    <Pressable onPress={() => { tap(); setReportOpen(true); }} disabled={reportsLeft <= 0}
                        accessibilityRole="button" accessibilityLabel={`Report an agent, ${reportsLeft} left`}
                        style={({ pressed }) => [styles.reportBtn, reportsLeft <= 0 && { backgroundColor: colors.raised }, pressed && { opacity: 0.85 }]}>
                        <Ionicons name="eye" size={20} color={reportsLeft <= 0 ? colors.muted : '#fff'} />
                        <Txt style={styles.reportText} color={reportsLeft <= 0 ? colors.muted : '#fff'}>{reportsLeft <= 0 ? 'No reports left' : 'Report an agent'}</Txt>
                    </Pressable>
                    <View style={styles.reportsLeft}>
                        <Txt style={{ fontFamily: fonts.monoSemibold, fontSize: 18 }}>{reportsLeft}</Txt>
                        <Txt variant="caption" style={{ fontSize: 10 }}>left</Txt>
                    </View>
                </View>
            )}

            <ReportSheet visible={reportOpen} onClose={() => setReportOpen(false)} onSubmit={submitReport}
                targets={participants.filter(p => p.id !== activeParticipant?.id && (local || p.is_ready))} nameOf={nameOf} />
            <ExposedAlert report={pendingAccusation} local={local} name={nameOf} onAnswer={handleResolveAccusation} />
            <ForfeitSheet visible={isSelectingFailure} missions={missions.filter(m => !m.completed && m.status !== 'failed')} onPick={handleMarkMissionFailed} />
        </View>
    );
}

function MissionCard({ mission, index, active, animate, onComplete, onUndo }) {
    const label = `MISSION ${String(index + 1).padStart(2, '0')}`;
    const text = mission.mission_library?.task_description;
    if (mission.status === 'failed') {
        return (
            <View style={[styles.mission, styles.missionDone]} accessible accessibilityLabel={`${label}, failed. ${text}`}>
                <View style={styles.missionHead}>
                    <Label>{label}</Label>
                    <StampIn play={animate}><Stamp tone="danger" tilt={-3}>Failed</Stamp></StampIn>
                </View>
                <Txt style={styles.missionTextDone}>{text}</Txt>
            </View>
        );
    }
    if (mission.completed) {
        return (
            <Pressable onLongPress={active ? onUndo : undefined} style={[styles.mission, styles.missionDone]}
                accessibilityLabel={`${label}, complete. ${text}`} accessibilityHint={active ? 'Hold to undo' : undefined}
                accessibilityActions={active ? [{ name: 'longpress', label: 'Undo' }] : undefined}
                onAccessibilityAction={(e) => { if (active && e.nativeEvent.actionName === 'longpress') onUndo(); }}>
                <View style={styles.missionHead}>
                    <Label>{label}</Label>
                    <StampIn play={animate}><Stamp tone="success" tilt={-3}>Complete</Stamp></StampIn>
                </View>
                <Txt style={styles.missionTextDone}>{text}</Txt>
            </Pressable>
        );
    }
    return (
        <View style={styles.mission}>
            <Label color={colors.accent}>{label}</Label>
            <Txt style={styles.missionText}>{text}</Txt>
            {active && <Button title="Mark complete" variant="outline" small onPress={onComplete} style={{ alignSelf: 'flex-start' }} />}
        </View>
    );
}

function IntelPanel({ stats, events, liveFeed }) {
    const activeCount = Math.max(0, stats.total - stats.completed - stats.failed);
    return (
        <View style={styles.intel}>
            <Label style={{ fontSize: 11 }}>Intel</Label>
            <View style={{ flexDirection: 'row', gap: 8 }}>
                <MiniStat value={stats.completed} label="done" color={colors.success} />
                <MiniStat value={activeCount} label="active" />
                <MiniStat value={stats.failed} label="failed" color={colors.danger} />
            </View>
            {liveFeed ? (
                events.length ? events.slice(0, 8).map(e => <FeedLine key={e.id} event={e} />)
                    : <Txt style={styles.feedLine} color={colors.muted}>Quiet so far. Nothing to report.</Txt>
            ) : (
                <Txt variant="caption">The live feed is off for this operation. Everything comes out at the debrief.</Txt>
            )}
        </View>
    );
}

function MiniStat({ value, label, color }) {
    return (
        <View style={styles.miniStat}>
            <Txt style={{ fontFamily: fonts.monoSemibold, fontSize: 18 }} color={color}>{value}</Txt>
            <Txt variant="caption">{label}</Txt>
        </View>
    );
}

function FeedLine({ event }) {
    const t = new Date(event.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    const text = event.kind === 'mission_completed' ? `${event.actor_name} completed a mission`
        : event.kind === 'agent_exposed' ? `${event.target_name} was exposed by ${event.actor_name}`
        : `${event.actor_name} made a wrong call on ${event.target_name}`;
    const color = event.kind === 'agent_exposed' ? colors.danger : event.kind === 'false_report' ? colors.muted : colors.textDim;
    return <Txt style={styles.feedLine} color={color}>{t}  {text}</Txt>;
}

function ReportSheet({ visible, onClose, onSubmit, targets, nameOf }) {
    const insets = useSafeAreaInsets();
    const [target, setTarget] = useState(null);
    const [desc, setDesc] = useState('');
    const [sending, setSending] = useState(false);
    useEffect(() => { if (!visible) { setTarget(null); setDesc(''); } }, [visible]);

    const send = async () => {
        if (!target) return Alert.alert('Who was it?', 'Pick the agent you caught.');
        if (!desc.trim()) return Alert.alert('What did you see?', 'Describe what they did, so they know which mission you mean.');
        setSending(true);
        await onSubmit(target, desc.trim());
        setSending(false);
    };

    return (
        <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
            <KeyboardAvoidingView style={styles.sheet} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <View style={styles.sheetHead}>
                    <View style={{ flex: 1, gap: 4 }}>
                        <Label color={colors.danger}>Field report</Label>
                        <Txt variant="title" style={{ fontSize: 24 }}>Report an agent</Txt>
                    </View>
                    <IconButton icon="close" label="Close" onPress={onClose} size={44} />
                </View>
                <ScrollView contentContainerStyle={{ padding: space.xl, gap: 16 }} keyboardShouldPersistTaps="handled">
                    <Txt variant="small">Caught someone doing a mission? Say who and what you saw. If they admit it, they lose a mission. If you’re wrong, the report is wasted.</Txt>
                    <View style={{ gap: 8 }}>
                        <Label>Who</Label>
                        <View style={styles.chips}>
                            {targets.map(p => {
                                const on = target?.id === p.id;
                                return (
                                    <Pressable key={p.id} onPress={() => { tap(); setTarget(p); }} accessibilityRole="radio" accessibilityState={{ selected: on }}
                                        style={[styles.chip, on && { backgroundColor: colors.dangerFill, borderColor: colors.dangerFill }]}>
                                        <Txt style={{ fontFamily: fonts.semibold }} color={on ? '#fff' : colors.text}>{nameOf(p)}</Txt>
                                    </Pressable>
                                );
                            })}
                        </View>
                    </View>
                    <Field label="What you saw" placeholder="e.g. Told the whole table the barman was in a cover band"
                        value={desc} onChangeText={setDesc} multiline maxLength={200}
                        inputStyle={{ height: 96, paddingTop: 14, textAlignVertical: 'top' }} />
                </ScrollView>
                <View style={[styles.footerPlain, { paddingBottom: Math.max(insets.bottom, 16) }]}>
                    <Pressable onPress={send} disabled={sending} style={[styles.dangerBtn, sending && { opacity: 0.6 }]} accessibilityRole="button">
                        <Txt style={styles.reportText} color="#fff">{sending ? 'Sending…' : 'File report'}</Txt>
                    </Pressable>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

function ExposedAlert({ report, local, name, onAnswer }) {
    const insets = useSafeAreaInsets();
    const [busy, setBusy] = useState(false);
    if (!report) return null;
    const caller = local ? report.game_participants?.manual_name : report.game_participants?.profiles?.username;
    const time = new Date(report.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    const answer = async (v) => { setBusy(true); await onAnswer(v); setBusy(false); };
    return (
        <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={() => {}}>
            <View style={[styles.exposed, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 20) }]}>
                <View style={styles.hazard}>{Array.from({ length: 20 }).map((_, i) => <View key={i} style={styles.hazardStripe} />)}</View>
                <View style={{ alignItems: 'center', gap: 16, paddingHorizontal: 26, paddingTop: 50 }}>
                    <Txt variant="label" color={colors.danger} style={{ letterSpacing: 3 }}>INCOMING REPORT · {time}</Txt>
                    <StampIn delay={150}><View style={styles.bigStamp}><Txt style={styles.bigStampText}>EXPOSED?</Txt></View></StampIn>
                    <Txt variant="title" style={{ textAlign: 'center', fontSize: 28, lineHeight: 32 }}>{caller || 'An agent'} says they caught you</Txt>
                </View>
                {report.description ? (
                    <View style={styles.saw}>
                        <Txt variant="label" color="#B98A8C" style={{ fontSize: 11 }}>WHAT THEY SAW</Txt>
                        <Txt style={{ fontSize: 17, lineHeight: 24, fontStyle: 'italic' }}>“{report.description}”</Txt>
                    </View>
                ) : null}
                <Txt style={styles.exposedExplain}>Were you really doing a mission? If you admit it, you lose the mission they caught. If they’re wrong, they’ve wasted a report.</Txt>
                <View style={{ flex: 1 }} />
                <View style={{ paddingHorizontal: space.xl, gap: 10 }}>
                    <Pressable disabled={busy} onPress={() => answer(true)} style={[styles.dangerBtn, { height: 58 }, busy && { opacity: 0.6 }]} accessibilityRole="button">
                        <Txt style={styles.reportText} color="#fff">Yes, they got me</Txt>
                    </Pressable>
                    <Button title="No, wrong call" variant="secondary" disabled={busy} onPress={() => answer(false)}
                        style={{ height: 58, backgroundColor: 'transparent', borderColor: colors.borderStrong, borderWidth: 1.5 }} />
                    <Txt variant="label" style={{ fontSize: 11, letterSpacing: 1, textAlign: 'center', marginTop: 4 }}>Play fair: it all comes out in the debrief.</Txt>
                </View>
            </View>
        </Modal>
    );
}

function ForfeitSheet({ visible, missions, onPick }) {
    const insets = useSafeAreaInsets();
    return (
        <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => {}}>
            <View style={[styles.exposed, { paddingTop: insets.top + 30, paddingBottom: Math.max(insets.bottom, 20) }]}>
                <View style={{ paddingHorizontal: space.xl, gap: 8 }}>
                    <Label color={colors.danger}>Cover blown</Label>
                    <Txt variant="title" style={{ fontSize: 26 }}>Which mission did they catch?</Txt>
                    <Txt variant="small" color="#B98A8C">Pick the one you were doing. It’s marked failed.</Txt>
                </View>
                <ScrollView contentContainerStyle={{ padding: space.xl, gap: 10 }}>
                    {missions.map(m => (
                        <Pressable key={m.id} onPress={() => { tap(); onPick(m.id); }} style={({ pressed }) => [styles.saw, { marginHorizontal: 0 }, pressed && { borderColor: colors.danger }]}
                            accessibilityRole="button">
                            <Txt style={{ fontSize: 16, lineHeight: 22 }}>{m.mission_library?.task_description}</Txt>
                            <Txt variant="caption" color={colors.danger}>Tap to give this one up</Txt>
                        </Pressable>
                    ))}
                </ScrollView>
            </View>
        </Modal>
    );
}

function useNow() {
    const [now, setNow] = useState(Date.now());
    useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
    return now;
}

function formatLeft(ms) {
    if (ms === null || ms === undefined) return '--:--:--';
    if (ms <= 0) return '00:00:00';
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400);
    const pad = (n) => String(n).padStart(2, '0');
    const hms = `${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
    return d > 0 ? `${d}d ${hms.slice(0, 5)}` : hms;
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    titleBlock: { paddingHorizontal: space.xl, paddingTop: space.lg, gap: 4 },
    body: { padding: space.xl, paddingTop: space.lg, gap: 16, paddingBottom: 30 },
    topRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    timer: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    timerText: { fontFamily: fonts.monoSemibold, fontSize: 16, color: colors.accent },
    progress: { flexDirection: 'row', gap: 8, paddingHorizontal: space.xl, paddingTop: space.lg },
    progressBar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.border },
    mission: { borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: '#3A3B40', paddingVertical: 14, paddingHorizontal: 16, gap: 10 },
    missionDone: { backgroundColor: '#16171A', borderColor: colors.border, gap: 8 },
    missionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    missionText: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 22 },
    missionTextDone: { fontSize: 15, lineHeight: 21, color: colors.muted, textDecorationLine: 'line-through' },
    intel: { borderRadius: radius.lg, backgroundColor: '#16171A', padding: 14, gap: 10 },
    miniStat: { flex: 1, backgroundColor: colors.bg, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10 },
    feedLine: { fontFamily: fonts.mono, fontSize: 13, lineHeight: 18 },
    footer: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: space.xl, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.divider },
    footerPlain: { paddingHorizontal: space.xl, paddingTop: 12 },
    dangerBtn: { height: 56, borderRadius: radius.lg, backgroundColor: colors.dangerFill, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
    reportBtn: { flex: 1, height: 56, borderRadius: radius.lg, backgroundColor: colors.dangerFill, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
    reportText: { fontFamily: fonts.bold, fontSize: 17 },
    reportsLeft: { width: 64, height: 56, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
    agentRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 12 },
    agentWaiting: { borderColor: colors.danger, backgroundColor: '#1F1416' },
    initial: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#3A3B40', alignItems: 'center', justifyContent: 'center' },
    passBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: space.xl },
    passRing: { width: 120, height: 120, borderRadius: 60, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
    sheet: { flex: 1, backgroundColor: colors.bg },
    sheetHead: { flexDirection: 'row', alignItems: 'center', padding: space.xl, paddingBottom: 0 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { paddingHorizontal: 14, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, justifyContent: 'center' },
    exposed: { flex: 1, backgroundColor: RED_BG },
    hazard: { position: 'absolute', top: 0, left: 0, right: 0, height: 6, flexDirection: 'row', overflow: 'hidden' },
    hazardStripe: { width: 14, height: 6, marginRight: 14, backgroundColor: colors.danger, transform: [{ skewX: '-45deg' }] },
    bigStamp: { borderWidth: 4, borderColor: colors.danger, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 18, transform: [{ rotate: '-6deg' }], marginVertical: 14 },
    bigStampText: { fontFamily: fonts.monoSemibold, fontSize: 40, lineHeight: 50, letterSpacing: 6, color: colors.danger, textAlign: 'center' },
    saw: { marginHorizontal: space.xl, marginTop: 24, borderRadius: 16, backgroundColor: '#241517', borderWidth: 1, borderColor: '#4A2A2D', paddingVertical: 16, paddingHorizontal: 18, gap: 8 },
    exposedExplain: { paddingHorizontal: 26, paddingTop: 22, textAlign: 'center', fontSize: 15, lineHeight: 22, color: '#B98A8C' },
});
