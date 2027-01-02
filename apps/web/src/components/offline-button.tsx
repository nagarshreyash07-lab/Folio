'use client';

import Link from 'next/link';
import { useState } from 'react';
import { download } from '@/lib/offline';
import { useSession } from './session';

export default function OfflineButton({ publicationId }: { publicationId: string }) {
  const { user } = useSession();
  const [state, setState] = useState('');
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  async function save() {
    setBusy(true); setState('Preparing…');
    try { await download(user!.id, publicationId, (done, total) => setState(`Saved ${done} of ${total}`)); setState('Saved for offline reading.'); }
    catch (error) { setState((error as Error).message); }
    finally { setBusy(false); }
  }
  return <span><button type="button" className="secondary" disabled={busy} onClick={() => void save()}>Save offline</button>
    {state && <small className="form-note" role="status"> {state} {state.startsWith('Saved for') && <Link href="/offline">Open downloads</Link>}</small>}</span>;
}
