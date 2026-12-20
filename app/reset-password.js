// Opened from the password reset email. Signs in with the recovery link,
// then lets the person choose a new password.
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { Screen, Txt, Label, Field, Button } from '../components/ui';
import { colors, space } from '../theme';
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
        <Screen edges={['top', 'bottom']}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
                <View style={styles.inner}>
                    <Label>Security clearance</Label>
                    <Txt variant="title">New password</Txt>
                    {error ? (
                        <>
                            <Txt variant="small">{error}</Txt>
                            <Button title="Back to sign in" onPress={() => router.replace('/(auth)/login')} />
                        </>
                    ) : !ready ? (
                        <ActivityIndicator size="large" color={colors.accent} />
                    ) : (
                        <>
                            <Txt variant="small">Choose a new password for your agent account.</Txt>
                            <Field label="New password" secureTextEntry onChangeText={setPassword} autoComplete="new-password" textContentType="newPassword" />
                            <Field label="Confirm new password" secureTextEntry onChangeText={setConfirm} autoComplete="new-password" textContentType="newPassword" />
                            <Button title="Save password" onPress={save} loading={saving} />
                        </>
                    )}
                </View>
            </KeyboardAvoidingView>
        </Screen>
    );
}

const styles = StyleSheet.create({
    inner: { flex: 1, justifyContent: 'center', padding: space.xl, gap: space.lg },
});
