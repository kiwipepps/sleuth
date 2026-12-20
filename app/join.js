// Opened when someone scans a lobby QR code with their phone's Camera app.
// Joins the game, then sends them to the lobby (or the game, if it has started).
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Txt, Label, Button } from '../components/ui';
import { colors } from '../theme';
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
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 30, gap: 14, backgroundColor: colors.bg }}>
            {error ? (
                <>
                    <Label color={colors.danger}>Access denied</Label>
                    <Txt variant="heading">Couldn’t join</Txt>
                    <Txt variant="small" style={{ textAlign: 'center' }}>{error}</Txt>
                    <Button title="Back to operations" variant="secondary" onPress={() => router.replace('/')} />
                </>
            ) : (
                <>
                    <ActivityIndicator size="large" color={colors.accent} />
                    <Label>Joining operation…</Label>
                </>
            )}
        </View>
    );
}
