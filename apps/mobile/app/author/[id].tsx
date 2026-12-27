import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { booksApi } from '../../features/books/api';
import { BookGrid, QueryState } from '../../features/books/components';
import { Action, Copy, Heading, Screen } from '../../ui/components';
export default function Author() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ['author', id], queryFn: () => booksApi.author(id), enabled: !!id });
  return <Screen><Action secondary title="Back" onPress={() => router.back()} /><QueryState loading={q.isLoading} error={q.error} retry={() => void q.refetch()}>{q.data && <><Heading>{q.data.author.displayName}</Heading><Copy>{q.data.author.biography || 'No biography available.'}</Copy><Copy>{q.data.total} publications (up to 48 shown)</Copy><BookGrid books={q.data.items} /></>}</QueryState></Screen>;
}
