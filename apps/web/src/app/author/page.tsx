'use client';

import FirstSteps from '@/components/first-steps';
import Link from 'next/link';
import { BookTable } from '@/components/studio';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

type Dashboard = { profile:{displayName:string;biography:string|null}|null; metrics:{draftCount:number;submittedCount:number;reviewCount:number;approvedCount:number;publishedCount:number;rejectedCount:number;totalCount:number}; recentPublications:{id:string;title:string;status:string;language:string;createdAt:string;updatedAt:string}[] };
export default function AuthorPage() {
  const [data,setData]=useState<Dashboard|null>(null);const [error,setError]=useState('');
  useEffect(()=>{apiRequest<Dashboard>('/author/dashboard').then(setData).catch(err=>setError(err instanceof Error?err.message:'Unable to load author workspace.'));},[]);
  return <main className="dashboard-shell"><FirstSteps id="author" steps={[['/author/manuscripts', 'Upload your manuscript'], ['/author/books', 'Add details and a price'], ['/author/licences', 'Apply for rights, then wait for review']]} /><div className="st-head"><h1>{data?.profile?.displayName ? `${data.profile.displayName}’s studio` : 'Author studio'}</h1><Link className="primary" href="/author/manuscripts">Upload manuscript</Link></div>{error&&<div className="dashboard-panel"><p className="form-error">{error}</p><p className="form-note">Sign in with an account that has the AUTHOR role. You can enable it from your account page.</p><Link className="primary" href="/me/settings">Go to account</Link></div>}{data&&<><div className="st-metrics">{([['Books',data.metrics.totalCount],['Drafts',data.metrics.draftCount],['Submitted',data.metrics.submittedCount],['In review',data.metrics.reviewCount],['Approved',data.metrics.approvedCount],['Published',data.metrics.publishedCount],['Rejected',data.metrics.rejectedCount]] as const).map(([label,n])=><span key={label}><b>{n}</b>{label}</span>)}</div><BookTable /></>}</main>;
}
