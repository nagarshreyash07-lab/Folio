import * as SQLite from 'expo-sqlite';
export type Point = [number, number];
export type Stroke = { tool: 'highlight' | 'pencil'; points: Point[] };
export type PageMarks = { bookmark: boolean; note: string; strokes: Stroke[]; paragraphs: number[] };
export const emptyMarks = (): PageMarks => ({ bookmark: false, note: '', strokes: [], paragraphs: [] });
// Only user-authored annotations are stored. No asset bytes, chapter text or tokens.
let db: Promise<SQLite.SQLiteDatabase> | undefined;
function database() {
  if (!db) db = (async () => {
    const d = await SQLite.openDatabaseAsync('folio-marks.db');
    await d.execAsync('CREATE TABLE IF NOT EXISTS marks (user_id TEXT NOT NULL, book_id TEXT NOT NULL, sequence INTEGER NOT NULL, value TEXT NOT NULL, PRIMARY KEY(user_id, book_id, sequence))');
    return d;
  })().catch(e => { db = undefined; throw e; });
  return db;
}
export async function loadMarks(user: string, book: string, sequence: number): Promise<PageMarks> {
  const d = await database(); const row = await d.getFirstAsync<{ value: string }>('SELECT value FROM marks WHERE user_id=? AND book_id=? AND sequence=?', user, book, sequence);
  if (!row) return emptyMarks();
  return parse(row.value);
}
function parse(value: string): PageMarks {
  const v = JSON.parse(value) as Partial<PageMarks>;
  return { paragraphs: Array.isArray(v.paragraphs) ? v.paragraphs.filter(n => Number.isInteger(n) && n >= 0) : [], bookmark: v.bookmark === true, note: typeof v.note === 'string' ? v.note.slice(0, 5000) : '', strokes: Array.isArray(v.strokes) ? v.strokes.filter(s => s && (s.tool === 'highlight' || s.tool === 'pencil') && Array.isArray(s.points) && s.points.every(p => Array.isArray(p) && p.length === 2 && p.every(n => Number.isFinite(n) && n >= 0 && n <= 1000))) : [] };
}
export async function saveMarks(user: string, book: string, sequence: number, value: PageMarks) {
  const d = await database(); await d.runAsync('INSERT OR REPLACE INTO marks (user_id,book_id,sequence,value) VALUES (?,?,?,?)', user, book, sequence, JSON.stringify(value));
}
/** Pages that carry a bookmark, note or mark, for jumping back to them. */
export async function listMarks(user: string, book: string): Promise<{ sequence: number; marks: PageMarks }[]> {
  const d = await database(); const rows = await d.getAllAsync<{ sequence: number; value: string }>('SELECT sequence, value FROM marks WHERE user_id=? AND book_id=? ORDER BY sequence', user, book);
  return rows.map(r => ({ sequence: r.sequence, marks: parse(r.value) })).filter(({ marks: m }) => m.bookmark || m.note || m.strokes.length || m.paragraphs.length);
}
