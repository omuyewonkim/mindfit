import type { EnergyLevel, Task, UserCheckIn } from '../types/mindfit';
import { getDueDaysDiff, formatDueBadge } from './date';
import { energyRank, importanceRank, formatMinutes } from './labels';
import { effectiveEstimate, personalAdjustment, type PersonalPattern } from './personalPattern';

export { isEstimateUnconfirmed } from './estimate';
import { isEstimateUnconfirmed } from './estimate';

export interface RankedTask {
  task: Task;
  score: number;
  dueDiff: number | null;
  exactTime: boolean;
  exactEnergy: boolean;
  /** 개인 패턴으로 보정한 예상시간(분). 패턴이 없으면 과제의 예상시간 그대로. */
  estimate: number;
  /** 개인 실행 패턴이 시간 또는 순서에 반영됐는지. */
  personalized: boolean;
  /** 이번 실행에서 권장하는 시간(분). 전체 과제가 어려우면 일부만 배정한다. */
  minutes: number;
  /** true이면 전체가 아니라 일부(첫 구간)만 하는 추천이다. */
  partial: boolean;
  unconfirmed: boolean;
  reason: string;
}

export interface RecommendationOutput {
  status: 'no_tasks' | 'all_done' | 'all_excluded' | 'matched' | 'partial_fit';
  primary: Task | null;
  reason: string;
  alternatives: Task[];
  urgentMismatch: Task | null;
  urgentMismatchReason: string;
  /** 지금 할 일의 권장 실행 시간. */
  primaryMinutes: number;
  primaryPartial: boolean;
  /** 다른 추천이 불가능하거나 제한될 때의 안내. */
  alternativeNote: string;
  /** 개인 실행 패턴이 지금 추천에 반영됐는지. */
  personalized: boolean;
}

export interface DayPlanItem {
  task: Task;
  minutes: number;
  partial: boolean;
  unconfirmed: boolean;
  reason: string;
}

export interface DayPlanOverflow {
  task: Task;
  reason: string;
  unconfirmed: boolean;
}

export interface DayPlan {
  items: DayPlanItem[];
  overflow: DayPlanOverflow[];
  totalMinutes: number;
  availableMinutes: number;
}

const MIN_CHUNK_MINUTES = 5;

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

/** 필요 에너지가 현재 에너지보다 높을 때 한 번에 권장하는 최대 시간. */
function energyChunkCap(userEnergy: EnergyLevel, taskEnergy: EnergyLevel): number {
  const gap = energyRank(taskEnergy) - energyRank(userEnergy);
  if (gap <= 0) return Infinity;
  return gap >= 2 ? 15 : 25;
}

function chunkMinutes(task: Task, estimate: number, availableMinutes: number, userEnergy: EnergyLevel) {
  const cap = energyChunkCap(userEnergy, task.requiredFocus);
  const minutes = Math.max(1, Math.min(estimate, Math.max(availableMinutes, 1), cap));
  return { minutes, partial: minutes < estimate };
}

function buildReason(
  task: Task,
  estimate: number,
  adjusted: boolean,
  dueDiff: number | null,
  exactTime: boolean,
  exactEnergy: boolean,
  minutes: number,
  partial: boolean
): string {
  const parts: string[] = [];

  if (dueDiff !== null && dueDiff < 0) {
    parts.push('마감이 지나 가장 먼저 살펴볼 과제예요.');
  } else if (dueDiff === 0) {
    parts.push(
      task.importance === 'high' ? '오늘 마감이고 중요도가 높아요.' : '오늘 마감이에요.'
    );
  } else if (dueDiff !== null && dueDiff <= 3) {
    parts.push(
      `${formatDueBadge(task.dueDate).label}${
        task.importance === 'high' ? ', 중요도가 높아요.' : ' 일정이 가까워요.'
      }`
    );
  } else if (task.importance === 'high') {
    parts.push('중요도가 높은 과제예요.');
  } else if (task.status === 'in_progress') {
    parts.push('이미 시작한 일이라 이어가기 좋아요.');
  }

  if (partial) {
    parts.push(
      `전체 예상 ${formatMinutes(estimate)} 중 지금은 첫 ${formatMinutes(minutes)}만 진행해요.`
    );
  } else if (exactTime && exactEnergy) {
    parts.push(`예상 ${formatMinutes(estimate)}로 지금 상태에 맞아요.`);
  }

  if (parts.length === 0) parts.push('지금 상태에서 시작하기 무난한 과제예요.');
  const text = parts.slice(0, 2).join(' ');
  return adjusted ? `${text} 내 실행 기록으로 시간을 보정했어요.` : text;
}

function scoreTask(
  task: Task,
  checkIn: UserCheckIn,
  pattern: PersonalPattern | null,
  now: Date
): RankedTask {
  const estimate = effectiveEstimate(task.estimatedMinutes, pattern);
  const exactTime = estimate <= checkIn.availableMinutes;
  const exactEnergy = energyRank(task.requiredFocus) <= energyRank(checkIn.energy);
  const dueDiff = getDueDaysDiff(task.dueDate);

  // 우선순위: 마감 + 중요도가 주된 요소. 마감이 가까울수록 오래 걸리는 일을 먼저 시작해야 하므로 가산한다.
  const workloadPressure = dueDiff !== null && dueDiff <= 3 ? Math.min(15, Math.round(estimate / 10)) : 0;
  const priority =
    getUrgencyScore(dueDiff) +
    importanceRank(task.importance) * 20 +
    workloadPressure +
    (task.status === 'in_progress' ? 15 : 0);

  // 적합도: 보조 요소. 상한/하한을 두어 마감 임박 과제가 에너지·시간 때문에 밀리지 않게 한다.
  const energyGap = energyRank(task.requiredFocus) - energyRank(checkIn.energy);
  const energyFit = energyGap <= 0 ? 10 : -energyGap * 8;
  const timeFit = exactTime
    ? 10
    : -Math.min(12, Math.round(((estimate - checkIn.availableMinutes) / estimate) * 12));
  const fit = Math.max(-20, Math.min(20, energyFit + timeFit));

  // 개인 실행 패턴: 순서에는 소폭(±8점 이내)만 반영한다. 마감·중요도가 항상 우선.
  const personal = personalAdjustment(task, checkIn, pattern, now);

  const { minutes, partial } = chunkMinutes(task, estimate, checkIn.availableMinutes, checkIn.energy);
  const adjustedEstimate = estimate !== task.estimatedMinutes;

  return {
    task,
    score: priority + fit + personal,
    dueDiff,
    exactTime,
    exactEnergy,
    estimate,
    personalized: adjustedEstimate || personal !== 0,
    minutes,
    partial,
    unconfirmed: isEstimateUnconfirmed(task),
    reason: buildReason(task, estimate, adjustedEstimate, dueDiff, exactTime, exactEnergy, minutes, partial),
  };
}

/**
 * 미완료·범위 내·제외되지 않은 과제를 우선순위 순으로 정렬한다.
 */
export function rankTasks(
  tasks: Task[],
  checkIn: UserCheckIn,
  excludedIds: string[] = [],
  pattern: PersonalPattern | null = null,
  now: Date = new Date()
): RankedTask[] {
  const excluded = new Set(excludedIds);
  return tasks
    .filter((t) => t.status !== 'done')
    .filter((t) => checkIn.scope === '전체' || t.category === checkIn.scope)
    .filter((t) => !excluded.has(t.id))
    .map((t) => scoreTask(t, checkIn, pattern, now))
    .sort((a, b) => b.score - a.score || a.task.createdAt.localeCompare(b.task.createdAt));
}

/** 우선순위 3개 모드. */
export function pickTopPriorities(ranked: RankedTask[], count = 3): RankedTask[] {
  return ranked.slice(0, count);
}

/**
 * 하루 계획: 가용시간을 넘지 않도록 우선순위 순으로 시간을 배정한다.
 * 전체가 들어가지 않으면 남은 시간만큼 일부를 배정하고, 그것도 어렵다면 별도 표시한다.
 */
export function buildDayPlan(ranked: RankedTask[], checkIn: UserCheckIn): DayPlan {
  const items: DayPlanItem[] = [];
  const overflow: DayPlanOverflow[] = [];
  let remaining = checkIn.availableMinutes;

  for (const entry of ranked) {
    const { task } = entry;
    const energyCap = energyChunkCap(checkIn.energy, task.requiredFocus);
    const full = entry.estimate;

    if (remaining >= full && full <= energyCap) {
      items.push({ task, minutes: full, partial: false, unconfirmed: entry.unconfirmed, reason: entry.reason });
      remaining -= full;
      continue;
    }

    const part = Math.min(remaining, energyCap, full);
    const usefulChunk = Math.min(MIN_CHUNK_MINUTES, full);
    if (part >= usefulChunk && part > 0 && part < Infinity) {
      items.push({
        task,
        minutes: part,
        partial: part < full,
        unconfirmed: entry.unconfirmed,
        reason:
          part < full
            ? `전체 ${formatMinutes(full)} 중 첫 ${formatMinutes(part)}만 배정했어요.`
            : entry.reason,
      });
      remaining -= part;
      continue;
    }

    overflow.push({
      task,
      unconfirmed: entry.unconfirmed,
      reason:
        remaining <= 0
          ? '가용 시간을 모두 배정했어요.'
          : `예상 ${formatMinutes(full)} · 남은 시간 ${formatMinutes(remaining)}로는 시작하기 어려워요.`,
    });
  }

  return {
    items,
    overflow: overflow.slice(0, 5),
    totalMinutes: checkIn.availableMinutes - remaining,
    availableMinutes: checkIn.availableMinutes,
  };
}

function emptyOutput(status: RecommendationOutput['status']): RecommendationOutput {
  return {
    status,
    primary: null,
    reason: '',
    alternatives: [],
    urgentMismatch: null,
    urgentMismatchReason: '',
    primaryMinutes: 0,
    primaryPartial: false,
    alternativeNote: '',
    personalized: false,
  };
}

/**
 * 지금 할 일 1개 + 대안 2개. recentShownIds에 있는 과제는 '다른 추천'을 위해 뒤로 미룬다.
 * 새로 보여줄 과제가 없으면(대안 없음) 처음부터 다시 순환하고 그 사실을 안내한다.
 */
export function recommendTasks(
  tasks: Task[],
  checkIn: UserCheckIn,
  excludedIds: string[] = [],
  recentShownIds: string[] = [],
  pattern: PersonalPattern | null = null
): RecommendationOutput {
  const scoped = tasks.filter((t) => checkIn.scope === '전체' || t.category === checkIn.scope);
  if (scoped.length === 0) return emptyOutput('no_tasks');
  if (scoped.every((t) => t.status === 'done')) return emptyOutput('all_done');

  const ranked = rankTasks(tasks, checkIn, excludedIds, pattern);
  if (ranked.length === 0) return emptyOutput('all_excluded');

  const shown = new Set(recentShownIds);
  const fresh = ranked.filter((r) => !shown.has(r.task.id));
  const cycled = fresh.length === 0;
  const ordered = cycled ? ranked : [...fresh, ...ranked.filter((r) => shown.has(r.task.id))];

  const primary = ordered[0];
  const alternatives = ordered.slice(1, 3).map((r) => r.task);

  let alternativeNote = '';
  if (ranked.length === 1) {
    alternativeNote =
      excludedIds.length > 0
        ? '건너뛴 과제를 제외하면 추천할 다른 할 일이 없어요.'
        : '추천할 수 있는 다른 할 일이 없어요. 할 일을 추가하면 선택지가 늘어나요.';
  } else if (cycled) {
    alternativeNote = '모든 후보를 한 번씩 보여드렸어요. 처음 추천부터 다시 보여드려요.';
  }

  const urgentMismatch = ordered.find(
    (r) =>
      r.task.id !== primary.task.id &&
      r.dueDiff !== null &&
      r.dueDiff <= 2 &&
      (!r.exactTime || !r.exactEnergy)
  );

  return {
    status: ranked.some((r) => r.exactTime && r.exactEnergy) ? 'matched' : 'partial_fit',
    primary: primary.task,
    reason: primary.reason,
    alternatives,
    urgentMismatch: urgentMismatch?.task ?? null,
    urgentMismatchReason: urgentMismatch
      ? `${formatDueBadge(urgentMismatch.task.dueDate).label}이지만 예상 시간이나 필요 에너지가 지금 조건보다 높아요. 끝까지 하지 않고 첫 단계만 열어둘 수 있어요.`
      : '',
    primaryMinutes: primary.minutes,
    primaryPartial: primary.partial,
    alternativeNote,
    personalized: primary.personalized,
  };
}
