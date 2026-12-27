import { apiRequest } from '../../api/client';
export type Named = { name: string; slug: string };
export type Book = { id: string; slug: string; title: string; subtitle: string | null; language: string; priceMinor: string | null; currency: string | null; coverUrl: string | null; author: { id: string; displayName: string } | null; publisher: { name: string; slug: string } | null; categories: Named[]; tags: Named[]; description?: string | null; isbn?: string | null; edition?: string | null; publicationDate?: string | null };
export type Page<T> = { items: T[]; page: number; pageSize: number; total: number; totalPages: number };
export type Category = Named & { description: string | null };
export type Review = { id: string; rating: number; title: string | null; body: string; authorResponse: string | null; createdAt: string };
export type Reviews = { items: Review[]; page: number; pageSize: number; total: number; averageRating: number | null };
export type LibraryItem = { id: string; status: string; sourceType: string; grantedAt: string; expiresAt: string | null; accessAvailable: boolean; accessReason: string | null; publication: { id: string; slug: string | null; title: string; subtitle: string | null; language: string; authorName: string; versionNumber: number | null }; progress: { currentAssetSequence: number; progressBasisPoints: number; lastReadAt: string } | null };
export type AuthorPage = Page<Book> & { author: { id: string; displayName: string; biography: string | null } };
export type PublisherPage = Page<Book> & { publisher: { name: string; slug: string; description: string | null; website: string | null } };
export type Filters = { q: string; category: string; language: string; sort: 'recent' | 'title' | 'featured'; page: number };
export function catalogue(f: Filters) { const p = new URLSearchParams({ page: String(f.page), pageSize: '24', sort: f.sort }); if (f.q.trim()) p.set('q', f.q.trim()); if (f.category) p.set('category', f.category); if (f.language.trim()) p.set('language', f.language.trim()); return apiRequest<Page<Book>>(`/catalogue?${p.toString()}`); }
export const booksApi = {
  categories: () => apiRequest<Category[]>('/catalogue/categories'),
  detail: (slug: string) => apiRequest<Book>(`/catalogue/${encodeURIComponent(slug)}`),
  reviews: (id: string, page: number) => apiRequest<Reviews>(`/publications/${encodeURIComponent(id)}/reviews?page=${page}`),
  library: () => apiRequest<LibraryItem[]>('/library'),
  author: (id: string) => apiRequest<AuthorPage>(`/authors/${encodeURIComponent(id)}`),
  publisher: (slug: string) => apiRequest<PublisherPage>(`/publishers/${encodeURIComponent(slug)}`),
  claim: (id: string) => apiRequest<unknown>(`/library/free/${encodeURIComponent(id)}/claim`, { method: 'POST' }),
};
// Decimal strings are formatted using integer arithmetic; no client-side price calculation.
export function priceLabel(value: string | null, currency: string | null): string {
  if (value === null || !/^\d+$/.test(value)) return 'Price unavailable';
  const n = BigInt(value); if (n === 0n) return 'Free';
  return `${currency === 'INR' ? '₹' : (currency ?? '') + ' '}${n / 100n}.${String(n % 100n).padStart(2, '0')}`;
}
