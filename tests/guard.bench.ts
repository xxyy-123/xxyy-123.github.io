import { bench, describe } from 'vitest';
import {
  auditLedgerLegacy,
  buildGuardIndex,
  queryGuardIndexed,
  replayLedgerLegacy,
  verifyLedgerIntegrity,
  type GuardEvent,
} from '../src/core/guard-sim';

function buildGuardEvents(count: number): GuardEvent[] {
  const events: GuardEvent[] = [{ type: 'init', goal: '验证长会话约束追踪与审计性能' }];
  let ruleSeq = 0;
  const activeIds: string[] = [];
  for (let i = 1; i < count; i++) {
    const mod = i % 7;
    if (mod === 1 || activeIds.length === 0) {
      ruleSeq++;
      const id = `R${ruleSeq}`;
      activeIds.push(id);
      events.push({ type: 'add', id, text: `约束条目 #${ruleSeq}` });
    } else if (mod === 2) {
      events.push({ type: 'question', text: `追问为什么采用方案 #${i}` });
    } else if (mod === 3) {
      const oldId = activeIds.shift()!;
      ruleSeq++;
      const newId = `R${ruleSeq}`;
      activeIds.push(newId);
      events.push({ type: 'replace', oldId, newId, text: `放开局部限制并保留核心约束 #${ruleSeq}` });
    } else if (mod === 4) {
      events.push({ type: 'hold', reason: `规划阶段 #${i}` });
    } else if (mod === 5) {
      const target = activeIds[i % activeIds.length];
      events.push({ type: 'verify', id: target, evidence: `npm test passed at step ${i}` });
    } else if (mod === 6) {
      const target = activeIds[i % activeIds.length];
      events.push({ type: 'reopen', id: target });
    } else {
      const target = activeIds.length > 4 ? activeIds.shift()! : activeIds[0];
      if (activeIds.length > 4) events.push({ type: 'revoke', id: target });
      else events.push({ type: 'resume' });
    }
  }
  return events;
}

const events1200 = buildGuardEvents(1200);
const state1200 = replayLedgerLegacy(events1200);
const index1200 = buildGuardIndex(state1200);

const legacySnap = auditLedgerLegacy(events1200);
const indexedSnap = queryGuardIndexed(index1200);
if (
  events1200.length !== 1200 ||
  !verifyLedgerIntegrity(state1200).ok ||
  JSON.stringify(legacySnap) !== JSON.stringify(indexedSnap)
) {
  throw new Error('Guard ledger benchmark parity check failed');
}

let sink = 0;

describe('guard-sim 1,200-event ledger audit', () => {
  bench('auditLedgerLegacy (O(E) full event replay)', () => {
    const snap = auditLedgerLegacy(events1200);
    sink ^= snap.active.length + snap.pending.length + snap.verified.length + snap.auditExitCode;
  });

  bench('queryGuardIndexed (O(1) pre-partitioned index)', () => {
    const snap = queryGuardIndexed(index1200);
    sink ^= snap.active.length + snap.pending.length + snap.verified.length + snap.auditExitCode;
  });
});

void sink;
