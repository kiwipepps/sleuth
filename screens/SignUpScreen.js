import React, { useState, useEffect } from 'react';
import { StyleSheet, View, KeyboardAvoidingView, Platform, ScrollView, Pressable, ActivityIndicator } from 'react-native';
import { Alert } from '../utils/alert';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../supabase';
import { Screen, Txt, Field, Button } from '../components/ui';
import { AuthMasthead } from './LoginScreen';
import { colors, fonts, space } from '../theme';

export default function SignUpScreen({ onLoginLink }) {
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    
    const [loading, setLoading] = useState(false);
    const [isUsernameAvailable, setIsUsernameAvailable] = useState(null); 
    const [checkingUsername, setCheckingUsername] = useState(false);

    // --- USERNAME AVAILABILITY CHECK ---
    useEffect(() => {
        const timer = setTimeout(() => {
            if (username.length >= 3) {
                checkUsername(username);
            } else {
                setIsUsernameAvailable(null);
            }
        }, 500); 

        return () => clearTimeout(timer);
    }, [username]);

    const checkUsername = async (name) => {
        setCheckingUsername(true);
        const { data: available, error } = await supabase.rpc('username_available', { p_username: name });
        if (!error) setIsUsernameAvailable(available === true);
        setCheckingUsername(false);
    };

    async function handleSignUp() {
        if (!firstName || !lastName || !username || !email || !password || !confirmPassword) {
            return Alert.alert("Error", "Fill in every field to create your account.");
        }

        const handle = username.toLowerCase().trim();
        if (handle.length < 3 || handle.length > 15 || !/^[a-z0-9_]+$/.test(handle)) {
            return Alert.alert("Error", "Codenames are 3–15 characters: letters, numbers and underscores only.");
        }

        if (isUsernameAvailable === false) {
            return Alert.alert("Error", "That codename is already taken.");
        }

        if (password !== confirmPassword) {
            return Alert.alert("Error", "Passwords do not match.");
        }

        if (password.length < 6) {
            return Alert.alert("Error", "Passwords need at least 6 characters.");
        }

        setLoading(true);
        try {
            const { data, error } = await supabase.auth.signUp({
                email,
                password,
                options: {
                    data: { 
                        username: username.toLowerCase().trim(),
                        first_name: firstName.trim(),
                        last_name: lastName.trim(),
                    }
                }
            });

            if (error) {
                // A duplicate username fails inside the signup trigger, which Supabase
                // reports as a generic "Database error saving new user".
                if (error.code === '23505' || /database error saving new user/i.test(error.message || '')) {
                    setIsUsernameAvailable(false);
                    throw new Error("That codename was just taken. Please choose another.");
                }
                throw error;
            }

            Alert.alert("Welcome, Agent", "Your account is ready.");
            onLoginLink(); 
        } catch (error) {
            Alert.alert("Sign Up Error", error.message);
        } finally {
            setLoading(false);
        }
    }

    const handleState = checkingUsername ? 'checking' : isUsernameAvailable === true ? 'ok' : isUsernameAvailable === false ? 'taken' : null;
    const confirmState = confirmPassword.length ? (password === confirmPassword ? 'ok' : 'bad') : null;

    return (
        <Screen edges={['top', 'bottom']}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
                <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                    <AuthMasthead subtitle="Open your agent file." />

                    <View style={styles.nameRow}>
                        <Field label="First name" style={{ flex: 1 }} value={firstName} onChangeText={setFirstName} textContentType="givenName" autoComplete="given-name" />
                        <Field label="Last name" style={{ flex: 1 }} value={lastName} onChangeText={setLastName} textContentType="familyName" autoComplete="family-name" />
                    </View>

                    <View>
                        <Field label="Codename (username)" placeholder="3–15 letters, numbers or _" value={username} onChangeText={setUsername}
                            autoCapitalize="none" autoCorrect={false} maxLength={15}
                            inputStyle={handleState === 'ok' ? { borderColor: colors.success } : handleState === 'taken' ? { borderColor: colors.danger } : null} />
                        <View style={styles.status}>
                            {handleState === 'checking' && <ActivityIndicator size="small" color={colors.muted} />}
                            {handleState === 'ok' && <Ionicons name="checkmark-circle" size={22} color={colors.success} />}
                            {handleState === 'taken' && <Ionicons name="close-circle" size={22} color={colors.danger} />}
                        </View>
                        {handleState === 'taken' && <Txt variant="caption" color={colors.danger} style={{ marginTop: 6 }}>That codename is taken.</Txt>}
                    </View>

                    <Field label="Email" placeholder="you@example.com" value={email} onChangeText={setEmail}
                        autoCapitalize="none" keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
                    <Field label="Password" placeholder="At least 6 characters" value={password} onChangeText={setPassword}
                        secureTextEntry textContentType="newPassword" autoComplete="new-password" />
                    <View>
                        <Field label="Confirm password" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry
                            textContentType="newPassword"
                            inputStyle={confirmState === 'ok' ? { borderColor: colors.success } : confirmState === 'bad' ? { borderColor: colors.danger } : null} />
                        <View style={styles.status}>
                            {confirmState === 'ok' && <Ionicons name="shield-checkmark" size={22} color={colors.success} />}
                            {confirmState === 'bad' && <Ionicons name="alert-circle" size={22} color={colors.danger} />}
                        </View>
                    </View>

                    <Button title="Create account" onPress={handleSignUp} loading={loading} style={{ marginTop: space.sm }} />

                    <Pressable onPress={onLoginLink} style={styles.switch} accessibilityRole="link">
                        <Txt variant="small">Already an agent? <Txt variant="small" color={colors.accent} style={{ fontFamily: fonts.bold }}>Sign in</Txt></Txt>
                    </Pressable>
                </ScrollView>
            </KeyboardAvoidingView>
        </Screen>
    );
}

const styles = StyleSheet.create({
    inner: { flexGrow: 1, justifyContent: 'center', padding: space.xl, paddingTop: space.xxl, gap: space.lg },
    nameRow: { flexDirection: 'row', gap: 10 },
    status: { position: 'absolute', right: 14, top: 39 },
    switch: { alignItems: 'center', paddingVertical: space.md },
});
