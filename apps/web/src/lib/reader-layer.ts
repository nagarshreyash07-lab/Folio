// A reader's personal layer. It lives only in this browser and holds no manuscript text.
export type Tool = 'highlight' | 'marker' | 'pencil';
export type Stroke = { t: Tool; c: string; p: number[] }; // x,y pairs on a 0-1000 page grid
export type Layer = { bookmarks: number[]; notes: Record<number, string>; marks: Record<number, Stroke[]> };
export const emptyLayer = (): Layer => ({ bookmarks: [], notes: {}, marks: {} });

// Keyed by account, so a buyer using the same browser as the seller still starts fresh.
export const layerKey = (userId: string, bookId: string) => `folio-layer:${userId}:${bookId}`;

export function parseLayer(raw: unknown): Layer {
  const out = emptyLayer();
  const v = raw as Partial<Layer> | null;
  if (!v || typeof v !== 'object') return out;
  if (Array.isArray(v.bookmarks)) out.bookmarks = v.bookmarks.filter(Number.isInteger);
  for (const [k, n] of Object.entries(v.notes ?? {})) if (typeof n === 'string') out.notes[Number(k)] = n.slice(0, 5000);
  for (const [k, list] of Object.entries(v.marks ?? {})) if (Array.isArray(list)) {
    out.marks[Number(k)] = list.filter((s) => s && ['highlight', 'marker', 'pencil'].includes(s.t)
      && /^#[0-9a-f]{6}$/i.test(s.c) && Array.isArray(s.p) && s.p.every(Number.isFinite));
  }
  return out;
}
