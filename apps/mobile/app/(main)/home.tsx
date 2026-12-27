import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../../features/auth/session';
import { booksApi } from '../../features/books/api';
import { QueryState } from '../../features/books/components';
import { Action, Copy, Heading, Screen } from '../../ui/components';
export default function Home() {
  const { user } = useSession();
  const library = useQuery({ queryKey: ['library', user?.id], queryFn: booksApi.library, enabled: !!user });
  const recent = (library.data ?? []).filter(i => i.accessAvailable && i.progress).sort((a, b) => (b.progress?.lastReadAt ?? '').localeCompare(a.progress?.lastReadAt ?? ''))[0];
  return <Screen><Heading>FOLIO</Heading><Copy>Signed in as {user?.email}</Copy><Heading>Continue reading</Heading>
    <QueryState loading={library.isLoading} error={library.error} retry={() => void library.refetch()}>{recent ? <><Copy>{recent.publication.title} · {recent.publication.authorName}</Copy><Action title="Continue reading" onPress={() => router.push({ pathname: '/read/[id]', params: { id: recent.publication.id } })} /></> : <Copy>No recent reading yet.</Copy>}</QueryState>
    <Action secondary title="Open catalogue" onPress={() => router.push('/catalogue')} /><Action secondary title="Open library" onPress={() => router.push('/library')} />
  </Screen>;
}
