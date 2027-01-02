import type React from 'react';
import { Redirect, router, Tabs } from 'expo-router';
import { useWindowDimensions, View, Pressable, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../../features/auth/session';
import { Loading, Notice, Action, Screen } from '../../ui/components';
import { theme } from '../../ui/theme';
const names: Record<string, string> = { home: 'Home', catalogue: 'Catalogue', library: 'Library', messages: 'Messages', more: 'More' };
type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];
function Navigation({ state, emitter, navigateToTab }: TabBarProps) {
  const rail = useWindowDimensions().width >= 600; const insets = useSafeAreaInsets();
  return <View style={[s.nav, rail ? s.rail : { paddingBottom: Math.max(insets.bottom, 8) }]}>{state.routes.map((route, index) => {
    const selected = state.index === index; const label = names[route.name] ?? route.name;
    return <Pressable key={route.key} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={label} onPress={() => { const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true }); if (!selected && !event.defaultPrevented) navigateToTab(route.key); }} style={[s.item, rail && { flex: 0 }, selected && s.selected]}><Text style={[s.label, selected && { color: theme.colors.wine }]}>{label}</Text></Pressable>;
  })}</View>;
}
export default function MainLayout() {
  const session = useSession(); const rail = useWindowDimensions().width >= 600;
  if (session.loading) return <Loading />;
  if (session.error) return <Screen><Notice error>{session.error}</Notice><Action title="Retry" onPress={() => void session.retry()} /><Action secondary title="Open downloads" onPress={() => router.push('/offline')} /></Screen>;
  if (!session.user) return <Redirect href="/login" />;
  return <View style={{ flex: 1, backgroundColor: theme.colors.paper }}><Tabs tabBar={(props) => <Navigation {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: theme.colors.paper }, tabBarPosition: rail ? 'left' : 'bottom' }}><Tabs.Screen name="home" /><Tabs.Screen name="catalogue" /><Tabs.Screen name="library" /><Tabs.Screen name="messages" /><Tabs.Screen name="more" /></Tabs></View>;
}
const s = StyleSheet.create({ nav: { flexDirection: 'row', backgroundColor: theme.colors.surface, borderTopWidth: 1, borderColor: theme.colors.line, paddingTop: 4 }, rail: { flexDirection: 'column', width: 144, borderRightWidth: 1, borderTopWidth: 0, padding: 8, gap: 8 }, item: { flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 2 }, selected: { backgroundColor: '#EEDFE0', borderRadius: 4 }, label: { color: theme.colors.muted, fontWeight: '600', fontSize: 12 } });
