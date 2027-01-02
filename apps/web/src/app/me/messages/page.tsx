'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useDialog } from '@/components/dialog';

type Link = { id: string; name: string; bio: string; accepted: boolean; incoming: boolean; unread: number };
type Message = { id: string; body: string; mine: boolean };
type Person = { userId: string; displayName: string; biography: string | null };
const base = '/me/connections';

export default function MessagesPage() {
  const [links, setLinks] = useState<Link[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [open, setOpen] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState<{ userId: string; name: string }[]>([]);
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    try {
      setLinks(await apiRequest<Link[]>(base));
      setMessages(open ? await apiRequest<Message[]>(`${base}/${open}/messages`) : []);
      setBlocked(await apiRequest<{ userId: string; name: string }[]>(`${base}/blocked`));
      setReady(true);
    } catch (e) { setError((e as Error).message); }
  }, [open]);
  useEffect(() => { void load(); const t = setInterval(() => { if (!document.hidden) void load(); }, 5000); return () => clearInterval(t); }, [load]);

  const [ask, dialog] = useDialog();
  const act = (path: string, method: string, body?: object) => apiRequest(path, { method, body: body && JSON.stringify(body) }).then(() => { setError(''); return load(); }).catch((e: Error) => setError(e.message));

  return <main className="dashboard-shell">
    <section className="dashboard-intro"><h1 className="auth-title">Connections and messages.</h1></section>
    {error && <p className="form-error" role="alert">{error}</p>}
    <section className="dashboard-panel">
      <input aria-label="Find people" placeholder="Find people by name" onChange={(e) => { apiRequest<Person[]>(`${base}/people?q=${encodeURIComponent(e.target.value)}`).then(setPeople).catch(() => setPeople([])); }} />
      {people.map((p) => <p key={p.userId}><strong>{p.displayName}</strong> {p.biography} <button onClick={() => void act(base, 'POST', { userId: p.userId })}>Connect</button></p>)}
    </section>
    <section className="dashboard-panel">
      {!ready ? <p>Loading…</p> : links.length === 0 && <p>No connections yet. Search for someone above.</p>}
      {links.map((l) => <p key={l.id}><strong>{l.name}</strong>{l.unread > 0 && l.id !== open && <span> ({l.unread} new)</span>} {l.bio}{' '}
        {l.accepted ? <button onClick={() => setOpen(l.id)}>Chat</button> : l.incoming ? <button onClick={() => void act(`${base}/${l.id}/accept`, 'POST')}>Accept</button> : <em>Request sent</em>}{' '}
        <button onClick={async () => { if (await ask({ title: `Remove ${l.name}?`, message: 'Your chat history will be deleted.', confirmLabel: 'Remove' }) !== null) { if (open === l.id) setOpen(''); void act(`${base}/${l.id}`, 'DELETE'); } }}>Remove</button>{' '}
        <button onClick={async () => { if (await ask({ title: `Block ${l.name}?`, message: 'Your chat history will be deleted and they cannot contact you again.', confirmLabel: 'Block' }) !== null) { if (open === l.id) setOpen(''); void act(`${base}/${l.id}/block`, 'POST'); } }}>Block</button></p>)}
    </section>
    {links.some((l) => l.id === open) && <section className="dashboard-panel">
      <h2>{links.find((l) => l.id === open)?.name}</h2>
      {messages.map((m) => <p key={m.id} style={{ textAlign: m.mine ? 'right' : 'left', overflowWrap: 'anywhere' }}>
        {m.body.split(/(https?:\/\/\S+)/).map((part, i) => (i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow">{part}</a> : part))}
      </p>)}
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) void act(`${base}/${open}/messages`, 'POST', { body: text.trim() }); setText(''); }}>
        <input aria-label="Message" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder="Text or links only" /> <button className="primary">Send</button>
      </form>
    </section>}
    {blocked.length > 0 && <section className="dashboard-panel"><h2>Blocked</h2>
      {blocked.map((b) => <p key={b.userId}>{b.name} <button onClick={() => void act(`${base}/blocked/${b.userId}`, 'DELETE')}>Unblock</button></p>)}
    </section>}
  {dialog}</main>;
}
