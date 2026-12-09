import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  computeInsights,
  getTimeSlot,
  INSIGHT_MIN_RECORDS,
  isValidSession,
  type InsightInput,
} from '../src/utils/insights.ts';
import { generateInsights } from '../src/utils/insightText.ts';
import { buildExampleInput } from '../src/utils/insightExample.ts';
import { getDefaultMindFitData } from '../src/utils/storage.ts';
import type { FocusSession, RecommendationEvent } from '../src/types/mindfit.ts';
import { mkTask } from './helpers.ts';

const NOW = new Date('2026-06-15T03:00:00Z'); // 2026-06-15 12:00 KST

let n = 0;
function session(overrides: Partial<FocusSession> = {}): FocusSession {
  n += 1;
  const base: FocusSession = {
    id: `s${n}`,
    taskId: `task${n}`,
    taskTitle: `과제 ${n}`,
    taskCategory: '회사',
    taskImportance: 'medium',
    taskRequiredFocus: 'medium',
    taskEstimatedMinutes: 30,
    taskEstimateConfirmed: true,
    startedAt: '2026-06-14T00:00:00Z', // 09:00 KST
    endedAt: '2026-06-14T00:20:00Z',
    actualSeconds: 1200,
    targetMinutes: 25,
    reachedTarget: false,
    userEnergy: 'medium',
    outcome: 'partial',
    startMethod: 'manual',
    usedTinyStart: false,
    ...overrides,
  };
  return {
    ...base,
    endedAt:
      overrides.endedAt ??
      new Date(new Date(base.startedAt).getTime() + base.actualSeconds * 1000).toISOString(),
  };
}

const find = (stats: ReturnType<typeof computeInsights>, id: string) => {
  const g = generateInsights(stats);
  return [g.main, ...g.others].find((x) => x?.id === id) ?? null;
};

const input = (sessions: FocusSession[], extra: Partial<InsightInput> = {}): InsightInput => ({
  sessions,
  tasks: [],
  recommendationEvents: [],
  ...extra,
});

/** KST 시각 'YYYY-MM-DDTHH:mm' 문자열로 세션 시작 시각을 만든다. */
const kst = (s: string) => new Date(`${s}:00+09:00`).toISOString();
const many = (count: number, make: (i: number) => Partial<FocusSession>) =>
  Array.from({ length: count }, (_, i) => session(make(i)));

test('실행 기록이 없으면 0으로 나누지 않고 비교·인사이트를 만들지 않는다', () => {
  const stats = computeInsights(input([]), 'all', NOW);
  assert.equal(stats.sessionCount, 0);
  assert.equal(stats.totalSeconds, 0);
  assert.deepEqual(stats.categories, []);
  for (const t of stats.timeSlots) assert.equal(t.completedPct, null);
  for (const e of stats.energy) assert.equal(e.completedPct, null);
  assert.equal(stats.estimate.medianRatio, null);
  assert.equal(stats.bestFocusUnit, null);
  const insights = generateInsights(stats);
  assert.equal(insights.main, null);
  assert.equal(insights.others.length, 0);
  assert.ok(!JSON.stringify(stats).includes('NaN'));
});

test('기록이 부족하면(5건 미만) 기초 통계는 계산하되 패턴 인사이트는 만들지 않는다', () => {
  const sessions = [
    ...many(INSIGHT_MIN_RECORDS - 1, () => ({ outcome: 'completed' as const, startedAt: kst('2026-06-14T09:00') })),
    ...many(INSIGHT_MIN_RECORDS - 1, () => ({ outcome: 'stopped' as const, startedAt: kst('2026-06-14T20:00') })),
  ];
  const stats = computeInsights(input(sessions), 'all', NOW);
  assert.equal(stats.sessionCount, 8);
  assert.equal(stats.timeSlots.find((t) => t.id === 'morning')?.completed, 4);
  assert.equal(find(stats, 'time-slot'), null);
});

test('시간대 경계: 06:00~11:59 오전, 12:00~17:59 오후, 18:00~23:59 저녁, 00:00~05:59 심야', () => {
  const cases: [string, string][] = [
    ['2026-06-14T05:59', 'night'], ['2026-06-14T06:00', 'morning'], ['2026-06-14T11:59', 'morning'],
    ['2026-06-14T12:00', 'afternoon'], ['2026-06-14T17:59', 'afternoon'], ['2026-06-14T18:00', 'evening'],
    ['2026-06-14T23:59', 'evening'], ['2026-06-14T00:00', 'night'],
  ];
  for (const [time, slot] of cases) assert.equal(getTimeSlot(kst(time)), slot, time);
});

test('시간대별 세션 완료 비율로 잠정 인사이트(근거 수치 포함)를 생성한다', () => {
  const sessions = [
    ...many(10, (i) => ({ startedAt: kst('2026-06-14T09:00'), outcome: i < 8 ? 'completed' as const : 'partial' as const })),
    ...many(10, (i) => ({ startedAt: kst('2026-06-14T20:00'), outcome: i < 3 ? 'completed' as const : 'stopped' as const })),
  ];
  const stats = computeInsights(input(sessions), 'all', NOW);
  const morning = stats.timeSlots.find((t) => t.id === 'morning')!;
  assert.equal(morning.total, 10);
  assert.equal(morning.completedPct, 80);
  const main = find(stats, 'time-slot');
  assert.ok(main);
  assert.match(main.finding, /오전/);
  assert.match(main.evidence, /10건 중 8건/);
  assert.match(main.evidence, /10건 중 3건/);
  assert.match(main.strategy, /오전/);
});

test('차이가 작으면 시간대 인사이트를 만들지 않는다', () => {
  const sessions = [
    ...many(10, (i) => ({ startedAt: kst('2026-06-14T09:00'), outcome: i < 5 ? 'completed' as const : 'partial' as const })),
    ...many(10, (i) => ({ startedAt: kst('2026-06-14T20:00'), outcome: i < 5 ? 'completed' as const : 'partial' as const })),
  ];
  assert.equal(find(computeInsights(input(sessions), 'all', NOW), 'time-slot'), null);
});

test('분석 기간 변경: 7일/30일/전체가 일관되게 필터링된다', () => {
  const sessions = [
    session({ startedAt: kst('2026-06-14T09:00') }), // 1일 전
    session({ startedAt: kst('2026-06-09T09:00') }), // 6일 전 (7일 범위 경계 안)
    session({ startedAt: kst('2026-06-08T09:00') }), // 7일 전 (범위 밖)
    session({ startedAt: kst('2026-05-17T09:00') }), // 29일 전 (30일 범위 안)
    session({ startedAt: kst('2026-05-16T09:00') }), // 30일 전 (범위 밖)
    session({ startedAt: kst('2026-01-10T09:00') }),
  ];
  assert.equal(computeInsights(input(sessions), '7d', NOW).sessionCount, 2);
  assert.equal(computeInsights(input(sessions), '30d', NOW).sessionCount, 4);
  assert.equal(computeInsights(input(sessions), 'all', NOW).sessionCount, 6);
});

test('미래 시각·역전된 시각·비정상적으로 긴 기록은 제외하고 제외 건수를 센다', () => {
  const sessions = [
    session(),
    session({ startedAt: kst('2026-07-20T09:00') }),
    session({ endedAt: '2026-06-13T00:00:00Z' }),
    session({ actualSeconds: 20 * 3600 }),
    session({ actualSeconds: -5 }),
  ];
  const stats = computeInsights(input(sessions), 'all', NOW);
  assert.equal(stats.sessionCount, 1);
  assert.equal(stats.excludedCount, 4);
  assert.equal(isValidSession(sessions[0], NOW.getTime()), true);
});

test('카테고리별 실행시간 합계와 비율(합 100%), 카테고리 미확인 분리', () => {
  const sessions = [
    session({ taskCategory: '회사', actualSeconds: 3600 }),
    session({ taskCategory: '회사', actualSeconds: 1800 }),
    session({ taskCategory: '대학원', actualSeconds: 1800 }),
    session({ taskCategory: null, actualSeconds: 900 }),
  ];
  const stats = computeInsights(input(sessions), 'all', NOW);
  assert.equal(stats.totalSeconds, 8100);
  const company = stats.categories.find((c) => c.category === '회사')!;
  assert.equal(company.seconds, 5400);
  assert.ok(Math.abs(company.pct - (5400 / 8100) * 100) < 1e-9);
  assert.ok(stats.categories.some((c) => c.category === '카테고리 미확인'));
  assert.ok(Math.abs(stats.categories.reduce((a, c) => a + c.pct, 0) - 100) < 1e-9);
});

test('집중 목표시간 도달 비율: 목표 없는 세션 제외, 충분한 데이터에서만 제안', () => {
  const sessions = [
    ...many(6, (i) => ({ targetMinutes: 25, reachedTarget: i < 5 })), // 83%
    ...many(6, (i) => ({ targetMinutes: 45, reachedTarget: i < 2 })), // 33%
    ...many(3, () => ({ targetMinutes: 15, reachedTarget: true })), // 표본 부족
    ...many(4, () => ({ targetMinutes: null, reachedTarget: null })), // 타이머 없음
  ];
  const stats = computeInsights(input(sessions), 'all', NOW);
  assert.equal(stats.sessionCount, 19);
  const u25 = stats.focusUnits.find((u) => u.targetMinutes === 25)!;
  assert.equal(u25.sessions, 6);
  assert.equal(u25.reached, 5);
  assert.equal(stats.focusUnits.reduce((a, u) => a + u.sessions, 0), 15);
  assert.equal(stats.focusUnits.find((u) => u.targetMinutes === 15)?.enough, false);
  assert.equal(stats.bestFocusUnit?.targetMinutes, 25);
  assert.match(find(stats, 'focus-unit')!.strategy, /25분/);

  const single = computeInsights(input(many(8, () => ({ targetMinutes: 25, reachedTarget: true }))), 'all', NOW);
  assert.equal(single.bestFocusUnit, null);
  const similar = computeInsights(
    input([
      ...many(6, (i) => ({ targetMinutes: 25, reachedTarget: i < 3 })),
      ...many(6, (i) => ({ targetMinutes: 45, reachedTarget: i < 3 })),
    ]),
    'all',
    NOW
  );
  assert.equal(similar.bestFocusUnit, null);
});

test('에너지 정보가 없는 기록은 별도(unknown)로 분리하고 비율은 해당 그룹 기준으로 계산한다', () => {
  const sessions = [
    ...many(5, (i) => ({ userEnergy: 'high' as const, outcome: i < 4 ? 'completed' as const : 'stopped' as const })),
    ...many(5, () => ({ userEnergy: 'low' as const, outcome: 'partial' as const })),
    ...many(3, () => ({ userEnergy: null, outcome: 'completed' as const })),
  ];
  const stats = computeInsights(input(sessions), 'all', NOW);
  const get = (e: string) => stats.energy.find((x) => x.energy === e)!;
  assert.equal(get('high').completedPct, 80);
  assert.equal(get('high').stoppedPct, 20);
  assert.equal(get('low').completedPct, 0);
  assert.equal(get('medium').total, 0);
  assert.equal(get('medium').completedPct, null);
  assert.equal(get('unknown').total, 3);
});

test('예상시간 vs 실제: 여러 세션 합산, 완료 과제만, 예상시간 미확정·삭제된 과제 처리', () => {
  const mk = (taskId: string, minutes: number, outcome: FocusSession['outcome'], extra: Partial<FocusSession> = {}) =>
    session({ taskId, actualSeconds: minutes * 60, outcome, taskEstimatedMinutes: 30, ...extra });
  const sessions: FocusSession[] = [];
  // 5개 과제: 세션 2개씩(15분+30분 = 45분), 예상 30분 → 비율 1.5, 마지막 세션만 '완료'
  for (let i = 0; i < 5; i += 1) {
    sessions.push(mk(`done${i}`, 15, 'partial'), mk(`done${i}`, 30, 'completed'));
  }
  sessions.push(mk('unfinished', 100, 'partial')); // 완료되지 않은 과제는 제외
  sessions.push(mk('unconfirmed', 10, 'completed', { taskEstimateConfirmed: false })); // 미확정 제외
  const stats = computeInsights(input(sessions), 'all', NOW); // tasks 비어 있음 = 모두 삭제된 과제
  assert.equal(stats.estimate.tasks, 5);
  assert.equal(stats.estimate.excludedUnconfirmed, 1);
  assert.equal(stats.estimate.medianRatio, 1.5);
  assert.equal(stats.estimate.medianActualMinutes, 45);
  const insight = find(stats, 'estimate')!;
  assert.match(insight.finding, /더 길었어요/);
  assert.match(insight.evidence, /5개/);
  assert.match(insight.evidence, /기록되지 않은/);

  const few = computeInsights(input(sessions.slice(0, 4)), 'all', NOW);
  assert.equal(few.estimate.tasks, 2);
  assert.equal(generateInsights(few).main, null);
});

test('과거 세션(확정 여부 미기록)은 현재 과제 정보로 판단하고, 과제가 없으면 제외한다', () => {
  const legacyConfirmed = mkTask('옛 과제', { estimateConfirmed: true, estimatedMinutes: 20 });
  const legacyUnknown = mkTask('옛 추정', { estimatedMinutes: 30 });
  const sessions = [
    session({ taskId: legacyConfirmed.id, taskEstimateConfirmed: null, taskEstimatedMinutes: 20, outcome: 'completed' }),
    session({ taskId: legacyUnknown.id, taskEstimateConfirmed: null, outcome: 'completed' }),
    session({ taskId: 'gone', taskEstimateConfirmed: null, outcome: 'completed' }),
  ];
  const stats = computeInsights(input(sessions, { tasks: [legacyConfirmed, legacyUnknown] }), 'all', NOW);
  assert.equal(stats.estimate.tasks, 1);
  assert.equal(stats.estimate.excludedUnconfirmed, 2);
});

test('삭제된 과제의 세션도 스냅샷으로 시간·카테고리 분석에 포함된다', () => {
  const stats = computeInsights(input([session({ taskId: 'deleted', taskCategory: '자기계발', actualSeconds: 600 })]), 'all', NOW);
  assert.equal(stats.categories[0].category, '자기계발');
  assert.equal(stats.totalSeconds, 600);
});

test('완료한 과제 수는 고유 과제 기준(여러 세션이어도 1개), 세션 수와 구분된다', () => {
  const sessions = [
    session({ taskId: 'same', outcome: 'partial' }),
    session({ taskId: 'same', outcome: 'completed' }),
    session({ taskId: 'same', outcome: 'completed' }),
    session({ taskId: 'other', outcome: 'completed' }),
  ];
  const stats = computeInsights(input(sessions), 'all', NOW);
  assert.equal(stats.completedTaskCount, 2);
  assert.equal(stats.sessionCount, 4);
  assert.equal(stats.timeSlots.reduce((a, t) => a + t.completed, 0), 3);
});

test('실행 습관 변화: 기록이 충분할 때만 전반/후반을 비교하고, 짧거나 부족하면 이유를 안내한다', () => {
  const short = computeInsights(input(many(6, () => ({}))), '7d', NOW);
  assert.equal(short.trend.comparison, null);
  assert.ok(short.trend.comparisonReason);
  assert.equal(short.trend.buckets.length, 7);

  const sparse = computeInsights(input(many(3, () => ({ startedAt: kst('2026-06-14T09:00') }))), '30d', NOW);
  assert.equal(sparse.trend.comparison, null);

  const ok = computeInsights(
    input([
      ...many(6, () => ({ startedAt: kst('2026-05-25T09:00') })),
      ...many(6, () => ({ startedAt: kst('2026-06-12T09:00'), outcome: 'completed' as const })),
    ]),
    '30d',
    NOW
  );
  assert.ok(ok.trend.comparison);
  assert.equal(ok.trend.comparison?.firstHalf.sessions, 6);
  assert.equal(ok.trend.comparison?.secondHalf.completedPct, 100);

  const weekly = computeInsights(input(many(2, () => ({ startedAt: kst('2026-05-01T09:00') }))), 'all', NOW);
  assert.equal(weekly.trend.granularity, 'week');
});

test('추천 노출 전환율: 기간 필터와 모드별 계산, 300건 상한 표시', () => {
  const ev = (i: number, mode: RecommendationEvent['mode'], started: boolean, shownAt = '2026-06-14T00:00:00Z'): RecommendationEvent => ({
    id: `e${i}`, taskId: `t${i}`, shownAt, mode, rank: 1, startedSessionId: started ? `s${i}` : null,
  });
  const events = [
    ...Array.from({ length: 6 }, (_, i) => ev(i, 'now', i < 3)),
    ev(100, 'top3', true),
    ev(101, 'now', true, '2026-01-01T00:00:00Z'), // 기간 밖(7일)
  ];
  const stats = computeInsights(input([], { recommendationEvents: events }), '7d', NOW);
  const all = stats.conversion.find((c) => c.mode === 'all')!;
  assert.equal(all.shown, 7);
  assert.equal(all.started, 4);
  assert.equal(stats.conversion.find((c) => c.mode === 'now')?.startedPct, 50);
  assert.equal(stats.conversion.find((c) => c.mode === 'plan')?.startedPct, null);
  assert.equal(stats.conversionCapped, false);
  const capped = computeInsights(
    input([], { recommendationEvents: Array.from({ length: 300 }, (_, i) => ev(i, 'now', false)) }),
    'all',
    NOW
  );
  assert.equal(capped.conversionCapped, true);
});

test('요일×에너지, 카테고리×시간대 교차 집계는 세션 수와 합계가 일치한다', () => {
  const sessions = [
    session({ startedAt: kst('2026-06-08T09:00'), userEnergy: 'high', taskCategory: '회사' }), // 월
    session({ startedAt: kst('2026-06-08T20:00'), userEnergy: 'low', taskCategory: '회사' }),
    session({ startedAt: kst('2026-06-14T09:00'), userEnergy: null, taskCategory: '대학원' }), // 일, 에너지 미확인
  ];
  const stats = computeInsights(input(sessions), 'all', NOW);
  assert.equal(stats.weekdayEnergy.total, 2);
  assert.equal(stats.weekdayEnergy.values[0][2], 1);
  assert.equal(stats.weekdayEnergy.values[0][0], 1);
  assert.equal(stats.categorySlot.total, 3);
  const r = stats.categorySlot.rows.indexOf('회사');
  assert.equal(stats.categorySlot.values[r][0], 1);
  assert.equal(stats.categorySlot.values[r][2], 1);
});

test('예시 데이터는 실제 데이터와 분리된다(저장 코드에서 참조 없음, 실제 입력 불변)', () => {
  for (const file of ['src/hooks/useMindFitStore.ts', 'src/utils/storage.ts', 'src/utils/recommendation.ts']) {
    assert.ok(!readFileSync(file, 'utf8').includes('insightExample'), `${file}가 예시 데이터를 참조함`);
  }
  const real = input([session()]);
  const snapshot = JSON.stringify(real);
  const example = buildExampleInput(NOW);
  const exampleStats = computeInsights(example, 'all', NOW);
  assert.ok(exampleStats.sessionCount > 30);
  assert.equal(JSON.stringify(real), snapshot);
  assert.equal(computeInsights(real, 'all', NOW).sessionCount, 1);
  assert.ok(example.sessions.every((s) => s.id.startsWith('example_')));
  assert.equal(getDefaultMindFitData().sessions.length, 0);
});
