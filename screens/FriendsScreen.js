import React, { useState, useCallback } from 'react';
import { View, ScrollView, StyleSheet, KeyboardAvoidingView, Platform, RefreshControl } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Alert } from '../utils/alert';
import { refreshFriendRequests } from '../utils/friendRequests';
import { supabase } from '../supabase';
import { Screen, Header, Field, Label, Card, Txt, Button, Avatar, EmptyState, Loading } from '../components/ui';
import { colors, space } from '../theme';

const PROFILE = 'id, username, first_name, last_name, avatar_url';

// Your network: requests waiting for you, your friends, and search to add more.
export default function FriendsScreen() {
    const [me, setMe] = useState(null);
    const [friends, setFriends] = useState([]);
    const [requests, setRequests] = useState([]);
    const [sent, setSent] = useState([]);       // profile ids I've sent requests to
    const [query, setQuery] = useState('');
    const [results, setResults] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    useFocusEffect(useCallback(() => { load(); }, []));

    const load = async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        setMe(user);
        try {
            const [{ data: added }, { data: addedMe }, { data: incoming }, { data: outgoing }] = await Promise.all([
                supabase.from('friends').select(`id, profiles!friends_friend_id_fkey(${PROFILE})`).eq('user_id', user.id).eq('status', 'accepted'),
                supabase.from('friends').select(`id, profiles!friends_user_id_fkey(${PROFILE})`).eq('friend_id', user.id).eq('status', 'accepted'),
                supabase.from('friends').select(`id, profiles!friends_user_id_fkey(${PROFILE})`).eq('friend_id', user.id).eq('status', 'pending'),
                supabase.from('friends').select('friend_id').eq('user_id', user.id).eq('status', 'pending'),
            ]);
            const all = [...(added || []), ...(addedMe || [])].map(f => ({ rowId: f.id, ...f.profiles }));
            setFriends([...new Map(all.map(f => [f.id, f])).values()]
                .sort((a, b) => (a.username || '').localeCompare(b.username || '')));
            setRequests((incoming || []).map(r => ({ rowId: r.id, ...r.profiles })));
            setSent((outgoing || []).map(r => r.friend_id));
            refreshFriendRequests();
        } catch (e) {
            console.error('Error fetching friends:', e);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const search = async (text) => {
        setQuery(text);
        const q = text.trim().toLowerCase();
        if (q.length < 2) return setResults([]);
        const { data } = await supabase.from('profiles').select(PROFILE)
            .ilike('username', `%${q}%`).neq('id', me.id).limit(10);
        setResults(data || []);
    };

    const add = async (id) => {
        setSent(prev => [...prev, id]);
        const { error } = await supabase.from('friends').insert([{ user_id: me.id, friend_id: id, status: 'pending' }]);
        // 23505 = already requested, which still means "pending"
        if (error && error.code !== '23505') {
            setSent(prev => prev.filter(x => x !== id));
            Alert.alert('Error', 'Could not send the request.');
        }
    };

    const accept = async (rowId) => {
        const { error } = await supabase.from('friends').update({ status: 'accepted' }).eq('id', rowId);
        if (error) return Alert.alert('Error', 'Could not accept the request.');
        load();
    };

    const decline = async (rowId) => {
        const { error } = await supabase.from('friends').delete().eq('id', rowId);
        if (error) return Alert.alert('Error', 'Could not decline the request.');
        setRequests(prev => prev.filter(r => r.rowId !== rowId));
        refreshFriendRequests();
    };

    const remove = (f) => {
        Alert.alert('Remove agent?', `Remove ${f.username} from your network?`, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Remove', style: 'destructive', onPress: async () => {
                const { error } = await supabase.from('friends').delete().eq('id', f.rowId);
                if (!error) setFriends(prev => prev.filter(x => x.rowId !== f.rowId));
            } },
        ]);
    };

    if (loading) return <Loading />;

    const searching = query.trim().length >= 2;

    return (
        <Screen>
            <Header kicker={`Network · ${friends.length} ${friends.length === 1 ? 'agent' : 'agents'}`} title="Friends" />
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView
                    contentContainerStyle={styles.list}
                    keyboardShouldPersistTaps="handled"
                    keyboardDismissMode="on-drag"
                    refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.accent} onRefresh={() => { setRefreshing(true); load(); }} />}
                >
                    <Field
                        placeholder="Find an agent by username"
                        value={query}
                        onChangeText={search}
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="search"
                        clearButtonMode="while-editing"
                    />

                    {searching ? (
                        <View style={styles.group}>
                            <Label>Search results</Label>
                            {results.length ? results.map(p => {
                                const isFriend = friends.some(f => f.id === p.id);
                                const isSent = sent.includes(p.id);
                                return (
                                    <PersonRow key={p.id} person={p}>
                                        {isFriend ? <Txt variant="caption">In network</Txt>
                                            : isSent ? <Txt variant="caption" color={colors.accent}>Pending</Txt>
                                            : <Button title="Add" small onPress={() => add(p.id)} />}
                                    </PersonRow>
                                );
                            }) : <Txt variant="small">No agents found with that name.</Txt>}
                        </View>
                    ) : (
                        <>
                            {requests.length > 0 && (
                                <View style={styles.group}>
                                    <Label>Requests · {requests.length}</Label>
                                    {requests.map(r => (
                                        <Card key={r.rowId} style={{ borderColor: colors.accent, gap: 12 }}>
                                            <PersonRow person={r} subtitle="wants to join your network" bare />
                                            <View style={styles.row}>
                                                <Button title="Decline" variant="secondary" small style={{ flex: 1 }} onPress={() => decline(r.rowId)} />
                                                <Button title="Accept" small style={{ flex: 1 }} onPress={() => accept(r.rowId)} />
                                            </View>
                                        </Card>
                                    ))}
                                </View>
                            )}

                            <View style={styles.group}>
                                <Label>Your network</Label>
                                {friends.length ? friends.map(f => (
                                    <PersonRow key={f.id} person={f} onLongPress={() => remove(f)} />
                                )) : (
                                    <EmptyState icon="people-outline" title="No agents yet"
                                        body="Search for a friend's username above. Friends can be invited straight into your operations." />
                                )}
                                {friends.length > 0 && <Txt variant="caption" style={{ textAlign: 'center' }}>Hold an agent to remove them.</Txt>}
                            </View>
                        </>
                    )}
                </ScrollView>
            </KeyboardAvoidingView>
        </Screen>
    );
}

function PersonRow({ person, subtitle, children, onLongPress, bare }) {
    const full = [person.first_name, person.last_name].filter(Boolean).join(' ');
    const body = (
        <>
            <Avatar uri={person.avatar_url} name={person.username} />
            <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="subheading" numberOfLines={1}>{person.username}</Txt>
                {(subtitle || full) ? <Txt variant="small" numberOfLines={1}>{subtitle || full}</Txt> : null}
            </View>
            {children}
        </>
    );
    if (bare) return <View style={styles.row}>{body}</View>;
    return <Card style={styles.person} onLongPress={onLongPress} longPressLabel="Remove from network" accessibilityLabel={person.username}>{body}</Card>;
}

const styles = StyleSheet.create({
    list: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: 60, gap: 24 },
    group: { gap: 10 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
});
