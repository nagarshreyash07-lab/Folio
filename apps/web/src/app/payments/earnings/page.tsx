'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

type Earnings = {
  totals: Record<string,string>;
  royalties: { id:string; title:string; grossMinor:string; commissionMinor:string; refundedMinor:string; netMinor:string; currency:string; status:string; createdAt:string; reviewReason:string|null }[];
  payouts: { payoutNumber:string; amountMinor:string; currency:string; status:string; externalReference:string|null; paidAt:string|null; createdAt:string }[];
  note:string;
};
function money(value:string,currency:string){const amount=BigInt(value);return `${currency} ${(amount/100n).toString()}.${String(amount%100n).padStart(2,'0')}`;}
export default function EarningsPage(){
  const [data,setData]=useState<Earnings|null>(null);const [error,setError]=useState('');
  useEffect(()=>{apiRequest<Earnings>('/payments/earnings').then(setData).catch((err)=>setError(err instanceof Error?err.message:'Unable to load earnings.'));},[]);
  return <main className="dashboard-shell"><header className="dashboard-top"><Link className="brand" href="/">FOLIO</Link><nav><Link href="/author">Author workspace</Link><Link href="/author/publications">Publications</Link><Link href="/account">Account</Link></nav></header><section className="dashboard-intro"><div className="eyebrow">Creator finance</div><h1 className="auth-title">Earnings &amp; royalties</h1><p className="auth-copy">Transparent records for captured sales, commission, refunds and prepared payouts.</p></section>{error&&<section className="dashboard-panel"><p className="form-error">{error}</p><Link className="primary" href="/login">Sign in</Link></section>}{!data?<p className="form-note">Loading earnings…</p>:<><section className="dashboard-panel"><p className="form-note">{data.note}</p><div className="financial-totals">{Object.entries(data.totals).map(([status,value])=><div key={status}><small>{status.replaceAll('_',' ')}</small><strong>{money(value,'INR')}</strong></div>)}</div></section><section className="dashboard-panel"><h2>Royalty entries</h2>{data.royalties.length===0?<p className="form-note">Captured sales will appear here after a payment is verified.</p>:<div className="financial-list">{data.royalties.map((item)=><article className="financial-row" key={item.id}><div className="financial-row-top"><div><small>{new Date(item.createdAt).toLocaleString()}</small><h3>{item.title}</h3></div><span className="status-pill">{item.status.replaceAll('_',' ')}</span></div><div className="financial-facts"><span>Gross <strong>{money(item.grossMinor,item.currency)}</strong></span><span>Platform commission <strong>{money(item.commissionMinor,item.currency)}</strong></span><span>Net royalty <strong>{money(item.netMinor,item.currency)}</strong></span></div>{item.refundedMinor!=='0'&&<p className="form-note">Refund allocation: {money(item.refundedMinor,item.currency)}</p>}</article>)}</div>}</section><section className="dashboard-panel"><h2>Payout history</h2>{data.payouts.length===0?<p className="form-note">No payout records yet. Finance-reviewed royalties will be included when a payout is prepared.</p>:data.payouts.map((payout)=><div className="session-row" key={payout.payoutNumber}><div><strong>{payout.payoutNumber} · {money(payout.amountMinor,payout.currency)}</strong><small>{payout.status} {payout.externalReference?`· Reference ${payout.externalReference}`:''}</small></div><span className="status-pill">{payout.status}</span></div>)}</section></>}</main>;
}
