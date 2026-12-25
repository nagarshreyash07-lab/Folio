'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiRequest } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState(''); const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage(''); setError(''); setBusy(true);
    try { const result = await apiRequest<{message:string}>('/auth/password/forgot', {method:'POST', body:JSON.stringify({email})}); setMessage(result.message); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to request password reset.'); }
    finally { setBusy(false); }
  }
  return <main className="auth-shell"><Link className="brand" href="/">FOLIO</Link><section className="auth-card"><div className="eyebrow">Account recovery</div><h1 className="auth-title">Reset your password.</h1><p className="auth-copy">Enter the email address associated with your FOLIO account. When eligible, we’ll send a one-time reset link.</p><form onSubmit={submit} className="auth-form"><label>Email address<input type="email" required autoComplete="email" value={email} onChange={(e)=>setEmail(e.target.value)} /></label>{error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}<button className="primary" disabled={busy}>{busy ? 'Requesting…' : 'Send reset link'}</button></form><div className="auth-links"><Link href="/login">Return to sign in</Link></div></section></main>;
}
