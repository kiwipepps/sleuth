import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../supabase';

// Number of friend requests waiting for me, shared by the tab badge and the
// Friends screen. Any screen can call refreshFriendRequests() after a change.
let count = 0;
const listeners = new Set();

export async function refreshFriendRequests() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { count: c, error } = await supabase.from('friends')
        .select('id', { count: 'exact', head: true })
        .eq('friend_id', user.id).eq('status', 'pending');
    if (error) return;
    count = c || 0;
    listeners.forEach(fn => fn(count));
}

export function useFriendRequestCount() {
    const [value, setValue] = useState(count);
    useEffect(() => {
        listeners.add(setValue);
        refreshFriendRequests();
        const timer = setInterval(refreshFriendRequests, 60000);
        const sub = AppState.addEventListener('change', s => { if (s === 'active') refreshFriendRequests(); });
        return () => { listeners.delete(setValue); clearInterval(timer); sub.remove(); };
    }, []);
    return value;
}
