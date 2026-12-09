import type {
  EnergyLevel,
  FocusSession,
  Importance,
  RecommendationEvent,
  SessionOutcome,
  TaskCategory,
} from '../types/mindfit';
import type { InsightInput } from './insights';

/**
 * '예시 데이터 미리보기' 전용 샘플. 화면 메모리에서만 사용하며
 * localStorage 저장, 실제 사용자 기록과의 병합, 추천 반영에 절대 쓰이지 않는다.
 * (이 모듈은 저장소·스토어를 import하지 않는다.)
 */
export const EXAMPLE_DATA_LABEL = '예시 데이터';

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CATEGORIES: TaskCategory[] = ['회사', '대학원', '자기계발', '개인'];
const TARGETS = [15, 25, 45];

export function buildExampleInput(now: Date = new Date()): InsightInput {
  const rand = mulberry32(20260101);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];
  const sessions: FocusSession[] = [];

  for (let i = 0; i < 64; i += 1) {
    const daysAgo = Math.floor(rand() * 42);
    const hour = pick([7, 9, 10, 13, 15, 16, 19, 21, 22, 1]);
    const started = new Date(now.getTime() - daysAgo * 86400000);
    started.setUTCHours((hour - 9 + 24) % 24, Math.floor(rand() * 60), 0, 0); // KST → UTC
    if (started.getTime() > now.getTime()) started.setTime(now.getTime() - 3600000);

    const category = pick(CATEGORIES);
    const energy: EnergyLevel = pick<EnergyLevel>(['low', 'medium', 'medium', 'high']);
    const target = pick(TARGETS);
    const morning = hour >= 6 && hour < 12;
    const completeChance = morning ? 0.65 : 0.35;
    const r = rand();
    const outcome: SessionOutcome =
      r < completeChance ? 'completed' : r < completeChance + 0.3 ? 'partial' : 'stopped';
    const reached = rand() < (target === 25 ? 0.8 : target === 15 ? 0.6 : 0.4);
    const seconds = Math.round(
      (reached ? target * (1 + rand() * 0.2) : target * (0.3 + rand() * 0.6)) * 60
    );
    const importance: Importance = pick<Importance>(['low', 'medium', 'high']);
    const taskNo = i % 24;
    const estimate = [30, 45, 60][taskNo % 3];

    sessions.push({
      id: `example_${i}`,
      taskId: `example_task_${taskNo}`,
      taskTitle: `예시 과제 ${taskNo + 1}`,
      taskCategory: category,
      taskImportance: importance,
      taskRequiredFocus: 'medium',
      taskEstimatedMinutes: estimate,
      taskEstimateConfirmed: true,
      startedAt: started.toISOString(),
      endedAt: new Date(started.getTime() + seconds * 1000).toISOString(),
      actualSeconds: seconds,
      targetMinutes: target,
      reachedTarget: reached,
      userEnergy: energy,
      outcome,
      startMethod: rand() < 0.6 ? 'recommended' : 'manual',
      usedTinyStart: rand() < 0.5,
    });
  }

  const recommendationEvents: RecommendationEvent[] = Array.from({ length: 24 }, (_, i) => ({
    id: `example_rec_${i}`,
    taskId: `example_task_${i}`,
    shownAt: new Date(now.getTime() - Math.floor(rand() * 30) * 86400000 - 3600000).toISOString(),
    mode: pick<RecommendationEvent['mode']>(['now', 'now', 'top3', 'plan']),
    rank: 1,
    startedSessionId: rand() < 0.55 ? `example_${i}` : null,
  }));

  return { sessions, tasks: [], recommendationEvents };
}
