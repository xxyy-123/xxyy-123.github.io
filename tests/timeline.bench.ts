import { bench, describe } from 'vitest';
import {
  buildTimelineIndex,
  queryTimelineIndexed,
  selectTimelineView,
  type TimelineEntry,
  type TimelineState,
} from '../src/core/timeline';

function buildEntries(count: number): TimelineEntry[] {
  const workTexts = ['整理评审意见', '确定周五交付时间', '更新接口字段校验', '核对试卷裁框日志', '同步迭代验收清单'];
  const familyTexts = ['周末采购清单', '预约家电维修', '整理书房票据', '确认体检预约时间', '补购厨房日用品'];
  const entries = new Array<TimelineEntry>(count);
  for (let i = 0; i < count; i++) {
    const who = i % 2 === 0 ? '工作' : '家庭';
    const status = i % 3 === 0 ? '处理中' : '已完成';
    const mins = (count - i) % 1440;
    const hh = String(Math.floor(mins / 60)).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    const texts = who === '工作' ? workTexts : familyTexts;
    entries[i] = { time: `${hh}:${mm}`, who, status, text: `${texts[i % texts.length]} #${i + 1}` };
  }
  return entries;
}

const entries = buildEntries(10000);
const index = buildTimelineIndex(entries);

const workInProgress: TimelineState = { entries, who: '工作', status: '处理中', page: 2, pageSize: 2, failed: false };
const familyDone: TimelineState = { entries, who: '家庭', status: '已完成', page: 3, pageSize: 10, failed: false };

for (const st of [workInProgress, familyDone, { entries, who: '全部' as const, status: '全部' as const, page: 1, pageSize: 5, failed: false }]) {
  const linear = selectTimelineView(st);
  const indexed = queryTimelineIndexed(index, st);
  if (
    linear.totalItems !== indexed.totalItems ||
    linear.totalPages !== indexed.totalPages ||
    linear.page !== indexed.page ||
    JSON.stringify(linear.items) !== JSON.stringify(indexed.items)
  ) {
    throw new Error(`Timeline benchmark parity mismatch for ${st.who}|${st.status}`);
  }
}

let sink = 0;

describe('timeline 10,000-entry dataset — filter 工作 + 处理中 (page 2, size 2)', () => {
  bench('selectTimelineView (linear filter scan)', () => {
    const view = selectTimelineView(workInProgress);
    sink ^= view.items.length + view.totalPages + view.startIndex;
  });

  bench('queryTimelineIndexed (O(1) bucket index)', () => {
    const view = queryTimelineIndexed(index, workInProgress);
    sink ^= view.items.length + view.totalPages + view.startIndex;
  });
});

describe('timeline 10,000-entry dataset — filter 家庭 + 已完成 (page 3, size 10)', () => {
  bench('selectTimelineView (linear filter scan)', () => {
    const view = selectTimelineView(familyDone);
    sink ^= view.items.length + view.totalPages + view.startIndex;
  });

  bench('queryTimelineIndexed (O(1) bucket index)', () => {
    const view = queryTimelineIndexed(index, familyDone);
    sink ^= view.items.length + view.totalPages + view.startIndex;
  });
});

void sink;
