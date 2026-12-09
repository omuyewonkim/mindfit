import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildPersonalPattern,
  effectiveEstimate,
  PATTERN_MAX_NUDGE,
  personalAdjustment,
  type PersonalPattern,
} from '../src/utils/personalPattern.ts';
import { rankTasks, recommendTasks } from '../src/utils/recommendation.ts';
import { buildExampleInput } from '../src/utils/insightExample.ts';
import type { FocusSession } from '../src/types/mindfit.ts';
import { checkIn, dayOffset, mkTask } from './helpers.ts';

const NOW = new Date('2026-06-15T01:00:00Z'); // 10:00 KST (오전)
let n = 0;
function session(o: Partial<FocusSession> = {}): FocusSession {
  n += 1;
  const base: FocusSession = {
    id: `p${n}`, taskId: `pt${n}`, taskTitle: `t${n}`, taskCategory: '회사', taskImportance: 'medium',
    taskRequiredFocus: 'medium', taskEstimatedMinutes: 30, taskEstimateConfirmed: true,
    startedAt: '2026-06-14T00:00:00Z', endedAt: '2026-06-14T00:20:00Z', actualSeconds: 1200,
    targetMinutes: 25, reachedTarget: false, userEnergy: 'medium', outcome: 'partial',
    startMethod: 'manual', usedTinyStart: false, ...o,
  };
  return {
    ...base,
    endedAt: o.endedAt ?? new Date(new Date(base.startedAt).getTime() + base.actualSeconds * 1000).toISOString(),
  };
}
const many = (count: number, make: (i: number) => Partial<FocusSession>) =>
  Array.from({ length: count }, (_, i) => session(make(i)));
const kst = (s: string) => new Date(`${s}:00+09:00`).toISOString();
const real = (sessions: FocusSession[]) => ({ sessions, tasks: [], recommendationEvents: [] });

test('기록이 부족하면 개인 패턴이 만들어지지 않고 추천은 기존과 동일하다', () => {
  assert.equal(buildPersonalPattern(real([]), NOW), null);
  assert.equal(buildPersonalPattern(real(many(4, () => ({}))), NOW), null);
  const tasks = [mkTask('A', { importance: 'high', dueDate: dayOffset(1) }), mkTask('B'), mkTask('C')];
  const ci = checkIn('medium', 30);
  const base = recommendTasks(tasks, ci, [], []);
  const withNull = recommendTasks(tasks, ci, [], [], null);
  assert.deepEqual(withNull, base);
  assert.equal(base.personalized, false);
});

test('충분한 기록에서는 시간대·에너지·집중 단위·예상 비율 요약이 만들어진다', () => {
  const sessions = [
    ...many(6, (i) => ({ startedAt: kst('2026-06-14T09:00'), outcome: i < 5 ? 'completed' as const : 'partial' as const, targetMinutes: 25, reachedTarget: true })),
    ...many(6, (i) => ({ startedAt: kst('2026-06-14T20:00'), outcome: i < 1 ? 'completed' as const : 'stopped' as const, targetMinutes: 45, reachedTarget: i < 2 })),
  ];
  const p = buildPersonalPattern(real(sessions), NOW)!;
  assert.ok(p);
  assert.equal(p.slotCompletedPct.morning, (5 / 6) * 100);
  assert.equal(p.bestFocusUnit, 25);
  assert.equal(p.sessionCount, 12);
});

test('예상시간 보정: 중앙값 비율을 0.7~2배로 제한하고, 패턴이 없으면 그대로', () => {
  const base: PersonalPattern = { sessionCount: 10, overallCompletedPct: 50, slotCompletedPct: {}, energyCompletedPct: {}, bestFocusUnit: null, estimateRatio: 1.5 };
  assert.equal(effectiveEstimate(40, base), 60);
  assert.equal(effectiveEstimate(40, { ...base, estimateRatio: 5 }), 80);
  assert.equal(effectiveEstimate(40, { ...base, estimateRatio: 0.2 }), 28);
  assert.equal(effectiveEstimate(40, null), 40);
  assert.equal(effectiveEstimate(40, { ...base, estimateRatio: null }), 40);
});

test('개인 패턴 보정은 ±상한 이내이며 기록이 없는 항목은 영향이 없다', () => {
  const task = mkTask('힘든 일', { requiredFocus: 'high' });
  const extreme: PersonalPattern = {
    sessionCount: 50, overallCompletedPct: 50,
    slotCompletedPct: { morning: 100, afternoon: 0, evening: 0, night: 0 },
    energyCompletedPct: { low: 0, medium: 0, high: 0 }, bestFocusUnit: null, estimateRatio: null,
  };
  const adj = personalAdjustment(task, checkIn('medium', 30), extreme, NOW);
  assert.ok(Math.abs(adj) <= PATTERN_MAX_NUDGE);
  const empty: PersonalPattern = { ...extreme, slotCompletedPct: {}, energyCompletedPct: {} };
  assert.equal(personalAdjustment(task, checkIn('medium', 30), empty, NOW), 0);
  assert.equal(personalAdjustment(task, checkIn('medium', 30), null, NOW), 0);
});

test('마감·중요도가 개인 패턴보다 우선한다 (극단적으로 불리한 패턴에서도)', () => {
  const urgent = mkTask('마감 임박 중요', { dueDate: dayOffset(0), importance: 'high', requiredFocus: 'high', estimatedMinutes: 60 });
  const easy = mkTask('쉬운 일', { requiredFocus: 'low', importance: 'low', estimatedMinutes: 10 });
  const hostile: PersonalPattern = {
    sessionCount: 50, overallCompletedPct: 90,
    slotCompletedPct: { morning: 0 }, energyCompletedPct: { medium: 0, low: 0, high: 0 },
    bestFocusUnit: null, estimateRatio: 2,
  };
  for (const e of ['low', 'medium', 'high'] as const) {
    const r = recommendTasks([easy, urgent], checkIn(e, 30), [], [], hostile);
    assert.equal(r.primary?.id, urgent.id, e);
  }
  const ranked = rankTasks([easy, urgent], checkIn('medium', 30), [], hostile, NOW);
  assert.equal(ranked[0].task.id, urgent.id);
});

test('접전일 때만 순서에 영향을 주고, 추천 시간에는 예상 비율 보정이 반영된다', () => {
  const a = mkTask('A', { requiredFocus: 'high', estimatedMinutes: 20 });
  const b = mkTask('B', { requiredFocus: 'low', estimatedMinutes: 20 });
  const ci = checkIn('high', 60);
  const good: PersonalPattern = {
    sessionCount: 30, overallCompletedPct: 40, slotCompletedPct: { morning: 90 },
    energyCompletedPct: { high: 90 }, bestFocusUnit: null, estimateRatio: 1.5,
  };
  const ranked = rankTasks([b, a], ci, [], good, NOW);
  assert.equal(ranked[0].estimate, 30); // 20분 × 1.5
  assert.ok(ranked.every((r) => r.personalized));
  assert.equal(recommendTasks([a, b], ci, [], [], good).personalized, true);
  const noPattern = rankTasks([b, a], ci, [], null, NOW);
  assert.equal(noPattern[0].estimate, 20);
  assert.equal(noPattern[0].personalized, false);
});

test('예시 데이터는 개인화 경로에서 참조되지 않는다', () => {
  for (const file of ['src/utils/personalPattern.ts', 'src/utils/recommendation.ts', 'src/App.tsx']) {
    assert.ok(!readFileSync(file, 'utf8').includes('insightExample'), file);
  }
  // 예시 입력을 직접 넘기지 않는 한 실제 기록 기반 패턴은 영향을 받지 않는다
  const realPattern = buildPersonalPattern(real([]), NOW);
  buildExampleInput(NOW);
  assert.equal(buildPersonalPattern(real([]), NOW), realPattern);
});
