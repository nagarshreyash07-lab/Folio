'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest } from '@/lib/api';
import { useSession } from '@/components/session';

export default function LoginPage() {
  const router = useRouter();
  const { user, refresh } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      await apiRequest('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      if (await refresh() === null) throw new Error('Your password was accepted, but the browser did not keep the sign-in cookie. Open the site at the same address as WEB_URL (for example localhost, not 127.0.0.1).');
      const next = new URLSearchParams(window.location.search).get('next');
      // Only same-site paths, so a crafted link cannot send people elsewhere after sign-in.
      router.replace(next && /^\/(?![\/\\])/.test(next) ? next : '/account');
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to sign in.'); }
    finally { setBusy(false); }
  }

  return <main className="auth-shell"><Link className="brand" href="/">FOLIO</Link><section className="auth-card"><div className="eyebrow">Welcome back</div><h1 className="auth-title">Sign in to your library.</h1><p className="auth-copy">Use your verified FOLIO account to continue.</p><form onSubmit={submit} className="auth-form"><label>Email address<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>{user && !busy && <p className="form-note">You are already signed in as {user.email}. <Link href="/">Go to the homepage</Link></p>}{error && <p className="form-error" role="alert">{error}</p>}<button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></form><div className="auth-links"><Link href="/forgot-password">Forgot password?</Link><span>New to FOLIO? <Link href="/register">Create an account</Link></span></div></section></main>;
}
