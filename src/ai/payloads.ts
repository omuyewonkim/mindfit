import type {
  CoachRequest,
  CoachTaskInput,
  InterpretRequest,
  ParsedTask,
  ParseTasksRequest,
} from '../types/ai';
import type { TaskCategory } from '../types/mindfit';
import { getDueDaysDiff, getKstToday } from '../utils/date';
import type { InsightStats } from '../utils/insights';
import { isEstimateUnconfirmed } from '../utils/estimate';
import type { PersonalPattern } from '../utils/personalPattern';
import type { RankedTask, RecommendationOutput } from '../utils/recommendation';
import type { UserCheckIn } from '../types/mindfit';

export const AI_PARSE_TEXT_MAX = 2000;
export const COACH_MAX_TASKS = 5;

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** A. 사용자가 직접 입력한 텍스트와 날짜 해석용 정보만 보낸다(기존 할 일·기록은 보내지 않음). */
export function buildParseRequest(text: string, now: Date = new Date()): ParseTasksRequest {
  const today = getKstToday(now);
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  return { text: text.trim().slice(0, AI_PARSE_TEXT_MAX), today, weekday: WEEKDAYS[dow] };
}

export interface CoachBuild {
  request: CoachRequest;
  /** 서버가 돌려준 별칭(T1..)을 실제 과제 ID로 되돌리는 표. 서버로는 전송되지 않는다. */
  aliasToTaskId: Record<string, string>;
}

/** B. 상위 과제 최대 5개의 속성만 보낸다. 실제 ID·메모·링크·원본 세션 기록은 보내지 않는다. */
export function buildCoachRequest(
  ranked: RankedTask[],
  checkIn: UserCheckIn,
  recommendation: RecommendationOutput,
  pattern: PersonalPattern | null,
  now: Date = new Date()
): CoachBuild {
  const top = ranked.slice(0, COACH_MAX_TASKS);
  const aliasToTaskId: Record<string, string> = {};
  const tasks: CoachTaskInput[] = top.map((entry, i) => {
    const alias = `T${i + 1}`;
    aliasToTaskId[alias] = entry.task.id;
    const t = entry.task;
    return {
      alias,
      title: t.title.slice(0, 100),
      category: t.category,
      dueInDays: getDueDaysDiff(t.dueDate, now),
      importance: t.importance,
      estimatedMinutes: entry.estimate,
      estimateConfirmed: !isEstimateUnconfirmed(t),
      requiredFocus: t.requiredFocus,
      status: t.status === 'in_progress' ? 'in_progress' : 'todo',
      stepsDone: t.steps.filter((s) => s.completed).length,
      stepsTotal: t.steps.length,
    };
  });
  const primaryAlias =
    Object.entries(aliasToTaskId).find(([, id]) => id === recommendation.primary?.id)?.[0] ?? null;

  return {
    aliasToTaskId,
    request: {
      state: { energy: checkIn.energy, availableMinutes: checkIn.availableMinutes },
      tasks,
      algorithm: {
        primaryAlias,
        reason: recommendation.reason,
        recommendedMinutes: recommendation.primaryMinutes,
        partial: recommendation.primaryPartial,
      },
      pattern: pattern
        ? {
            sessionCount: pattern.sessionCount,
            slotCompletedPct: Object.fromEntries(
              Object.entries(pattern.slotCompletedPct).map(([k, v]) => [k, Math.round(v as number)])
            ),
            energyCompletedPct: Object.fromEntries(
              Object.entries(pattern.energyCompletedPct).map(([k, v]) => [k, Math.round(v as number)])
            ),
            bestFocusUnitMinutes: pattern.bestFocusUnit,
            estimateRatio: pattern.estimateRatio === null ? null : Math.round(pattern.estimateRatio * 10) / 10,
          }
        : null,
    },
  };
}

const round = (v: number | null) => (v === null ? null : Math.round(v));

/**
 * C. 이미 계산된 통계 요약만 보낸다. 과제 제목·ID·개별 세션은 포함하지 않는다.
 * 응답에는 여기에 있는 숫자만 쓸 수 있고, 서버가 이를 검증한다.
 */
export function buildInterpretRequest(
  stats: InsightStats,
  ruleInsights: string[],
  periodLabel: string
): InterpretRequest {
  return {
    period: periodLabel,
    stats: {
      sessions: stats.sessionCount,
      totalMinutes: Math.round(stats.totalSeconds / 60),
      completedTasks: stats.completedTaskCount,
      timeSlots: stats.timeSlots
        .filter((t) => t.total > 0)
        .map((t) => ({
          slot: t.label,
          sessions: t.total,
          completed: t.completed,
          partial: t.partial,
          stopped: t.stopped,
          completedPct: round(t.completedPct),
        })),
      energy: stats.energy
        .filter((e) => e.total > 0 && e.energy !== 'unknown')
        .map((e) => ({
          energy: e.energy === 'low' ? '낮음' : e.energy === 'medium' ? '보통' : '높음',
          sessions: e.total,
          completedPct: round(e.completedPct),
          partialPct: round(e.partialPct),
          stoppedPct: round(e.stoppedPct),
        })),
      focusUnits: stats.focusUnits.map((u) => ({
        targetMinutes: u.targetMinutes,
        sessions: u.sessions,
        reached: u.reached,
        reachedPct: round(u.reachedPct),
      })),
      estimate:
        stats.estimate.tasks > 0
          ? {
              tasks: stats.estimate.tasks,
              medianRatio: stats.estimate.medianRatio === null ? null : Math.round(stats.estimate.medianRatio * 10) / 10,
            }
          : null,
      categories: stats.categories.map((c) => ({
        category: c.category,
        minutes: Math.round(c.seconds / 60),
        pct: round(c.pct),
      })),
      recommendationConversion: stats.conversion
        .filter((c) => c.shown > 0)
        .map((c) => ({ mode: c.mode, shown: c.shown, started: c.started, startedPct: round(c.startedPct) })),
    },
    ruleInsights: ruleInsights.slice(0, 5),
  };
}

/** A 응답을 BrainDump 미리보기 항목 형태로 바꾸기 위한 보조 타입. */
export type AiParsedTask = ParsedTask & { category: TaskCategory };
