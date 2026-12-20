import React, { useState, useRef, useEffect } from 'react';
import { Modal, View, StyleSheet, ScrollView, Image, KeyboardAvoidingView, Platform, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { decode } from 'base64-arraybuffer';
import { Alert } from '../utils/alert';
import { supabase } from '../supabase';
import {
    TopBar, Txt, Label, Field, Button, Segmented, ToggleRow, Card, Stamp, IconButton, tap,
} from '../components/ui';
import { colors, space, radius } from '../theme';

const COUNTS = [1, 2, 3, 4, 5].map(n => ({ value: n, label: String(n) }));
const HOUR = 60 * 60 * 1000;

// Quick deadlines. "Tonight" is 11pm, or tomorrow at 11pm if that's under an hour away.
function presetDate(key) {
    const now = Date.now();
    if (key === '2h') return new Date(now + 2 * HOUR);
    if (key === '4h') return new Date(now + 4 * HOUR);
    if (key === '1d') return new Date(now + 24 * HOUR);
    if (key === 'tonight') {
        const d = new Date(); d.setHours(23, 0, 0, 0);
        if (d.getTime() - now < HOUR) d.setDate(d.getDate() + 1);
        return d;
    }
    return null;
}
const PRESETS = [
    { value: '2h', label: '2 hrs' }, { value: '4h', label: '4 hrs' }, { value: 'tonight', label: 'Tonight' },
    { value: '1d', label: '1 day' }, { value: 'custom', label: 'Custom' },
];

export default function GameSetupModal({ visible, onClose, onCreated, userId }) {
    const insets = useSafeAreaInsets();
    const scrollRef = useRef(null);

    const [step, setStep] = useState(1);
    const [gameName, setGameName] = useState('');
    const [image, setImage] = useState(null);
    const [isLocal, setIsLocal] = useState(false);
    const [liveFeed, setLiveFeed] = useState(true);
    const [missionCount, setMissionCount] = useState(3);
    const [calloutCount, setCalloutCount] = useState(2);
    const [packs, setPacks] = useState([]);
    const [packsError, setPacksError] = useState(null);
    const [selectedPack, setSelectedPack] = useState(null);
    const [preset, setPreset] = useState('4h');
    const [endDate, setEndDate] = useState(presetDate('4h'));
    const [localPlayers, setLocalPlayers] = useState(['', '']);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!visible) return;
        loadPacks();
        // Refresh the preset time each time setup opens
        if (preset !== 'custom') setEndDate(presetDate(preset));
    }, [visible]);

    // Packs, plus how many missions each has. (mission_library has no foreign key to
    // mission_packs, so the counts are worked out here rather than embedded.)
    const loadPacks = async () => {
        setPacksError(null);
        const [{ data, error }, { data: lib }] = await Promise.all([
            supabase.from('mission_packs').select('id, name, description, is_free').order('name'),
            supabase.from('mission_library').select('pack_id'),
        ]);
        if (error) { setPacksError(error.message); return; }
        const counts = {};
        (lib || []).forEach(m => { counts[m.pack_id] = (counts[m.pack_id] || 0) + 1; });
        const list = (data || []).map(p => ({ ...p, missionCount: counts[p.id] || 0 }));
        setPacks(list);
        setSelectedPack(prev => (prev && list.find(p => p.id === prev.id)) || list.find(p => p.missionCount > 0) || list[0] || null);
    };

    const choosePreset = (key) => {
        setPreset(key);
        if (key !== 'custom') setEndDate(presetDate(key));
        else setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
    };

    const pickImage = async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [16, 9], quality: 0.5, base64: true });
        if (!result.canceled) setImage(result.assets[0]);
    };

    const uploadCoverImage = async (asset) => {
        try {
            const ext = asset.uri.split('.').pop();
            const path = `covers/${userId}/${Date.now()}.${ext}`;
            const { error } = await supabase.storage.from('game-covers').upload(path, decode(asset.base64),
                { contentType: asset.mimeType || `image/${ext === 'jpg' ? 'jpeg' : ext}`, upsert: true });
            if (error) throw error;
            return supabase.storage.from('game-covers').getPublicUrl(path).data.publicUrl;
        } catch (e) {
            return null;
        }
    };

    const validateBasics = () => {
        if (!gameName.trim()) { Alert.alert('Name required', 'Give your operation a name.'); return false; }
        if (!selectedPack) { Alert.alert('Pick a pack', 'Choose a mission pack.'); return false; }
        if (endDate.getTime() < Date.now() + 10 * 60 * 1000) { Alert.alert('Deadline too soon', 'Set the debrief at least 10 minutes from now.'); return false; }
        return true;
    };

    const handleNext = () => {
        if (!validateBasics()) return;
        if (isLocal) setStep(2);
        else finalizeGame();
    };

    const finalizeGame = async () => {
        const names = localPlayers.map(n => n.trim()).filter(Boolean);
        if (isLocal && names.length < 2) return Alert.alert('Not enough agents', 'Add at least 2 names for a one-phone game.');
        if (isLocal && new Set(names.map(n => n.toLowerCase())).size !== names.length) return Alert.alert('Duplicate names', 'Give every agent a different name.');
        setLoading(true);
        try {
            const cover = image ? await uploadCoverImage(image) : null;
            if (isLocal) {
                // One server call creates the game, players and missions together.
                const { data: gameId, error } = await supabase.rpc('create_local_game', {
                    p_game_name: gameName.trim(), p_cover_image: cover, p_end_time: endDate.toISOString(),
                    p_pack_id: selectedPack.id, p_mission_limit: missionCount, p_callout_limit: calloutCount,
                    p_player_names: names, p_live_feed: liveFeed,
                });
                if (error) throw error;
                onCreated(gameId, 'local-reveal', userId);
                resetForm();
                return;
            }
            const { data: game, error: gameError } = await supabase.from('games').insert([{
                host_id: userId, game_name: gameName.trim(), cover_image: cover, is_local: false,
                end_time: endDate.toISOString(), pack_id: selectedPack.id, mission_limit: missionCount,
                callout_limit: calloutCount, live_feed: liveFeed, status: 'lobby',
            }]).select().single();
            if (gameError) throw gameError;
            // The host joins their own game, ready
            const { error: hostError } = await supabase.from('game_participants').insert([{ game_id: game.id, user_id: userId, is_ready: true }]);
            if (hostError) throw hostError;
            onCreated(game.id, 'lobby', userId);
            resetForm();
        } catch (e) {
            Alert.alert('Could not create operation', e.message);
        } finally {
            setLoading(false);
        }
    };

    const resetForm = () => {
        setStep(1); setGameName(''); setImage(null); setLocalPlayers(['', '']); setIsLocal(false); setLiveFeed(true);
        setPreset('4h'); setEndDate(presetDate('4h')); setMissionCount(3); setCalloutCount(2);
        onClose();
    };

    const close = () => { setStep(1); onClose(); };
    const packSize = (p) => p?.missionCount ?? 0;

    return (
        <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={step === 1 ? close : () => setStep(1)}>
            <View style={[styles.container, { paddingTop: insets.top }]}>
                <TopBar
                    onBack={step === 1 ? close : () => setStep(1)}
                    icon={step === 1 ? 'close' : 'chevron-back'}
                    backLabel={step === 1 ? 'Cancel' : 'Back'}
                    right={<Label>{isLocal ? `Step ${step} of 2` : 'New file'}</Label>}
                />
                <View style={styles.titleBlock}>
                    <Label>{step === 1 ? 'Operation setup' : 'One phone · pass it round'}</Label>
                    <Txt variant="title" style={{ fontSize: 26 }}>{step === 1 ? 'New operation' : 'Name your agents'}</Txt>
                </View>

                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
                    <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
                        contentContainerStyle={styles.body}>
                        {step === 1 ? (
                            <>
                                <Field label="Operation name" placeholder="e.g. Friday at The Crown" value={gameName}
                                    onChangeText={setGameName} maxLength={40} returnKeyType="done" />

                                <View style={styles.group}>
                                    <Label>How you're playing</Label>
                                    <Segmented value={isLocal} onChange={setIsLocal} accessibilityLabel="Game mode" options={[
                                        { value: false, label: 'Everyone’s phone', icon: 'people' },
                                        { value: true, label: 'One phone', icon: 'phone-portrait-outline' },
                                    ]} />
                                    <Txt variant="caption">{isLocal
                                        ? 'You name the players and pass this phone round so each sees their own missions.'
                                        : 'Agents join from their own phones by scanning your code or from your friends list.'}</Txt>
                                </View>

                                <View style={styles.group}>
                                    <Label>Mission pack</Label>
                                    {packsError ? (
                                        <Card style={{ borderColor: colors.danger }}>
                                            <Txt variant="small">Couldn’t load the mission packs. Check your connection.</Txt>
                                            <Button title="Try again" variant="secondary" small onPress={loadPacks} />
                                        </Card>
                                    ) : packs.length === 0 ? <Txt variant="small">Loading packs…</Txt> : null}
                                    {packs.map(p => {
                                        const on = selectedPack?.id === p.id;
                                        return (
                                            <Card key={p.id} onPress={() => setSelectedPack(p)} accessibilityLabel={`${p.name} pack${on ? ', selected' : ''}`}
                                                style={[styles.pack, on && { borderColor: colors.accent }]}>
                                                <View style={{ flex: 1, gap: 2 }}>
                                                    <Txt variant="subheading">{p.name}</Txt>
                                                    {p.description ? <Txt variant="small" numberOfLines={2}>{p.description}</Txt> : null}
                                                    <Txt variant="caption">{packSize(p)} missions</Txt>
                                                </View>
                                                {on ? <Stamp tilt={-4}>Chosen</Stamp> : <Ionicons name="ellipse-outline" size={22} color={colors.borderStrong} />}
                                            </Card>
                                        );
                                    })}
                                </View>

                                <View style={styles.group}>
                                    <Label>Missions per agent</Label>
                                    <Segmented options={COUNTS} value={missionCount} onChange={setMissionCount} accessibilityLabel="Missions per agent" />
                                </View>
                                <View style={styles.group}>
                                    <Label>Reports per agent</Label>
                                    <Segmented options={COUNTS} value={calloutCount} onChange={setCalloutCount} accessibilityLabel="Reports per agent" />
                                    <Txt variant="caption">How many times each agent can accuse someone of doing a mission.</Txt>
                                </View>

                                <ToggleRow title="Live intel feed" value={liveFeed} onValueChange={setLiveFeed}
                                    body="Everyone sees completed missions and catches as they happen (not what the missions were)." />

                                <View style={styles.group}>
                                    <Label>Debrief time</Label>
                                    <Segmented options={PRESETS} value={preset} onChange={choosePreset} accessibilityLabel="Deadline" />
                                    <View style={styles.deadline}>
                                        <Ionicons name="time-outline" size={18} color={colors.accent} />
                                        <Txt style={{ flex: 1 }}>{endDate.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</Txt>
                                    </View>
                                    {preset === 'custom' && (
                                        <View style={styles.picker}>
                                            <DateTimePicker value={endDate} mode="datetime" minimumDate={new Date()}
                                                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                                                themeVariant="dark" textColor={colors.text}
                                                onValueChange={(e, date) => { if (date) setEndDate(date); }} />
                                        </View>
                                    )}
                                </View>

                                <Pressable onPress={() => { tap(); pickImage(); }} style={styles.cover} accessibilityRole="button" accessibilityLabel="Add a cover photo">
                                    {image ? <Image source={{ uri: image.uri }} style={StyleSheet.absoluteFill} /> : (
                                        <>
                                            <Ionicons name="image-outline" size={22} color={colors.muted} />
                                            <Txt variant="small">Cover photo (optional)</Txt>
                                        </>
                                    )}
                                </Pressable>
                            </>
                        ) : (
                            <>
                                <Txt variant="small">Each agent picks up the phone in turn to read their missions in secret. Add at least two.</Txt>
                                {localPlayers.map((name, i) => (
                                    <View key={i} style={styles.playerRow}>
                                        <Field style={{ flex: 1 }} placeholder={`Agent ${i + 1}`} value={name} maxLength={20}
                                            onChangeText={(t) => setLocalPlayers(prev => prev.map((x, j) => (j === i ? t : x)))}
                                            onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 200)} />
                                        {localPlayers.length > 2 && (
                                            <IconButton icon="close" label={`Remove agent ${i + 1}`} size={52}
                                                onPress={() => setLocalPlayers(prev => prev.filter((_, j) => j !== i))} />
                                        )}
                                    </View>
                                ))}
                                <Button title="Add another agent" icon="add" variant="dashed" onPress={() => {
                                    setLocalPlayers(prev => [...prev, '']);
                                    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
                                }} />
                            </>
                        )}
                    </ScrollView>

                    <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
                        <Button
                            title={step === 1 ? (isLocal ? 'Next: name agents' : 'Create operation') : 'Start operation'}
                            onPress={step === 1 ? handleNext : finalizeGame}
                            loading={loading}
                        />
                    </View>
                </KeyboardAvoidingView>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    titleBlock: { paddingHorizontal: space.xl, paddingTop: space.md, gap: 4 },
    body: { padding: space.xl, gap: 22, paddingBottom: 40 },
    group: { gap: 10 },
    pack: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
    deadline: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 14, height: 48 },
    picker: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
    cover: { height: 96, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', gap: 6, overflow: 'hidden' },
    playerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    footer: { paddingHorizontal: space.xl, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.divider, backgroundColor: colors.bg },
});
