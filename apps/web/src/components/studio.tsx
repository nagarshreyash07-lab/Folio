'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

export type Book = { id:string; title:string; status:string; updatedAt:string; versions:{originalFile:{status:string}}[]; licences:{status:string}[] };
const nice = (v?:string) => v ? v.charAt(0) + v.slice(1).toLowerCase().replaceAll('_',' ') : 'Not started';
export const Status = ({value}:{value?:string}) => <span className="st-status" data-s={value}>{nice(value)}</span>;

export function StudioNav() {
  const path = usePathname();
  const links = [['/author','Overview'],['/author/books','Books'],['/author/manuscripts','Manuscripts'],['/author/licences','Rights'],['/author/earnings','Earnings']];
  return <nav className="st-nav" aria-label="Author studio">{links.map(([href,label])=><Link key={href} href={href!} aria-current={path===href?'page':undefined}>{label}</Link>)}</nav>;
}

export function Progress({status}:{status:string}) {
  const steps = [['DRAFT','Draft'],['SUBMITTED','Submitted'],['UNDER_REVIEW','Under review'],['APPROVED','Approved'],['PUBLISHED','Published']];
  const at = steps.findIndex(s=>s[0]===status);
  if (at < 0) return <p><Status value={status}/></p>;
  return <ol className="st-steps">{steps.map(([key,label],i)=><li key={key} data-done={i<=at} aria-current={i===at?'step':undefined}>{label}</li>)}</ol>;
}

export function BookTable() {
  const [books,setBooks] = useState<Book[]|null>(null);
  const [error,setError] = useState('');
  const [query,setQuery] = useState('');
  const [status,setStatus] = useState('');
  useEffect(()=>{ apiRequest<Book[]>('/publications/me').then(setBooks).catch(e=>setError(e instanceof Error?e.message:'Unable to load books.')); },[]);
  if (error) return <p className="form-error" role="alert">{error}</p>;
  if (!books) return <p className="form-note" role="status">Loading your books…</p>;
  if (!books.length) return <p>No books yet. <Link href="/author/manuscripts">Upload your first manuscript</Link>.</p>;
  const rows = books.filter(b=>(!status||b.status===status) && b.title.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <div className="st-filters">
      <input type="search" aria-label="Search books" placeholder="Search by title" value={query} onChange={e=>setQuery(e.target.value)}/>
      <select aria-label="Filter by status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{[...new Set(books.map(b=>b.status))].map(s=><option key={s} value={s}>{nice(s)}</option>)}</select>
    </div>
    <div className="st-scroll"><table className="st-table">
      <thead><tr><th>Book</th><th>Status</th><th>Manuscript</th><th>Rights</th><th>Updated</th><th>Actions</th></tr></thead>
      <tbody>{rows.map(b=><tr key={b.id}>
        <td><Link href={`/author/publications/${b.id}`}>{b.title}</Link></td>
        <td><Status value={b.status}/></td>
        <td><Status value={b.versions[0]?.originalFile.status}/></td>
        <td><Status value={b.licences[0]?.status}/></td>
        <td>{new Date(b.updatedAt).toLocaleDateString()}</td>
        <td><Link href={`/author/publications/${b.id}`}>Manage</Link> · <Link href={`/author/publications/${b.id}/resale`}>Resale</Link></td>
      </tr>)}</tbody>
    </table></div>
    {!rows.length && <p className="form-note">No books match these filters.</p>}
  </>;
}
