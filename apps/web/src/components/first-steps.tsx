'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

/** Short guide for newcomers. Dismissal is remembered in this browser only. */
export default function FirstSteps({ id, steps }: { id: string; steps: [string, string][] }) {
  const [show, setShow] = useState(false);
  useEffect(() => { try { setShow(!localStorage.getItem(`folio-guide:${id}`)); } catch { setShow(true); } }, [id]);
  if (!show) return null;
  return <section className="dashboard-panel">
    <h2>Getting started</h2>
    <ol>{steps.map(([href, label]) => <li key={href}><Link href={href}>{label}</Link></li>)}</ol>
    <button className="secondary" type="button" onClick={() => { try { localStorage.setItem(`folio-guide:${id}`, '1'); } catch { /* hidden for this visit */ } setShow(false); }}>Hide this guide</button>
  </section>;
}
