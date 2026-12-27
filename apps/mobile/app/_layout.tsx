import { useEffect } from 'react';
import { Stack, router, useSegments } from 'expo-router';
import { recoverPending } from '../features/commerce/payment';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { SessionProvider, useSession } from '../features/auth/session';
import { VersionGate } from '../features/auth/version';
import { theme } from '../ui/theme';
const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 }, mutations: { retry: false } } });
// Screens outside the tabs (reader, chat, settings) also need a signed-in reader.
function Gate() {
  const { user, loading, error } = useSession(); const first = useSegments()[0] as string | undefined;
  const open = !first || ['login', 'register', 'forgot'].includes(first);
  useEffect(() => { if (!loading && !error && !user && !open) router.replace('/login'); }, [loading, error, user, open]);
  useEffect(() => { if (user) void recoverPending().then(() => client.invalidateQueries()).catch(() => {}); }, [user?.id]);
  return null;
}
export default function RootLayout() {
  return <SafeAreaProvider><QueryClientProvider client={client}><SessionProvider><StatusBar style="dark" /><SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.paper }}><VersionGate><Gate /><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.paper } }} /></VersionGate></SafeAreaView></SessionProvider></QueryClientProvider></SafeAreaProvider>;
}
