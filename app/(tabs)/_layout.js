import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts } from '../../theme';
import { tap } from '../../components/ui';
import { useFriendRequestCount, refreshFriendRequests } from '../../utils/friendRequests';

const ICONS = {
  index: ['list', 'list-outline'],
  friends: ['people', 'people-outline'],
  profile: ['person', 'person-outline'],
};

export default function TabLayout() {
  const requests = useFriendRequestCount();
  return (
    <Tabs
      screenListeners={{ tabPress: () => { tap(); refreshFriendRequests(); } }}
      screenOptions={({ route }) => ({
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.divider, borderTopWidth: 1 },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 11 },
        tabBarIcon: ({ focused, color }) => {
          const [on, off] = ICONS[route.name] || ['ellipse', 'ellipse-outline'];
          return <Ionicons name={focused ? on : off} size={24} color={color} />;
        },
      })}
    >
      <Tabs.Screen name="index" options={{ title: 'Operations' }} />
      <Tabs.Screen name="friends" options={{
        title: 'Friends',
        tabBarBadge: requests > 0 ? (requests > 9 ? '9+' : requests) : undefined,
        tabBarBadgeStyle: { backgroundColor: colors.dangerFill, color: '#fff', fontFamily: fonts.monoSemibold, fontSize: 11 },
        tabBarAccessibilityLabel: requests > 0 ? `Friends, ${requests} request${requests === 1 ? '' : 's'} waiting` : 'Friends',
      }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
