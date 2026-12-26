'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiRequest } from '@/lib/api';

export default function VerifyEmailPage() {
  const [token, setToken] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { setToken(new URLSearchParams(window.location.search).get('token') ?? ''); }, []);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setMessage(''); setBusy(true);
    try { const result = await apiRequest<{message:string}>('/auth/verify-email', {method:'POST', body:JSON.stringify({token})}); setMessage(result.message); }
    catch (err) { setError(err instanceof Error ? err.message : 'Verification failed.'); }
    finally { setBusy(false); }
  }

  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setMessage(''); setBusy(true);
    try { const result = await apiRequest<{message:string}>('/auth/verify-email/resend', {method:'POST', body:JSON.stringify({email})}); setMessage(result.message); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to request a new link.'); }
    finally { setBusy(false); }
  }

  return <main className="auth-shell"><Link className="brand" href="/">FOLIO</Link><section className="auth-card"><div className="eyebrow">Account verification</div><h1 className="auth-title">Confirm your email.</h1><p className="auth-copy">Verify your email address before signing in.</p>{token ? <form onSubmit={verify} className="auth-form"><button className="primary" disabled={busy}>{busy ? 'Verifying…' : 'Verify email address'}</button></form> : <p className="form-note">Open the verification link from your email, or request a new one below.</p>}<form onSubmit={resend} className="auth-form"><label>Email address<input type="email" required value={email} onChange={(e)=>setEmail(e.target.value)} /></label><button className="secondary" disabled={busy}>Resend verification email</button></form>{error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}{message.startsWith('Email verified') && <Link className="primary" href="/login">Sign in now</Link>}<div className="auth-links"><Link href="/login">Return to sign in</Link></div></section></main>;
}
