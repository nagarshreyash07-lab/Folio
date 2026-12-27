'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

type QueueItem = {
  id: string; status: string; versionNumber: number; licenceType: string; rightsHolderName: string;
  submittedAt: string | null; reviewerId: string | null;
  publication: { id: string; title: string; creator: { email: string } };
  documents: { id: string; documentType: string; originalName: string; detectedMime: string; sizeBytes: string; status: string; uploadedAt: string }[];
};
type Detail = QueueItem & {
  publication: QueueItem['publication'] & { description: string | null; priceMinor: string | null; currency: string | null; creator: { email: string; profile: { displayName: string | null } | null } };
  rightsHolder: { id: string; email: string; profile: { displayName: string | null } | null };
  rights: { rightType: string; allowed: boolean; conditions: unknown }[];
  reviews: { decision: string; publicReason: string; internalNotes: string | null; createdAt: string; reviewer: { email: string; profile: { displayName: string | null } | null } }[];
  territoryMode: string; territories: string[]; validFrom: string | null; expiresAt: string | null;
  ownershipBasis: string; sourceReference: string | null;
};

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');

export default function LicenceReviewPage() {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [decision, setDecision] = useState('APPROVE');
  const [publicReason, setPublicReason] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [claimed, setClaimed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [ready, setReady] = useState<{ id: string; title: string; creator: { email: string } }[] | null>(null);
  // Non-admin reviewers get 403 here, which simply hides the publishing list.
  const loadReady = useCallback(() => apiRequest<{ id: string; title: string; creator: { email: string } }[]>('/admin/publications/ready').then(setReady).catch(() => setReady(null)), []);
  useEffect(() => { void loadReady(); }, [loadReady]);

  async function publish(id: string) {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await apiRequest<{ message: string }>(`/admin/publications/${id}/publish`, { method: 'POST' });
      setMessage(result.message); await loadReady();
    } catch (err) { setError(err instanceof Error ? err.message : 'Publication could not be published.'); }
    finally { setBusy(false); }
  }

  async function downloadManuscript(title: string) {
    setError('');
    try {
      const response = await fetch(`${API_BASE}/licences/review/${selectedId}/manuscript`, { credentials: 'include' });
      if (!response.ok) throw new Error(`Manuscript request failed (${response.status}).`);
      const blob = await response.blob(); const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${title}.${blob.type === 'application/pdf' ? 'pdf' : 'epub'}`; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) { setError(err instanceof Error ? err.message : 'Manuscript download failed.'); }
  }

  const loadQueue = useCallback(async () => {
    try { setQueue(await apiRequest<QueueItem[]>('/licences/review/queue')); setError(''); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to load review queue.'); }
  }, []);

  useEffect(() => { void loadQueue(); }, [loadQueue]);

  async function openDetail(id: string) {
    setError(''); setMessage(''); setSelectedId(id); setDetail(null); setClaimed(false);
    try { setDetail(await apiRequest<Detail>(`/licences/review/${id}`)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to load application.'); }
  }

  async function claim() {
    if (!selectedId) return;
    setBusy(true); setError('');
    try {
      await apiRequest(`/licences/review/${selectedId}/claim`, { method: 'POST' });
      setClaimed(true); setMessage('Application is assigned to your reviewer account.');
      const refreshed = await apiRequest<Detail>(`/licences/review/${selectedId}`); setDetail(refreshed); await loadQueue();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to claim application.'); }
    finally { setBusy(false); }
  }

  async function submitDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedId) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await apiRequest<{ status: string; publicationStatus: string }>(`/licences/review/${selectedId}/decision`, {
        method: 'POST', body: JSON.stringify({ decision, publicReason, internalNotes }),
      });
      setMessage(`Decision recorded: ${result.status.replaceAll('_', ' ')}. Publication status: ${result.publicationStatus.replaceAll('_', ' ')}.`);
      setDetail(null); setSelectedId(''); setClaimed(false); await loadQueue(); await loadReady();
    } catch (err) { setError(err instanceof Error ? err.message : 'Decision could not be recorded.'); }
    finally { setBusy(false); }
  }

  async function downloadEvidence(documentId: string, filename: string) {
    setError('');
    try {
      const response = await fetch(`${API_BASE}/licences/${selectedId}/evidence/${documentId}/content`, { credentials: 'include' });
      if (!response.ok) throw new Error(`Evidence request failed (${response.status}).`);
      const blob = await response.blob(); const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) { setError(err instanceof Error ? err.message : 'Evidence download failed.'); }
  }

  return (
    <main className="dashboard-shell">
      <section className="dashboard-intro"><div className="eyebrow">Restricted reviewer workspace</div><h1 className="auth-title">Rights review queue.</h1><p className="auth-copy">Review the declared rights, exact manuscript version and supporting evidence. An approval is a platform review decision, not a legal guarantee of ownership.</p></section>
      {error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}
      {ready && <section className="dashboard-panel"><h2>Approved, ready to publish</h2>{ready.length === 0 ? <p className="form-note">Nothing is waiting to be published.</p> : <div className="publication-list">{ready.map((book) => <div className="publication-row" key={book.id}><div><strong>{book.title}</strong><small>{book.creator.email}</small></div><button className="primary" type="button" disabled={busy} onClick={() => void publish(book.id)}>Publish</button></div>)}</div>}</section>}
      <section className="dashboard-grid review-layout">
        <div className="dashboard-panel"><div className="session-heading"><h2>Applications awaiting review</h2><button className="secondary" type="button" onClick={() => void loadQueue()}>Refresh</button></div>
          {queue.length === 0 ? <p className="form-note">No applications are currently available in your review queue.</p> : <div className="publication-list">{queue.map((item) => <button className={`review-item ${selectedId === item.id ? 'selected' : ''}`} key={item.id} type="button" onClick={() => void openDetail(item.id)}><span><strong>{item.publication.title}</strong><small>{item.rightsHolderName} · {item.licenceType}</small><small>{item.status.replaceAll('_', ' ')} · {item.submittedAt ? new Date(item.submittedAt).toLocaleString() : 'Not submitted'}</small></span><span className="status-pill">{item.documents.filter((doc) => doc.status === 'CLEAN').length} clean evidence</span></button>)}</div>}
        </div>
        <div className="dashboard-panel">
          {!detail ? <><h2>Application details</h2><p className="form-note">Choose an application to inspect its declaration and evidence.</p></> : <>
            <div className="eyebrow">{detail.status.replaceAll('_', ' ')}</div><h2>{detail.publication.title}</h2>
            <p className="form-note">Author: {detail.publication.creator.profile?.displayName || detail.publication.creator.email}</p>
            <p className="form-note">Rights holder: {detail.rightsHolder.profile?.displayName || detail.rightsHolder.email}</p>
            <p className="form-note">Licence basis: {detail.licenceType} · Ownership basis: {detail.ownershipBasis}</p>
            <p className="form-note">Territory: {detail.territoryMode === 'WORLDWIDE' ? 'Worldwide' : detail.territories.join(', ')}</p>
            <p className="form-note">Valid from: {detail.validFrom ? new Date(detail.validFrom).toLocaleDateString() : 'Not specified'} · Expires: {detail.expiresAt ? new Date(detail.expiresAt).toLocaleDateString() : 'No fixed expiry'}</p>
            {detail.sourceReference && <p className="form-note">Reference: {detail.sourceReference}</p>}
            <h3>Declared rights</h3><div className="rights-review-list">{detail.rights.map((right) => <div key={right.rightType}><span>{right.rightType.replaceAll('_', ' ')}</span><strong>{right.allowed ? 'Granted' : 'Not granted'}</strong></div>)}</div>
            {claimed && <button className="secondary" type="button" onClick={() => void downloadManuscript(detail.publication.title)}>Download manuscript</button>}
            <h3>Supporting evidence</h3><div className="publication-list">{detail.documents.map((doc) => <div className="publication-row" key={doc.id}><div><strong>{doc.originalName}</strong><small>{doc.documentType.replaceAll('_', ' ')} · {doc.status} · {(Number(doc.sizeBytes) / 1024 / 1024).toFixed(2)} MB</small></div>{doc.status === 'CLEAN' && <button className="secondary" type="button" onClick={() => void downloadEvidence(doc.id, doc.originalName)}>Inspect file</button>}</div>)}</div>
            {(detail.status === 'PENDING' || detail.status === 'UNDER_REVIEW') && !claimed && <button className="primary" type="button" disabled={busy} onClick={() => void claim()}>{detail.status === 'PENDING' ? 'Claim this review' : 'Continue my review'}</button>}
            {claimed && <p className="form-note">This application is assigned to your reviewer account.</p>}
            {detail.status === 'UNDER_REVIEW' && claimed && <form className="review-decision-form" onSubmit={submitDecision}><h3>Decision</h3><label>Outcome<select value={decision} onChange={(event) => setDecision(event.target.value)}><option value="APPROVE">Approve rights declaration</option><option value="REQUEST_CHANGES">Request changes</option><option value="REJECT">Reject application</option></select></label><label>Reason visible to author<textarea value={publicReason} onChange={(event) => setPublicReason(event.target.value)} minLength={8} maxLength={2000} required rows={3} /></label><label>Internal reviewer notes<textarea value={internalNotes} onChange={(event) => setInternalNotes(event.target.value)} maxLength={5000} rows={3} /></label><button className="primary" disabled={busy}>{busy ? 'Recording decision…' : 'Submit review decision'}</button></form>}
          </>}
        </div>
      </section>
    </main>
  );
}
