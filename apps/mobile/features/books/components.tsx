import { useState } from 'react';
import { Image, Pressable, Text, View, useWindowDimensions, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Action, Copy, Loading, Notice } from '../../ui/components';
import { theme } from '../../ui/theme';
import { type Book, priceLabel } from './api';
const c = theme.colors;
export function QueryState({ loading, error, retry, children }: { loading: boolean; error: unknown; retry: () => void; children: React.ReactNode }) {
  if (loading) return <Loading />;
  if (error) return <View style={{ gap: 12 }}><Notice error>{error instanceof Error ? error.message : 'Unable to load. Check your connection.'}</Notice><Action title="Retry" onPress={retry} /></View>;
  return <>{children}</>;
}
export function Cover({ slug, title, available }: { slug: string | null; title: string; available: boolean }) {
  const [failed, setFailed] = useState(false);
  // Only public cover art is loaded here, never manuscript assets.
  const { apiBaseUrl } = useCoverBase();
  return available && slug && !failed ? <Image accessibilityLabel={`Cover of ${title}`} source={{ uri: `${apiBaseUrl}/catalogue/${encodeURIComponent(slug)}/cover` }} resizeMode="cover" onError={() => setFailed(true)} style={s.cover} /> : <View style={[s.cover, s.placeholder]}><Text style={s.brand}>FOLIO</Text><Text style={s.name}>{title}</Text></View>;
}
import { apiBase } from '../../api/client';
function useCoverBase() { return { apiBaseUrl: apiBase() }; }
export function BookGrid({ books }: { books: Book[] }) {
  const { width } = useWindowDimensions();
  const columns = width >= 1100 ? 6 : width >= 840 ? 4 : width >= 600 ? 3 : 2;
  return <View style={s.grid}>{books.map(book => <View key={book.id} style={{ width: `${100 / columns}%`, padding: 6 }}><Pressable accessibilityRole="button" accessibilityLabel={`Open ${book.title}`} onPress={() => router.push({ pathname: '/book/[slug]', params: { slug: book.slug } })} style={s.card}><Cover slug={book.slug} title={book.title} available={!!book.coverUrl} /><Text style={s.name}>{book.title}</Text><Text style={s.meta}>{book.author?.displayName ?? 'FOLIO Author'}</Text><Text style={s.meta}>{priceLabel(book.priceMinor, book.currency)}</Text></Pressable></View>)}</View>;
}
export function Empty({ children }: { children: React.ReactNode }) { return <Copy>{children}</Copy>; }
const s = StyleSheet.create({ grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 }, card: { gap: 5, padding: 8, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }, cover: { width: '100%', aspectRatio: 3 / 4, backgroundColor: '#E9E2D8' }, placeholder: { justifyContent: 'center', padding: 12, gap: 8 }, brand: { color: c.wine, fontWeight: '700' }, name: { color: c.ink, fontSize: 16, fontWeight: '700' }, meta: { color: c.muted, fontSize: 14 } });
