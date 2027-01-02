'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useDialog } from './dialog';

export default function ReportProblem({ orderId }: { orderId: string }) {
  const [state, setState] = useState('');
  const [ask, dialog] = useDialog();
  async function report() {
    const reason = await ask({ title: 'Report a problem with this order', input: { label: 'What went wrong?', minLength: 10, maxLength: 1000 }, confirmLabel: 'Send' });
    if (reason === null) return;
    try { await apiRequest('/me/disputes', { method: 'POST', body: JSON.stringify({ orderId, reason }) }); setState('Sent. We will reply in your notifications.'); }
    catch (e) { setState((e as Error).message); }
  }
  return <p><button type="button" className="text-button" onClick={() => void report()}>Report a problem</button>{state && <small className="form-note" role="status"> {state}</small>}{dialog}</p>;
}
