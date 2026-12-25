'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

type Book = { id:string; slug:string; title:string; subtitle:string|null; language:string; coverUrl:string|null; author:{id:string;displayName:string}|null; categories:{name:string;slug:string}[] };
type Result = { author:{id:string;displayName:string;biography:string|null}; items:Book[]; total:number };
const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');
export default function AuthorPublicPage() {
  const params=useParams<{authorId:string}>(); const [data,setData]=useState<Result|null>(null); const [error,setError]=useState('');
  useEffect(()=>{if(params.authorId)apiRequest<Result>(`/authors/${encodeURIComponent(params.authorId)}`).then(setData).catch(e=>setError(e instanceof Error?e.message:'Author profile unavailable.'));},[params.authorId]);
  return <main className="dashboard-shell"><header className="dashboard-top"><Link className="brand" href="/">FOLIO</Link><nav><Link href="/catalogue">Catalogue</Link></nav></header>
    {error?<section className="dashboard-panel"><h1 className="auth-title">Author not found.</h1><p className="form-error">{error}</p></section>:!data?<p className="form-note">Loading author profile…</p>:<><section className="dashboard-intro"><div className="eyebrow">FOLIO author</div><h1 className="auth-title">{data.author.displayName}</h1>{data.author.biography&&<p className="auth-copy">{data.author.biography}</p>}<p className="form-note">{data.total} currently available {data.total===1?'publication':'publications'}</p></section><section className="book-grid">{data.items.map(book=><article className="book-card" key={book.id}><Link href={`/catalogue/${book.slug}`} className="book-cover-link">{book.coverUrl?<img className="book-cover" src={`${apiBase}${book.coverUrl.replace(/^\/api\/v1/,'')}`} alt={`Cover of ${book.title}`}/>:<div className="book-cover book-cover-placeholder"><span>FOLIO</span><strong>{book.title}</strong></div>}</Link><div className="book-meta"><h2><Link href={`/catalogue/${book.slug}`}>{book.title}</Link></h2><small>{book.language.toUpperCase()}</small></div></article>)}</section></>}
  </main>;
}
