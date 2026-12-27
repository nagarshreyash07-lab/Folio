import { useState } from 'react';
import { Redirect, router } from 'expo-router';
import { useSession } from '../features/auth/session';
import { Action, Copy, Field, Heading, Loading, Notice, Screen } from '../ui/components';
export default function Login() {
  const session = useSession();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  if (session.loading) return <Loading />;
  if (session.user) return <Redirect href="/(main)/home" />;
  async function submit() { if (busy) return; setBusy(true); setError(''); try { await session.login(email, password); setPassword(''); } catch (e) { setError(e instanceof Error ? e.message : 'Sign in failed.'); } finally { setBusy(false); } }
  return <Screen><Heading>FOLIO</Heading><Copy>Sign in to your reading library.</Copy><Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" /><Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" />{error ? <Notice error>{error}</Notice> : null}<Action title={busy ? 'Signing in…' : 'Sign in'} disabled={busy || !email || !password} onPress={() => void submit()} /><Action secondary title="Create account" onPress={() => router.push('/register')} /><Action secondary title="Forgot password" onPress={() => router.push('/forgot')} /></Screen>;
}
