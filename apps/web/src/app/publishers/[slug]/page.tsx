'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

type Book={id:string;slug:string;title:string;subtitle:string|null;language:string;coverUrl:string|null};
type Result={publisher:{id:string;name:string;slug:string;description:string|null;website:string|null};items:Book[];total:number};
const apiBase=(process.env.NEXT_PUBLIC_API_URL??'http://localhost:4000/api/v1').replace(/\/$/,'');
export default function PublisherPublicPage(){
 const params=useParams<{slug:string}>();const[data,setData]=useState<Result|null>(null);const[error,setError]=useState('');
 useEffect(()=>{if(params.slug)apiRequest<Result>(`/publishers/${encodeURIComponent(params.slug)}`).then(setData).catch(e=>setError(e instanceof Error?e.message:'Publisher profile unavailable.'));},[params.slug]);
 return <main className="dashboard-shell"><header className="dashboard-top"><Link className="brand" href="/">FOLIO</Link><nav><Link href="/catalogue">Catalogue</Link></nav></header>
 {error?<section className="dashboard-panel"><h1 className="auth-title">Publisher unavailable.</h1><p className="form-error">{error}</p></section>:!data?<p className="form-note">Loading publisher profile…</p>:<><section className="dashboard-intro"><div className="eyebrow">Verified publisher</div><h1 className="auth-title">{data.publisher.name}</h1>{data.publisher.description&&<p className="auth-copy">{data.publisher.description}</p>}{data.publisher.website&&<a className="secondary" href={data.publisher.website} rel="noopener noreferrer" target="_blank">Publisher website ↗</a>}<p className="form-note">{data.total} available publications</p></section><section className="book-grid">{data.items.map(book=><article className="book-card" key={book.id}><Link href={`/catalogue/${book.slug}`} className="book-cover-link">{book.coverUrl?<img className="book-cover" src={`${apiBase}${book.coverUrl.replace(/^\/api\/v1/,'')}`} alt={`Cover of ${book.title}`}/>:<div className="book-cover book-cover-placeholder"><span>FOLIO</span><strong>{book.title}</strong></div>}</Link><div className="book-meta"><h2><Link href={`/catalogue/${book.slug}`}>{book.title}</Link></h2><small>{book.language.toUpperCase()}</small></div></article>)}</section></>}
 </main>;
}
