import React, { useState, useEffect } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Alert } from '../utils/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../supabase';
import { Txt, Label, Button, Loading, tap } from '../components/ui';
import { colors, fonts, space } from '../theme';

export default function LocalRevealScreen({ gameId, onFinish }) {
    const insets = useSafeAreaInsets(); // Precise notch handling
    const [participants, setParticipants] = useState([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [isRevealed, setIsRevealed] = useState(false);
    const [missions, setMissions] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchData();
    }, []);

    async function fetchData() {
        setLoading(true);
        try {
            const { data: pData, error: pError } = await supabase
                .from('game_participants')
                .select('id, manual_name')
                .eq('game_id', gameId)
                .order('joined_at');

            if (pError) throw pError;

            const { data: mData, error: mError } = await supabase
                .from('user_missions')
                .select('id, participant_id, mission_library(task_description)')
                .eq('game_id', gameId)
                .order('created_at').order('id');

            if (mError) throw mError;

            setParticipants(pData || []);
            setMissions(mData || []);
        } catch (error) {
            console.error("Error fetching missions:", error.message);
        } finally {
            setLoading(false);
        }
    }

    const currentPlayer = participants[currentIndex];
    const playerMissions = missions.filter(m => m.participant_id === currentPlayer?.id);

    const handleNext = async () => {
        if (currentIndex < participants.length - 1) {
            setIsRevealed(false);
            setCurrentIndex(currentIndex + 1);
        } else {
            setLoading(true);
            try {
                const { error } = await supabase
                    .from('games')
                    .update({ status: 'active' })
                    .eq('id', gameId);
                
                if (error) throw error;
                onFinish(); 
            } catch (err) {
                setLoading(false);
                Alert.alert("Error", "Failed to start the operation.");
            }
        }
    };

    if (loading || !currentPlayer) return <Loading />;

    const last = currentIndex === participants.length - 1;

    return (
        <View style={[styles.container, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 20) }]}>
            <View style={styles.counter}>
                <Label>Briefing {currentIndex + 1} of {participants.length}</Label>
                <View style={styles.dots}>
                    {participants.map((p, i) => <View key={p.id} style={[styles.dot, i <= currentIndex && { backgroundColor: colors.accent }]} />)}
                </View>
            </View>
            {!isRevealed ? (
                <>
                    <View style={styles.center}>
                        <View style={styles.ring}><Ionicons name="phone-portrait-outline" size={48} color={colors.accent} /></View>
                        <Label>Eyes only</Label>
                        <Txt variant="small">Pass the phone to</Txt>
                        <Txt style={styles.playerName}>{currentPlayer.manual_name}</Txt>
                        <Txt variant="small">Everyone else, look away.</Txt>
                    </View>
                    <View style={styles.footer}>
                        <Button title={`I’m ${currentPlayer.manual_name}`} style={{ height: 56 }} onPress={() => { tap(); setIsRevealed(true); }} />
                    </View>
                </>
            ) : (
                <>
                    <ScrollView contentContainerStyle={styles.intel} showsVerticalScrollIndicator={false}>
                        <Label color={colors.danger}>Top secret · {currentPlayer.manual_name}</Label>
                        <Txt variant="title" style={{ fontSize: 26 }}>Your missions</Txt>
                        <Txt variant="small">Memorise them. You can check again during the game by tapping your name.</Txt>
                        {playerMissions.map((m, i) => (
                            <View key={m.id} style={styles.missionCard}>
                                <Label color={colors.accent}>{`Mission ${String(i + 1).padStart(2, '0')}`}</Label>
                                <Txt style={styles.missionText}>{m.mission_library?.task_description}</Txt>
                            </View>
                        ))}
                    </ScrollView>
                    <View style={styles.footer}>
                        <Button title={last ? 'Hide and start the operation' : 'Hide and pass on'} icon={last ? 'play' : 'eye-off-outline'}
                            style={{ height: 56 }} onPress={handleNext} />
                    </View>
                </>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    counter: { paddingHorizontal: space.xl, paddingTop: space.lg, gap: 10 },
    dots: { flexDirection: 'row', gap: 6 },
    dot: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10, padding: space.xl },
    ring: { width: 120, height: 120, borderRadius: 60, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
    playerName: { fontFamily: fonts.heavy, fontSize: 44, letterSpacing: -1, textAlign: 'center', color: colors.text, lineHeight: 50 },
    intel: { flexGrow: 1, padding: space.xl, paddingTop: 28, gap: 12 },
    missionCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: '#3A3B40', borderRadius: 16, padding: 16, gap: 8 },
    missionText: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 24 },
    footer: { paddingHorizontal: space.xl, paddingTop: 12 },
});
