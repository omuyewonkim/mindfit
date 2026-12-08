import type { Task, UserCheckIn } from '../types/mindfit';
import { getDueDaysDiff, formatDueBadge } from './date';
import { energyRank, importanceRank, formatMinutes, FOCUS_LABELS } from './labels';

export interface RecommendationOutput {
  status: 'no_tasks' | 'all_done' | 'all_excluded' | 'matched' | 'partial_fit';
  primary: Task | null;
  reason: string;
  alternatives: Task[];
  urgentMismatch: Task | null;
  urgentMismatchReason: string;
}

interface ScoredCandidate {
  task: Task;
  exactTime: boolean;
  exactEnergy: boolean;
  urgencyScore: number;
  importanceScore: number;
  continuityScore: number;
  capacityFitScore: number;
  rotationPenalty: number;
  totalScore: number;
  dueDiff: number | null;
}

function getUrgencyScore(dueDiff: number | null): number {
  if (dueDiff === null) return 0;
  if (dueDiff < 0) return 100 + Math.min(30, Math.abs(dueDiff) * 3);
  if (dueDiff === 0) return 95;
  if (dueDiff === 1) return 80;
  if (dueDiff <= 3) return 65;
  if (dueDiff <= 7) return 40;
  if (dueDiff <= 14) return 20;
  return 5;
}

function scoreCandidate(
  task: Task,
  checkIn: UserCheckIn,
  recentShownIds: string[]
): ScoredCandidate {
  const exactTime = task.estimatedMinutes <= checkIn.availableMinutes;
  const exactEnergy = energyRank(task.requiredFocus) <= energyRank(checkIn.energy);
  const dueDiff = getDueDaysDiff(task.dueDate);
  const urgencyScore = getUrgencyScore(dueDiff);
  const importanceScore = importanceRank(task.importance) * 14;
  const continuityScore = task.status === 'in_progress' ? 22 : 0;

  // Rules 8 & 9: When energy is high and time is ample, reward challenging/substantial tasks
  // so short & easy chores aren't endlessly recommended over important work.
  let capacityFitScore = 0;
  const userRank = energyRank(checkIn.energy);
  const taskRank = energyRank(task.requiredFocus);

  if (userRank === 3 && checkIn.availableMinutes >= 60) {
    if (taskRank === 3) capacityFitScore += 24;
    else if (taskRank === 2) capacityFitScore += 10;
    if (task.estimatedMinutes >= 30 && task.estimatedMinutes <= checkIn.availableMinutes) {
      capacityFitScore += 12;
    }
  } else if (userRank === 2 && checkIn.availableMinutes >= 30) {
    if (taskRank === 2) capacityFitScore += 12;
    if (task.estimatedMinutes >= 15 && task.estimatedMinutes <= checkIn.availableMinutes) {
      capacityFitScore += 8;
    }
  } else if (userRank === 1) {
    if (taskRank === 1) capacityFitScore += 16;
  }

  // Prefer tasks that fit available time well without being suspiciously tiny unless time is short
  if (exactTime && checkIn.availableMinutes >= 30 && task.estimatedMinutes <= 5) {
    capacityFitScore -= 6;
  }

  // Rotation penalty if already shown in this session ("다른 일 추천받기")
  const recentIdx = recentShownIds.indexOf(task.id);
  const rotationPenalty = recentIdx === -1 ? 0 : 120 - recentIdx * 10;

  const fitBonus = (exactTime ? 200 : 0) + (exactEnergy ? 200 : 0);

  // If no exact match, still prefer tasks closer to available time and energy
  const timeOverPenalty = exactTime
    ? 0
    : Math.min(60, Math.round((task.estimatedMinutes - checkIn.availableMinutes) / 5));
  const energyOverPenalty = exactEnergy ? 0 : (taskRank - userRank) * 25;

  const totalScore =
    fitBonus +
    urgencyScore +
    importanceScore +
    continuityScore +
    capacityFitScore -
    timeOverPenalty -
    energyOverPenalty -
    rotationPenalty;

  return {
    task,
    exactTime,
    exactEnergy,
    urgencyScore,
    importanceScore,
    continuityScore,
    capacityFitScore,
    rotationPenalty,
    totalScore,
    dueDiff,
  };
}

function buildReason(candidate: ScoredCandidate, checkIn: UserCheckIn): string {
  const { task, exactTime, exactEnergy, dueDiff } = candidate;
  const parts: string[] = [];

  if (task.status === 'in_progress') {
    parts.push('이미 시작한 일이라 흐름을 다시 이어가기 좋아요.');
  }

  if (dueDiff !== null && dueDiff < 0) {
    parts.push('마감이 지나 우선 살펴볼 필요가 있어요.');
  } else if (dueDiff === 0) {
    parts.push('오늘 마감 예정이라 먼저 손대두면 마음이 편해져요.');
  } else if (dueDiff !== null && dueDiff <= 2) {
    parts.push(`${formatDueBadge(task.dueDate).label} 일정이 가까워 우선 추천했어요.`);
  } else if (task.importance === 'high') {
    parts.push('중요도가 높은 과제라 지금 챙겨두면 좋아요.');
  }

  if (exactTime && exactEnergy) {
    if (checkIn.energy === 'high' && task.requiredFocus === 'high') {
      parts.push(
        `집중도가 충분한 지금(${formatMinutes(checkIn.availableMinutes)}) 밀도 있는 과제를 다루기에 알맞아요.`
      );
    } else {
      parts.push(
        `예상 ${formatMinutes(task.estimatedMinutes)} · 필요 집중도 '${FOCUS_LABELS[task.requiredFocus]}'으로 현재 상태에 잘 맞아요.`
      );
    }
  } else {
    parts.push(
      `현재 조건에 딱 맞는 과제가 없어, 전체 완료 대신 첫 5분만 작게 시작할 수 있도록 제안했어요.`
    );
  }

  return parts.slice(0, 2).join(' ');
}

/**
 * Recommends the best single task (plus up to 2 alternatives and an optional urgent mismatch alert)
 * based purely on deterministic MindFit rules.
 */
export function recommendTasks(
  tasks: Task[],
  checkIn: UserCheckIn,
  excludedIds: string[] = [],
  recentShownIds: string[] = []
): RecommendationOutput {
  if (tasks.length === 0) {
    return {
      status: 'no_tasks',
      primary: null,
      reason: '',
      alternatives: [],
      urgentMismatch: null,
      urgentMismatchReason: '',
    };
  }

  const scopedTasks =
    checkIn.scope === '전체'
      ? tasks
      : tasks.filter((t) => t.category === checkIn.scope);

  if (scopedTasks.length === 0) {
    return {
      status: 'no_tasks',
      primary: null,
      reason: '',
      alternatives: [],
      urgentMismatch: null,
      urgentMismatchReason: '',
    };
  }

  const activeTasks = scopedTasks.filter((t) => t.status !== 'done');
  if (activeTasks.length === 0) {
    return {
      status: 'all_done',
      primary: null,
      reason: '',
      alternatives: [],
      urgentMismatch: null,
      urgentMismatchReason: '',
    };
  }

  const excludedSet = new Set(excludedIds);
  const availablePool = activeTasks.filter((t) => !excludedSet.has(t.id));

  if (availablePool.length === 0) {
    return {
      status: 'all_excluded',
      primary: null,
      reason: '',
      alternatives: [],
      urgentMismatch: null,
      urgentMismatchReason: '',
    };
  }

  const scored = availablePool
    .map((task) => scoreCandidate(task, checkIn, recentShownIds))
    .sort((a, b) => b.totalScore - a.totalScore);

  const primaryCandidate = scored[0];
  const exactFitExists = scored.some((c) => c.exactTime && c.exactEnergy);
  const alternatives = scored.slice(1, 3).map((c) => c.task);

  // Urgent mismatch check: urgent (overdue or due <= 2 days) task that didn't fit time/energy
  // and isn't already the primary recommendation
  const urgentMismatchCandidate = scored.find(
    (c) =>
      c.task.id !== primaryCandidate.task.id &&
      c.dueDiff !== null &&
      c.dueDiff <= 2 &&
      (!c.exactTime || !c.exactEnergy)
  );

  let urgentMismatchReason = '';
  if (urgentMismatchCandidate) {
    const dueLabel = formatDueBadge(urgentMismatchCandidate.task.dueDate).label;
    urgentMismatchReason = `${dueLabel}이지만 예상 시간이나 필요 집중도가 지금 조건보다 높아요. 끝까지 다 하지 않고 첫 단계만 열어둘 수 있어요.`;
  }

  return {
    status: exactFitExists ? 'matched' : 'partial_fit',
    primary: primaryCandidate.task,
    reason: buildReason(primaryCandidate, checkIn),
    alternatives,
    urgentMismatch: urgentMismatchCandidate ? urgentMismatchCandidate.task : null,
    urgentMismatchReason,
  };
}
