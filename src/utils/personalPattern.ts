import type { EnergyLevel, Task, UserCheckIn } from '../types/mindfit';
import {
  computeInsights,
  getTimeSlot,
  INSIGHT_MIN_RECORDS,
  ratioPct,
  type InsightInput,
  type TimeSlotId,
} from './insights';
import { energyRank } from './labels';

/** 개인 패턴이 추천 점수에 줄 수 있는 최대 보정(점). 마감·중요도 점수 간격보다 훨씬 작게 유지한다. */
export const PATTERN_MAX_NUDGE = 8;
const SLOT_NUDGE = 4;
const ENERGY_NUDGE = 4;
/** 예상시간 보정 배수의 허용 범위. */
export const ESTIMATE_RATIO_MIN = 0.7;
export const ESTIMATE_RATIO_MAX = 2;
/** 이 범위 안의 비율은 오차로 보고 보정하지 않는다. */
const ESTIMATE_RATIO_DEADBAND = 0.1;

/**
 * 추천에 쓰는 개인 실행 패턴 요약. 비교 대상별 기록이 INSIGHT_MIN_RECORDS 미만이면 해당 항목은 비워 둔다.
 * 실제 저장된 기록(InsightInput)만으로 만들며, 예시 데이터는 이 경로에 들어오지 않는다.
 */
export interface PersonalPattern {
  sessionCount: number;
  overallCompletedPct: number | null;
  slotCompletedPct: Partial<Record<TimeSlotId, number>>;
  energyCompletedPct: Partial<Record<EnergyLevel, number>>;
  bestFocusUnit: number | null;
  estimateRatio: number | null;
}

/** 쓸 만한 항목이 하나도 없으면 null → 추천은 기존 규칙 기반 그대로 동작한다. */
export function buildPersonalPattern(input: InsightInput, now: Date = new Date()): PersonalPattern | null {
  const stats = computeInsights(input, 'all', now);
  if (stats.sessionCount < INSIGHT_MIN_RECORDS) return null;

  const completed = stats.timeSlots.reduce((a, t) => a + t.completed, 0);
  const overall = ratioPct(completed, stats.sessionCount);

  const slotCompletedPct: PersonalPattern['slotCompletedPct'] = {};
  for (const t of stats.timeSlots) {
    if (t.total >= INSIGHT_MIN_RECORDS && t.completedPct !== null) slotCompletedPct[t.id] = t.completedPct;
  }
  const energyCompletedPct: PersonalPattern['energyCompletedPct'] = {};
  for (const e of stats.energy) {
    if (e.energy !== 'unknown' && e.total >= INSIGHT_MIN_RECORDS && e.completedPct !== null) {
      energyCompletedPct[e.energy] = e.completedPct;
    }
  }

  const est = stats.estimate;
  const ratio =
    est.tasks >= INSIGHT_MIN_RECORDS &&
    est.medianRatio !== null &&
    Math.abs(est.medianRatio - 1) >= ESTIMATE_RATIO_DEADBAND
      ? est.medianRatio
      : null;

  const bestFocusUnit = stats.bestFocusUnit?.targetMinutes ?? null;
  const usable =
    overall !== null &&
    (Object.keys(slotCompletedPct).length > 0 ||
      Object.keys(energyCompletedPct).length > 0 ||
      bestFocusUnit !== null ||
      ratio !== null);
  if (!usable && ratio === null && bestFocusUnit === null) return null;

  return {
    sessionCount: stats.sessionCount,
    overallCompletedPct: overall,
    slotCompletedPct,
    energyCompletedPct,
    bestFocusUnit,
    estimateRatio: ratio,
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** 예상시간을 개인 기록(예상 대비 실제 비율의 중앙값)으로 보정한다. 패턴이 없으면 그대로 돌려준다. */
export function effectiveEstimate(estimatedMinutes: number, pattern: PersonalPattern | null | undefined): number {
  if (!pattern || pattern.estimateRatio === null) return estimatedMinutes;
  const ratio = clamp(pattern.estimateRatio, ESTIMATE_RATIO_MIN, ESTIMATE_RATIO_MAX);
  return Math.max(1, Math.round(estimatedMinutes * ratio));
}

/**
 * 추천 점수 보정(-PATTERN_MAX_NUDGE ~ +PATTERN_MAX_NUDGE).
 * - 지금 시간대의 과거 완료 비율이 평균보다 높으면 에너지가 많이 드는 과제를 약간 우대(낮으면 반대).
 * - 지금 고른 에너지에서의 과거 완료 비율이 평균보다 높으면 같은 방식으로 보정.
 * 마감·중요도 점수 차이를 뒤집을 수 없도록 상한을 둔다.
 */
export function personalAdjustment(
  task: Task,
  checkIn: UserCheckIn,
  pattern: PersonalPattern | null | undefined,
  now: Date
): number {
  if (!pattern || pattern.overallCompletedPct === null) return 0;
  const heaviness = (energyRank(task.requiredFocus) - 1) / 2; // 0(낮음) ~ 1(높음)
  let adj = 0;

  const slotPct = pattern.slotCompletedPct[getTimeSlot(now.toISOString())];
  if (slotPct !== undefined) {
    adj += clamp(((slotPct - pattern.overallCompletedPct) / 100) * 10, -SLOT_NUDGE, SLOT_NUDGE) * heaviness;
  }
  const energyPct = pattern.energyCompletedPct[checkIn.energy];
  if (energyPct !== undefined) {
    adj += clamp(((energyPct - pattern.overallCompletedPct) / 100) * 10, -ENERGY_NUDGE, ENERGY_NUDGE) * heaviness;
  }
  return clamp(adj, -PATTERN_MAX_NUDGE, PATTERN_MAX_NUDGE);
}
