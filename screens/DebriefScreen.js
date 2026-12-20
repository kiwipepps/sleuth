import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../supabase';

export default function DebriefScreen({ gameId, onBack }) {
    const [results, setResults] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchResults = async () => {
            try {
                // 0. Make sure an expired game is marked completed, so everyone's
                //    missions become visible for scoring
                await supabase.rpc('complete_game_if_expired', { p_game_id: gameId });

                // 1. Check if the game is local or online
                const { data: game } = await supabase
                    .from('games')
                    .select('is_local')
                    .eq('id', gameId)
                    .single();

                // 2. Fetch participants WITH their profile data for online mode
                const { data } = await supabase
                    .from('game_participants')
                    .select(`
                        id,
                        manual_name,
                        profiles(username),
                        user_missions(id, completed, status, mission_library(task_description))
                    `)
                    .eq('game_id', gameId);

                // 3. Final standings recorded by the server when the game ended:
                //    most missions completed, then most catches, then fewest failed.
                const { data: standings } = await supabase
                    .from('game_results')
                    .select('participant_id, place, missions_completed, missions_failed, catches')
                    .eq('game_id', gameId);
                const byParticipant = Object.fromEntries((standings || []).map(r => [r.participant_id, r]));

                if (data) {
                    const processed = data.map(p => {
                        const r = byParticipant[p.id];
                        const missions = p.user_missions || [];
                        return {
                            id: p.id,
                            name: game?.is_local
                                ? (p.manual_name || 'Unknown Agent')
                                : (p.profiles?.username || 'Unknown Agent'),
                            score: r ? r.missions_completed : missions.filter(m => m.completed).length,
                            failed: r ? r.missions_failed : missions.filter(m => m.status === 'failed').length,
                            catches: r ? r.catches : 0,
                            place: r ? r.place : null,
                            total: missions.length,
                            missions,
                        };
                    }).sort((a, b) =>
                        (a.place ?? 99) - (b.place ?? 99) ||
                        b.score - a.score || b.catches - a.catches || a.failed - b.failed
                    );

                    setResults(processed);
                }
            } catch (error) {
                console.error("Error fetching debrief:", error);
            } finally {
                setLoading(false);
            }
        };
        
        fetchResults();
    }, [gameId]);

    if (loading) return <View style={styles.center}><ActivityIndicator color="#000" /></View>;

    return (
        <SafeAreaView style={styles.container} edges={['top']}>
            <View style={styles.header}>
                <View>
                    <Text style={styles.headerLabel}>Operation Concluded</Text>
                    <Text style={styles.headerTitle}>Intelligence Debrief</Text>
                </View>
                <TouchableOpacity onPress={onBack} style={styles.closeBtn}>
                    <Ionicons name="close" size={28} color="#000" />
                </TouchableOpacity>
            </View>

            <FlatList
                data={results}
                keyExtractor={(item) => item.id}
                contentContainerStyle={{ padding: 20 }}
                renderItem={({ item, index }) => (
                    <View style={styles.card}>
                        <View style={styles.rankBadge}>
                            <Text style={styles.rankText}>{item.place ?? index + 1}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.name}>{item.name}</Text>
                            <Text style={styles.subText}>
                                {item.score} / {item.total} missions · {item.catches} {item.catches === 1 ? 'catch' : 'catches'}
                            </Text>
                        </View>
                        <View style={styles.scoreContainer}>
                            <Text style={styles.percentage}>
                                {item.total > 0 ? Math.round((item.score / item.total) * 100) : 0}%
                            </Text>
                        </View>
                        {item.missions.length > 0 && (
                            <View style={styles.missionList}>
                                {item.missions.map(m => (
                                    <View key={m.id} style={styles.missionRow}>
                                        <Ionicons
                                            name={m.status === 'failed' ? 'close-circle' : m.completed ? 'checkmark-circle' : 'ellipse-outline'}
                                            size={18}
                                            color={m.status === 'failed' ? '#ff3b30' : m.completed ? '#4CAF50' : '#bbb'}
                                        />
                                        <Text style={[styles.missionText, m.status === 'failed' && styles.missionFailed]}>
                                            {m.mission_library?.task_description}
                                        </Text>
                                    </View>
                                ))}
                            </View>
                        )}
                    </View>
                )}
                ListEmptyComponent={
                    <View style={styles.center}>
                        <Text style={styles.subText}>No agent intelligence found for this operation.</Text>
                    </View>
                }
            />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    missionList: { width: '100%', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#eee', gap: 8 },
    missionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
    missionText: { flex: 1, fontSize: 14, color: '#333' },
    missionFailed: { color: '#aaa', textDecorationLine: 'line-through' },
    container: { flex: 1, backgroundColor: '#fff' },
    header: { flexDirection: 'row', justifyContent: 'space-between', padding: 25, alignItems: 'center' },
    headerLabel: { fontSize: 12, fontWeight: '700', color: '#aaa', textTransform: 'uppercase' },
    headerTitle: { fontSize: 28, fontWeight: '900', color: '#000', letterSpacing: -1 },
    closeBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#f0f0f0', justifyContent: 'center', alignItems: 'center' },
    card: { 
        flexDirection: 'row', 
        flexWrap: 'wrap',
        padding: 20, 
        backgroundColor: '#f9f9f9', 
        borderRadius: 20, 
        marginBottom: 12, 
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#eee'
    },
    rankBadge: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center', marginRight: 15 },
    rankText: { color: '#fff', fontWeight: '900', fontSize: 14 },
    name: { fontSize: 18, fontWeight: '800', color: '#000' },
    subText: { fontSize: 13, color: '#888', marginTop: 2 },
    scoreContainer: { alignItems: 'flex-end' },
    percentage: { fontSize: 20, fontWeight: '900', color: '#4CAF50' },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 }
});