'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiRequest } from '@/lib/api';
import { useSession } from '@/components/session';

export default function RegisterPage() {
  const { user } = useSession();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setMessage(''); setBusy(true);
    try {
      const result = await apiRequest<{ message: string }>('/auth/register', { method: 'POST', body: JSON.stringify({ displayName, email, password, acceptTerms }) });
      setMessage(`${result.message} Open the verification link in your email, then sign in. You are not signed in yet.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to create your account.'); }
    finally { setBusy(false); }
  }

  return <main className="auth-shell"><Link className="brand" href="/">FOLIO</Link><section className="auth-card"><div className="eyebrow">Start with a reader account</div><h1 className="auth-title">Make room for ideas.</h1><p className="auth-copy">Your account begins with a personal reading library. You can enable an author workspace later.</p><form onSubmit={submit} className="auth-form"><label>Display name<input autoComplete="name" required minLength={2} maxLength={80} value={displayName} onChange={(e) => setDisplayName(e.target.value)} /></label><label>Email address<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} /></label><label>Password<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} /><small>Use at least 12 characters.</small></label>{user && <p className="form-note">You are already signed in as {user.email}. <Link href="/">Go to the homepage</Link></p>}{error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}<label><input type="checkbox" required checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} /> I accept the <Link href="/terms" target="_blank">terms, including Folio Coins</Link></label><button className="primary" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button></form><div className="auth-links"><span>Already registered? <Link href="/login">Sign in</Link></span></div></section></main>;
}
