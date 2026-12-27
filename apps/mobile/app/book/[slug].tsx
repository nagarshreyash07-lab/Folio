import { useState } from 'react';
import { Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '../../features/auth/session';
import { booksApi, priceLabel } from '../../features/books/api';
import { BuyButton, GiftButton } from '../../features/commerce/components';
import { Cover, QueryState } from '../../features/books/components';
import { Action, Copy, Heading, Notice, Screen } from '../../ui/components';
export default function BookDetail() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const client = useQueryClient(); const { user } = useSession(); const [message, setMessage] = useState('');
  const book = useQuery({ queryKey: ['book', slug], queryFn: () => booksApi.detail(slug), enabled: !!slug });
  const [reviewPage, setReviewPage] = useState(1);
  const reviews = useQuery({ queryKey: ['reviews', book.data?.id, reviewPage], queryFn: () => booksApi.reviews(book.data!.id, reviewPage), enabled: !!book.data?.id });
  const claim = useMutation({ mutationFn: (id: string) => booksApi.claim(id), onSuccess: () => { setMessage('Added to your library.'); void client.invalidateQueries({ queryKey: ['library'] }); }, onError: () => setMessage('') });
  const b = book.data;
  const library = useQuery({ queryKey: ['library', user?.id], queryFn: booksApi.library, enabled: !!user });
  const owned = library.data?.some(i => i.publication.id === b?.id && i.accessAvailable);
  return <Screen><Action secondary title="Back" onPress={() => router.back()} /><QueryState loading={book.isLoading} error={book.error} retry={() => void book.refetch()}>{b && <>
    <Cover slug={b.slug} title={b.title} available={!!b.coverUrl} /><Heading>{b.title}</Heading>{b.subtitle && <Copy>{b.subtitle}</Copy>}
    {b.author && <Action secondary title={`Author: ${b.author.displayName}`} onPress={() => router.push({ pathname: '/author/[id]', params: { id: b.author!.id } })} />}
    {b.publisher && <Action secondary title={`Publisher: ${b.publisher.name}`} onPress={() => router.push({ pathname: '/publisher/[slug]', params: { slug: b.publisher!.slug } })} />}
    <Copy>{priceLabel(b.priceMinor, b.currency)} · {b.language.toUpperCase()}</Copy><Copy>{b.categories.map(c => c.name).join(' · ')}</Copy>
    {owned ? <><Action title="Read book" onPress={() => router.push({ pathname: '/read/[id]', params: { id: b.id } })} />{b.priceMinor !== '0' && <GiftButton publicationId={b.id} title={b.title} price={priceLabel(b.priceMinor, b.currency)} />}</> : b.priceMinor === '0' ? <><Action title={claim.isPending ? 'Adding…' : 'Add free book to library'} disabled={claim.isPending} onPress={() => claim.mutate(b.id)} />{message && <Notice>{message}</Notice>}{claim.error && <Notice error>{claim.error.message}</Notice>}</> : b.priceMinor && b.currency === 'INR' && BigInt(b.priceMinor) > 0n ? <><BuyButton id={b.id} title={b.title} price={priceLabel(b.priceMinor, b.currency)} /><GiftButton publicationId={b.id} title={b.title} price={priceLabel(b.priceMinor, b.currency)} /></> : <Copy>Purchase unavailable.</Copy>}
    <Heading>About</Heading><Copy>{b.description || 'No description provided.'}</Copy>{b.edition && <Copy>Edition: {b.edition}</Copy>}{b.isbn && <Copy>ISBN: {b.isbn}</Copy>}
    <Heading>Reviews</Heading><QueryState loading={reviews.isLoading} error={reviews.error} retry={() => void reviews.refetch()}>{reviews.data && <><Copy>{reviews.data.averageRating === null ? 'No ratings yet' : `${reviews.data.averageRating} / 5`} · {reviews.data.total} reviews</Copy>{reviews.data.items.map(r => <Text key={r.id}>{r.rating}/5 {r.title ?? ''}{'\n'}{r.body}{r.authorResponse ? `\nAuthor response: ${r.authorResponse}` : ''}</Text>)}<Action secondary title="Previous reviews" disabled={reviewPage <= 1} onPress={() => setReviewPage(p => p - 1)} /><Action secondary title="Next reviews" disabled={reviewPage * reviews.data.pageSize >= reviews.data.total} onPress={() => setReviewPage(p => p + 1)} /></>}</QueryState>
  </>}</QueryState></Screen>;
}
