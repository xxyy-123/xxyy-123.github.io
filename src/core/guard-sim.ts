export type GuardRuleStatus = 'active' | 'replaced' | 'revoked';
export interface GuardRule { id: string; text: string; status: GuardRuleStatus; evidence: string; replacedBy?: string; }
export type GuardEvent = { type: 'init'; goal: string } | { type: 'add'; id: string; text: string } | { type: 'question'; text: string } | { type: 'replace'; oldId: string; newId: string; text: string } | { type: 'revoke'; id: string } | { type: 'verify'; id: string; evidence: string } | { type: 'reopen'; id: string } | { type: 'hold'; reason: string } | { type: 'resume' };
export interface GuardState { goal: string; rules: readonly GuardRule[]; hold: string | null; history: readonly GuardEvent[]; }
export interface GuardIndex { active: readonly GuardRule[]; pending: readonly GuardRule[]; verified: readonly GuardRule[]; replaced: readonly GuardRule[]; revoked: readonly GuardRule[]; hold: string | null; }
export interface GuardAuditSnapshot extends GuardIndex { auditExitCode: 0 | 1; }
export interface StopHookOptions { continuationActive?: boolean; stopLatched?: boolean; useHold?: boolean; }
export interface StopHookResult { blocked: boolean; nextLatched: boolean; pendingIds: string[]; reason: string; }
export interface IntegrityResult { ok: boolean; exitCode: 0 | 2; reason?: string; }
export const DEFAULT_GUARD_EVENTS: readonly GuardEvent[] = [{ type: 'init', goal: '按用户明确约束推进开发并核验' }, { type: 'add', id: 'R1', text: '禁止修改数据库' }, { type: 'add', id: 'R2', text: '禁止引入组件库' }];
export const createGuardState = (): GuardState => ({ goal: '', rules: [], hold: null, history: [] });
export function applyGuardEvent(state: GuardState, event: GuardEvent): GuardState {
  const history = [...state.history, event];
  if (event.type === 'question') return { ...state, history };
  if (event.type === 'init') return { ...state, goal: event.goal, history };
  if (event.type === 'hold' || event.type === 'resume') return { ...state, hold: event.type === 'hold' ? event.reason : null, history };
  if (event.type === 'add') return { ...state, rules: state.rules.some((r) => r.id === event.id) ? state.rules : [...state.rules, { id: event.id, text: event.text, status: 'active', evidence: '' }], history };
  if (event.type === 'replace') {
    const mapped = state.rules.map((r) => (r.id === event.oldId ? { ...r, status: 'replaced' as const, replacedBy: event.newId } : r));
    return { ...state, rules: mapped.some((r) => r.id === event.newId) ? mapped : [...mapped, { id: event.newId, text: event.text, status: 'active' as const, evidence: '' }], history };
  }
  if (event.type === 'revoke') return { ...state, rules: state.rules.map((r) => (r.id === event.id ? { ...r, status: 'revoked' } : r)), history };
  if (event.type === 'verify') return { ...state, hold: null, rules: state.rules.map((r) => (r.id === event.id && r.status === 'active' ? { ...r, evidence: event.evidence.trim() } : r)), history };
  return { ...state, rules: state.rules.map((r) => (r.id === event.id && r.status === 'active' ? { ...r, evidence: '' } : r)), history };
}
export const replayLedgerLegacy = (events: readonly GuardEvent[]): GuardState => events.reduce(applyGuardEvent, createGuardState());
export function buildGuardIndex(state: GuardState): GuardIndex {
  const active: GuardRule[] = [], pending: GuardRule[] = [], verified: GuardRule[] = [], replaced: GuardRule[] = [], revoked: GuardRule[] = [];
  for (const r of state.rules) if (r.status === 'active') { active.push(r); (r.evidence.trim() ? verified : pending).push(r); } else (r.status === 'replaced' ? replaced : revoked).push(r);
  return { active, pending, verified, replaced, revoked, hold: state.hold };
}
export const queryGuardIndexed = (index: GuardIndex): GuardAuditSnapshot => ({ ...index, auditExitCode: index.pending.length === 0 ? 0 : 1 });
export const auditLedgerLegacy = (events: readonly GuardEvent[]): GuardAuditSnapshot => queryGuardIndexed(buildGuardIndex(replayLedgerLegacy(events)));
export function verifyLedgerIntegrity(state: GuardState): IntegrityResult {
  const e = replayLedgerLegacy(state.history);
  const ok = e.goal === state.goal && e.hold === state.hold && e.rules.length === state.rules.length && e.rules.every((r, i) => { const c = state.rules[i]; return c && r.id === c.id && r.text === c.text && r.status === c.status && r.evidence === c.evidence && r.replacedBy === c.replacedBy; });
  return ok ? { ok: true, exitCode: 0 } : { ok: false, exitCode: 2, reason: '账本状态与事件历史不一致，疑似被篡改' };
}
export function simulateStopHook(state: GuardState, opts: StopHookOptions = {}): StopHookResult {
  if (!verifyLedgerIntegrity(state).ok) return { blocked: true, nextLatched: false, pendingIds: [], reason: '账本状态与历史记录不一致，检测到外部篡改，拒绝放行' };
  if (opts.continuationActive || opts.stopLatched) return { blocked: false, nextLatched: Boolean(opts.stopLatched), pendingIds: [], reason: '防死循环门禁已触发，直接放行' };
  if (opts.useHold && state.hold) return { blocked: false, nextLatched: false, pendingIds: [], reason: '当前处于 hold 规划期，静默放行' };
  const pendingIds = state.rules.filter((r) => r.status === 'active' && !r.evidence.trim()).map((r) => r.id);
  return pendingIds.length > 0 ? { blocked: true, nextLatched: true, pendingIds, reason: '存在待核验约束，拦截结束并提示补验' } : { blocked: false, nextLatched: false, pendingIds: [], reason: '全部有效要求已完成核验，准予交付' };
}
