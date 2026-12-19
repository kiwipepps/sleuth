// Full-screen QR scanner. This is its own screen rather than a pop-up Modal:
// on iOS the camera preview can render blank inside a Modal even though
// scanning keeps working.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../supabase';
import { parseGameCode } from '../utils/gameCode';
import { Alert } from '../utils/alert';

export default function ScanRoute() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const [permission, requestPermission] = useCameraPermissions();
    const [joining, setJoining] = useState(false);
    const busy = useRef(false);

    useEffect(() => {
        if (permission && !permission.granted && permission.canAskAgain) requestPermission();
    }, [permission?.granted, permission?.canAskAgain]);

    const handleScan = async ({ data }) => {
        if (busy.current) return;
        busy.current = true;

        const gameId = parseGameCode(data);
        if (!gameId) {
            Alert.alert('Not a Sleuth code', "That QR code isn't an Operation code.", [
                { text: 'OK', onPress: () => { busy.current = false; } },
            ]);
            return;
        }

        setJoining(true);
        const { data: result, error } = await supabase.rpc('join_game', { p_game_id: gameId });
        if (error) {
            setJoining(false);
            Alert.alert('Scan Failed', error.message || 'Could not join the Operation.', [
                { text: 'OK', onPress: () => { busy.current = false; } },
            ]);
            return;
        }
        if (result.already_joined) Alert.alert('Already Joined', 'You are already in this Operation.');
        const pathname = result.status === 'active' ? '/play' : result.status === 'completed' ? '/debrief' : '/lobby';
        router.replace({ pathname, params: { gameId, hostId: result.host_id || '' } });
    };

    const blocked = permission && !permission.granted;

    return (
        <View style={styles.container}>
            {permission?.granted && (
                <CameraView
                    style={StyleSheet.absoluteFill}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={joining ? undefined : handleScan}
                    onMountError={(e) => Alert.alert('Camera Error', e?.message || "The camera couldn't start.")}
                />
            )}

            <View style={[styles.overlay, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 30 }]} pointerEvents="box-none">
                <View style={styles.header} pointerEvents="box-none">
                    <TouchableOpacity onPress={() => router.back()} style={styles.closeBtn}>
                        <Ionicons name="close" size={30} color="#fff" />
                    </TouchableOpacity>
                </View>

                {!permission ? (
                    <ActivityIndicator color="#fff" size="large" />
                ) : blocked ? (
                    <View style={styles.permissionBox}>
                        <Ionicons name="camera-outline" size={56} color="#fff" />
                        <Text style={styles.permissionTitle}>Camera access needed</Text>
                        <Text style={styles.permissionText}>
                            {permission.canAskAgain
                                ? 'Allow camera access to scan an Operation code.'
                                : 'Camera access is turned off for this app. Turn it on in Settings to scan Operation codes.'}
                        </Text>
                        <TouchableOpacity
                            style={styles.permissionBtn}
                            onPress={() => (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
                        >
                            <Text style={styles.permissionBtnText}>{permission.canAskAgain ? 'Allow Camera' : 'Open Settings'}</Text>
                        </TouchableOpacity>
                    </View>
                ) : (
                    <View style={styles.targetArea} pointerEvents="none">
                        <View style={styles.targetBox} />
                        <Text style={styles.instruction}>
                            {joining ? 'Joining Operation...' : 'Scan an Operation Code to join'}
                        </Text>
                    </View>
                )}

                <View />
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#000' },
    overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between', alignItems: 'center' },
    header: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 20 },
    closeBtn: { width: 44, height: 44, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
    targetArea: { alignItems: 'center' },
    targetBox: { width: 250, height: 250, borderWidth: 2, borderColor: '#fff', borderRadius: 20 },
    instruction: { color: '#fff', fontSize: 16, fontWeight: '700', marginTop: 30, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 15, paddingVertical: 8, borderRadius: 20, overflow: 'hidden' },
    permissionBox: { alignItems: 'center', paddingHorizontal: 40 },
    permissionTitle: { color: '#fff', fontSize: 20, fontWeight: '800', marginTop: 15 },
    permissionText: { color: '#ccc', fontSize: 15, textAlign: 'center', marginTop: 10, marginBottom: 25 },
    permissionBtn: { backgroundColor: '#fff', paddingVertical: 14, paddingHorizontal: 30, borderRadius: 14 },
    permissionBtnText: { color: '#000', fontWeight: '800', fontSize: 16 },
});
