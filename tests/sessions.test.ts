import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addExposuresInData,
  computeElapsedMs,
  discardSessionInData,
  endSessionInData,
  isAbnormalSession,
  pauseSessionInData,
  resumeSessionInData,
  startSessionInData,
} from '../src/utils/sessions.ts';
import { validateAndMigrateData } from '../src/utils/storage.ts';
import { dataWith, mkTask } from './helpers.ts';

const T0 = new Date('2026-03-02T01:00:00Z');
const at = (min: number, sec = 0) => new Date(T0.getTime() + (min * 60 + sec) * 1000);

function started(targetMinutes: number | null = 25) {
  const task = mkTask('논문 읽기', { category: '대학원', importance: 'high', estimatedMinutes: 40 });
  const data = startSessionInData(
    dataWith([task]),
    { taskId: task.id, targetMinutes, startMethod: 'recommended' },
    T0
  );
  return { task, data };
}

test('정상 시작·종료: 실제 경과시간과 스냅샷이 기록된다', () => {
  const { task, data } = started(25);
  assert.ok(data.activeSession);
  const ended = endSessionInData(data, 'partial', at(10, 30));
  assert.equal(ended.activeSession, null);
  const s = ended.sessions[0];
  assert.equal(s.actualSeconds, 630);
  assert.equal(s.taskTitle, '논문 읽기');
  assert.equal(s.taskCategory, '대학원');
  assert.equal(s.taskImportance, 'high');
  assert.equal(s.taskEstimatedMinutes, 40);
  assert.equal(s.targetMinutes, 25);
  assert.equal(s.reachedTarget, false);
  assert.equal(s.startMethod, 'recommended');
  assert.equal(s.userEnergy, 'medium');
  assert.equal(s.usedTinyStart, false);
  assert.equal(ended.tasks.find((t) => t.id === task.id)?.status, 'in_progress');
});

test('일시정지 시간은 실행시간에서 제외되고 재개 후 이어서 계산된다', () => {
  const { data } = started(25);
  const paused = pauseSessionInData(data, at(5));
  // 일시정지 중에는 시간이 흐르지 않는다
  assert.equal(computeElapsedMs(paused.activeSession!, at(60).getTime()), 5 * 60 * 1000);
  const resumed = resumeSessionInData(paused, at(15));
  assert.equal(resumed.activeSession!.pausedTotalMs, 10 * 60 * 1000);
  assert.equal(computeElapsedMs(resumed.activeSession!, at(20).getTime()), 10 * 60 * 1000);
  const ended = endSessionInData(resumed, 'partial', at(30));
  assert.equal(ended.sessions[0].actualSeconds, 20 * 60);
  assert.equal(ended.sessions[0].reachedTarget, false);
});

test('목표 도달 여부와 타이머 없는 세션(null)을 구분한다', () => {
  const reached = endSessionInData(started(25).data, 'partial', at(26));
  assert.equal(reached.sessions[0].reachedTarget, true);
  const noTimer = endSessionInData(started(null).data, 'partial', at(3));
  assert.equal(noTimer.sessions[0].targetMinutes, null);
  assert.equal(noTimer.sessions[0].reachedTarget, null);
});

test('저장 후 다시 불러와도(새로고침) 진행 중 세션과 경과시간이 복구된다', () => {
  const { data } = started(25);
  const paused = pauseSessionInData(data, at(5));
  const restored = validateAndMigrateData(JSON.parse(JSON.stringify(paused)));
  assert.deepEqual(restored.activeSession, paused.activeSession);
  assert.equal(computeElapsedMs(restored.activeSession!, at(500).getTime()), 5 * 60 * 1000);
  const running = validateAndMigrateData(JSON.parse(JSON.stringify(data)));
  assert.equal(computeElapsedMs(running.activeSession!, at(12).getTime()), 12 * 60 * 1000);
});

test('동시에 여러 세션을 시작할 수 없다', () => {
  const { task, data } = started(25);
  const other = mkTask('다른 일');
  const withOther = { ...data, tasks: [...data.tasks, other] };
  const again = startSessionInData(withOther, { taskId: other.id, targetMinutes: 15, startMethod: 'manual' }, at(1));
  assert.equal(again, withOther);
  assert.equal(again.activeSession?.taskId, task.id);
});

test('완료/일부 진행/중단: 완료일 때만 과제가 완료 처리된다', () => {
  for (const outcome of ['partial', 'stopped'] as const) {
    const { task, data } = started(25);
    const ended = endSessionInData(data, outcome, at(30));
    assert.notEqual(ended.tasks.find((t) => t.id === task.id)?.status, 'done', outcome);
    assert.equal(ended.sessions[0].outcome, outcome);
  }
  const stopped = endSessionInData(started(25).data, 'stopped', at(2));
  assert.equal(stopped.tasks[0].status, 'todo');

  const { task, data } = started(25);
  const done = endSessionInData(data, 'completed', at(8));
  const t = done.tasks.find((x) => x.id === task.id)!;
  assert.equal(t.status, 'done');
  assert.ok(t.completedAt);
  assert.equal(done.logs.filter((l) => l.type === 'task_completed').length, 1);
});

test('타이머가 목표 시간에 도달해도 과제는 자동 완료되지 않는다', () => {
  const { task, data } = started(5);
  const much = endSessionInData(data, 'partial', at(60));
  assert.equal(much.tasks.find((t) => t.id === task.id)?.status, 'in_progress');
});

test('중복 종료·중복 완료가 기록되지 않는다', () => {
  const { data } = started(25);
  const once = endSessionInData(data, 'completed', at(8));
  const twice = endSessionInData(once, 'completed', at(9));
  assert.equal(twice, once);
  assert.equal(twice.sessions.length, 1);
  // 같은 ID의 세션이 이미 기록돼 있으면 다시 기록하지 않는다
  const dup = endSessionInData({ ...data, sessions: once.sessions }, 'partial', at(9));
  assert.equal(dup.sessions.length, 1);
  // 이미 완료된 과제에 대한 완료 세션은 완료 로그를 추가하지 않는다
  const doneTask = mkTask('이미 완료', { status: 'done', completedAt: '2026-03-01T00:00:00Z' });
  const s2 = startSessionInData(dataWith([doneTask]), { taskId: doneTask.id, targetMinutes: null, startMethod: 'manual' }, T0);
  const e2 = endSessionInData(s2, 'completed', at(1));
  assert.equal(e2.logs.filter((l) => l.type === 'task_completed').length, 0);
  assert.equal(e2.tasks[0].completedAt, '2026-03-01T00:00:00Z');
});

test('과제를 삭제해도 실행 기록은 유지되고, 삭제된 과제의 세션도 기록할 수 있다', () => {
  const { task, data } = started(25);
  const ended = endSessionInData(data, 'partial', at(10));
  const afterDelete = { ...ended, tasks: ended.tasks.filter((t) => t.id !== task.id) };
  assert.equal(afterDelete.sessions.length, 1);
  assert.equal(afterDelete.sessions[0].taskTitle, '논문 읽기');
  const orphan = endSessionInData({ ...data, tasks: [] }, 'completed', at(5));
  assert.equal(orphan.sessions.length, 1);
  assert.equal(orphan.sessions[0].outcome, 'completed');
});

test('비정상적으로 긴 세션은 감지되며, 직접 입력한 시간으로만 확정된다', () => {
  const { data } = started(25);
  assert.equal(isAbnormalSession(data.activeSession!, at(60).getTime()), false);
  assert.equal(isAbnormalSession(data.activeSession!, at(4 * 60).getTime()), true);
  const ended = endSessionInData(data, 'partial', at(4 * 60), { adjustedMinutes: 40 });
  assert.equal(ended.sessions[0].actualSeconds, 2400);
  assert.equal(ended.sessions[0].timeAdjusted, true);
  assert.equal(discardSessionInData(data).activeSession, null);
  assert.equal(discardSessionInData(data).sessions.length, 0);
});

test('추천 노출은 기록되고 중복되지 않으며, 추천으로 시작하면 실행 여부가 연결된다', () => {
  const task = mkTask('추천 과제');
  let data = dataWith([task]);
  data = addExposuresInData(data, 'now', [{ taskId: task.id, rank: 1 }], T0);
  data = addExposuresInData(data, 'now', [{ taskId: task.id, rank: 1 }], at(5));
  assert.equal(data.recommendationEvents.length, 1);
  assert.equal(data.recommendationEvents[0].startedSessionId, null);
  data = startSessionInData(data, { taskId: task.id, targetMinutes: 25, startMethod: 'recommended' }, at(6));
  assert.equal(data.recommendationEvents[0].startedSessionId, data.activeSession!.id);
});

test('기존(v1) 데이터는 새 필드 없이도 호환되고 알 수 없는 값은 미확인(null)이다', () => {
  const legacy = { version: 1, tasks: [{ id: 'a', title: '옛 과제' }], logs: [], checkIn: {}, activeTaskId: null };
  const d = validateAndMigrateData(legacy);
  assert.equal(d.tasks.length, 1);
  assert.deepEqual(d.sessions, []);
  assert.equal(d.activeSession, null);
  assert.deepEqual(d.recommendationEvents, []);
  const withSession = validateAndMigrateData({
    ...legacy,
    sessions: [
      { id: 's1', taskId: 'a', startedAt: '2026-03-02T01:00:00Z', endedAt: '2026-03-02T01:10:00Z', actualSeconds: 600, outcome: 'partial' },
      { id: 's1', taskId: 'a', startedAt: '2026-03-02T01:00:00Z', endedAt: '2026-03-02T01:10:00Z', actualSeconds: 600, outcome: 'partial' },
      { id: 'bad', taskId: 'a', outcome: 'weird' },
    ],
  });
  assert.equal(withSession.sessions.length, 1);
  const s = withSession.sessions[0];
  assert.equal(s.userEnergy, null);
  assert.equal(s.taskCategory, null);
  assert.equal(s.startMethod, null);
  assert.equal(s.usedTinyStart, null);
  assert.equal(s.reachedTarget, null);
});
