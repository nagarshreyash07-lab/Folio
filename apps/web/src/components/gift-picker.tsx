'use client';

import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';
import Avatar from './avatar';

export type Recipient = { userId: string; name: string };
type Link = { userId: string; name: string; accepted: boolean };
type Person = { userId: string; displayName: string };

/** Chooses who a gift is for. It takes no payment: the caller does that with the chosen person. */
export default function GiftPicker({ onPick, onClose }: { onPick: (person: Recipient) => void; onClose: () => void }) {
  const [connections, setConnections] = useState<Recipient[] | null>(null);
  const [found, setFound] = useState<Recipient[] | null>(null);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef('');

  useEffect(() => {
    dialog.current?.showModal();
    apiRequest<Link[]>('/me/connections')
      .then((links) => setConnections(links.filter((l) => l.accepted)))
      .catch((e: Error) => { setConnections([]); setError(e.message); });
  }, []);

  const find = (q: string) => {
    search.current = q;
    setFound(null);
    setError('');
    if (!q.trim()) return;
    apiRequest<Person[]>(`/me/connections/people?q=${encodeURIComponent(q)}`)
      .then((people) => { if (search.current === q) setFound(people.map((p) => ({ userId: p.userId, name: p.displayName }))); })
      .catch((e: Error) => { if (search.current === q) setError(e.message); });
  };

  const list = found ?? connections;
  return <dialog ref={dialog} className="confirm-dialog" aria-labelledby="gift-title" onClose={onClose}>
    <h2 id="gift-title">Gift this book</h2>
    <input aria-label="Find a FOLIO user" placeholder="Search any FOLIO user" onChange={(e) => find(e.target.value)} />
    {error && <p className="form-error" role="alert">{error}</p>}
    {list === null ? <p>Loading…</p> : list.length === 0 ? <p>{found ? 'No one found with that name.' : 'No connections yet. Search by name.'}</p>
      : <ul className="gift-list">{list.map((p) => <li key={p.userId}><button type="button" className="secondary" onClick={() => onPick(p)}><Avatar userId={p.userId} name={p.name} size={32} />{p.name}</button></li>)}</ul>}
    <div><button type="button" className="secondary" onClick={onClose}>Cancel</button></div>
  </dialog>;
}
