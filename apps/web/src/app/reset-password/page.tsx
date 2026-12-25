'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiRequest } from '@/lib/api';

export default function ResetPasswordPage() {
  const [token, setToken] = useState(''); const [password, setPassword] = useState(''); const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { setToken(new URLSearchParams(window.location.search).get('token') ?? ''); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage(''); setError(''); setBusy(true);
    try { const result = await apiRequest<{message:string}>('/auth/password/reset', {method:'POST', body:JSON.stringify({token,password})}); setMessage(result.message); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to reset your password.'); }
    finally { setBusy(false); }
  }
  return <main className="auth-shell"><Link className="brand" href="/">FOLIO</Link><section className="auth-card"><div className="eyebrow">Account recovery</div><h1 className="auth-title">Choose a new password.</h1><p className="auth-copy">Your reset link is single-use and expires after 30 minutes. All existing sessions will be signed out.</p><form onSubmit={submit} className="auth-form"><label>New password<input type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={(e)=>setPassword(e.target.value)} /><small>Use at least 12 characters.</small></label>{error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}<button className="primary" disabled={busy || !token}>{busy ? 'Updating…' : 'Update password'}</button>{!token && <p className="form-note">The reset token is missing. Open the link from your email again.</p>}</form><div className="auth-links"><Link href="/login">Return to sign in</Link></div></section></main>;
}
