export type TimelineWho = '全部' | '工作' | '家庭';
export type TimelineStatus = '全部' | '已完成' | '处理中';
export interface TimelineEntry { time: string; who: Exclude<TimelineWho, '全部'>; status: Exclude<TimelineStatus, '全部'>; text: string; }
export interface TimelineState { entries: readonly TimelineEntry[]; who: TimelineWho; status: TimelineStatus; page: number; pageSize: number; failed: boolean; }
export type TimelineAction =
  | { type: 'setWho'; who: TimelineWho } | { type: 'setStatus'; status: TimelineStatus }
  | { type: 'prev' } | { type: 'next' } | { type: 'fail' } | { type: 'retry' } | { type: 'reset'; initialPage?: number };
export interface TimelineView {
  filtered: readonly TimelineEntry[]; items: readonly TimelineEntry[];
  page: number; totalPages: number; totalItems: number; startIndex: number; endIndex: number;
  canPrev: boolean; canNext: boolean; empty: boolean; failed: boolean;
}
export interface TimelineIndex { buckets: Map<string, TimelineEntry[]>; all: readonly TimelineEntry[]; }
const EMPTY: readonly TimelineEntry[] = [];
export const DEFAULT_TIMELINE_ENTRIES: readonly TimelineEntry[] = [
  { time: '18:35', who: '家庭', status: '已完成', text: '周末采购清单' },
  { time: '16:20', who: '工作', status: '处理中', text: '整理评审意见' },
  { time: '10:05', who: '工作', status: '已完成', text: '确定周五交付时间' },
  { time: '08:50', who: '家庭', status: '已完成', text: '预约家电维修' },
];
export function clampPage(page: number, totalItems: number, pageSize: number): number {
  const safeSize = Math.max(1, Math.floor(pageSize)), totalPages = Math.max(1, Math.ceil(Math.max(0, totalItems) / safeSize));
  return Math.min(totalPages, Math.max(1, Number.isFinite(page) ? Math.trunc(page) : 1));
}
export const filterEntries = (entries: readonly TimelineEntry[], who: TimelineWho, status: TimelineStatus): TimelineEntry[] =>
  entries.filter((e) => (who === '全部' || e.who === who) && (status === '全部' || e.status === status));
export function createTimelineState(entries = DEFAULT_TIMELINE_ENTRIES, pageSize = 2, initialPage = 2): TimelineState {
  const safeSize = Math.max(1, Math.floor(pageSize));
  return { entries, who: '全部', status: '全部', page: clampPage(initialPage, entries.length, safeSize), pageSize: safeSize, failed: false };
}
export function reduceTimeline(state: TimelineState, action: TimelineAction): TimelineState {
  if (action.type === 'setWho') return { ...state, who: action.who, page: 1, failed: false };
  if (action.type === 'setStatus') return { ...state, status: action.status, page: 1, failed: false };
  if (action.type === 'fail') return { ...state, failed: true };
  if (action.type === 'reset') return createTimelineState(state.entries, state.pageSize, action.initialPage ?? 2);
  const total = filterEntries(state.entries, state.who, state.status).length;
  const delta = action.type === 'prev' ? -1 : action.type === 'next' ? 1 : 0;
  return { ...state, page: clampPage(state.page + delta, total, state.pageSize), failed: action.type === 'retry' ? false : state.failed };
}
const buildView = (filtered: readonly TimelineEntry[], state: Pick<TimelineState, 'page' | 'pageSize' | 'failed'>): TimelineView => {
  const safeSize = Math.max(1, Math.floor(state.pageSize)), totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize)), page = clampPage(state.page, totalItems, safeSize);
  const startIndex = (page - 1) * safeSize, items = state.failed ? [] : filtered.slice(startIndex, startIndex + safeSize);
  return {
    filtered, items, page, totalPages, totalItems, startIndex, endIndex: startIndex + items.length,
    canPrev: !state.failed && page > 1, canNext: !state.failed && page < totalPages, empty: !state.failed && totalItems === 0, failed: state.failed,
  };
};
export const selectTimelineView = (state: TimelineState): TimelineView =>
  buildView(filterEntries(state.entries, state.who, state.status), state);
export function buildTimelineIndex(entries: readonly TimelineEntry[]): TimelineIndex {
  const buckets = new Map<string, TimelineEntry[]>();
  const push = (k: string, e: TimelineEntry): void => { const b = buckets.get(k); if (b) b.push(e); else buckets.set(k, [e]); };
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    push('全部|全部', e); push(`${e.who}|全部`, e); push(`全部|${e.status}`, e); push(`${e.who}|${e.status}`, e);
  }
  return { buckets, all: entries };
}
export function queryTimelineIndexed(
  index: TimelineIndex,
  state: Pick<TimelineState, 'who' | 'status' | 'page' | 'pageSize' | 'failed'>,
): TimelineView {
  const filtered = state.who === '全部' && state.status === '全部' ? index.all : (index.buckets.get(`${state.who}|${state.status}`) ?? EMPTY);
  return buildView(filtered, state);
}
