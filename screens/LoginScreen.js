import React, { useState } from 'react';
import { View, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Pressable } from 'react-native';
import { Alert } from '../utils/alert';
import { supabase } from '../supabase';
import { sendPasswordReset } from '../utils/passwordReset';
import { Screen, Txt, Label, Field, Button, Stamp } from '../components/ui';
import { colors, fonts, space } from '../theme';

export default function LoginScreen({ onSignUpLink }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);

    async function handleLogin() {
        if (!email || !password) return Alert.alert('Missing details', 'Enter your email and password.');
        setLoading(true);
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) Alert.alert('Sign in failed', error.message);
        setLoading(false);
    }

    async function handleForgotPassword() {
        if (!email.trim()) return Alert.alert('Forgot password?', 'Type your email address above, then tap Forgot password again.');
        const { error } = await sendPasswordReset(email);
        if (error) return Alert.alert("Couldn't send reset email", error.message);
        Alert.alert('Check your email', `We sent a password reset link to ${email.trim()}. Open it on this phone.`);
    }

    return (
        <Screen edges={['top', 'bottom']}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
                <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled">
                    <AuthMasthead subtitle="Identify yourself, Agent." />

                    <Field label="Email" placeholder="you@example.com" value={email} onChangeText={setEmail}
                        autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
                    <Field label="Password" placeholder="••••••••" value={password} onChangeText={setPassword}
                        secureTextEntry autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={handleLogin} />

                    <Button title="Sign in" onPress={handleLogin} loading={loading} style={{ marginTop: space.sm }} />
                    <Button title="Forgot password?" variant="ghost" small onPress={handleForgotPassword} />

                    <Pressable onPress={onSignUpLink} style={styles.switch} accessibilityRole="link">
                        <Txt variant="small">New recruit? <Txt variant="small" color={colors.accent} style={{ fontFamily: fonts.bold }}>Create an account</Txt></Txt>
                    </Pressable>
                </ScrollView>
            </KeyboardAvoidingView>
        </Screen>
    );
}

// Shared top block for the sign-in and sign-up screens.
export function AuthMasthead({ subtitle }) {
    return (
        <View style={styles.masthead}>
            <Label>Department of Mischief · File 001</Label>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <Txt style={styles.logo}>sleuth.</Txt>
                <Stamp tone="danger" tilt={-8}>Classified</Stamp>
            </View>
            <Txt variant="body" color={colors.muted}>{subtitle}</Txt>
        </View>
    );
}

const styles = StyleSheet.create({
    inner: { flexGrow: 1, justifyContent: 'center', padding: space.xl, gap: space.lg },
    masthead: { gap: 10, marginBottom: space.lg },
    logo: { fontFamily: fonts.heavy, fontSize: 56, letterSpacing: -3, color: colors.text, lineHeight: 64 },
    switch: { alignItems: 'center', paddingVertical: space.md },
});
