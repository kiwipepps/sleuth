// Password reset emails link back into the app at /reset-password.
// In Expo Go this is exp://<your-pc>:8081/--/reset-password; in a built app, sleuth://reset-password.
// Both must be allowed in Supabase: Authentication > URL Configuration > Redirect URLs
// (add "sleuth://**" and "exp://**").
import * as Linking from 'expo-linking';
import { supabase } from '../supabase';

export function passwordResetRedirect() {
    return Linking.createURL('reset-password');
}

export async function sendPasswordReset(email) {
    return supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: passwordResetRedirect() });
}

// Supabase puts the recovery session in the link, after # (or ? for some clients).
export function parseRecoveryTokens(url) {
    if (!url) return null;
    const part = url.includes('#') ? url.split('#')[1] : (url.split('?')[1] || '');
    const params = Object.fromEntries(part.split('&').filter(Boolean).map(kv => {
        const [k, ...v] = kv.split('=');
        return [decodeURIComponent(k), decodeURIComponent(v.join('='))];
    }));
    if (params.error_description) return { error: params.error_description.replace(/\+/g, ' ') };
    if (params.access_token && params.refresh_token) {
        return { access_token: params.access_token, refresh_token: params.refresh_token };
    }
    return null;
}
