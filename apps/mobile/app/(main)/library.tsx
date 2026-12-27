import { ListButton } from '../../features/commerce/components';
import { useState } from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { commerce } from '../../features/commerce/api';
import { priceLabel } from '../../features/books/api';
import { useQuery } from '@tanstack/react-query';
import { booksApi } from '../../features/books/api';
import { Cover, Empty, QueryState } from '../../features/books/components';
import { useSession } from '../../features/auth/session';
import { Action, Copy, Heading, Screen } from '../../ui/components';
export default function Library() {
  const { user } = useSession(); const [filter, setFilter] = useState('ALL'); const [tab, setTab] = useState<'Books' | 'Resales' | 'Gifts'>('Books');
  const query = useQuery({ queryKey: ['library', user?.id], queryFn: booksApi.library, enabled: !!user });
  const items = (query.data ?? []).filter(i => filter === 'ALL' || i.status === filter);
  return <Screen><Heading>Library</Heading><View style={{ flexDirection: 'row', gap: 8 }}>{(['Books', 'Resales', 'Gifts'] as const).map(t => <View key={t} style={{ flex: 1 }}><Action secondary={tab !== t} title={t} onPress={() => setTab(t)} /></View>)}</View>
    {tab === 'Resales' ? <Resales sold={(query.data ?? []).filter(i => i.status === 'TRANSFERRED')} /> : tab === 'Gifts' ? <Gifts /> : <>
    {['ALL', 'ACTIVE', 'SUSPENDED', 'REVOKED', 'EXPIRED', 'TRANSFERRED'].map(f => <Action key={f} secondary={filter !== f} title={f} onPress={() => setFilter(f)} />)}
    <QueryState loading={query.isLoading} error={query.error} retry={() => void query.refetch()}>{items.length === 0 ? <Empty>No books in this view.</Empty> : items.map(i => <LibraryCard key={i.id} item={i} />)}</QueryState></>}</Screen>;
}
import type { LibraryItem } from '../../features/books/api';
function LibraryCard({ item: i }: { item: LibraryItem }) {
  const slug = i.publication.slug;
  return <><Cover slug={slug} title={i.publication.title} available={!!slug} /><Heading>{i.publication.title}</Heading><Copy>{i.publication.authorName} · {i.status} · {i.sourceType}</Copy>
    {i.progress && <Copy>Reading progress: {(i.progress.progressBasisPoints / 100).toFixed(0)}%</Copy>}
    {!i.accessAvailable && i.accessReason && <Copy>{i.accessReason}</Copy>}{i.accessAvailable && <Action title="Read book" onPress={() => router.push({ pathname: '/read/[id]', params: { id: i.publication.id } })} />}
    <ListButton item={i} />
    {slug && <Action secondary title="View book" onPress={() => router.push({ pathname: '/book/[slug]', params: { slug } })} />}</>;
}
function Resales({ sold }: { sold: LibraryItem[] }) {
  const { user } = useSession(); const mine = useQuery({ queryKey: ['mine', user?.id], queryFn: commerce.mine });
  return <QueryState loading={mine.isLoading} error={mine.error} retry={() => void mine.refetch()}>
    {!mine.data?.length && !sold.length && <Empty>Nothing listed or sold yet.</Empty>}
    {mine.data?.map(l => <Copy key={l.id}>{l.status} · {priceLabel(l.priceMinor, 'INR')}{l.couponCode ? ` · Coupon ${l.couponCode}` : ''}</Copy>)}
    {sold.map(i => <Copy key={i.id}>{i.publication.title} · passed on</Copy>)}
    <Action secondary title="Open resale market" onPress={() => router.push({ pathname: '/commerce', params: { tab: 'market' } })} />
  </QueryState>;
}
function Gifts() {
  const { user } = useSession(); const gifts = useQuery({ queryKey: ['gifts', user?.id], queryFn: commerce.myGifts });
  return <QueryState loading={gifts.isLoading} error={gifts.error} retry={() => void gifts.refetch()}>
    {!gifts.data?.length && <Empty>No gifts yet.</Empty>}
    {gifts.data?.map(g => <Copy key={g.orderId + g.direction}>{g.title} · {g.direction === 'SENT' ? 'to' : 'from'} {g.name}{g.reversed ? ' · Reversed' : ''}</Copy>)}
  </QueryState>;
}
