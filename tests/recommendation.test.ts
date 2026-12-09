import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDayPlan,
  pickTopPriorities,
  rankTasks,
  recommendTasks,
} from '../src/utils/recommendation.ts';
import { checkIn, dayOffset, mkTask } from './helpers.ts';

test('마감 임박 과제가 쉬운 과제보다 우선한다 (에너지·시간 조합 3가지)', () => {
  const urgent = mkTask('보고서', {
    dueDate: dayOffset(0),
    importance: 'high',
    requiredFocus: 'high',
    estimatedMinutes: 90,
  });
  const easy = mkTask('방 정리', { requiredFocus: 'low', estimatedMinutes: 10, importance: 'low' });
  for (const [energy, minutes] of [['low', 15], ['medium', 30], ['high', 60]] as const) {
    const r = recommendTasks([easy, urgent], checkIn(energy, minutes));
    assert.equal(r.primary?.id, urgent.id, `${energy}/${minutes}`);
  }
});

test('에너지가 낮아도 마감 임박한 중요 과제는 일부(첫 구간)로 추천된다', () => {
  const important = mkTask('논문 분석', {
    importance: 'high',
    requiredFocus: 'high',
    dueDate: dayOffset(2),
    estimatedMinutes: 60,
  });
  const chores = [
    mkTask('청소', { requiredFocus: 'low', estimatedMinutes: 10, importance: 'low' }),
    mkTask('메일', { requiredFocus: 'low', estimatedMinutes: 5 }),
  ];
  const r = recommendTasks([...chores, important], checkIn('low', 30));
  assert.equal(r.primary?.id, important.id);
  assert.ok(r.primaryPartial);
  assert.ok(r.primaryMinutes <= 15);
});

test('5일 뒤 마감 중요 과제가 쉬운 저중요도 과제보다 우선한다', () => {
  const week = mkTask('중요 과제', {
    importance: 'high',
    requiredFocus: 'high',
    dueDate: dayOffset(5),
    estimatedMinutes: 60,
  });
  const chores = [mkTask('청소', { requiredFocus: 'low', importance: 'low', estimatedMinutes: 10 })];
  assert.equal(recommendTasks([...chores, week], checkIn('low', 30)).primary?.id, week.id);
});

test('하루 계획 합계는 가용시간을 넘지 않고, 부족하면 일부 배정·별도 표시한다', () => {
  const tasks = [
    mkTask('A', { estimatedMinutes: 40, dueDate: dayOffset(1), importance: 'high' }),
    mkTask('B', { estimatedMinutes: 50, dueDate: dayOffset(2) }),
    mkTask('C', { estimatedMinutes: 30 }),
    mkTask('D', { estimatedMinutes: 20, requiredFocus: 'low' }),
  ];
  for (const minutes of [5, 15, 30, 60]) {
    const ci = checkIn('medium', minutes);
    const plan = buildDayPlan(rankTasks(tasks, ci), ci);
    const sum = plan.items.reduce((acc, i) => acc + i.minutes, 0);
    assert.ok(sum <= minutes, `${minutes}분: 합계 ${sum}`);
    assert.equal(sum, plan.totalMinutes);
  }
  const small = recommendTasks(tasks, checkIn('medium', 15));
  assert.ok(small.primary && small.primaryPartial && small.primaryMinutes <= 15);
});

test('과제가 하나뿐이면 대안 없음 안내를 준다', () => {
  const only = mkTask('유일한 일');
  const r = recommendTasks([only], checkIn('medium', 30), [], [only.id]);
  assert.equal(r.primary?.id, only.id);
  assert.ok(r.alternativeNote.length > 0);
});

test('다른 추천은 이전과 다른 과제를 보여주고, 모두 소진되면 순환 안내를 준다', () => {
  const a = mkTask('A', { importance: 'high' });
  const b = mkTask('B');
  const c = mkTask('C', { importance: 'low' });
  const ci = checkIn('medium', 30);
  const first = recommendTasks([a, b, c], ci).primary!;
  const second = recommendTasks([a, b, c], ci, [], [first.id]).primary!;
  const third = recommendTasks([a, b, c], ci, [], [second.id, first.id]).primary!;
  assert.equal(new Set([first.id, second.id, third.id]).size, 3);
  const wrap = recommendTasks([a, b, c], ci, [], [third.id, second.id, first.id]);
  assert.ok(wrap.primary);
  assert.ok(wrap.alternativeNote.length > 0);
});

test('모든 과제가 완료되면 추천하지 않고, 완료 과제는 추천에서 제외한다', () => {
  const done = [mkTask('끝1', { status: 'done' }), mkTask('끝2', { status: 'done' })];
  const ci = checkIn('high', 60);
  const r = recommendTasks(done, ci);
  assert.equal(r.status, 'all_done');
  assert.equal(r.primary, null);
  assert.equal(rankTasks(done, ci).length, 0);
  const mixed = [mkTask('끝', { status: 'done', importance: 'high', dueDate: dayOffset(0) }), mkTask('남은 일')];
  assert.equal(recommendTasks(mixed, checkIn('medium', 30)).primary?.title, '남은 일');
  assert.equal(recommendTasks([], checkIn('medium', 30)).status, 'no_tasks');
});

test('우선순위 3개 모드는 최대 3개, 예상시간 미확정 과제는 표시된다', () => {
  const tasks = [mkTask('a', { importance: 'high' }), mkTask('b'), mkTask('c'), mkTask('d')];
  assert.equal(pickTopPriorities(rankTasks(tasks, checkIn('medium', 30))).length, 3);
  const ci = checkIn('medium', 60);
  const plan = buildDayPlan(
    rankTasks(
      [mkTask('추정'), mkTask('확정', { estimatedMinutes: 20, estimateConfirmed: true })],
      ci
    ),
    ci
  );
  assert.equal(plan.items.find((i) => i.task.title === '추정')?.unconfirmed, true);
  assert.equal(plan.items.find((i) => i.task.title === '확정')?.unconfirmed, false);
});
