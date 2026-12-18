// Opened when someone scans a lobby QR code with their phone's Camera app.
// Joins the game, then sends them to the lobby (or the game, if it has started).
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { supabase } from '../supabase';
import { parseGameCode } from '../utils/gameCode';

export default function JoinRoute() {
    const { id } = useLocalSearchParams();
    const router = useRouter();
    const [error, setError] = useState(null);

    useEffect(() => {
        const gameId = parseGameCode(String(id || ''));
        if (!gameId) {
            setError("That isn't a valid Operation code.");
            return;
        }
        (async () => {
            const { data, error: joinError } = await supabase.rpc('join_game', { p_game_id: gameId });
            if (joinError) return setError(joinError.message || 'Could not join the Operation.');
            const pathname = data.status === 'active' ? '/play' : data.status === 'completed' ? '/debrief' : '/lobby';
            router.replace({ pathname, params: { gameId, hostId: data.host_id || '' } });
        })();
    }, [id]);

    return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 30, backgroundColor: '#fff' }}>
            {error ? (
                <>
                    <Text style={{ fontSize: 18, fontWeight: '800', marginBottom: 10 }}>Couldn't join</Text>
                    <Text style={{ fontSize: 15, color: '#666', textAlign: 'center', marginBottom: 25 }}>{error}</Text>
                    <TouchableOpacity onPress={() => router.replace('/')} style={{ backgroundColor: '#000', paddingVertical: 14, paddingHorizontal: 30, borderRadius: 14 }}>
                        <Text style={{ color: '#fff', fontWeight: '800' }}>Back to Home</Text>
                    </TouchableOpacity>
                </>
            ) : (
                <>
                    <ActivityIndicator size="large" color="#000" />
                    <Text style={{ marginTop: 15, color: '#666', fontWeight: '600' }}>Joining Operation...</Text>
                </>
            )}
        </View>
    );
}
