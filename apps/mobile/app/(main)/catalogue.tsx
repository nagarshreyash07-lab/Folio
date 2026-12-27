import { useState } from 'react';
import { Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { catalogue, booksApi, type Filters } from '../../features/books/api';
import { BookGrid, Empty, QueryState } from '../../features/books/components';
import { Action, Field, Heading, Screen } from '../../ui/components';
const initial: Filters = { q: '', category: '', language: '', sort: 'recent', page: 1 };
export default function Catalogue() {
  const [draft, setDraft] = useState(initial); const [filters, setFilters] = useState(initial);
  const cats = useQuery({ queryKey: ['categories'], queryFn: booksApi.categories });
  const books = useQuery({ queryKey: ['catalogue', filters], queryFn: () => catalogue(filters) });
  return <Screen><Heading>Catalogue</Heading><Field label="Search title, author or topic" value={draft.q} maxLength={100} onChangeText={q => setDraft({ ...draft, q })} /><Field label="Language code (optional)" value={draft.language} maxLength={8} autoCapitalize="none" onChangeText={language => setDraft({ ...draft, language })} />
    <QueryState loading={cats.isLoading} error={cats.error} retry={() => void cats.refetch()}><Text>Category</Text><Action secondary title={draft.category || 'All categories'} onPress={() => setDraft({ ...draft, category: '' })} /><View style={{ gap: 4 }}>{cats.data?.map(c => <Action key={c.slug} secondary={draft.category !== c.slug} title={c.name} onPress={() => setDraft({ ...draft, category: c.slug })} />)}</View></QueryState>
    {(['recent', 'featured', 'title'] as const).map(sort => <Action key={sort} secondary={draft.sort !== sort} title={`Sort: ${sort}`} onPress={() => setDraft({ ...draft, sort })} />)}
    <Action title="Apply filters" onPress={() => setFilters({ ...draft, page: 1 })} />
    <QueryState loading={books.isLoading} error={books.error} retry={() => void books.refetch()}>{books.data && <><Text>{books.data.total} publications</Text>{books.data.items.length ? <BookGrid books={books.data.items} /> : <Empty>No matching publications.</Empty>}<Action secondary title="Previous page" disabled={filters.page <= 1} onPress={() => setFilters({ ...filters, page: filters.page - 1 })} /><Text>Page {filters.page} of {Math.max(1, books.data.totalPages)}</Text><Action secondary title="Next page" disabled={filters.page >= books.data.totalPages} onPress={() => setFilters({ ...filters, page: filters.page + 1 })} /></>}</QueryState></Screen>;
}
