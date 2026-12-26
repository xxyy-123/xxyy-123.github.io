import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contrastRatio, parseHex, relativeLuminance } from '../src/core/contrast';
import {
  indexInkRows,
  isInkPixel,
  planCrop,
  planCropIndexed,
  planCropLegacy,
  type CropImage,
  type CropSignals,
} from '../src/core/crop';
import {
  EXAM_GUARD_CASES,
  evaluateSubmission,
  getOptionVisualState,
  getOriginalPageAccess,
  nextExamTab,
  validateBlankAnswerWrite,
  type BlankItem,
  type ExamLabTab,
} from '../src/core/exam-guard';
import {
  applyGuardEvent,
  auditLedgerLegacy,
  buildGuardIndex,
  createGuardState,
  DEFAULT_GUARD_EVENTS,
  queryGuardIndexed,
  replayLedgerLegacy,
  simulateStopHook,
  verifyLedgerIntegrity,
  type GuardEvent,
  type GuardState,
} from '../src/core/guard-sim';
import {
  buildCleanReturnUrl,
  formatStableSpeedup,
  getShortcutHint,
  isActiveNav,
  nextRevealState,
  normalizePath,
  type RevealEvent,
  type RevealState,
} from '../src/core/navigation';
import {
  isOpeningBlocking,
  nextOpeningState,
  shouldPlayOpening,
  type OpeningEvent,
  type OpeningState,
} from '../src/core/opening';
import {
  buildSearchIndex,
  escapeHtml,
  highlightText,
  normalizeSnippet,
  searchDocs,
  searchIndexed,
  type SearchDoc,
} from '../src/core/search';
import {
  buildTimelineIndex,
  clampPage,
  createTimelineState,
  DEFAULT_TIMELINE_ENTRIES,
  filterEntries,
  queryTimelineIndexed,
  reduceTimeline,
  selectTimelineView,
  type TimelineAction,
  type TimelineEntry,
  type TimelineState,
  type TimelineStatus,
  type TimelineWho,
} from '../src/core/timeline';
import { CONTRAST_PAIRS, THEME_TOKENS, type ThemeMode } from '../src/core/tokens';
import { NAV_ITEMS, PROJECT_CATEGORIES, PROJECTS } from '../src/data/site';

const toHex = (r: number, g: number, b: number): string =>
  `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;

const arbRgb = fc.tuple(fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 }));
const arbSegment = fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,12}$/);
const arbWho = fc.constantFrom<TimelineWho>('全部', '工作', '家庭');
const arbStatus = fc.constantFrom<TimelineStatus>('全部', '已完成', '处理中');
const arbEntry: fc.Arbitrary<TimelineEntry> = fc.record({
  time: fc.tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 })).map(
    ([h, m]) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
  ),
  who: fc.constantFrom<'工作' | '家庭'>('工作', '家庭'),
  status: fc.constantFrom<'已完成' | '处理中'>('已完成', '处理中'),
  text: fc.string({ minLength: 1, maxLength: 24 }),
});

describe('B3/B4 WCAG contrast & theme token invariants', () => {
  it('contrastRatio is symmetric, reflexive, bounded in [1, 21], and parseHex handles formats consistently', () => {
    fc.assert(
      fc.property(arbRgb, arbRgb, ([r1, g1, b1], [r2, g2, b2]) => {
        const h1 = toHex(r1, g1, b1);
        const h2 = toHex(r2, g2, b2);
        const ab = contrastRatio(h1, h2);
        const ba = contrastRatio(h2, h1);
        expect(Math.abs(ab - ba)).toBeLessThan(1e-12);
        expect(ab).toBeGreaterThanOrEqual(1);
        expect(ab).toBeLessThanOrEqual(21 + 1e-12);
        expect(contrastRatio(h1, h1)).toBeCloseTo(1, 12);
        expect(parseHex(h1)).toEqual([r1, g1, b1]);
        expect(parseHex(h1.slice(1).toUpperCase())).toEqual([r1, g1, b1]);
      }),
      { numRuns: 300 },
    );
  });

  it('relativeLuminance is monotone in every RGB channel and all THEME_TOKENS pairs meet >= 4.5:1', () => {
    fc.assert(
      fc.property(
        arbRgb,
        fc.integer({ min: 0, max: 2 }),
        fc.integer({ min: 0, max: 255 }),
        ([r, g, b], ch, delta) => {
          const base = [r, g, b] as [number, number, number];
          const raised = [...base] as [number, number, number];
          raised[ch] = Math.min(255, base[ch] + delta);
          expect(relativeLuminance(toHex(...raised))).toBeGreaterThanOrEqual(relativeLuminance(toHex(...base)) - 1e-15);
        },
      ),
      { numRuns: 300 },
    );
    for (const mode of ['light', 'dark'] as ThemeMode[]) {
      for (const pair of CONTRAST_PAIRS) {
        expect(contrastRatio(THEME_TOKENS[mode][pair.bg], THEME_TOKENS[mode][pair.fg])).toBeGreaterThanOrEqual(pair.min);
      }
    }
  });
});

describe('B5 reveal state machine monotonicity', () => {
  const rank: Record<RevealState, number> = { hidden: 0, entering: 1, visible: 2 };
  const arbState = fc.constantFrom<RevealState>('hidden', 'entering', 'visible');
  const arbEvent = fc.constantFrom<RevealEvent>('enter', 'leave', 'settled', 'fallback', 'reduce-motion');

  it('never regresses rank (visible -> hidden and entering -> hidden are impossible)', () => {
    fc.assert(
      fc.property(arbState, fc.array(arbEvent, { maxLength: 40 }), (initial, events) => {
        let cur = initial;
        for (const ev of events) {
          const next = nextRevealState(cur, ev);
          expect(rank[next]).toBeGreaterThanOrEqual(rank[cur]);
          if (cur === 'visible') expect(next).toBe('visible');
          cur = next;
        }
      }),
      { numRuns: 300 },
    );
  });

  it('any settling/fallback/reduce-motion event absorbs permanently into visible', () => {
    fc.assert(
      fc.property(
        arbState,
        fc.array(arbEvent, { maxLength: 15 }),
        fc.constantFrom<RevealEvent>('settled', 'fallback', 'reduce-motion'),
        fc.array(arbEvent, { maxLength: 20 }),
        (initial, prefix, settle, suffix) => {
          let cur = initial;
          for (const ev of [...prefix, settle, ...suffix]) cur = nextRevealState(cur, ev);
          expect(cur).toBe('visible');
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('B6 search XSS escaping, snippet spacing, and highlight reconstruction', () => {
  it('escapeHtml eliminates all raw HTML delimiters and unsafe ampersands', () => {
    const arbPayload = fc.oneof(
      fc.string({ maxLength: 120 }),
      fc.tuple(fc.string({ maxLength: 30 }), fc.constantFrom('<script>', '"><img src=x onerror=alert(1)>', "' OR '1'='1", '&lt;')).map(
        ([a, b]) => `${a}${b}`,
      ),
    );
    fc.assert(
      fc.property(arbPayload, (raw) => {
        const escaped = escapeHtml(raw);
        expect(escaped).not.toMatch(/[<>"']/);
        expect(escaped.replace(/&(amp|lt|gt|quot|#39);/g, '')).not.toContain('&');
      }),
      { numRuns: 300 },
    );
  });

  it('normalizeSnippet separates tag-wrapped tokens without concatenation and enforces maxLength', () => {
    const arbWord = fc.stringMatching(/^[a-zA-Z0-9_-]{1,12}$/);
    fc.assert(
      fc.property(
        fc.array(arbWord, { minLength: 2, maxLength: 8 }),
        fc.integer({ min: 5, max: 160 }),
        (words, maxLen) => {
          const html = words.map((w, i) => (i % 2 === 0 ? `<p>${w}</p>` : `<pre><code>${w}</code></pre>`)).join('');
          const full = normalizeSnippet(html, 500);
          expect(full).toBe(words.join(' '));
          expect(full).not.toMatch(/[<>\n\r\t]/);
          expect(full).not.toContain('  ');
          const bounded = normalizeSnippet(html, maxLen);
          expect(bounded.length).toBeLessThanOrEqual(maxLen);
        },
      ),
      { numRuns: 250 },
    );
  });

  it('highlightText reconstructs exact text with bounded non-empty parts for any text/query including regex metachars', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 100 }), fc.string({ maxLength: 40 }), (text, query) => {
        const parts = highlightText(text, query);
        expect(parts.map((p) => p.text).join('')).toBe(text);
        expect(parts.length).toBeLessThanOrEqual(2 * text.length + 1);
        for (const p of parts) {
          expect(p.text.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('searchDocs ranks non-increasingly, obeys limit, and reconstructs clean HTML-free highlights', () => {
    const arbDoc: fc.Arbitrary<SearchDoc> = fc.record({
      title: fc.string({ minLength: 1, maxLength: 30 }),
      url: arbSegment.map((s) => `/${s}/`),
      content: fc.array(fc.stringMatching(/^[a-zA-Z0-9]{1,10}$/), { minLength: 1, maxLength: 15 }).map((w) =>
        w.map((t) => `<p>${t}</p>`).join(''),
      ),
      tags: fc.array(fc.stringMatching(/^[a-z0-9]{1,8}$/), { maxLength: 4 }),
      category: fc.constantFrom('AI', 'Web', '笔记'),
    });
    fc.assert(
      fc.property(
        fc.array(arbDoc, { minLength: 1, maxLength: 12 }),
        fc.stringMatching(/^[a-zA-Z0-9 ]{1,16}$/),
        fc.integer({ min: 1, max: 10 }),
        (docs, query, limit) => {
          const hits = searchDocs(docs, query, limit);
          expect(hits.length).toBeLessThanOrEqual(limit);
          for (let i = 1; i < hits.length; i++) {
            expect(hits[i - 1].score).toBeGreaterThanOrEqual(hits[i].score);
          }
          for (const hit of hits) {
            const snippet = hit.snippetParts.map((p) => p.text).join('');
            expect(snippet.length).toBeLessThanOrEqual(160);
            expect(snippet).not.toMatch(/<\/?[a-z]+>/i);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('B7 navigation path normalization & segment-boundary matching', () => {
  it('normalizePath is idempotent and canonical for arbitrary strings', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (raw) => {
        const norm = normalizePath(raw);
        expect(norm.startsWith('/')).toBe(true);
        expect(norm).not.toContain('//');
        expect(norm).not.toContain('?');
        expect(norm).not.toContain('#');
        if (norm !== '/') expect(norm.endsWith('/')).toBe(false);
        expect(normalizePath(norm)).toBe(norm);
      }),
      { numRuns: 300 },
    );
  });

  it('isActiveNav matches exact/descendant segments and rejects sibling-prefix collisions', () => {
    fc.assert(
      fc.property(arbSegment, arbSegment, (seg, ext) => {
        expect(isActiveNav(`/${seg}/`, `/${seg}/`)).toBe(true);
        expect(isActiveNav(`/${seg}/${ext}/`, `/${seg}/`)).toBe(true);
        expect(isActiveNav(`/${seg}${ext}/`, `/${seg}/`)).toBe(false);
        expect(isActiveNav(`/${seg}/`, '/')).toBe(false);
        expect(isActiveNav('/', '/')).toBe(true);
      }),
      { numRuns: 300 },
    );
  });
});

describe('B8 crop RGB/red-ink detection, canvas clamping, and indexed equivalence', () => {
  it('isInkPixel catches dark and red/orange annotations missed by R>155 and is monotone in alpha', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 156, max: 255 }),
        fc.integer({ min: 0, max: 80 }),
        fc.integer({ min: 0, max: 80 }),
        (r, g, b) => {
          const luma = 299 * r + 587 * g + 114 * b;
          if (luma < 175000) {
            expect(isInkPixel(r, g, b, 255)).toBe(true);
            expect(r > 155).toBe(true);
          }
          expect(isInkPixel(r, g, b, 0)).toBe(false);
        },
      ),
      { numRuns: 300 },
    );
    fc.assert(
      fc.property(
        arbRgb,
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        ([r, g, b], a1, a2) => {
          const lo = Math.min(a1, a2);
          const hi = Math.max(a1, a2);
          if (isInkPixel(r, g, b, lo)) expect(isInkPixel(r, g, b, hi)).toBe(true);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('planCrop and planCropIndexed are identical, stay within canvas bounds, and strictly separate trimmed gaps', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 60, max: 140 }),
        fc.integer({ min: 70, max: 120 }),
        fc.integer({ min: 4, max: 28 }),
        fc.integer({ min: 1, max: 35 }),
        fc.integer({ min: 0, max: 2 }),
        fc.integer({ min: 10, max: 59 }),
        (width, height, q1End, gap, colorKind, initRatio) => {
          const data = new Uint8ClampedArray(width * height * 4).fill(255);
          const [r, g, b] = colorKind === 0 ? [20, 24, 22] : colorKind === 1 ? [220, 35, 30] : [230, 95, 20];
          const q1Right = Math.min(width - 1, initRatio + 25);
          for (let y = 2; y <= q1End; y++) {
            const p = (y * width + q1Right) << 2;
            data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;
          }
          const q2Start = q1End + gap;
          if (q2Start < height - 2) {
            for (let y = q2Start; y < Math.min(height, q2Start + 8); y++) {
              const p = (y * width + Math.min(width - 1, 20)) << 2;
              data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;
            }
          }
          const img: CropImage = { width, height, data };
          const signals: CropSignals = {
            inlineAnswer: false,
            initialWidth: Math.min(width, initRatio),
            firstExcludedRow: Math.min(height - 1, q1End + 1),
          };
          const cold = planCrop(img, signals);
          const indexed = planCropIndexed(indexInkRows(img), signals);
          expect(cold).toEqual(indexed);
          expect(cold.width).toBeGreaterThanOrEqual(signals.initialWidth);
          expect(cold.width).toBeLessThanOrEqual(width);
          expect(cold.height).toBeGreaterThanOrEqual(1);
          expect(cold.height).toBeLessThanOrEqual(height);
          if (q2Start < height - 2 && gap >= 24) {
            expect(cold.trimmed).toBe(true);
            expect(cold.height).toBeGreaterThan(q1End);
            expect(cold.height).toBeLessThan(q2Start);
          } else {
            expect(cold.trimmed).toBe(false);
            expect(cold.height).toBe(height);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('rejects out-of-bounds signals where legacy overflows canvas width', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 20, max: 120 }),
        fc.integer({ min: 20, max: 80 }),
        fc.integer({ min: 1, max: 100 }),
        (width, height, overflow) => {
          const img: CropImage = { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
          const badSignals: CropSignals = { inlineAnswer: false, initialWidth: width + overflow, firstExcludedRow: 0 };
          expect(planCropLegacy(img, badSignals).width).toBeGreaterThan(width);
          expect(() => planCrop(img, badSignals)).toThrow(RangeError);
          expect(() => planCropIndexed(indexInkRows(img), badSignals)).toThrow(RangeError);
          expect(() => planCrop(img, { inlineAnswer: true, initialWidth: width, firstExcludedRow: 0 })).toThrow(RangeError);
        },
      ),
      { numRuns: 150 },
    );
  });
});

describe('B9 timeline state machine model check & pagination partition union', () => {
  type Model = { entries: readonly TimelineEntry[]; pageSize: number };
  type Real = { state: TimelineState };

  const assertViewInvariants = (state: TimelineState): void => {
    const view = selectTimelineView(state);
    const expectedFiltered = filterEntries(state.entries, state.who, state.status);
    const expectedTotalPages = Math.max(1, Math.ceil(expectedFiltered.length / state.pageSize));
    expect(state.page).toBeGreaterThanOrEqual(1);
    expect(state.page).toBeLessThanOrEqual(expectedTotalPages);
    expect(view.page).toBe(state.page);
    expect(view.totalPages).toBe(expectedTotalPages);
    expect(view.totalItems).toBe(expectedFiltered.length);
    if (state.failed) {
      expect(view.items).toEqual([]);
      expect(view.canPrev).toBe(false);
      expect(view.canNext).toBe(false);
      expect(view.empty).toBe(false);
    } else {
      const start = (state.page - 1) * state.pageSize;
      expect(view.items).toEqual(expectedFiltered.slice(start, start + state.pageSize));
      expect(view.items.length).toBeLessThanOrEqual(state.pageSize);
      expect(view.canPrev).toBe(state.page > 1);
      expect(view.canNext).toBe(state.page < expectedTotalPages);
      expect(view.empty).toBe(expectedFiltered.length === 0);
    }
  };

  class TimelineCommand implements fc.Command<Model, Real> {
    constructor(readonly action: TimelineAction) {}
    check = (): boolean => true;
    run(_m: Model, r: Real): void {
      r.state = reduceTimeline(r.state, this.action);
      if (this.action.type === 'setWho' || this.action.type === 'setStatus') {
        expect(r.state.page).toBe(1);
        expect(r.state.failed).toBe(false);
      }
      assertViewInvariants(r.state);
    }
    toString = (): string => JSON.stringify(this.action);
  }

  const arbCommand = fc.oneof(
    arbWho.map((who) => new TimelineCommand({ type: 'setWho', who })),
    arbStatus.map((status) => new TimelineCommand({ type: 'setStatus', status })),
    fc.constant(new TimelineCommand({ type: 'prev' })),
    fc.constant(new TimelineCommand({ type: 'next' })),
    fc.constant(new TimelineCommand({ type: 'fail' })),
    fc.constant(new TimelineCommand({ type: 'retry' })),
    fc.integer({ min: -3, max: 15 }).map((initialPage) => new TimelineCommand({ type: 'reset', initialPage })),
  );

  it('preserves pagination & failure invariants across arbitrary fc.commands sequences for N in 0..80', () => {
    fc.assert(
      fc.property(
        fc.array(arbEntry, { minLength: 0, maxLength: 80 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: -5, max: 20 }),
        fc.commands([arbCommand], { maxCommands: 30 }),
        (entries, pageSize, initialPage, cmds) => {
          const initial = createTimelineState(entries, pageSize, initialPage);
          assertViewInvariants(initial);
          fc.modelRun(() => ({ model: { entries, pageSize }, real: { state: initial } }), cmds);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('partitions filtered entries completely and disjointly across pages 1..totalPages', () => {
    fc.assert(
      fc.property(
        fc.array(arbEntry, { minLength: 0, maxLength: 80 }),
        arbWho,
        arbStatus,
        fc.integer({ min: 1, max: 15 }),
        (entries, who, status, pageSize) => {
          const filtered = filterEntries(entries, who, status);
          const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
          const collected: TimelineEntry[] = [];
          for (let page = 1; page <= totalPages; page++) {
            const view = selectTimelineView({ entries, who, status, page, pageSize, failed: false });
            collected.push(...view.items);
          }
          expect(collected).toEqual(filtered);
          expect(clampPage(999, filtered.length, pageSize)).toBe(totalPages);
          expect(clampPage(-999, filtered.length, pageSize)).toBe(1);
        },
      ),
      { numRuns: 200 },
    );
    expect(DEFAULT_TIMELINE_ENTRIES).toHaveLength(4);
    const demoReset = reduceTimeline(createTimelineState(), { type: 'setWho', who: '工作' });
    expect(selectTimelineView(demoReset).page).toBe(1);
    expect(selectTimelineView(demoReset).items).toHaveLength(2);
  });
});

describe('B10 single-source project schema & clean return URL', () => {
  it('buildCleanReturnUrl never ends with trailing # and always produces clean canonical paths', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (raw) => {
        const clean = buildCleanReturnUrl(raw);
        expect(clean.startsWith('/')).toBe(true);
        expect(clean.endsWith('#')).toBe(false);
        const [pathPart] = clean.split('#', 1);
        expect(pathPart).not.toContain('//');
        expect(pathPart?.endsWith('/')).toBe(true);
      }),
      { numRuns: 300 },
    );
    expect(buildCleanReturnUrl('/projects/#')).toBe('/projects/');
    expect(buildCleanReturnUrl('/projects/###')).toBe('/projects/');
    expect(buildCleanReturnUrl('/projects/#review')).toBe('/projects/#review');
  });

  it('PROJECTS and NAV_ITEMS satisfy single-source schema invariants', () => {
    const ids = new Set(PROJECTS.map((p) => p.id));
    const orders = new Set(PROJECTS.map((p) => p.order));
    expect(ids.size).toBe(PROJECTS.length);
    expect(orders.size).toBe(PROJECTS.length);
    for (const p of PROJECTS) {
      expect(PROJECT_CATEGORIES).toContain(p.category);
      if (p.demo) {
        expect(buildCleanReturnUrl(p.demo)).toBe(p.demo);
        expect(p.demo.endsWith('#')).toBe(false);
      }
      if (p.repo) expect(p.repo.startsWith('https://')).toBe(true);
    }
    for (const a of NAV_ITEMS) {
      expect(isActiveNav(a.href, a.href)).toBe(true);
      for (const b of NAV_ITEMS) {
        if (a.href !== b.href) expect(isActiveNav(a.href, b.href)).toBe(false);
      }
    }
  });
});

describe('B12 OpeningFSM absorption, non-blocking, and bounded reachability', () => {
  const rank: Record<OpeningState, number> = { idle: 0, playing: 1, done: 2 };
  const arbOpeningState = fc.constantFrom<OpeningState>('idle', 'playing', 'done');
  const arbOpeningEvent = fc.constantFrom<OpeningEvent>('start', 'complete', 'skip', 'timeout', 'reduced-motion', 'already-seen');
  const arbExitEvent = fc.constantFrom<OpeningEvent>('complete', 'skip', 'timeout', 'reduced-motion', 'already-seen');

  it('done is strictly absorbing, rank never decreases, and shouldPlayOpening respects seen & reducedMotion', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), (seen, reduced) => {
        expect(shouldPlayOpening(seen, reduced)).toBe(!seen && !reduced);
      }),
      { numRuns: 100 },
    );
    fc.assert(
      fc.property(arbOpeningState, fc.array(arbOpeningEvent, { maxLength: 40 }), (initial, events) => {
        let cur = initial;
        for (const ev of events) {
          const next = nextOpeningState(cur, ev);
          expect(rank[next]).toBeGreaterThanOrEqual(rank[cur]);
          if (cur === 'done') expect(next).toBe('done');
          expect(isOpeningBlocking(next)).toBe(next === 'playing');
          cur = next;
        }
      }),
      { numRuns: 300 },
    );
  });

  it('any exit event (timeout/skip/reduced-motion/already-seen/complete) immediately unblocks and absorbs to done', () => {
    fc.assert(
      fc.property(
        arbOpeningState,
        fc.array(arbOpeningEvent, { maxLength: 10 }),
        arbExitEvent,
        fc.array(arbOpeningEvent, { maxLength: 20 }),
        (initial, prefix, exit, suffix) => {
          let cur = initial;
          for (const ev of prefix) cur = nextOpeningState(cur, ev);
          cur = nextOpeningState(cur, exit);
          expect(cur).toBe('done');
          expect(isOpeningBlocking(cur)).toBe(false);
          for (const ev of suffix) cur = nextOpeningState(cur, ev);
          expect(cur).toBe('done');
          expect(isOpeningBlocking(cur)).toBe(false);
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('B14 inverted 2-gram search index exact equivalence', () => {
  const arbPiece = fc.constantFrom(
    '试卷复核', '时间线分页', 'AgentArts', 'RapidOCR', 'TypeScript', 'Astro', 'Z3', 'a', 'b', '卷', 'C++', 'node.js', 'AI-Tool', '123',
  );
  const arbMixedText = fc.array(fc.oneof(arbPiece, fc.string({ maxLength: 10 })), { minLength: 1, maxLength: 12 }).map((parts) =>
    parts.map((p, i) => (i % 3 === 0 ? `<p>${p}</p>` : p)).join(' '),
  );
  const arbDoc: fc.Arbitrary<SearchDoc> = fc.record({
    title: arbMixedText,
    url: arbSegment.map((s) => `/${s}/`),
    content: arbMixedText,
    tags: fc.array(arbPiece, { maxLength: 4 }),
    category: fc.constantFrom('AI 应用', '开发工具', 'Web 应用', '产品与前端', ''),
  });

  it('searchIndexed(buildSearchIndex(docs), q, limit) equals searchDocs(docs, q, limit) identically', () => {
    const arbQuery = fc.oneof(
      fc.constant(''),
      fc.constant('   '),
      arbPiece,
      arbPiece.map((p) => p.slice(0, 1)),
      arbPiece.map((p) => p.slice(1, 3)),
      fc.tuple(arbPiece, arbPiece).map(([a, b]) => `${a.toLowerCase()}  ${b.toUpperCase()}`),
      fc.string({ maxLength: 20 }),
    );
    fc.assert(
      fc.property(
        fc.array(arbDoc, { minLength: 0, maxLength: 30 }),
        arbQuery,
        fc.integer({ min: 0, max: 25 }),
        (docs, query, limit) => {
          const idx = buildSearchIndex(docs);
          expect(searchIndexed(idx, query, limit)).toEqual(searchDocs(docs, query, limit));
        },
      ),
      { numRuns: 250 },
    );
  });
});

describe('B15 expanded gold/goldText token palette WCAG AA compliance', () => {
  it('passes >= 4.5:1 across all 28 mode x pair combinations including goldText on every surface', () => {
    expect(CONTRAST_PAIRS).toHaveLength(14);
    let checked = 0;
    for (const mode of ['light', 'dark'] as ThemeMode[]) {
      for (const pair of CONTRAST_PAIRS) {
        expect(contrastRatio(THEME_TOKENS[mode][pair.bg], THEME_TOKENS[mode][pair.fg])).toBeGreaterThanOrEqual(pair.min);
        checked++;
      }
    }
    expect(checked).toBe(28);
    expect(contrastRatio(THEME_TOKENS.light.paper, THEME_TOKENS.light.gold)).toBeLessThan(4.5);
    expect(contrastRatio(THEME_TOKENS.light.paper, THEME_TOKENS.light.goldText)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('B16 TimelineIndex O(1) bucket exact equivalence & partition conservation', () => {
  it('queryTimelineIndexed(buildTimelineIndex(entries), state) equals selectTimelineView identically for N in 0..150', () => {
    fc.assert(
      fc.property(
        fc.array(arbEntry, { minLength: 0, maxLength: 150 }),
        arbWho,
        arbStatus,
        fc.integer({ min: -5, max: 30 }),
        fc.integer({ min: 1, max: 20 }),
        fc.boolean(),
        (entries, who, status, page, pageSize, failed) => {
          const index = buildTimelineIndex(entries);
          const state: TimelineState = { entries, who, status, page, pageSize, failed };
          expect(queryTimelineIndexed(index, state)).toEqual(selectTimelineView(state));
        },
      ),
      { numRuns: 250 },
    );
  });

  it('conserves total entry counts across all disjoint (who, status) bucket partitions', () => {
    fc.assert(
      fc.property(fc.array(arbEntry, { minLength: 0, maxLength: 150 }), (entries) => {
        const index = buildTimelineIndex(entries);
        const len = (k: string): number => index.buckets.get(k)?.length ?? 0;
        const atomicSum = len('工作|已完成') + len('工作|处理中') + len('家庭|已完成') + len('家庭|处理中');
        expect(atomicSum).toBe(entries.length);
        expect(len('工作|全部') + len('家庭|全部')).toBe(entries.length);
        expect(len('全部|已完成') + len('全部|处理中')).toBe(entries.length);
        expect(len('全部|全部')).toBe(entries.length);
      }),
      { numRuns: 200 },
    );
  });
});

describe('B17 SWAR 4-word white-skip exact bit parity', () => {
  const arbByte = fc.oneof(fc.constant(255), fc.integer({ min: 0, max: 255 }));
  const arbRgba = fc.tuple(arbByte, arbByte, arbByte, arbByte);

  it('(u0 & u1 & u2 & u3) === -1 iff all 4 RGBA lanes are opaque pure white (255,255,255,255)', () => {
    fc.assert(
      fc.property(fc.tuple(arbRgba, arbRgba, arbRgba, arbRgba), (lanes) => {
        const bytes = new Uint8Array(16);
        for (let i = 0; i < 4; i++) {
          const [r, g, b, a] = lanes[i];
          bytes[i * 4] = r; bytes[i * 4 + 1] = g; bytes[i * 4 + 2] = b; bytes[i * 4 + 3] = a;
        }
        const words = new Uint32Array(bytes.buffer);
        const swarAllWhite = (words[0] & words[1] & words[2] & words[3]) === -1;
        const exactAllWhite = lanes.every(([r, g, b, a]) => r === 255 && g === 255 && b === 255 && a === 255);
        expect(swarAllWhite).toBe(exactAllWhite);
      }),
      { numRuns: 300 },
    );
  });
});

describe('B20 exam-guard unverified safety, anti-spoiler gate, and blank write validation', () => {
  const arbChoice = fc.constantFrom('A', 'B', 'C', 'D', 'a', 'b');
  const arbPicks = fc.array(arbChoice, { minLength: 0, maxLength: 6 });

  it('guard mode never adds unverified/empty-ref submissions to Wrong Book while naive mode does', () => {
    fc.assert(
      fc.property(
        arbPicks,
        fc.oneof(fc.constant(null), fc.constant<readonly string[]>([]), fc.array(arbChoice, { minLength: 1, maxLength: 4 })),
        fc.constantFrom<'unverified' | 'verified'>('unverified', 'verified'),
        (picks, ref, status) => {
          const isUnready = status === 'unverified' || !ref || ref.length === 0;
          const guarded = evaluateSubmission(picks, ref, status, 'guard');
          const naive = evaluateSubmission(picks, ref, status, 'naive');
          if (isUnready) {
            expect(guarded.state).toBe('pending_verification');
            expect(guarded.verdict).toBe('pending');
            expect(guarded.addToWrongBook).toBe(false);
            expect(naive.state).toBe('graded');
            expect(naive.verdict).toBe('wrong');
            expect(naive.addToWrongBook).toBe(true);
          } else {
            expect(guarded).toEqual(naive);
            expect(guarded.state).toBe('graded');
            expect(guarded.addToWrongBook).toBe(guarded.verdict !== 'correct');
          }
        },
      ),
      { numRuns: 250 },
    );
  });

  it('getOriginalPageAccess never leaks marked_evidence before submission', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), (submitted, hasClean) => {
        const access = getOriginalPageAccess(submitted, hasClean);
        expect(access.spoilerSafe).toBe(true);
        if (!submitted) {
          expect(access.view).not.toBe('marked_evidence');
          expect(access.view).toBe(hasClean ? 'clean_crop' : 'spoiler_locked');
        } else {
          expect(access.view).toBe('marked_evidence');
        }
      }),
      { numRuns: 100 },
    );
  });

  it('validateBlankAnswerWrite enforces all 6 write invariants across arbitrary blank payloads', () => {
    const arbBlank: fc.Arbitrary<BlankItem> = fc.record({
      index: fc.integer({ min: 0, max: 6 }),
      value: fc.oneof(fc.constant(''), fc.constant('   '), fc.stringMatching(/^[a-z0-9_+ ]{1,8}$/)),
    });
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.integer({ min: 1, max: 4 }),
        fc.array(arbBlank, { minLength: 0, maxLength: 5 }),
        fc.boolean(),
        (verified, expectedCount, blanks, withStudentFields) => {
          const existing = { verified, blanks: [{ index: 1, value: 'keep' }] };
          const extraFields = withStudentFields ? { studentAnswer: 'leak', studentId: 's1' } : undefined;
          const res = validateBlankAnswerWrite(existing, { expectedCount, blanks, extraFields });
          if (verified) {
            expect(res.ok).toBe(false);
            expect(res.code).toBe('VERIFIED_PROTECTED');
            expect(res.record).toBe(existing);
          } else if (blanks.length < expectedCount) {
            expect(res.ok).toBe(false);
            expect(res.code).toBe('MISSING_BLANK');
          } else if (blanks.some((b) => b.value.trim().length === 0)) {
            expect(res.ok).toBe(false);
            expect(res.code).toBe('EMPTY_BLANK');
          } else {
            const sortedIdx = blanks.map((b) => b.index).sort((a, b) => a - b);
            const contiguous = sortedIdx.length === expectedCount && sortedIdx.every((v, i) => v === i + 1);
            if (!contiguous) {
              expect(res.ok).toBe(false);
              expect(res.code).toBe('NON_CONTIGUOUS');
            } else {
              expect(res.ok).toBe(true);
              expect(res.code).toBe('ACCEPTED');
              expect(res.record.verified).toBe(false);
              expect(res.record.blanks.map((b) => b.index)).toEqual(Array.from({ length: expectedCount }, (_, i) => i + 1));
              expect(res.strippedFields).toEqual(withStudentFields ? ['studentAnswer', 'studentId'] : []);
              expect('studentAnswer' in res.record).toBe(false);
            }
          }
        },
      ),
      { numRuns: 250 },
    );
    expect(EXAM_GUARD_CASES).toHaveLength(6);
    for (const c of EXAM_GUARD_CASES) {
      const res = validateBlankAnswerWrite(c.existing, c.payload);
      expect(res.ok).toBe(c.expectedOk);
      expect(res.code).toBe(c.expectedCode);
    }
    const filterCase = validateBlankAnswerWrite(EXAM_GUARD_CASES[5].existing, EXAM_GUARD_CASES[5].payload);
    expect(filterCase.strippedFields).toEqual(['studentAnswer', 'studentId']);
  });
});

describe('B21 guard-sim ledger invariants, stop-hook latch, tamper detection, and indexed audit parity', () => {
  const arbId = fc.constantFrom('R1', 'R2', 'R3', 'R4', 'R5');
  const arbNonEmpty = fc.stringMatching(/^[a-zA-Z0-9_-]{1,16}$/);
  const arbGuardEvent: fc.Arbitrary<GuardEvent> = fc.oneof(
    arbNonEmpty.map((goal) => ({ type: 'init' as const, goal })),
    fc.tuple(arbId, arbNonEmpty).map(([id, text]) => ({ type: 'add' as const, id, text })),
    arbNonEmpty.map((text) => ({ type: 'question' as const, text })),
    fc.tuple(arbId, fc.constantFrom('R6', 'R7', 'R8'), arbNonEmpty).map(([oldId, newId, text]) => ({ type: 'replace' as const, oldId, newId, text })),
    arbId.map((id) => ({ type: 'revoke' as const, id })),
    fc.tuple(arbId, arbNonEmpty).map(([id, evidence]) => ({ type: 'verify' as const, id, evidence })),
    arbId.map((id) => ({ type: 'reopen' as const, id })),
    arbNonEmpty.map((reason) => ({ type: 'hold' as const, reason })),
    fc.constant({ type: 'resume' as const }),
  );

  it('question never mutates rules or hold; replace archives oldId & resets newId evidence; verify clears hold', () => {
    fc.assert(
      fc.property(fc.array(arbGuardEvent, { minLength: 1, maxLength: 25 }), arbNonEmpty, arbNonEmpty, (events, qText, evText) => {
        const base = replayLedgerLegacy([...DEFAULT_GUARD_EVENTS, ...events]);
        const afterQ = applyGuardEvent(base, { type: 'question', text: qText });
        expect(afterQ.rules).toEqual(base.rules);
        expect(afterQ.hold).toBe(base.hold);
        expect(afterQ.goal).toBe(base.goal);
        expect(afterQ.history).toHaveLength(base.history.length + 1);

        const held = applyGuardEvent(base, { type: 'hold', reason: 'planning' });
        expect(held.hold).toBe('planning');
        const activeRule = held.rules.find((r) => r.status === 'active');
        if (activeRule) {
          const verified = applyGuardEvent(held, { type: 'verify', id: activeRule.id, evidence: evText });
          expect(verified.hold).toBeNull();
          expect(verified.rules.find((r) => r.id === activeRule.id)?.evidence).toBe(evText.trim());

          const freshId = `N_${base.rules.length + 1}`;
          const replaced = applyGuardEvent(verified, { type: 'replace', oldId: activeRule.id, newId: freshId, text: 'updated' });
          expect(replaced.rules.find((r) => r.id === activeRule.id)?.status).toBe('replaced');
          const inserted = replaced.rules.find((r) => r.id === freshId);
          expect(inserted?.status).toBe('active');
          expect(inserted?.evidence).toBe('');
        }
      }),
      { numRuns: 200 },
    );
  });

  it('stopLatched guarantees at most 1 Stop block across repeated stop attempts', () => {
    fc.assert(
      fc.property(
        fc.array(arbGuardEvent, { minLength: 0, maxLength: 20 }),
        fc.integer({ min: 2, max: 8 }),
        fc.boolean(),
        (events, attempts, useHold) => {
          const st = replayLedgerLegacy([...DEFAULT_GUARD_EVENTS, ...events]);
          let latched = false;
          let blocks = 0;
          for (let i = 0; i < attempts; i++) {
            const res = simulateStopHook(st, { stopLatched: latched, useHold });
            if (res.blocked) blocks++;
            latched = res.nextLatched;
          }
          expect(blocks).toBeLessThanOrEqual(1);
          const cont = simulateStopHook(st, { continuationActive: true, stopLatched: false });
          expect(cont.blocked).toBe(false);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('verifyLedgerIntegrity catches tampering (exitCode 2) and queryGuardIndexed equals auditLedgerLegacy identically', () => {
    expect(verifyLedgerIntegrity(createGuardState())).toEqual({ ok: true, exitCode: 0 });
    fc.assert(
      fc.property(fc.array(arbGuardEvent, { minLength: 1, maxLength: 30 }), (events) => {
        const fullEvents = [...DEFAULT_GUARD_EVENTS, ...events];
        const state = replayLedgerLegacy(fullEvents);
        expect(verifyLedgerIntegrity(state)).toEqual({ ok: true, exitCode: 0 });
        expect(queryGuardIndexed(buildGuardIndex(state))).toEqual(auditLedgerLegacy(fullEvents));

        const tamperedHold: GuardState = { ...state, hold: state.hold === null ? 'forged' : null };
        expect(verifyLedgerIntegrity(tamperedHold).ok).toBe(false);
        expect(verifyLedgerIntegrity(tamperedHold).exitCode).toBe(2);
        expect(simulateStopHook(tamperedHold, { stopLatched: true, useHold: true }).blocked).toBe(true);

        if (state.rules.length > 0) {
          const tamperedRules: GuardState = {
            ...state,
            rules: state.rules.map((r, i) => (i === 0 ? { ...r, evidence: `${r.evidence}_forged` } : r)),
          };
          expect(verifyLedgerIntegrity(tamperedRules).ok).toBe(false);
          expect(verifyLedgerIntegrity(tamperedRules).exitCode).toBe(2);
          expect(simulateStopHook(tamperedRules, { stopLatched: true, useHold: true }).blocked).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('B22 exam-guard option visual state color separation & error highlighting', () => {
  const OPTIONS = ['A', 'B', 'C', 'D'] as const;
  const arbSubset = fc.subarray([...OPTIONS]);
  const arbNonEmptyRef = fc.subarray([...OPTIONS], { minLength: 1 });

  it('strictly separates pre-submit selection from graded green and highlights all errors & reference answers in red', () => {
    fc.assert(
      fc.property(
        arbSubset,
        arbNonEmptyRef,
        fc.boolean(),
        fc.constantFrom<'verified' | 'unverified'>('verified', 'unverified'),
        fc.constantFrom<'guard' | 'naive'>('guard', 'naive'),
        (picks, ref, submitted, status, mode) => {
          const evalRes = evaluateSubmission(picks, ref, status, mode);
          const verdict = submitted ? evalRes.verdict : null;
          for (const opt of OPTIONS) {
            const picked = picks.includes(opt);
            const inRef = ref.includes(opt);
            const vis = getOptionVisualState(opt, picks, ref, submitted, verdict);
            if (!submitted || !verdict || verdict === 'pending') {
              expect(['correct_green', 'wrong_red', 'answer_red']).not.toContain(vis.kind);
              expect(vis.kind).toBe(picked ? 'selected' : 'idle');
            } else if (verdict === 'correct') {
              expect(vis.kind).toBe(picked ? 'correct_green' : 'idle');
              if (picked) {
                expect(vis.kind).not.toBe('selected');
                expect(vis.badge).toBe('✓ 答对');
              }
            } else {
              expect(vis.kind).not.toBe('correct_green');
              if (inRef) {
                expect(vis.kind).toBe('answer_red');
                expect(vis.badge).toBe(picked ? '已选 · 正确答案' : '漏选 · 正确答案');
              } else if (picked) {
                expect(vis.kind).toBe('wrong_red');
                expect(vis.badge).toBe('✕ 选错');
              } else {
                expect(vis.kind).toBe('idle');
              }
            }
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('B24-B26 platform shortcut, stable speedup formatting, and exam-demo tab state', () => {
  it('B24: getShortcutHint suppresses chord on touch and adapts Mac vs Windows/Linux accurately', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), fc.boolean(), (platform, isTouch) => {
        const hint = getShortcutHint(platform, isTouch);
        if (isTouch) {
          expect(hint).toBe('');
        } else if (/mac|iphone|ipad/i.test(platform)) {
          expect(hint).toBe('⌘K');
        } else {
          expect(hint).toBe('Ctrl K');
          expect(hint).not.toContain('⌘');
        }
      }),
      { numRuns: 300 },
    );
  });

  it('B25: formatStableSpeedup is permutation-invariant, finite-safe, and clamps >=100× to honest 100×+ without microbenchmark hype', () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(fc.double({ min: -100, max: 100000, noNaN: false }), fc.constant(Infinity), fc.constant(NaN)), { maxLength: 15 }),
        (samples) => {
          const out = formatStableSpeedup(samples);
          const rev = formatStableSpeedup([...samples].reverse());
          expect(out).toBe(rev);
          expect(out).not.toContain('NaN');
          expect(out).not.toContain('Infinity');
          expect(out).not.toMatch(/\d{4,}×/);
          const valid = samples.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
          if (valid.length === 0 || valid[valid.length >> 1] >= 100) {
            expect(out).toBe('索引加速 · 实测 100×+');
          } else {
            expect(out).toMatch(/^索引加速 · 实测 \d{1,2}×$/);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('B26: nextExamTab is total and idempotent over grading/blank lab panels', () => {
    fc.assert(
      fc.property(fc.constantFrom<ExamLabTab>('grading', 'blank'), (tab) => {
        expect(nextExamTab(tab)).toBe(tab);
        expect(nextExamTab(nextExamTab(tab))).toBe(tab);
      }),
      { numRuns: 50 },
    );
  });
});
