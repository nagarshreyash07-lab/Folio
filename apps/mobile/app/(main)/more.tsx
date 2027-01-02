import { router } from 'expo-router';
import { useState } from 'react';
import { useSession } from '../../features/auth/session';
import { Action, Copy, Heading, Notice, Screen } from '../../ui/components';
export default function More() {
  const session = useSession(); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function logout() { if (busy) return; setBusy(true); setError(''); try { await session.logout(); } catch (e) { setError(e instanceof Error ? e.message : 'Sign out failed. Reconnect and retry.'); } finally { setBusy(false); } }
  return <Screen><Heading>More</Heading><Copy>{session.user?.email}</Copy><Copy>FOLIO Android · 0.1.0</Copy><Action title="Settings and sessions" onPress={() => router.push('/settings')} /><Action title="Downloads" onPress={() => router.push('/offline')} /><Action title="Notifications" onPress={() => router.push('/notifications')} /><Action title="Wallet and orders" onPress={() => router.push({ pathname: '/commerce', params: { tab: 'wallet' } })} /><Action title="Resale market" onPress={() => router.push({ pathname: '/commerce', params: { tab: 'market' } })} />{error ? <Notice error>{error}</Notice> : null}<Action title={busy ? 'Signing out…' : 'Sign out'} disabled={busy} onPress={() => void logout()} /></Screen>;
}
