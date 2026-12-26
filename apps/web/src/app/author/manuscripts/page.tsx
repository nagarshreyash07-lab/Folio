'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

type ManuscriptFile = {
  id: string;
  originalName: string;
  detectedMime: string;
  sizeBytes: string;
  status: string;
  createdAt: string;
};
type Manuscript = {
  id: string;
  title: string;
  status: string;
  language: string;
  updatedAt: string;
  versions: { versionNumber: number; originalFile: ManuscriptFile }[];
};
type UploadResult = {
  publication: { id: string; title: string; status: string; file: ManuscriptFile };
  scanMessage: string | null;
  nextStep: string;
};

function formatBytes(value: string) {
  const bytes = Number(value);
  if (!Number.isFinite(bytes)) return 'Unknown size';
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function AuthorManuscriptsPage() {
  const [items, setItems] = useState<Manuscript[]>([]);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [language, setLanguage] = useState('en');
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const loadManuscripts = useCallback(async () => {
    try {
      setItems(await apiRequest<Manuscript[]>('/manuscripts/me'));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load manuscripts.');
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => { void loadManuscripts(); }, [loadManuscripts]);

  async function rescan(id: string) {
    setError(''); setMessage(''); setBusy(true);
    try {
      const result = await apiRequest<{ message: string }>(`/manuscripts/${id}/rescan`, { method: 'POST' });
      await loadManuscripts();
      setMessage(result.message);
    } catch (err) { setError(err instanceof Error ? err.message : 'Scan failed.'); }
    finally { setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!file) { setError('Choose a PDF or EPUB manuscript.'); return; }
    const extension = file.name.toLowerCase().split('.').pop();
    if (!['pdf', 'epub'].includes(extension ?? '')) { setError('Only PDF and EPUB files are supported.'); return; }
    if (file.size > 50 * 1024 * 1024) { setError('The file must be 50 MB or smaller.'); return; }
    if (title.trim().length < 2) { setError('Enter a title with at least two characters.'); return; }

    const form = new FormData();
    form.set('title', title.trim());
    if (subtitle.trim()) form.set('subtitle', subtitle.trim());
    if (description.trim()) form.set('description', description.trim());
    form.set('language', language.trim() || 'en');
    form.set('file', file);

    setBusy(true);
    try {
      const result = await apiRequest<UploadResult>('/manuscripts', { method: 'POST', body: form });
      setMessage([result.scanMessage, result.nextStep].filter(Boolean).join(' '));
      setTitle(''); setSubtitle(''); setDescription(''); setFile(null);
      const input = document.getElementById('manuscript-file') as HTMLInputElement | null;
      if (input) input.value = '';
      await loadManuscripts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Manuscript upload failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="dashboard-shell">
      <section className="dashboard-intro">
        <div className="eyebrow">Private manuscript intake</div>
        <h1 className="auth-title">Bring your work into FOLIO.</h1>
        <p className="auth-copy">Upload a PDF or EPUB to create a private draft. FOLIO validates file signatures, records a checksum and keeps the original in private quarantine storage. Uploading does not establish copyright ownership or publish your work.</p>
      </section>

      <section className="dashboard-grid">
        <form className="dashboard-panel" onSubmit={submit}>
          <h2>New manuscript</h2>
          <label>Book title<input value={title} onChange={(event) => setTitle(event.target.value)} minLength={2} maxLength={200} required /></label>
          <label>Subtitle <small>Optional</small><input value={subtitle} onChange={(event) => setSubtitle(event.target.value)} maxLength={200} /></label>
          <label>Description <small>Optional</small><textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={5000} rows={4} /></label>
          <label>Language code<input value={language} onChange={(event) => setLanguage(event.target.value)} pattern="[a-z]{2,3}(-[A-Z]{2})?" maxLength={6} required /></label>
          <label>Manuscript file<input id="manuscript-file" type="file" accept=".pdf,.epub,application/pdf,application/epub+zip" onChange={(event) => setFile(event.target.files?.[0] ?? null)} required /><small>PDF or EPUB · maximum 50 MB. Original files are not made public or downloadable.</small></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          {message && <p className="form-success" role="status">{message}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Uploading securely…' : 'Upload private manuscript'}</button>
        </form>

        <section className="dashboard-panel">
          <h2>Before you upload</h2>
          <p className="form-note">Only upload material you are authorised to submit. FOLIO will separately request rights-holder declarations and evidence before any publication can enter review.</p>
          <p className="form-note">Files are stored in a private S3-compatible bucket using opaque object keys. The API never returns storage paths or public object URLs.</p>
          <p className="form-note">If malware scanning is unavailable, the file remains in an unapproved quarantine state. It cannot be submitted for publication.</p>
          <p className="form-note">Browser-side checks are only for convenience. The server validates content signatures and archive structure independently.</p>
        </section>
      </section>

      <section className="dashboard-panel" style={{ marginTop: 18 }}>
        <h2>Your manuscripts</h2>
        {!loaded ? <p className="form-note">Loading your private manuscripts…</p> : items.length === 0 ? <p className="form-note">No manuscripts have been uploaded yet.</p> : <div className="publication-list">{items.map((item) => {
          const current = item.versions[0]?.originalFile;
          return <div className="publication-row" key={item.id}><div><strong>{item.title}</strong><small>{current?.originalName ?? 'File unavailable'} · {current ? formatBytes(current.sizeBytes) : ''} · {item.language.toUpperCase()}</small><small>File scan: {current?.status ?? 'UNKNOWN'} · Draft status: {item.status.replaceAll('_', ' ')}</small></div><div className="publication-row-actions"><span className="status-pill">{current?.status ?? 'UNKNOWN'}</span><Link className="secondary" href={`/author/publications/${item.id}`}>Edit details</Link>{['UPLOADED', 'FAILED'].includes(current?.status ?? '') && <button className="secondary" type="button" disabled={busy} onClick={() => void rescan(item.id)}>Scan again</button>}{current?.status === 'CLEAN' && ['DRAFT', 'REJECTED'].includes(item.status) && <Link className="primary" href="/author/licences">Apply for rights</Link>}</div></div>;
        })}</div>}
      </section>
    </main>
  );
}
