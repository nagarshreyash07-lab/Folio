'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

type Item={id:string;slug:string|null;title:string;subtitle:string|null;status:string;language:string;priceMinor:string|null;currency:string|null;updatedAt:string;categories:{category:{name:string;slug:string}}[];tags:{tag:{name:string;slug:string}}[];versions:{versionNumber:number;originalFile:{status:string}}[];licences:{id:string;status:string;expiresAt:string|null}[]};
export default function AuthorBooksPage(){
 const[items,setItems]=useState<Item[]>([]);const[error,setError]=useState('');const[loading,setLoading]=useState(true);
 useEffect(()=>{apiRequest<Item[]>('/publications/me').then(setItems).catch(e=>setError(e instanceof Error?e.message:'Unable to load publications.')).finally(()=>setLoading(false));},[]);
 return <main className="dashboard-shell"><section className="dashboard-intro"><div className="eyebrow">Your books</div><h1 className="auth-title">Books.</h1><p className="auth-copy">Manage metadata and covers while a publication is still a draft or has been returned for changes. Publishing remains locked until the exact clean manuscript version has an effective approved licence.</p></section>
 {error&&<p className="form-error">{error}</p>}<p><Link className="primary" href="/author/manuscripts">Upload a new book</Link></p>{loading?<p className="form-note">Loading your publications…</p>:items.length===0?<section className="dashboard-panel"><h2>No manuscripts yet</h2><p className="form-note">Upload a PDF or EPUB first to create a private publication draft.</p><Link className="primary" href="/author/manuscripts">Upload manuscript</Link></section>:<section className="dashboard-panel"><div className="publication-list">{items.map(item=><div className="publication-row" key={item.id}><div><strong>{item.title}</strong><small>{item.categories.map(x=>x.category.name).join(' · ')||'No categories'} · Manuscript: {item.versions[0]?.originalFile.status??'unknown'}</small><small>Latest rights application: {item.licences[0]?.status??'Not started'}</small></div><div className="publication-row-actions"><span className="status-pill">{item.status.replaceAll('_',' ')}</span><Link className="secondary" href="/author/manuscripts">Manuscript</Link><Link className="secondary" href={`/author/publications/${item.id}`}>Details</Link><Link className="secondary" href={`/author/licences?book=${item.id}`}>Rights</Link><Link className="secondary" href={`/author/publications/${item.id}/resale`}>Resale rules</Link></div></div>)}</div></section>}
 </main>;
}
