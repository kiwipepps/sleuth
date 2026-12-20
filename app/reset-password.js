// Opened from the password reset email. Signs in with the recovery link,
// then lets the person choose a new password.
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from '../supabase';
import { Alert } from '../utils/alert';
import { parseRecoveryTokens } from '../utils/passwordReset';

export default function ResetPasswordRoute() {
    const router = useRouter();
    const url = Linking.useURL();
    const [ready, setReady] = useState(false);
    const [error, setError] = useState(null);
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (url === null) return; // still reading the link
        (async () => {
            const tokens = parseRecoveryTokens(url);
            if (tokens?.error) return setError(tokens.error);
            if (tokens) {
                const { error: sessionError } = await supabase.auth.setSession(tokens);
                if (sessionError) return setError('This reset link has expired. Request a new one from the login screen.');
                return setReady(true);
            }
            // Opened without tokens: fine if already signed in (e.g. from Profile).
            const { data } = await supabase.auth.getSession();
            if (data.session) setReady(true);
            else setError('This reset link is missing or has expired. Request a new one from the login screen.');
        })();
    }, [url]);

    const save = async () => {
        if (password.length < 8) return Alert.alert('Too short', 'Use at least 8 characters.');
        if (password !== confirm) return Alert.alert("Doesn't match", 'The two passwords are different.');
        setSaving(true);
        const { error: updateError } = await supabase.auth.updateUser({ password });
        setSaving(false);
        if (updateError) return Alert.alert('Could not save', updateError.message);
        Alert.alert('Password changed', 'You are signed in with your new password.');
        router.replace('/');
    };

    return (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
            <View style={styles.inner}>
                <Text style={styles.title}>New password</Text>
                {error ? (
                    <>
                        <Text style={styles.sub}>{error}</Text>
                        <TouchableOpacity style={styles.button} onPress={() => router.replace('/(auth)/login')}>
                            <Text style={styles.buttonText}>Back to login</Text>
                        </TouchableOpacity>
                    </>
                ) : !ready ? (
                    <ActivityIndicator size="large" color="#000" />
                ) : (
                    <>
                        <Text style={styles.sub}>Choose a new password for your agent account.</Text>
                        <TextInput placeholder="New password" style={styles.input} secureTextEntry onChangeText={setPassword} autoComplete="new-password" />
                        <TextInput placeholder="Confirm new password" style={styles.input} secureTextEntry onChangeText={setConfirm} autoComplete="new-password" />
                        <TouchableOpacity style={styles.button} onPress={save} disabled={saving}>
                            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Save password</Text>}
                        </TouchableOpacity>
                    </>
                )}
            </View>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#fff' },
    inner: { flex: 1, justifyContent: 'center', padding: 30 },
    title: { fontSize: 32, fontWeight: '900', marginBottom: 10 },
    sub: { fontSize: 16, color: '#666', marginBottom: 30 },
    input: { width: '100%', borderWidth: 2, borderColor: '#f0f0f0', backgroundColor: '#f9f9f9', padding: 20, borderRadius: 16, marginBottom: 15, fontSize: 16 },
    button: { backgroundColor: '#000', padding: 22, borderRadius: 18, width: '100%', alignItems: 'center', marginTop: 10 },
    buttonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
});
