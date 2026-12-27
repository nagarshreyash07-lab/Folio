import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { booksApi } from '../../features/books/api';
import { BookGrid, QueryState } from '../../features/books/components';
import { Action, Copy, Heading, Screen } from '../../ui/components';
export default function Publisher() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const q = useQuery({ queryKey: ['publisher', slug], queryFn: () => booksApi.publisher(slug), enabled: !!slug });
  return <Screen><Action secondary title="Back" onPress={() => router.back()} /><QueryState loading={q.isLoading} error={q.error} retry={() => void q.refetch()}>{q.data && <><Heading>{q.data.publisher.name}</Heading><Copy>{q.data.publisher.description || 'No description available.'}</Copy><Copy>{q.data.total} publications (up to 48 shown)</Copy><BookGrid books={q.data.items} /></>}</QueryState></Screen>;
}
