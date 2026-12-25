'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

type Category = { name: string; slug: string; description: string | null };
type Book = {
  id: string; slug: string; title: string; subtitle: string | null; language: string;
  priceMinor: string | null; currency: string | null; coverUrl: string | null;
  author: { id: string; displayName: string } | null;
  categories: { name: string; slug: string }[];
};
type Result = { items: Book[]; page: number; pageSize: number; total: number; totalPages: number };
const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');
const mediaUrl = (path: string | null) => path ? `${apiBase}${path.replace(/^\/api\/v1/, '')}` : null;

export default function CataloguePage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [language, setLanguage] = useState('');
  const [sort, setSort] = useState('recent');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (nextPage = 1) => {
    setBusy(true); setError('');
    const params = new URLSearchParams({ page: String(nextPage), pageSize: '24', sort });
    if (q.trim()) params.set('q', q.trim());
    if (category) params.set('category', category);
    if (language.trim()) params.set('language', language.trim());
    try {
      setResult(await apiRequest<Result>(`/catalogue?${params.toString()}`));
      setPage(nextPage);
    } catch (err) { setError(err instanceof Error ? err.message : 'The catalogue could not be loaded.'); }
    finally { setBusy(false); }
  }, [q, category, language, sort]);

  useEffect(() => {
    apiRequest<Category[]>('/catalogue/categories').then(setCategories).catch(() => setCategories([]));
    void load(1);
  }, [load]);

  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void load(1); }

  return <main className="dashboard-shell">
    <header className="dashboard-top"><Link className="brand" href="/">FOLIO</Link><nav><Link href="/author">Publish</Link><Link href="/login">Sign in</Link></nav></header>
    <section className="dashboard-intro"><div className="eyebrow">The FOLIO catalogue</div><h1 className="auth-title">Ideas worth keeping.</h1><p className="auth-copy">Discover publications whose distribution rights have passed FOLIO&apos;s review process. Original manuscripts remain private.</p></section>
    <form className="catalogue-filters" onSubmit={submit}>
      <label className="catalogue-search">Search publications<input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Title, author or topic" maxLength={100}/></label>
      <label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>
      <label>Language<input value={language} onChange={(event) => setLanguage(event.target.value)} placeholder="e.g. en" maxLength={8}/></label>
      <label>Sort<select value={sort} onChange={(event) => setSort(event.target.value)}><option value="recent">Recently published</option><option value="featured">Featured first</option><option value="title">Title A–Z</option></select></label>
      <button className="primary" type="submit" disabled={busy}>Search catalogue</button>
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
    {busy ? <p className="form-note">Loading eligible publications…</p> : result?.items.length ? <>
      <div className="catalogue-count">{result.total} {result.total === 1 ? 'publication' : 'publications'}</div>
      <section className="book-grid">{result.items.map((book) => <article className="book-card" key={book.id}>
        <Link href={`/catalogue/${encodeURIComponent(book.slug)}`} className="book-cover-link" aria-label={`View ${book.title}`}>
          {book.coverUrl ? <img className="book-cover" src={mediaUrl(book.coverUrl) ?? undefined} alt={`Cover of ${book.title}`}/> : <div className="book-cover book-cover-placeholder"><span>FOLIO</span><strong>{book.title}</strong></div>}
        </Link>
        <div className="book-meta"><div className="book-categories">{book.categories.slice(0, 2).map((item) => <span key={item.slug}>{item.name}</span>)}</div><h2><Link href={`/catalogue/${encodeURIComponent(book.slug)}`}>{book.title}</Link></h2>{book.subtitle && <p>{book.subtitle}</p>}<small>By <Link href={`/authors/${encodeURIComponent(book.author?.id ?? '')}`}>{book.author?.displayName ?? 'FOLIO Author'}</Link></small></div>
      </article>)}</section>
      {result.totalPages > 1 && <div className="catalogue-pagination"><button className="secondary" onClick={() => void load(page - 1)} disabled={page <= 1 || busy}>Previous</button><span>Page {page} of {result.totalPages}</span><button className="secondary" onClick={() => void load(page + 1)} disabled={page >= result.totalPages || busy}>Next</button></div>}
    </> : <section className="dashboard-panel"><h2>No publications found</h2><p className="form-note">Try another search or category. Only currently approved, active publications appear here.</p></section>}
  </main>;
}
