'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

type Signal = { kind: string; summary: string; subjects: string[] };

export default function AdminActivityPage() {
  const [rows, setRows] = useState<Signal[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { apiRequest<Signal[]>('/admin/trust/signals').then(setRows).catch((e: Error) => setError(e.message)); }, []);
  return <main className="dashboard-shell">
    <h1 className="auth-title">Suspicious activity</h1>
    <p className="auth-copy">Patterns from the last 30 days. Each is a reason to look, not proof of wrongdoing.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <section className="dashboard-panel">
      {rows && !rows.length && <p className="form-note">Nothing to review.</p>}
      {rows?.map((s, i) => <div className="publication-row" key={i}><div><strong>{s.kind}</strong><small>{s.summary}{s.subjects.length ? ` · ${s.subjects.join(', ')}` : ''}</small></div></div>)}
    </section>
  </main>;
}
