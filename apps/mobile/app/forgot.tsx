import { useState } from 'react';
import { router } from 'expo-router';
import { authApi } from '../api/client';
import { Action, Copy, Field, Heading, Notice, Screen } from '../ui/components';
export default function Forgot() {
  const [email, setEmail] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [message, setMessage] = useState('');
  async function submit() { if (busy) return; setBusy(true); setError(''); try { setMessage((await authApi.forgot(email.trim())).message); } catch (e) { setError(e instanceof Error ? e.message : 'Request failed.'); } finally { setBusy(false); } }
  return <Screen><Heading>Reset password</Heading><Copy>Reset links open on the FOLIO website.</Copy><Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />{error ? <Notice error>{error}</Notice> : null}{message ? <Notice>{message}</Notice> : null}<Action title={busy ? 'Sending…' : 'Send reset link'} disabled={busy || !email} onPress={() => void submit()} /><Action secondary title="Back" onPress={() => router.back()} /></Screen>;
}
