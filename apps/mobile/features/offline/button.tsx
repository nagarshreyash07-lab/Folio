import { useState } from 'react';
import { Action, Copy } from '../../ui/components';
import { useSession } from '../auth/session';
import { download } from './store';

export function OfflineButton({ publicationId }: { publicationId: string }) {
  const { user } = useSession(); const [state, setState] = useState(''); const [busy, setBusy] = useState(false);
  if (!user) return null;
  async function save() {
    setBusy(true); setState('Preparing…');
    try { await download(user!.id, publicationId, (done, total) => setState(`Saved ${done} of ${total}`)); setState('Saved. Find it under More → Downloads.'); }
    catch (e) { setState(e instanceof Error ? e.message : 'Could not save this book.'); }
    finally { setBusy(false); }
  }
  return <><Action secondary title="Save offline" disabled={busy} onPress={() => void save()} />{state ? <Copy>{state}</Copy> : null}</>;
}
