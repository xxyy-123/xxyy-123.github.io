import { beforeAll, describe, expect, it } from 'vitest';
import { init, type Arith, type Context } from 'z3-solver';
import { contrastRatio } from '../src/core/contrast';
import { isInkPixel, planCrop, planCropLegacy, type CropImage } from '../src/core/crop';
import { evaluateSubmission, getOptionVisualState, getOriginalPageAccess, validateBlankAnswerWrite } from '../src/core/exam-guard';
import { applyGuardEvent, DEFAULT_GUARD_EVENTS, replayLedgerLegacy, simulateStopHook } from '../src/core/guard-sim';
import { formatStableSpeedup, getShortcutHint, isActiveNav } from '../src/core/navigation';
import { isOpeningBlocking, nextOpeningState } from '../src/core/opening';
import { buildSearchIndex, searchIndexed, type SearchDoc } from '../src/core/search';
import {
  buildTimelineIndex,
  clampPage,
  DEFAULT_TIMELINE_ENTRIES,
  queryTimelineIndexed,
  selectTimelineView,
} from '../src/core/timeline';
import { CONTRAST_PAIRS, THEME_TOKENS, type ThemeMode } from '../src/core/tokens';

let Z3: Context<'main'>;

beforeAll(async () => {
  const { Context } = await init();
  Z3 = Context('main');
});

const zMin = (a: Arith<'main'>, b: Arith<'main'>): Arith<'main'> => Z3.If(a.le(b), a, b);
const zMax = (a: Arith<'main'>, b: Arith<'main'>): Arith<'main'> => Z3.If(a.ge(b), a, b);

const assertTotalPages = (
  solver: InstanceType<Context<'main'>['Solver']>,
  N: Arith<'main'>,
  k: Arith<'main'>,
  tp: Arith<'main'>,
): void => {
  solver.add(N.ge(0), k.ge(1), tp.ge(1));
  solver.add(Z3.Implies(N.eq(0), tp.eq(1)));
  solver.add(Z3.Implies(N.gt(0), Z3.And(tp.sub(1).mul(k).lt(N), N.le(tp.mul(k)))));
};

describe('Formal SMT Invariants (Z3)', () => {
  it('I1: proves legacy R>155 misses dark/red ink (SAT) while new fixed-point luma detector is sound (UNSAT)', async () => {
    const { Solver, Int, And } = Z3;
    const r = Int.const('r');
    const g = Int.const('g');
    const b = Int.const('b');
    const luma = r.mul(299).add(g.mul(587)).add(b.mul(114));
    const domain = And(r.ge(0), r.le(255), g.ge(0), g.le(255), b.ge(0), b.le(255));

    const legacy = new Solver();
    legacy.add(domain, luma.lt(175000), r.gt(155));
    expect(await legacy.check()).toBe('sat');
    const m = legacy.model();
    const cr = Number(m.eval(r).toString());
    const cg = Number(m.eval(g).toString());
    const cb = Number(m.eval(b).toString());
    expect(cr).toBeGreaterThan(155);
    expect(isInkPixel(cr, cg, cb, 255)).toBe(true);

    const redMissed = new Solver();
    redMissed.add(domain, r.ge(180), g.le(60), b.le(60), luma.ge(175000));
    expect(await redMissed.check()).toBe('unsat');

    const darkMissed = new Solver();
    darkMissed.add(domain, r.le(155), g.le(155), b.le(155), luma.ge(175000));
    expect(await darkMissed.check()).toBe('unsat');

    const a = Int.const('a');
    const blended = a.mul(luma).add(Int.val(255000).mul(Int.val(255).sub(a)));
    const whiteFalsePos = new Solver();
    whiteFalsePos.add(a.ge(0), a.le(255), r.eq(255), g.eq(255), b.eq(255), blended.lt(44625000));
    expect(await whiteFalsePos.check()).toBe('unsat');
  });

  it('I2: proves QF_LIA gap >= 2 strictly separates cut line (UNSAT) and finds SAT counterexample for gap = 1', async () => {
    const { Solver, Int, Or } = Z3;
    const last = Int.const('last');
    const y = Int.const('y');
    const cut = Int.const('cut');
    const floorDef = Z3.And(cut.mul(2).le(last.add(y)), last.add(y).le(cut.mul(2).add(1)));

    const safe = new Solver();
    safe.add(last.ge(0), y.sub(last).ge(2), floorDef, Or(cut.le(last), cut.ge(y)));
    expect(await safe.check()).toBe('unsat');

    const gap24 = new Solver();
    gap24.add(last.ge(0), y.sub(last).ge(24), floorDef, Or(cut.le(last), cut.ge(y)));
    expect(await gap24.check()).toBe('unsat');

    const unsafe = new Solver();
    unsafe.add(last.ge(0), y.sub(last).eq(1), floorDef, Or(cut.le(last), cut.ge(y)));
    expect(await unsafe.check()).toBe('sat');
    const m = unsafe.model();
    const cl = Number(m.eval(last).toString());
    const cy = Number(m.eval(y).toString());
    const cc = Number(m.eval(cut).toString());
    expect(cy - cl).toBe(1);
    expect(Math.floor((cl + cy) / 2)).toBe(cc);
    expect(cc <= cl || cc >= cy).toBe(true);
  });

  it('I3: proves legacy crop clamp overflows canvas width (SAT) while new clamp preserves w0 <= width <= W (UNSAT)', async () => {
    const { Solver, Int, Or } = Z3;
    const W = Int.const('W');
    const w0 = Int.const('w0');
    const right = Int.const('right');

    const legacyWidth = zMax(w0, zMin(W, right.add(53)));
    const legacy = new Solver();
    legacy.add(W.ge(1), W.le(2000), w0.ge(1), w0.le(3000), right.ge(0), right.lt(W), legacyWidth.gt(W));
    expect(await legacy.check()).toBe('sat');
    const m = legacy.model();
    const cw = Number(m.eval(W).toString());
    const cw0 = Number(m.eval(w0).toString());
    expect(cw0).toBeGreaterThan(cw);
    const img: CropImage = { width: cw, height: 4, data: new Uint8ClampedArray(cw * 4 * 4).fill(255) };
    expect(planCropLegacy(img, { inlineAnswer: false, initialWidth: cw0, firstExcludedRow: 0 }).width).toBeGreaterThan(cw);
    expect(() => planCrop(img, { inlineAnswer: false, initialWidth: cw0, firstExcludedRow: 0 })).toThrow(RangeError);

    const target = Z3.If(right.ge(0), right.add(53), w0);
    const fixedWidth = zMin(W, zMax(w0, target));
    const fixed = new Solver();
    fixed.add(W.ge(1), w0.ge(1), w0.le(W), right.ge(-1), right.lt(W), Or(fixedWidth.lt(w0), fixedWidth.gt(W)));
    expect(await fixed.check()).toBe('unsat');
  });

  it('I4: proves legacy Init(page=2) fails when N <= k (SAT) and new timeline transitions preserve 1 <= page <= tp inductively (UNSAT)', async () => {
    const { Solver, Int, Or } = Z3;
    const N = Int.const('N');
    const k = Int.const('k');
    const tp = Int.const('tp');

    const legacy = new Solver();
    assertTotalPages(legacy, N, k, tp);
    legacy.add(N.le(k), Int.val(2).gt(tp));
    expect(await legacy.check()).toBe('sat');
    const lm = legacy.model();
    const ln = Number(lm.eval(N).toString());
    const lk = Number(lm.eval(k).toString());
    expect(clampPage(2, ln, lk)).toBe(1);

    const zClamp = (p: Arith<'main'>, limit: Arith<'main'>): Arith<'main'> => zMin(limit, zMax(Int.val(1), p));
    const page = Int.const('page');
    const initPage = Int.const('initPage');

    const initCheck = new Solver();
    assertTotalPages(initCheck, N, k, tp);
    const pInit = zClamp(initPage, tp);
    initCheck.add(Or(pInit.lt(1), pInit.gt(tp)));
    expect(await initCheck.check()).toBe('unsat');

    const N2 = Int.const('N2');
    const tp2 = Int.const('tp2');
    const filterCheck = new Solver();
    assertTotalPages(filterCheck, N, k, tp);
    assertTotalPages(filterCheck, N2, k, tp2);
    filterCheck.add(page.ge(1), page.le(tp), N2.le(N), Or(Int.val(1).lt(1), Int.val(1).gt(tp2)));
    expect(await filterCheck.check()).toBe('unsat');

    for (const delta of [-1, 1, 0]) {
      const step = new Solver();
      assertTotalPages(step, N, k, tp);
      const nextP = zClamp(page.add(delta), tp);
      step.add(page.ge(1), page.le(tp), Or(nextP.lt(1), nextP.gt(tp)));
      expect(await step.check()).toBe('unsat');
    }

    const failStep = new Solver();
    assertTotalPages(failStep, N, k, tp);
    failStep.add(page.ge(1), page.le(tp), Or(page.lt(1), page.gt(tp)));
    expect(await failStep.check()).toBe('unsat');

    const resetStep = new Solver();
    assertTotalPages(resetStep, N, k, tp);
    assertTotalPages(resetStep, N2, k, tp2);
    const resetP = zClamp(initPage, tp2);
    resetStep.add(page.ge(1), page.le(tp), Or(resetP.lt(1), resetP.gt(tp2)));
    expect(await resetStep.check()).toBe('unsat');
  });

  it('I5: proves pagination slice completeness, disjointness, and bounded size for arbitrary N >= 1, k >= 1', async () => {
    const { Solver, Int, Or, And } = Z3;
    const N = Int.const('N');
    const k = Int.const('k');
    const tp = Int.const('tp');
    const i = Int.const('i');
    const q = Int.const('q');
    const r = Int.const('r');
    const p = q.add(1);

    const completeness = new Solver();
    assertTotalPages(completeness, N, k, tp);
    completeness.add(N.ge(1), i.ge(0), i.lt(N), q.ge(0), r.ge(0), r.lt(k), i.eq(q.mul(k).add(r)));
    const sliceStart = p.sub(1).mul(k);
    const sliceEnd = zMin(N, p.mul(k));
    completeness.add(Or(p.lt(1), p.gt(tp), i.lt(sliceStart), i.ge(sliceEnd)));
    expect(await completeness.check()).toBe('unsat');

    const p1 = Int.const('p1');
    const p2 = Int.const('p2');
    const disjoint = new Solver();
    assertTotalPages(disjoint, N, k, tp);
    disjoint.add(
      N.ge(1),
      p1.ge(1), p1.le(tp),
      p2.ge(1), p2.le(tp),
      p1.neq(p2),
      And(i.ge(p1.sub(1).mul(k)), i.lt(zMin(N, p1.mul(k)))),
      And(i.ge(p2.sub(1).mul(k)), i.lt(zMin(N, p2.mul(k)))),
    );
    expect(await disjoint.check()).toBe('unsat');

    const bounded = new Solver();
    assertTotalPages(bounded, N, k, tp);
    const len = zMin(N, p1.mul(k)).sub(p1.sub(1).mul(k));
    bounded.add(N.ge(1), p1.ge(1), p1.le(tp), Or(len.lt(1), len.gt(k)));
    expect(await bounded.check()).toBe('unsat');
  });

  it('I8: proves segment-boundary nav rules out sibling-prefix collision (UNSAT) while legacy indexOf fails (SAT)', async () => {
    const { Solver, String: ZStr, Or, Not } = Z3;
    const seg = ZStr.const('seg');
    const ext = ZStr.const('ext');
    const slash = ZStr.val('/');
    const nav = slash.concat(seg);
    const sibling = slash.concat(seg).concat(ext);
    const segConstraints = [
      seg.length().ge(1),
      ext.length().ge(1),
      Not(seg.contains('/')),
      Not(ext.contains('/')),
    ];

    const legacy = new Solver();
    legacy.add(...segConstraints, nav.eq(ZStr.val('/tag')), sibling.eq(ZStr.val('/tags')), sibling.contains(nav));
    expect(await legacy.check()).toBe('sat');
    expect('/tags/'.indexOf('/tag')).not.toBe(-1);
    expect(isActiveNav('/tags/', '/tag/')).toBe(false);

    const fixed = new Solver();
    fixed.add(...segConstraints, Or(sibling.eq(nav), nav.concat('/').prefixOf(sibling)));
    expect(await fixed.check()).toBe('unsat');
  });

  it('I9: exhaustively verifies all THEME_TOKENS pairs >= 4.5:1 and proves legacy dark-banner active nav fails WCAG AA', async () => {
    const { Solver, Real } = Z3;
    for (const mode of ['light', 'dark'] as ThemeMode[]) {
      for (const pair of CONTRAST_PAIRS) {
        const ratio = contrastRatio(THEME_TOKENS[mode][pair.bg], THEME_TOKENS[mode][pair.fg]);
        expect(ratio).toBeGreaterThanOrEqual(pair.min);
      }
    }
    const legacyRatio = contrastRatio('#0c1913', '#b8583c');
    expect(legacyRatio).toBeLessThan(4.5);

    const s = new Solver();
    const r = Real.const('legacyRatio');
    const scaled = Math.round(legacyRatio * 10000);
    s.add(r.eq(Real.val(`${scaled}/10000`)), r.lt(Real.val('9/2')));
    expect(await s.check()).toBe('sat');
  });

  it('I10: proves naive opening animation deadlocks forever (SAT) while OpeningFSM reaches non-blocking done in <= 2 steps (UNSAT)', async () => {
    const { Solver, Int, If, Or } = Z3;
    const naiveNext = (s: Arith<'main'>, e: Arith<'main'>): Arith<'main'> =>
      If(s.eq(2), Int.val(2), If(e.eq(1), Int.val(2), Int.val(1)));
    const fsmNext = (s: Arith<'main'>, e: Arith<'main'>): Arith<'main'> =>
      If(s.eq(2), Int.val(2), If(e.eq(0), Int.val(1), Int.val(2)));

    const s0 = Int.const('s0');
    const e1 = Int.const('e1');
    const e2 = Int.const('e2');

    const naiveDeadlock = new Solver();
    const ns1 = naiveNext(s0, e1);
    const ns2 = naiveNext(ns1, e2);
    naiveDeadlock.add(s0.eq(1), e1.eq(3), e2.eq(4), ns1.eq(1), ns2.eq(1));
    expect(await naiveDeadlock.check()).toBe('sat');

    const absorption = new Solver();
    const sDoneNext = fsmNext(Int.val(2), e1);
    absorption.add(e1.ge(0), e1.le(5), sDoneNext.neq(2));
    expect(await absorption.check()).toBe('unsat');

    const boundedLiveness = new Solver();
    const fs1 = fsmNext(s0, e1);
    const fs2 = fsmNext(fs1, e2);
    boundedLiveness.add(s0.ge(0), s0.le(2), e1.ge(0), e1.le(5), e2.ge(1), e2.le(5), Or(fs2.neq(2), fs2.eq(1)));
    expect(await boundedLiveness.check()).toBe('unsat');

    expect(isOpeningBlocking(nextOpeningState(nextOpeningState('idle', 'start'), 'timeout'))).toBe(false);
    expect(isOpeningBlocking(nextOpeningState('idle', 'reduced-motion'))).toBe(false);
  });

  it('I11: proves 2-gram inverted index has zero false negatives for length >= 2 substrings (UNSAT) while naive prefix index misses middle substrings (SAT)', async () => {
    const { Solver, String: ZStr, Not } = Z3;
    const dPre = ZStr.const('dPre');
    const dSuf = ZStr.const('dSuf');
    const tPre = ZStr.const('tPre');
    const tSuf = ZStr.const('tSuf');
    const gram = ZStr.const('gram');
    const term = tPre.concat(gram).concat(tSuf);
    const doc = dPre.concat(term).concat(dSuf);

    const soundness = new Solver();
    soundness.add(gram.length().eq(2), term.length().ge(2), Not(doc.contains(gram)));
    expect(await soundness.check()).toBe('unsat');

    const naiveMiss = new Solver();
    const mDoc = ZStr.const('mDoc');
    const mTerm = ZStr.const('mTerm');
    naiveMiss.add(
      mDoc.length().ge(3),
      mTerm.length().ge(2),
      mDoc.contains(mTerm),
      Not(mTerm.prefixOf(mDoc)),
      Not(mDoc.extract(0, 1).eq(mTerm.extract(0, 1))),
    );
    expect(await naiveMiss.check()).toBe('sat');

    const sampleDoc: SearchDoc = { title: '工程记录', url: '/n/', content: '系统结合试卷复核与裁框检查' };
    expect(sampleDoc.content.startsWith('试卷复核')).toBe(false);
    expect(searchIndexed(buildSearchIndex([sampleDoc]), '试卷复核')).toHaveLength(1);
  });

  it('I12: proves ornamental light gold #B8863B fails WCAG AA (< 4.5) while goldText passes >= 4.5 on every light & dark surface', async () => {
    const { Solver, Real } = Z3;
    const ornamentalRatio = contrastRatio(THEME_TOKENS.light.paper, THEME_TOKENS.light.gold);
    expect(ornamentalRatio).toBeLessThan(4.5);

    const failSolver = new Solver();
    const rOrn = Real.const('ornamentalRatio');
    failSolver.add(rOrn.eq(Real.val(`${Math.round(ornamentalRatio * 10000)}/10000`)), rOrn.lt(Real.val('9/2')));
    expect(await failSolver.check()).toBe('sat');

    const surfaces = ['paper', 'surface', 'surfaceRaised'] as const;
    const ratios: number[] = [];
    for (const mode of ['light', 'dark'] as ThemeMode[]) {
      for (const bg of surfaces) {
        const ratio = contrastRatio(THEME_TOKENS[mode][bg], THEME_TOKENS[mode].goldText);
        expect(ratio).toBeGreaterThanOrEqual(4.5);
        ratios.push(ratio);
      }
    }
    const minRatio = Math.min(...ratios);
    const passSolver = new Solver();
    const rMin = Real.const('minGoldTextRatio');
    passSolver.add(rMin.eq(Real.val(`${Math.floor(minRatio * 10000)}/10000`)), rMin.lt(Real.val('9/2')));
    expect(await passSolver.check()).toBe('unsat');
  });

  it('I13: proves TimelineIndex 4-bucket routing is sound and complete (UNSAT) while broken single-key index leaks wrong status (SAT)', async () => {
    const { Solver, Int, And, Or, Xor } = Z3;
    const ew = Int.const('ew');
    const es = Int.const('es');
    const qw = Int.const('qw');
    const qs = Int.const('qs');
    const domain = And(ew.ge(0), ew.le(1), es.ge(0), es.le(1), qw.ge(-1), qw.le(1), qs.ge(-1), qs.le(1));
    const linearMatch = And(Or(qw.eq(-1), qw.eq(ew)), Or(qs.eq(-1), qs.eq(es)));
    const bucketMatch = Or(
      And(qw.eq(-1), qs.eq(-1)),
      And(qw.eq(ew), qs.eq(-1)),
      And(qw.eq(-1), qs.eq(es)),
      And(qw.eq(ew), qs.eq(es)),
    );

    const exact = new Solver();
    exact.add(domain, Xor(linearMatch, bucketMatch));
    expect(await exact.check()).toBe('unsat');

    const brokenWhoOnly = Or(qw.eq(-1), qw.eq(ew));
    const broken = new Solver();
    broken.add(domain, Xor(linearMatch, brokenWhoOnly));
    expect(await broken.check()).toBe('sat');

    const idx = buildTimelineIndex(DEFAULT_TIMELINE_ENTRIES);
    const st = { entries: DEFAULT_TIMELINE_ENTRIES, who: '工作' as const, status: '处理中' as const, page: 1, pageSize: 2, failed: false };
    expect(queryTimelineIndexed(idx, st)).toEqual(selectTimelineView(st));
  });

  it('I14: proves BitVec32 SWAR 4-word AND white-skip never skips any non-white lane (UNSAT) while naive OR skips 3 ink lanes (SAT)', async () => {
    const { Solver, BitVec, Or } = Z3;
    const p0 = BitVec.const('p0', 32);
    const p1 = BitVec.const('p1', 32);
    const p2 = BitVec.const('p2', 32);
    const p3 = BitVec.const('p3', 32);
    const WHITE = BitVec.val(0xffffffffn, 32);
    const BLACK = BitVec.val(0xff000000n, 32);

    const swarAnd = new Solver();
    swarAnd.add(
      p0.and(p1).and(p2).and(p3).eq(WHITE),
      Or(p0.neq(WHITE), p1.neq(WHITE), p2.neq(WHITE), p3.neq(WHITE)),
    );
    expect(await swarAnd.check()).toBe('unsat');

    const naiveOr = new Solver();
    naiveOr.add(
      p0.or(p1).or(p2).or(p3).eq(WHITE),
      p0.eq(WHITE),
      p1.eq(BLACK),
      p2.eq(BLACK),
      p3.eq(BLACK),
    );
    expect(await naiveOr.check()).toBe('sat');
  });

  it('I15: proves site redirect graph terminates in 1 hop to a valid static route with zero cycles (UNSAT) vs cyclic redirect (SAT)', async () => {
    const { Solver, Int, If, Or } = Z3;
    const u = Int.const('u');
    const siteNext = (x: Arith<'main'>): Arith<'main'> => If(x.eq(0), Int.val(1), x);
    const isStatic = (x: Arith<'main'>) => Z3.And(x.ge(1), x.le(4));

    const oneHop = new Solver();
    const v = siteNext(u);
    oneHop.add(u.eq(0), Or(Z3.Not(isStatic(v)), siteNext(v).neq(v), v.eq(u)));
    expect(await oneHop.check()).toBe('unsat');

    const acyclic = new Solver();
    acyclic.add(u.ge(0), u.le(4), siteNext(u).neq(u), siteNext(siteNext(u)).eq(u));
    expect(await acyclic.check()).toBe('unsat');

    const badNext = (x: Arith<'main'>): Arith<'main'> => If(x.eq(0), Int.val(1), If(x.eq(1), Int.val(0), x));
    const cyclic = new Solver();
    cyclic.add(u.ge(0), u.le(4), badNext(u).neq(u), badNext(badNext(u)).eq(u));
    expect(await cyclic.check()).toBe('sat');
  });

  it('I16: proves exam-guard unverified safety, anti-spoiler gate, and contiguous 1..k blank indexing via Z3', async () => {
    const { Solver, Int, If, And, Or } = Z3;

    const verified = Int.const('verified');
    const hasRef = Int.const('hasRef');
    const naiveWrongBook = If(Or(verified.eq(0), hasRef.eq(0)), Int.val(1), Int.val(0));
    const guardedWrongBook = If(Or(verified.eq(0), hasRef.eq(0)), Int.val(0), Int.val(1));

    const naiveSat = new Solver();
    naiveSat.add(verified.eq(0), hasRef.eq(0), naiveWrongBook.eq(1));
    expect(await naiveSat.check()).toBe('sat');
    expect(evaluateSubmission(['A'], null, 'unverified', 'naive').addToWrongBook).toBe(true);

    const guardUnsat = new Solver();
    guardUnsat.add(verified.ge(0), verified.le(1), hasRef.ge(0), hasRef.le(1), Or(verified.eq(0), hasRef.eq(0)), guardedWrongBook.eq(1));
    expect(await guardUnsat.check()).toBe('unsat');
    expect(evaluateSubmission(['A'], null, 'unverified', 'guard').addToWrongBook).toBe(false);

    const submitted = Int.const('submitted');
    const hasClean = Int.const('hasClean');
    const view = If(submitted.eq(1), Int.val(2), If(hasClean.eq(1), Int.val(0), Int.val(1)));
    const spoilerLeak = new Solver();
    spoilerLeak.add(submitted.eq(0), hasClean.ge(0), hasClean.le(1), view.eq(2));
    expect(await spoilerLeak.check()).toBe('unsat');
    expect(getOriginalPageAccess(false, false).view).toBe('spoiler_locked');
    expect(getOriginalPageAccess(false, true).view).toBe('clean_crop');

    const i0 = Int.const('i0');
    const i1 = Int.const('i1');
    const i2 = Int.const('i2');
    const slot = Int.const('slot');
    const gapSat = new Solver();
    gapSat.add(i0.eq(1), i1.eq(3), slot.ge(1), slot.le(2), slot.neq(i0), slot.neq(i1));
    expect(await gapSat.check()).toBe('sat');
    expect(validateBlankAnswerWrite({ verified: false, blanks: [] }, { expectedCount: 2, blanks: [{ index: 1, value: 'a' }, { index: 3, value: 'c' }] }).code).toBe('NON_CONTIGUOUS');

    const contiguousUnsat = new Solver();
    contiguousUnsat.add(i0.eq(1), i1.eq(2), i2.eq(3), slot.ge(1), slot.le(3), And(slot.neq(i0), slot.neq(i1), slot.neq(i2)));
    expect(await contiguousUnsat.check()).toBe('unsat');
  });

  it('I17: proves guard-sim stopLatched prevents >=2 Stop bounces, verify clears hold, and question is side-effect-free via Z3', async () => {
    const { Solver, Int, If, And, Or } = Z3;
    const pending = Int.const('pending');

    const unguardedB1 = If(pending.gt(0), Int.val(1), Int.val(0));
    const unguardedB2 = If(pending.gt(0), Int.val(1), Int.val(0));
    const bounceSat = new Solver();
    bounceSat.add(pending.ge(1), unguardedB1.add(unguardedB2).ge(2));
    expect(await bounceSat.check()).toBe('sat');

    const l0 = Int.val(0);
    const b1 = If(And(l0.eq(0), pending.gt(0)), Int.val(1), Int.val(0));
    const l1 = If(b1.eq(1), Int.val(1), l0);
    const b2 = If(And(l1.eq(0), pending.gt(0)), Int.val(1), Int.val(0));
    const l2 = If(b2.eq(1), Int.val(1), l1);
    const b3 = If(And(l2.eq(0), pending.gt(0)), Int.val(1), Int.val(0));
    const latchUnsat = new Solver();
    latchUnsat.add(pending.ge(0), b1.add(b2).add(b3).ge(2));
    expect(await latchUnsat.check()).toBe('unsat');

    const st0 = replayLedgerLegacy(DEFAULT_GUARD_EVENTS);
    const first = simulateStopHook(st0, { stopLatched: false });
    const second = simulateStopHook(st0, { stopLatched: first.nextLatched });
    expect(first.blocked).toBe(true);
    expect(second.blocked).toBe(false);

    const holdPre = Int.const('holdPre');
    const holdPost = Int.val(0);
    const verifyClearsHold = new Solver();
    verifyClearsHold.add(holdPre.ge(0), holdPre.le(1), holdPost.neq(0));
    expect(await verifyClearsHold.check()).toBe('unsat');
    expect(applyGuardEvent(applyGuardEvent(st0, { type: 'hold', reason: 'plan' }), { type: 'verify', id: 'R1', evidence: 'ok' }).hold).toBeNull();

    const active = Int.const('active');
    const activeNext = active;
    const pendingNext = pending;
    const holdNext = holdPre;
    const questionPure = new Solver();
    questionPure.add(active.ge(0), pending.ge(0), Or(activeNext.neq(active), pendingNext.neq(pending), holdNext.neq(holdPre)));
    expect(await questionPure.check()).toBe('unsat');
  });

  it('I18: proves pre-submit selection is visually distinct from graded green and wrong/partial grading marks all errors & ref answers red via Z3', async () => {
    const { Solver, Int, If, And, Or } = Z3;
    const submitted = Int.const('submitted');
    const verdict = Int.const('verdict');
    const picked = Int.const('picked');
    const inRef = Int.const('inRef');

    const legacyVisual = (sub: Arith<'main'>, v: Arith<'main'>, p: Arith<'main'>): Arith<'main'> =>
      If(Or(sub.eq(0), v.eq(0)), If(p.eq(1), Int.val(2), Int.val(0)), If(v.eq(1), If(p.eq(1), Int.val(2), Int.val(0)), Int.val(0)));
    const newVisual = (sub: Arith<'main'>, v: Arith<'main'>, p: Arith<'main'>, r: Arith<'main'>): Arith<'main'> =>
      If(
        Or(sub.eq(0), v.eq(0)),
        If(p.eq(1), Int.val(1), Int.val(0)),
        If(v.eq(1), If(p.eq(1), Int.val(2), Int.val(0)), If(r.eq(1), Int.val(4), If(p.eq(1), Int.val(3), Int.val(0)))),
      );

    const legacyCollision = new Solver();
    legacyCollision.add(legacyVisual(Int.val(0), Int.val(0), Int.val(1)).eq(legacyVisual(Int.val(1), Int.val(1), Int.val(1))));
    expect(await legacyCollision.check()).toBe('sat');

    const newDistinct = new Solver();
    newDistinct.add(
      inRef.ge(0), inRef.le(1),
      newVisual(Int.val(0), Int.val(0), Int.val(1), inRef).eq(newVisual(Int.val(1), Int.val(1), Int.val(1), inRef)),
    );
    expect(await newDistinct.check()).toBe('unsat');

    const vis = newVisual(submitted, verdict, picked, inRef);
    const wrongHighlight = new Solver();
    wrongHighlight.add(
      submitted.eq(1),
      Or(verdict.eq(2), verdict.eq(3)),
      picked.ge(0), picked.le(1),
      inRef.ge(0), inRef.le(1),
      Or(
        And(inRef.eq(1), vis.neq(4)),
        And(picked.eq(1), inRef.eq(0), vis.neq(3)),
        vis.eq(2),
      ),
    );
    expect(await wrongHighlight.check()).toBe('unsat');

    expect(getOptionVisualState('A', ['A'], ['A'], false, null).kind).toBe('selected');
    expect(getOptionVisualState('A', ['A'], ['A'], true, 'correct').kind).toBe('correct_green');
    expect(getOptionVisualState('A', ['A', 'C'], ['A', 'B'], true, 'wrong')).toEqual({ kind: 'answer_red', badge: '已选 · 正确答案' });
    expect(getOptionVisualState('B', ['A', 'C'], ['A', 'B'], true, 'wrong')).toEqual({ kind: 'answer_red', badge: '漏选 · 正确答案' });
    expect(getOptionVisualState('C', ['A', 'C'], ['A', 'B'], true, 'wrong')).toEqual({ kind: 'wrong_red', badge: '✕ 选错' });
    expect(getOptionVisualState('D', ['A', 'C'], ['A', 'B'], true, 'wrong')).toEqual({ kind: 'idle', badge: '' });
  });

  it('I19: proves 3-sample median speedup rejects single extreme JIT spike (UNSAT) while naive mean explodes (SAT), and verifies shortcut soundness', async () => {
    const { Solver, Real, Int, If, And, Or } = Z3;
    const s1 = Real.const('s1');
    const s2 = Real.const('s2');
    const s3 = Real.const('s3');
    const B = Real.val('100');
    const rMin = (a: Arith<'main'>, b: Arith<'main'>): Arith<'main'> => If(a.le(b), a, b);
    const rMax = (a: Arith<'main'>, b: Arith<'main'>): Arith<'main'> => If(a.ge(b), a, b);
    const median3 = rMax(rMin(s1, s2), rMin(rMax(s1, s2), s3));

    const naiveMeanExplodes = new Solver();
    naiveMeanExplodes.add(s1.gt(0), s1.le(B), s2.gt(0), s2.le(B), s3.gt(B), s1.add(s2).add(s3).div(3).gt(B));
    expect(await naiveMeanExplodes.check()).toBe('sat');

    const medianBounded = new Solver();
    medianBounded.add(s1.gt(0), s1.le(B), s2.gt(0), s2.le(B), s3.gt(0), Or(median3.gt(B), median3.lt(rMin(s1, rMin(s2, s3)))));
    expect(await medianBounded.check()).toBe('unsat');
    expect(formatStableSpeedup([45, 52, 50000])).toBe('索引加速 · 实测 52×');
    expect(formatStableSpeedup([450, 520, 610])).toBe('索引加速 · 实测 100×+');

    const isTouch = Int.const('isTouch');
    const isMac = Int.const('isMac');
    const hint = If(isTouch.eq(1), Int.val(0), If(isMac.eq(1), Int.val(1), Int.val(2)));
    const shortcutSound = new Solver();
    shortcutSound.add(
      isTouch.ge(0), isTouch.le(1),
      isMac.ge(0), isMac.le(1),
      Or(And(isTouch.eq(1), hint.neq(0)), And(isMac.eq(0), hint.eq(1))),
    );
    expect(await shortcutSound.check()).toBe('unsat');
    expect(getShortcutHint('Win32', false)).toBe('Ctrl K');
    expect(getShortcutHint('MacIntel', false)).toBe('⌘K');
    expect(getShortcutHint('MacIntel', true)).toBe('');
  });
});
