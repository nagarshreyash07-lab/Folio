'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

type Order = {
  id: string; orderNumber: string; status: string; currency: string; totalMinor: string; commissionMinor: string;
  paidAt: string | null; createdAt: string; items: { title: string; amountMinor: string; currency: string }[];
  payments: { status: string; capturedAt: string | null }[];
  refunds: { amountMinor: string; status: string; createdAt: string }[];
};
function money(value: string, currency: string) { const amount = BigInt(value); return `${currency} ${(amount / 100n).toString()}.${String(amount % 100n).padStart(2, '0')}`; }
export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]); const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  useEffect(() => { apiRequest<Order[]>('/payments/orders').then(setOrders).catch((err) => setError(err instanceof Error ? err.message : 'Unable to load orders.')).finally(() => setLoading(false)); }, []);
  return <main className="dashboard-shell"><header className="dashboard-top"><Link className="brand" href="/">FOLIO</Link><nav><Link href="/catalogue">Discover</Link><Link href="/library">My library</Link><Link href="/notifications">Notifications</Link><Link href="/account">Account</Link></nav></header><section className="dashboard-intro"><div className="eyebrow">Your transactions</div><h1 className="auth-title">My orders</h1><p className="auth-copy">Review payment confirmations, order totals and refunds.</p></section>{error&&<section className="dashboard-panel"><p className="form-error">{error}</p><Link className="primary" href="/login">Sign in</Link></section>}{loading?<p className="form-note">Loading orders…</p>:orders.length===0?<section className="dashboard-panel"><h2>No orders yet</h2><p className="form-note">Paid publications will appear here after checkout is created. Reading access is activated only after captured payment is verified.</p><Link className="primary" href="/catalogue">Explore publications</Link></section>:<section className="dashboard-panel financial-list">{orders.map((order)=><article className="financial-row" key={order.id}><div className="financial-row-top"><div><small>{order.orderNumber} · {new Date(order.createdAt).toLocaleString()}</small><h2>{order.items.map((item)=>item.title).join(', ')}</h2></div><span className={`status-pill status-${order.status.toLowerCase()}`}>{order.status.replaceAll('_',' ')}</span></div><div className="financial-facts"><span>Total <strong>{money(order.totalMinor,order.currency)}</strong></span><span>Platform share <strong>{money(order.commissionMinor,order.currency)}</strong></span><span>Payment <strong>{order.payments.map((payment)=>payment.status).join(', ') || 'Awaiting payment'}</strong></span></div>{order.refunds.length>0&&<p className="form-note">Refunds: {order.refunds.map((refund)=>`${money(refund.amountMinor,order.currency)} (${refund.status.toLowerCase()})`).join(' · ')}</p>}{order.paidAt&&<p className="form-note">Payment confirmed {new Date(order.paidAt).toLocaleString()}.</p>}</article>)}</section>}</main>;
}
