import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { authApi, websiteUrl } from '../api/client';
import { Action, Copy, Field, Heading, Notice, Screen } from '../ui/components';
import { Linking } from 'react-native';
import { theme } from '../ui/theme';
export default function Register() {
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [message, setMessage] = useState('');
  async function submit() { if (busy) return; setBusy(true); setError(''); try { const r = await authApi.register(name.trim(), email.trim(), password, terms); setMessage(r.message); setPassword(''); } catch (e) { setError(e instanceof Error ? e.message : 'Registration failed.'); } finally { setBusy(false); } }
  async function openTerms() { try { await Linking.openURL(websiteUrl('/terms')); } catch { setError('Could not open terms. Check website configuration.'); } }
  return <Screen><Heading>Create account</Heading><Copy>Verify your email before signing in.</Copy>{message ? <><Notice>{message}</Notice><Action title="Back to sign in" onPress={() => router.replace('/login')} /></> : <><Field label="Display name" value={name} onChangeText={setName} maxLength={80} /><Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" /><Field label="Password (12 characters minimum)" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" /><Pressable accessibilityRole="checkbox" accessibilityState={{ checked: terms }} onPress={() => setTerms(!terms)} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={{ color: theme.colors.ink }}>{terms ? '☑' : '☐'} I accept the terms</Text></Pressable><Action secondary title="Read terms on website" onPress={() => void openTerms()} />{error ? <Notice error>{error}</Notice> : null}<Action title={busy ? 'Creating…' : 'Create account'} disabled={busy || !terms || name.trim().length < 2 || !email || password.length < 12} onPress={() => void submit()} /><Action secondary title="Back" onPress={() => router.back()} /></>}</Screen>;
}
