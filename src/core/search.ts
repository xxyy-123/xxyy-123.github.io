export interface SearchDoc { title: string; url: string; content: string; tags?: readonly string[]; category?: string; }
export interface HighlightPart { text: string; match: boolean; }
export interface SearchHit { doc: SearchDoc; score: number; titleParts: HighlightPart[]; snippetParts: HighlightPart[]; }
export interface SearchIndex { docs: readonly SearchDoc[]; lowered: readonly string[]; grams: Map<string, number[]>; chars: Map<string, number[]>; }
interface Prepared { doc: SearchDoc; title: string; content: string; tLow: string; mLow: string; cLow: string; }
const HTML_MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const PREPARED = new WeakMap<SearchIndex, Prepared[]>();
const stripText = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const tokenize = (q: string): string[] => [...new Set(q.trim().toLowerCase().split(/\s+/).filter(Boolean))].sort((a, b) => b.length - a.length).slice(0, 8);
const makeRe = (tokens: readonly string[]): RegExp => new RegExp(tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
const pushId = (map: Map<string, number[]>, key: string, id: number): void => {
  const list = map.get(key);
  if (!list) map.set(key, [id]); else if (list[list.length - 1] !== id) list.push(id);
};
export const escapeHtml = (raw: string): string => raw.replace(/[&<>"']/g, (ch) => HTML_MAP[ch] ?? ch);
export function normalizeSnippet(raw: string, maxLength = 160): string {
  const clean = stripText(raw);
  if (maxLength <= 0) return '';
  if (clean.length <= maxLength) return clean;
  return maxLength === 1 ? clean.slice(0, 1) : `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}
function highlightWithRe(text: string, re: RegExp): HighlightPart[] {
  if (!text) return [];
  re.lastIndex = 0;
  const parts: HighlightPart[] = [];
  let cursor = 0, m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null && m[0].length > 0) {
    if (m.index > cursor) parts.push({ text: text.slice(cursor, m.index), match: false });
    parts.push({ text: m[0], match: true });
    cursor = m.index + m[0].length;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), match: false });
  return parts;
}
export function highlightText(text: string, query: string): HighlightPart[] {
  if (!text) return [];
  const tokens = tokenize(query);
  return tokens.length === 0 ? [{ text, match: false }] : highlightWithRe(text, makeRe(tokens));
}
function prepareDoc(doc: SearchDoc): Prepared {
  const title = normalizeSnippet(doc.title, 500), content = stripText(doc.content);
  return { doc, title, content, tLow: title.toLowerCase(), mLow: `${(doc.tags ?? []).join(' ')} ${doc.category ?? ''}`.toLowerCase(), cLow: content.toLowerCase() };
}
function scorePrepared(p: Prepared, tokens: readonly string[], re: RegExp): SearchHit | null {
  let score = 0, hitPos = -1;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i], cPos = p.cLow.indexOf(t);
    const s = (p.tLow.includes(t) ? 10 : 0) + (p.mLow.includes(t) ? 6 : 0) + (cPos >= 0 ? 2 : 0);
    if (s === 0) return null;
    score += s;
    if (cPos >= 0 && (hitPos < 0 || cPos < hitPos)) hitPos = cPos;
  }
  let snippet = p.content;
  if (snippet.length > 160) {
    const start = hitPos > 53 ? hitPos - 53 : 0, prefix = start > 0 ? '…' : '', max = 160 - prefix.length;
    const tail = snippet.slice(start).trimStart();
    snippet = tail.length <= max ? `${prefix}${tail}` : `${prefix}${tail.slice(0, max - 1).trimEnd()}…`;
  }
  return { doc: p.doc, score, titleParts: highlightWithRe(p.title, re), snippetParts: highlightWithRe(snippet, re) };
}
export function searchDocs(docs: readonly SearchDoc[], query: string, limit = 20): SearchHit[] {
  const tokens = tokenize(query);
  if (tokens.length === 0 || limit <= 0) return [];
  const re = makeRe(tokens), hits: SearchHit[] = [];
  for (let i = 0; i < docs.length; i++) { const hit = scorePrepared(prepareDoc(docs[i]), tokens, re); if (hit) hits.push(hit); }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
export function buildSearchIndex(docs: readonly SearchDoc[]): SearchIndex {
  const lowered = new Array<string>(docs.length), prepared = new Array<Prepared>(docs.length);
  const grams = new Map<string, number[]>(), chars = new Map<string, number[]>();
  for (let id = 0; id < docs.length; id++) {
    const p = prepareDoc(docs[id]), text = `${p.tLow}\n${p.mLow}\n${p.cLow}`;
    prepared[id] = p; lowered[id] = text;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '\n' || ch === ' ') continue;
      pushId(chars, ch, id);
      if (i + 1 < text.length && text[i + 1] !== '\n' && text[i + 1] !== ' ') pushId(grams, text.slice(i, i + 2), id);
    }
  }
  const index: SearchIndex = { docs, lowered, grams, chars };
  PREPARED.set(index, prepared);
  return index;
}
function intersect(a: readonly number[], b: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) { out.push(a[i]); i++; j++; } else if (a[i] < b[j]) i++; else j++;
  }
  return out;
}
export function searchIndexed(index: SearchIndex, query: string, limit = 20): SearchHit[] {
  const tokens = tokenize(query);
  if (tokens.length === 0 || limit <= 0 || index.docs.length === 0) return [];
  const lists: number[][] = [];
  for (const t of tokens) {
    if (t.length === 1) { const l = index.chars.get(t); if (!l) return []; lists.push(l); }
    else for (let i = 0; i < t.length - 1; i++) { const l = index.grams.get(t.slice(i, i + 2)); if (!l) return []; lists.push(l); }
  }
  lists.sort((a, b) => a.length - b.length);
  let ids: readonly number[] = lists[0];
  for (let i = 1; i < lists.length && ids.length > 0; i++) if (lists[i] !== ids) ids = intersect(ids, lists[i]);
  const re = makeRe(tokens), prepared = PREPARED.get(index), hits: SearchHit[] = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i], hit = scorePrepared(prepared ? prepared[id] : prepareDoc(index.docs[id]), tokens, re);
    if (hit) hits.push(hit);
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
