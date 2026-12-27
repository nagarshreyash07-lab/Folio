import { Fragment, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useSession } from '../auth/session';
import { Action, Copy, Field, Heading, Notice } from '../../ui/components';
import { QueryState } from '../books/components';
import { priceLabel, type LibraryItem } from '../books/api';
import { commerce, type Listing } from './api';
import { pay, withKey } from './payment';
import { rupeesToPaise } from './recovery';
export function confirm(title: string, message: string, action: () => void) { Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: 'Confirm', onPress: action }], { cancelable: true }); }
export function useCommerceAction() {
 const { user } = useSession(); const client = useQueryClient(); const [busy, setBusy] = useState(false); const running = useRef(false); const [message, setMessage] = useState(''); const [failed, setFailed] = useState(false);
 async function run(action: () => Promise<string>) {
  if (running.current) return; running.current = true; setBusy(true); setMessage(''); setFailed(false);
  try { setMessage(await action()); } catch (e) { setFailed(true); setMessage(e instanceof Error ? e.message : 'Request failed. Check your orders before retrying.'); }
  finally { await Promise.all(['orders','library','wallet','listings','mine','gifts'].map(key => client.invalidateQueries({ queryKey: [key] }))); running.current = false; setBusy(false); }
 }
 return { user, busy, message, failed, run };
}
export function BuyButton({ id, title, kind = 'book', price }: { id: string; title: string; kind?: 'book' | 'resale'; price: string }) {
 const a = useCommerceAction(); const [useCoins, setUseCoins] = useState(false);
 const wallet = useQuery({ queryKey: ['wallet', a.user?.id], queryFn: commerce.wallet, enabled: !!a.user });
 const coins = /^\d+$/.test(wallet.data?.balanceMinor ?? '') && BigInt(wallet.data!.balanceMinor) > 0n ? wallet.data!.balanceMinor : null;
 return <>{coins && <Action secondary title={`${useCoins ? '☑' : '☐'} Use my coins (${priceLabel(coins, 'INR')})`} onPress={() => setUseCoins(v => !v)} />}<Action title={a.busy ? 'Processing…' : 'Buy with Razorpay'} disabled={a.busy} onPress={() => confirm('Confirm purchase', `${title} · ${price}. The server determines the final amount.`, () => { if (a.user) void a.run(() => pay(a.user!.id, kind, id, title, useCoins && coins ? coins : undefined)); })} />{a.message && <Notice error={a.failed}>{a.message}</Notice>}</>;
}
export function GiftButton({ publicationId, title, price }: { publicationId: string; title: string; price: string }) {
 const a = useCommerceAction(); const [selected, setSelected] = useState('');
 const q = useQuery({ queryKey: ['connections', a.user?.id], queryFn: commerce.connections, enabled: !!a.user });
 return <><Heading>Gift with coins</Heading><QueryState loading={q.isLoading} error={q.error} retry={() => void q.refetch()}>{(q.data ?? []).filter(c => c.accepted).map(c => <Action key={c.id} secondary={selected !== c.id} title={c.name} onPress={() => setSelected(c.id)} />)}{!(q.data ?? []).some(c => c.accepted) && <Copy>No accepted connections.</Copy>}</QueryState>
 <Action title="Gift book" disabled={!selected || a.busy} onPress={() => confirm('Confirm gift', `Send ${title} to this connection? Cost: ${price} in coins.`, () => { if (a.user) void a.run(async () => { await withKey(a.user!.id, 'gift', `${publicationId}.${selected}`, key => commerce.gift(selected, publicationId, key)); return 'Gift confirmed by FOLIO.'; }); })} />{a.message && <Notice error={a.failed}>{a.message}</Notice>}</>;
}
export function ListButton({ item }: { item: LibraryItem }) {
 const [price, setPrice] = useState(''); const a = useCommerceAction();
 if (!item.accessAvailable || !['PURCHASE','TRANSFER'].includes(item.sourceType)) return null;
 const paise = rupeesToPaise(price); const valid = !!paise && BigInt(paise) >= 100n;
 return <><Field label="Resale price in ₹" value={price} onChangeText={setPrice} keyboardType="decimal-pad" /><Action title="List for resale" disabled={!valid || a.busy} onPress={() => confirm('List this copy?', `Asking price ${priceLabel(paise, 'INR')}. Server checks eligibility and fees.`, () => void a.run(async () => { await commerce.list(item.id, paise!); return 'Listing created.'; }))} />{a.message && <Notice error={a.failed}>{a.message}</Notice>}</>;
}
export function Market() {
 const a = useCommerceAction(); const [code, setCode] = useState(''); const [coupon, setCoupon] = useState<Listing | null>(null); const [error, setError] = useState('');
 const q = useQuery({ queryKey: ['listings', a.user?.id], queryFn: commerce.listings });
 const mine = useQuery({ queryKey: ['mine', a.user?.id], queryFn: commerce.mine });
 return <><Heading>Resale market</Heading><Field label="Coupon code" value={code} onChangeText={v => { setCode(v); setCoupon(null); }} /><Action title="Find coupon" disabled={!code.trim()} onPress={() => { setError(''); void commerce.coupon(code.trim()).then(setCoupon).catch(e => setError(String(e.message))); }} />{error && <Notice error>{error}</Notice>}{coupon && <><Copy>{coupon.title}</Copy><BuyButton id={coupon.id} title={coupon.title} kind="resale" price={priceLabel(coupon.priceMinor, 'INR')} /></>}
 <QueryState loading={q.isLoading} error={q.error} retry={() => void q.refetch()}>{!q.data?.length && <Copy>No listings.</Copy>}{q.data?.map(l => <ListingCard key={l.id} listing={l} />)}</QueryState>
 <Heading>My listings</Heading><QueryState loading={mine.isLoading} error={mine.error} retry={() => void mine.refetch()}>{!mine.data?.length && <Copy>No active listings.</Copy>}{mine.data?.map(l => <Fragment key={l.id}><Copy>{l.status} · {priceLabel(l.priceMinor, 'INR')} · Coupon: {l.couponCode ?? '—'}</Copy><Action key={`cancel-${l.id}`} title="Cancel listing" disabled={a.busy} onPress={() => confirm('Cancel listing?', 'This removes the listing if the server permits it.', () => void a.run(async () => { await commerce.cancel(l.id); return 'Listing cancelled.'; }))} /></Fragment>)}</QueryState>{a.message && <Notice error={a.failed}>{a.message}</Notice>}</>;
}
function ListingCard({ listing: l }: { listing: Listing }) { return <><Heading>{l.title}</Heading><Copy>{priceLabel(l.priceMinor, l.currency ?? 'INR')}</Copy><BuyButton id={l.id} title={l.title} kind="resale" price={priceLabel(l.priceMinor, l.currency ?? 'INR')} /></>; }
export function Wallet() {
 const a = useCommerceAction(); const { user } = useSession(); const w = useQuery({ queryKey: ['wallet', user?.id], queryFn: commerce.wallet }); const o = useQuery({ queryKey: ['orders', user?.id], queryFn: commerce.orders });
 return <><Heading>Wallet</Heading><QueryState loading={w.isLoading} error={w.error} retry={() => void w.refetch()}>{w.data && <><Copy>Coin balance: {priceLabel(w.data.balanceMinor, 'INR')} (1 coin = ₹1)</Copy>{w.data.entries.map(e => <Copy key={e.id}>{e.reason} · {e.amountMinor.startsWith('-') ? '−' + priceLabel(e.amountMinor.slice(1), 'INR') : '+' + priceLabel(e.amountMinor, 'INR')}</Copy>)}</>}</QueryState><Heading>Orders</Heading><Copy>Check order status here after any interrupted checkout. Access is granted only by the server.</Copy><QueryState loading={o.isLoading} error={o.error} retry={() => void o.refetch()}>{!o.data?.length && <Copy>No orders.</Copy>}{o.data?.map(order => <Fragment key={order.id}><Copy>{order.orderNumber} · {order.status} · {priceLabel(order.totalMinor, order.currency)}{'\n'}{order.items.map(i => i.title).join(', ')}</Copy>{order.status === 'AWAITING_PAYMENT' && <Action secondary title="Check payment" disabled={a.busy} onPress={() => void a.run(async () => (await commerce.sync(order.id)).message)} />}</Fragment>)}</QueryState>{a.message && <Notice error={a.failed}>{a.message}</Notice>}</>;
}
