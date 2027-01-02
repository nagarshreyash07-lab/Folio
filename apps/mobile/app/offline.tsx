import { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { cachedUserId, useSession } from '../features/auth/session';
import { listBooks, openSection, removeBook, type OfflineBook } from '../features/offline/store';
import { emptyMarks, loadMarks, saveMarks, type PageMarks } from '../features/reader/layer';
import { Action, Copy, Field, Heading, Notice, Screen } from '../ui/components';

export default function Offline() {
  usePreventScreenCapture();
  const { user } = useSession();
  const [userId, setUserId] = useState<string | null>(null);
  const [books, setBooks] = useState<OfflineBook[]>([]);
  const [open, setOpen] = useState<OfflineBook | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { void (user ? Promise.resolve(user.id) : cachedUserId()).then(setUserId); }, [user?.id]);
  const load = useCallback(() => { if (userId) void listBooks(userId).then(setBooks).catch(() => setError('Could not read your downloads.')); }, [userId]);
  useEffect(load, [load]);

  if (open) return <Section book={open} onClose={() => { setOpen(null); load(); }} />;
  return <Screen><Heading>Downloads</Heading>
    <Copy>Saved copies are encrypted and last seven days. They renew when FOLIO is online.</Copy>
    {error ? <Notice error>{error}</Notice> : null}
    {!books.length && <Copy>Nothing saved yet. Use “Save offline” in your library.</Copy>}
    {books.map((b) => <View key={b.publicationId} style={{ gap: 6 }}>
      <Copy>{b.title} · {b.stored}/{b.assetCount} saved · renew by {new Date(b.expiresAt).toLocaleDateString()}</Copy>
      <Action title="Read" onPress={() => setOpen(b)} />
      <Action secondary title="Remove" onPress={() => Alert.alert('Remove download?', b.title, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => void removeBook(b).then(load) }])} />
    </View>)}
    <Action secondary title="Back" onPress={() => router.back()} />
  </Screen>;
}

function Section({ book, onClose }: { book: OfflineBook; onClose: () => void }) {
  const [sequence, setSequence] = useState(1);
  const [page, setPage] = useState<{ text?: string; uri?: string }>({});
  const [error, setError] = useState('');
  const [marks, setMarks] = useState<{ page: number; value: PageMarks }>({ page: 0, value: emptyMarks() });
  const [ratio, setRatio] = useState(0.707);
  useEffect(() => {
    let live = true; setPage({}); setError('');
    openSection(book, sequence).then((p) => { if (live) setPage(p); }).catch((e: Error) => { if (live) setError(e.message); });
    loadMarks(book.userId, book.publicationId, sequence).then((value) => { if (live) setMarks({ page: sequence, value }); }).catch(() => {});
    return () => { live = false; };
  }, [book, sequence]);
  const ready = marks.page === sequence;
  const persist = (value: PageMarks) => { setMarks({ page: sequence, value }); void saveMarks(book.userId, book.publicationId, sequence, value).catch(() => setError('Could not save your note.')); };
  return <View style={{ flex: 1, padding: 8, gap: 8 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      <Action secondary title="Close" onPress={onClose} />
      <Action secondary title="Previous" disabled={sequence <= 1} onPress={() => setSequence(sequence - 1)} />
      <Action secondary title="Next" disabled={sequence >= book.assetCount} onPress={() => setSequence(sequence + 1)} />
      <Action secondary title={ready && marks.value.bookmark ? 'Unbookmark' : 'Bookmark'} disabled={!ready} onPress={() => persist({ ...marks.value, bookmark: !marks.value.bookmark })} />
    </View>
    <Text>{sequence} / {book.assetCount} · {book.watermark}</Text>
    {error ? <Notice error>{error}</Notice> : null}
    <ScrollView style={{ flex: 1 }}>
      {page.uri ? <Image source={{ uri: page.uri }} cachePolicy="none" contentFit="contain" style={{ width: '100%', aspectRatio: ratio }} onLoad={(e) => { if (e.source.width && e.source.height) setRatio(e.source.width / e.source.height); }} /> : null}
      {page.text !== undefined ? <Text selectable={false} style={{ fontSize: 19, lineHeight: 30, padding: 12 }}>{page.text}</Text> : null}
    </ScrollView>
    {ready && <Field label="Private note (saved on this device)" multiline maxLength={5000} value={marks.value.note} onChangeText={(note) => persist({ ...marks.value, note })} />}
  </View>;
}
