export type AnswerStatus = 'unverified' | 'verified';
export type ExamLabTab = 'grading' | 'blank';
export const nextExamTab = (tab: ExamLabTab): ExamLabTab => (tab === 'blank' ? 'blank' : 'grading');
export type BlankWriteCode = 'ACCEPTED' | 'VERIFIED_PROTECTED' | 'MISSING_BLANK' | 'EMPTY_BLANK' | 'NON_CONTIGUOUS';
export type OptionVisualKind = 'idle' | 'selected' | 'correct_green' | 'wrong_red' | 'answer_red';
export interface OptionVisualState { kind: OptionVisualKind; badge: string; }
export interface SubmissionResult { state: 'pending_verification' | 'graded'; verdict: 'pending' | 'correct' | 'partial' | 'wrong'; addToWrongBook: boolean; savedPicks: string[]; missed: string[]; message: string; }
export interface OriginalPageAccess { view: 'clean_crop' | 'spoiler_locked' | 'marked_evidence'; spoilerSafe: boolean; label: string; }
export interface BlankItem { index: number; value: string; }
export interface BlankWritePayload { expectedCount: number; blanks: readonly BlankItem[]; extraFields?: Record<string, unknown>; }
export interface BlankRecord { verified: boolean; blanks: readonly BlankItem[]; }
export interface BlankWriteResult { ok: boolean; code: BlankWriteCode; reason: string; record: BlankRecord; strippedFields: string[]; }
export interface ExamGuardCase { id: string; title: string; existing: BlankRecord; payload: BlankWritePayload; expectedOk: boolean; expectedCode: BlankWriteCode; }
const normPicks = (items: readonly string[] | null): string[] => [...new Set((items ?? []).map((s) => s.trim().toUpperCase()).filter(Boolean))].sort();
export function evaluateSubmission(picks: readonly string[], refAnswer: readonly string[] | null, status: AnswerStatus, mode: 'guard' | 'naive'): SubmissionResult {
  const savedPicks = normPicks(picks), ref = normPicks(refAnswer);
  if (status === 'unverified' || ref.length === 0) {
    return mode === 'guard'
      ? { state: 'pending_verification', verdict: 'pending', addToWrongBook: false, savedPicks, missed: [], message: '作答已保存，参考答案尚未确认，暂未判分（不计入错题本）' }
      : { state: 'graded', verdict: 'wrong', addToWrongBook: true, savedPicks, missed: ref, message: '未核验参考答案直接判错，误计入错题本' };
  }
  const missed = ref.filter((x) => !savedPicks.includes(x)), hasExtra = savedPicks.some((x) => !ref.includes(x));
  if (!hasExtra && missed.length === 0) return { state: 'graded', verdict: 'correct', addToWrongBook: false, savedPicks, missed: [], message: '作答正确' };
  if (!hasExtra && savedPicks.length > 0) return { state: 'graded', verdict: 'partial', addToWrongBook: true, savedPicks, missed, message: '部分正确，漏选项已记入错题本' };
  return { state: 'graded', verdict: 'wrong', addToWrongBook: true, savedPicks, missed, message: '作答有误，已记入错题本' };
}
export const getOriginalPageAccess = (submitted: boolean, hasCleanCrop: boolean): OriginalPageAccess =>
  submitted ? { view: 'marked_evidence', spoilerSafe: true, label: '已交卷：解锁荧光笔原卷证据' }
    : hasCleanCrop ? { view: 'clean_crop', spoilerSafe: true, label: '干净原页（已隐去答案标记）' } : { view: 'spoiler_locked', spoilerSafe: true, label: '防剧透锁定：原卷含荧光笔答案且无干净裁图' };
export function getOptionVisualState(opt: string, picks: readonly string[], refAnswer: readonly string[] | null, submitted: boolean, verdict: SubmissionResult['verdict'] | null): OptionVisualState {
  const key = opt.trim().toUpperCase(), picked = normPicks(picks).includes(key), inRef = normPicks(refAnswer).includes(key);
  if (!submitted || !verdict || verdict === 'pending') return picked ? { kind: 'selected', badge: '已选' } : { kind: 'idle', badge: '' };
  if (verdict === 'correct') return picked ? { kind: 'correct_green', badge: '✓ 答对' } : { kind: 'idle', badge: '' };
  if (inRef) return { kind: 'answer_red', badge: picked ? '已选 · 正确答案' : '漏选 · 正确答案' };
  return picked ? { kind: 'wrong_red', badge: '✕ 选错' } : { kind: 'idle', badge: '' };
}
export function validateBlankAnswerWrite(existing: BlankRecord, payload: BlankWritePayload): BlankWriteResult {
  const fail = (code: BlankWriteCode, reason: string): BlankWriteResult => ({ ok: false, code, reason, record: existing, strippedFields: [] });
  if (existing.verified) return fail('VERIFIED_PROTECTED', '已人工核验的答案受保护，拒绝覆盖');
  if (!Number.isInteger(payload.expectedCount) || payload.expectedCount < 1 || payload.blanks.length < payload.expectedCount) return fail('MISSING_BLANK', '候选答案缺空，拒绝写入');
  if (payload.blanks.some((b) => b.value.trim().length === 0)) return fail('EMPTY_BLANK', '存在空白答案项，拒绝写入');
  const normalized = payload.blanks.map((b) => ({ index: b.index, value: b.value.trim() })).sort((a, b) => a.index - b.index);
  if (normalized.length !== payload.expectedCount || normalized.some((b, i) => !Number.isInteger(b.index) || b.index !== i + 1)) return fail('NON_CONTIGUOUS', '填空编号跳号或重复，拒绝写入');
  const strippedFields = Object.keys(payload.extraFields ?? {});
  return { ok: true, code: 'ACCEPTED', reason: strippedFields.length ? '合法写入并已剥离学生作答字段' : '合法写入候选参考答案', record: { verified: false, blanks: normalized }, strippedFields };
}
export const EXAM_GUARD_CASES: readonly ExamGuardCase[] = [
  { id: '01', title: '01 有效写入', existing: { verified: false, blanks: [] }, payload: { expectedCount: 2, blanks: [{ index: 1, value: 'i < n' }, { index: 2, value: 'sum += a[i]' }] }, expectedOk: true, expectedCode: 'ACCEPTED' },
  { id: '02', title: '02 已核验保护', existing: { verified: true, blanks: [{ index: 1, value: 'return 0;' }] }, payload: { expectedCount: 1, blanks: [{ index: 1, value: 'return 1;' }] }, expectedOk: false, expectedCode: 'VERIFIED_PROTECTED' },
  { id: '03', title: '03 少空', existing: { verified: false, blanks: [] }, payload: { expectedCount: 3, blanks: [{ index: 1, value: 'a' }, { index: 2, value: 'b' }] }, expectedOk: false, expectedCode: 'MISSING_BLANK' },
  { id: '04', title: '04 空白答案', existing: { verified: false, blanks: [] }, payload: { expectedCount: 2, blanks: [{ index: 1, value: 'a' }, { index: 2, value: '   ' }] }, expectedOk: false, expectedCode: 'EMPTY_BLANK' },
  { id: '05', title: '05 编号跳号', existing: { verified: false, blanks: [] }, payload: { expectedCount: 2, blanks: [{ index: 1, value: 'a' }, { index: 3, value: 'c' }] }, expectedOk: false, expectedCode: 'NON_CONTIGUOUS' },
  { id: '06', title: '06 学生字段过滤', existing: { verified: false, blanks: [] }, payload: { expectedCount: 2, blanks: [{ index: 1, value: 'x' }, { index: 2, value: 'y' }], extraFields: { studentAnswer: 'z', studentId: 'demo-1' } }, expectedOk: true, expectedCode: 'ACCEPTED' },
];
