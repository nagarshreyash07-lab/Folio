'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '@/lib/api';

type Manuscript = { id: string; title: string; status: string; versions: { versionNumber: number; originalFile: { status: string } }[] };
type LicenceRight = { rightType: string; allowed: boolean };
type DraftResult = { id: string; status: string };
type EvidenceResult = { evidence: { id: string; status: string }; scanMessage: string | null };
type LicenceApplication = { id: string; publicationId: string; versionNumber: number; decisionReason: string | null; status: string; licenceType: string; rightsHolderName: string; ownershipBasis: string; sourceReference: string | null; territoryMode: string; territories: string[]; validFrom: string | null; expiresAt: string | null; rights: LicenceRight[]; publication: { title: string; status: string } };
const RIGHT_TYPES = [
  ['ONLINE_READING', 'Grant protected online reading rights'], ['DOWNLOAD', 'Grant FOLIO source-download rights (not currently delivered)'],
  ['PRINTING', 'Grant printing rights (not currently delivered)'], ['OFFLINE_ACCESS', 'Grant protected offline-reading rights'],
  ['REDISTRIBUTION', 'Grant redistribution rights'], ['COMMERCIAL_DISTRIBUTION', 'Grant commercial distribution / sale rights'],
  ['RESALE', 'Grant resale rights (platform feature disabled)'], ['OWNERSHIP_TRANSFER', 'Grant ownership-transfer rights (platform feature disabled)'],
] as const;

export default function AuthorLicencesPage() {
  const [manuscripts, setManuscripts] = useState<Manuscript[]>([]);
  const [applications, setApplications] = useState<LicenceApplication[]>([]);
  const [publicationId, setPublicationId] = useState('');
  // Preselect the book when arriving from "Your books".
  useEffect(() => { setPublicationId(new URLSearchParams(window.location.search).get('book') ?? ''); }, []);
  const [licenceType, setLicenceType] = useState('ORIGINAL_WORK');
  const [rightsHolderName, setRightsHolderName] = useState('');
  const [ownershipBasis, setOwnershipBasis] = useState('AUTHOR_CREATED');
  const [sourceReference, setSourceReference] = useState('');
  const [territoryMode, setTerritoryMode] = useState('WORLDWIDE');
  const [territories, setTerritories] = useState('');
  const [validFrom, setValidFrom] = useState(new Date().toISOString().slice(0, 10));
  const [expiresAt, setExpiresAt] = useState('');
  const [rights, setRights] = useState<LicenceRight[]>(RIGHT_TYPES.map(([rightType]) => ({ rightType, allowed: false })));
  const [evidenceType, setEvidenceType] = useState('RIGHTS_DECLARATION');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [draftId, setDraftId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const cleanManuscripts = useMemo(() => manuscripts.filter((item) => item.versions[0]?.originalFile.status === 'CLEAN' && ['DRAFT', 'REJECTED'].includes(item.status)), [manuscripts]);
  const unscanned = manuscripts.filter((item) => ['UPLOADED', 'FAILED'].includes(item.versions[0]?.originalFile.status ?? ''));

  async function loadApplications() {
    try { setApplications(await apiRequest<LicenceApplication[]>('/licences/me')); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to load licence applications.'); }
  }

  useEffect(() => {
    void Promise.all([
      apiRequest<Manuscript[]>('/manuscripts/me').then((items) => {
        setManuscripts(items);
        const firstClean = items.find((item) => item.versions[0]?.originalFile.status === 'CLEAN' && ['DRAFT', 'REJECTED'].includes(item.status));
        if (firstClean) setPublicationId(firstClean.id);
      }),
      loadApplications(),
    ]).catch((err) => setError(err instanceof Error ? err.message : 'Unable to load your publishing data.'));
  }, []);

  function updateRight(rightType: string, allowed: boolean) {
    setRights((current) => current.map((right) => right.rightType === rightType ? { ...right, allowed } : right));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      if (!publicationId) throw new Error('Choose a clean manuscript first.');
      if (!evidenceFile) throw new Error('Choose at least one supporting evidence file.');
      const countryCodes = territoryMode === 'SPECIFIC_COUNTRIES' ? territories.split(',').map((value) => value.trim().toUpperCase()).filter(Boolean) : [];
      const declaration = {
        licenceType, rightsHolderName: rightsHolderName.trim(), ownershipBasis,
        sourceReference: sourceReference.trim() || undefined, territoryMode, territories: countryCodes,
        validFrom: validFrom ? new Date(`${validFrom}T00:00:00.000Z`).toISOString() : undefined,
        expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59.000Z`).toISOString() : undefined,
        rights,
      };
      let activeDraftId = draftId;
      if (!activeDraftId) {
        const draft = await apiRequest<DraftResult>(`/licences/publications/${publicationId}/applications`, { method: 'POST', body: JSON.stringify(declaration) });
        activeDraftId = draft.id; setDraftId(draft.id);
      } else {
        await apiRequest(`/licences/${activeDraftId}/draft`, { method: 'PATCH', body: JSON.stringify(declaration) });
      }
      const form = new FormData(); form.set('documentType', evidenceType); form.set('file', evidenceFile);
      const uploaded = await apiRequest<EvidenceResult>(`/licences/${activeDraftId}/evidence`, { method: 'POST', body: form });
      if (uploaded.evidence.status !== 'CLEAN') {
        setMessage(uploaded.scanMessage ?? 'Evidence is not cleared. The draft remains private and cannot be submitted.'); return;
      }
      const result = await apiRequest<{ status: string; message: string }>(`/licences/${activeDraftId}/submit`, { method: 'POST' });
      setMessage(result.message); setDraftId(''); setEvidenceFile(null); await loadApplications();
      const fileInput = document.getElementById('licence-evidence') as HTMLInputElement | null;
      if (fileInput) fileInput.value = '';
    } catch (err) { setError(err instanceof Error ? err.message : 'Licence submission failed.'); }
    finally { setBusy(false); }
  }

  function resumeDraft(application: LicenceApplication) {
    setDraftId(application.id);
    setPublicationId(application.publicationId);
    setLicenceType(application.licenceType);
    setRightsHolderName(application.rightsHolderName);
    setOwnershipBasis(application.ownershipBasis);
    setSourceReference(application.sourceReference ?? '');
    setTerritoryMode(application.territoryMode);
    setTerritories(application.territories.join(', '));
    setValidFrom(application.validFrom ? application.validFrom.slice(0, 10) : '');
    setExpiresAt(application.expiresAt ? application.expiresAt.slice(0, 10) : '');
    setRights(application.rights);
    setMessage('Draft loaded. Attach a clean evidence file to continue.');
    document.getElementById('licence-evidence')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return (
    <main className="dashboard-shell">
      <section className="dashboard-intro"><div className="eyebrow">Rights declaration and evidence</div><h1 className="auth-title">Show FOLIO what rights you hold.</h1><p className="auth-copy">A manuscript upload does not establish copyright ownership. Declare each permission explicitly and attach supporting evidence. Human review is required before the publication can be approved.</p></section>
      <form className="dashboard-panel licence-form" onSubmit={submit}>
        <h2>Publication and rights-holder</h2>
        <label>Clean manuscript<select value={publicationId} onChange={(event) => setPublicationId(event.target.value)} required disabled={Boolean(draftId)}><option value="">Choose a manuscript</option>{cleanManuscripts.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select><small>Only manuscripts with a clean malware scan that are not already submitted are listed.</small></label>
        {unscanned.length > 0 && <p className="form-note">{unscanned.length} manuscript(s) still need a virus scan. <Link href="/author/manuscripts">Scan them here</Link>.</p>}
        {publicationId && <p className="form-note">Before submitting, <Link href={`/author/publications/${publicationId}`}>set the price</Link> (0 for free). Books can only be published with worldwide rights.</p>}
        <div className="dashboard-grid">
          <label>Licence / rights basis<input value={licenceType} onChange={(event) => setLicenceType(event.target.value)} maxLength={100} required /></label>
          <label>Rights-holder name<input value={rightsHolderName} onChange={(event) => setRightsHolderName(event.target.value)} minLength={2} maxLength={160} required /></label>
          <label>Ownership basis<input value={ownershipBasis} onChange={(event) => setOwnershipBasis(event.target.value)} maxLength={80} required /></label>
          <label>Evidence reference <small>Optional URL, agreement reference or identifier</small><input value={sourceReference} onChange={(event) => setSourceReference(event.target.value)} maxLength={500} /></label>
        </div>
        <h2>Geographic and time restrictions</h2>
        <label>Territory<select value={territoryMode} onChange={(event) => setTerritoryMode(event.target.value)}><option value="WORLDWIDE">Worldwide</option><option value="SPECIFIC_COUNTRIES">Specific countries only</option></select></label>
        {territoryMode === 'SPECIFIC_COUNTRIES' && <label>ISO 3166-1 alpha-2 country codes<input value={territories} onChange={(event) => setTerritories(event.target.value)} placeholder="IN, US, GB" required /><small>Comma-separated uppercase two-letter country codes.</small></label>}
        <div className="dashboard-grid"><label>Rights effective from<input type="date" value={validFrom} onChange={(event) => setValidFrom(event.target.value)} required /></label><label>Rights expire on <small>Leave blank if there is no fixed expiry</small><input type="date" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></label></div>
        <h2>Declare every permission</h2>
        <p className="form-note">Declare only rights you can substantiate and are willing to grant to FOLIO. Online reading is required. Commercial distribution is required for paid publications. Declaring download or printing rights does not create a reader download/print feature; FOLIO continues to use controlled reading. Resale and transfer remain disabled platform-wide until separate legal approval.</p>
        <div className="licence-right-grid">{RIGHT_TYPES.map(([rightType, label]) => <label className="licence-right" key={rightType}><input type="checkbox" checked={rights.find((right) => right.rightType === rightType)?.allowed ?? false} onChange={(event) => updateRight(rightType, event.target.checked)} /><span>{label}</span></label>)}</div>
        <h2>Supporting evidence</h2>
        <div className="dashboard-grid">
          <label>Evidence category<select value={evidenceType} onChange={(event) => setEvidenceType(event.target.value)}><option value="RIGHTS_DECLARATION">Rights declaration</option><option value="COPYRIGHT_CERTIFICATE">Copyright certificate</option><option value="PERMISSION_LETTER">Permission letter</option><option value="PUBLISHING_AGREEMENT">Publishing agreement</option><option value="PUBLIC_DOMAIN_PROOF">Public-domain evidence</option><option value="CREATIVE_COMMONS_REFERENCE">Creative Commons reference</option><option value="OTHER">Other</option></select></label>
          <label>Evidence file<input id="licence-evidence" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" onChange={(event) => setEvidenceFile(event.target.files?.[0] ?? null)} required /><small>PDF, PNG or JPEG · maximum 20 MB. Malware scanning is mandatory.</small></label>
        </div>
        {draftId && <p className="form-note">A private draft has been created ({draftId}). Retry evidence upload and submission without creating another application.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Saving and scanning…' : draftId ? 'Upload evidence and submit draft' : 'Create rights application and submit'}</button>
      </form>
      <section className="dashboard-panel licence-history">
        <h2>Your rights applications</h2>
        {applications.length === 0 ? <p className="form-note">No licence applications have been created yet.</p> : <div className="publication-list">{applications.map((application) => <div className="publication-row" key={application.id}><div><strong>{application.publication.title}</strong><small>Version {application.versionNumber ?? ''} · {application.licenceType}</small><small>{application.status.replaceAll('_', ' ')}{application.decisionReason ? ` · ${application.decisionReason}` : ''}</small></div>{application.status === 'DRAFT' ? <button className="secondary" type="button" onClick={() => resumeDraft(application)}>Resume draft</button> : <span className="status-pill">{application.status.replaceAll('_', ' ')}</span>}</div>)}</div>}
      </section>
    </main>
  );
}
