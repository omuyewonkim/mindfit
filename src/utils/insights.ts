import type {
  EnergyLevel,
  FocusSession,
  RecommendationEvent,
  SessionOutcome,
  Task,
} from '../types/mindfit';
import { getKstToday } from './date';
import { isEstimateUnconfirmed } from './recommendation';

/** 비교 대상(시간대, 에너지, 집중 단위 등)별로 잠정 패턴을 제시하기 위한 최소 기록 수. */
export const INSIGHT_MIN_RECORDS = 5;
/** 두 비교 대상의 비율 차이가 이 값(%p) 미만이면 '뚜렷한 차이 없음'으로 본다. */
export const INSIGHT_MIN_DIFF_PCT = 15;
export const INSIGHT_MIN_FOCUS_UNIT_DIFF_PCT = 10;
/** 이보다 긴 단일 세션은 분석에서 제외한다(타이머 방치 등). */
export const MAX_VALID_SESSION_SECONDS = 16 * 60 * 60;
/** 시계 오차를 허용하는 미래 시각 범위. */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

export type InsightPeriod = '7d' | '30d' | 'all';

export const PERIOD_LABELS: Record<InsightPeriod, string> = {
  '7d': '최근 7일',
  '30d': '최근 30일',
  all: '전체',
};

export type TimeSlotId = 'morning' | 'afternoon' | 'evening' | 'night';

export const TIME_SLOTS: { id: TimeSlotId; label: string; range: string }[] = [
  { id: 'morning', label: '오전', range: '06:00~11:59' },
  { id: 'afternoon', label: '오후', range: '12:00~17:59' },
  { id: 'evening', label: '저녁', range: '18:00~23:59' },
  { id: 'night', label: '심야', range: '00:00~05:59' },
];

export const UNKNOWN_CATEGORY = '카테고리 미확인';
export const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'];

export interface InsightInput {
  sessions: FocusSession[];
  tasks: Task[];
  recommendationEvents: RecommendationEvent[];
}

export interface OutcomeCounts {
  total: number;
  completed: number;
  partial: number;
  stopped: number;
}

/** completed / total (%). total이 0이면 null(0%가 아니라 '계산 불가'). */
export function ratioPct(part: number, total: number): number | null {
  return total > 0 ? (part / total) * 100 : null;
}

function emptyCounts(): OutcomeCounts {
  return { total: 0, completed: 0, partial: 0, stopped: 0 };
}

function addOutcome(c: OutcomeCounts, outcome: SessionOutcome) {
  c.total += 1;
  if (outcome === 'completed') c.completed += 1;
  else if (outcome === 'partial') c.partial += 1;
  else c.stopped += 1;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function mean(values: number[]): number | null {
  return values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
}

// --- KST 시각 도우미 ---------------------------------------------------------

const kstPartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  hour12: false,
  weekday: 'short',
});

function kstHourAndWeekday(iso: string): { hour: number; weekday: number } {
  const parts = kstPartsFormatter.formatToParts(new Date(iso));
  const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const wd = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const map: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  return { hour: hourRaw % 24, weekday: map[wd] ?? 0 };
}

export function getTimeSlot(iso: string): TimeSlotId {
  const { hour } = kstHourAndWeekday(iso);
  if (hour >= 6 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  if (hour >= 18) return 'evening';
  return 'night';
}

function dateKeyToUtcMs(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function utcMsToDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function addDays(key: string, days: number): string {
  return utcMsToDateKey(dateKeyToUtcMs(key) + days * 86400000);
}

function mondayOf(key: string): string {
  const dow = (new Date(dateKeyToUtcMs(key)).getUTCDay() + 6) % 7; // 월=0
  return addDays(key, -dow);
}

// --- 유효성 / 기간 필터 ------------------------------------------------------

/** 미래 시각, 역전된 시각, 비정상적으로 긴 실행시간 기록은 분석에서 제외한다. */
export function isValidSession(s: FocusSession, nowMs: number): boolean {
  const start = new Date(s.startedAt).getTime();
  const end = new Date(s.endedAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return false;
  if (start > nowMs + FUTURE_TOLERANCE_MS) return false;
  if (end < start) return false;
  if (!Number.isFinite(s.actualSeconds) || s.actualSeconds < 0) return false;
  if (s.actualSeconds > MAX_VALID_SESSION_SECONDS) return false;
  return true;
}

export function periodStartDate(period: InsightPeriod, now: Date): string | null {
  if (period === 'all') return null;
  const days = period === '7d' ? 7 : 30;
  return addDays(getKstToday(now), -(days - 1));
}

function inPeriod(iso: string, startDate: string | null): boolean {
  return startDate === null || getKstToday(new Date(iso)) >= startDate;
}

// --- 결과 타입 ---------------------------------------------------------------

export interface TimeSlotStat extends OutcomeCounts {
  id: TimeSlotId;
  label: string;
  range: string;
  /** 세션별 과제 완료 비율(%). 고유 과제의 완료율이 아니다. */
  completedPct: number | null;
}

export interface CategoryStat {
  category: string;
  seconds: number;
  sessions: number;
  pct: number;
}

export interface FocusUnitStat {
  targetMinutes: number;
  sessions: number;
  reached: number;
  reachedPct: number | null;
  enough: boolean;
}

export interface EnergyStat extends OutcomeCounts {
  energy: EnergyLevel | 'unknown';
  completedPct: number | null;
  partialPct: number | null;
  stoppedPct: number | null;
}

export interface EstimateStats {
  /** 비교 대상 과제 수(완료 + 예상시간 확정). */
  tasks: number;
  excludedUnconfirmed: number;
  medianRatio: number | null;
  meanRatio: number | null;
  medianActualMinutes: number | null;
  medianEstimatedMinutes: number | null;
}

export interface TrendBucket {
  key: string;
  label: string;
  seconds: number;
  sessions: number;
  completed: number;
}

export interface TrendStats {
  granularity: 'day' | 'week';
  buckets: TrendBucket[];
  /** 전반/후반 비교. 기록이 충분하지 않으면 null. */
  comparison: null | {
    firstHalf: { sessions: number; seconds: number; completedPct: number | null };
    secondHalf: { sessions: number; seconds: number; completedPct: number | null };
  };
  comparisonReason: string | null;
}

export interface HeatmapStat {
  rows: string[];
  cols: string[];
  /** 세션 수 */
  values: number[][];
  /** 실행시간(초) */
  seconds: number[][];
  total: number;
}

export interface ConversionStat {
  mode: RecommendationEvent['mode'] | 'all';
  shown: number;
  started: number;
  startedPct: number | null;
}

export interface InsightStats {
  period: InsightPeriod;
  /** 분석에 사용된 세션 수 */
  sessionCount: number;
  excludedCount: number;
  totalSeconds: number;
  completedTaskCount: number;
  timeSlots: TimeSlotStat[];
  categories: CategoryStat[];
  focusUnits: FocusUnitStat[];
  bestFocusUnit: FocusUnitStat | null;
  energy: EnergyStat[];
  estimate: EstimateStats;
  trend: TrendStats;
  weekdayEnergy: HeatmapStat;
  categorySlot: HeatmapStat;
  conversion: ConversionStat[];
  conversionCapped: boolean;
}

const ENERGY_ORDER: (EnergyLevel | 'unknown')[] = ['low', 'medium', 'high', 'unknown'];

function formatBucketLabel(key: string): string {
  return `${Number(key.slice(5, 7))}/${Number(key.slice(8, 10))}`;
}

function computeTrend(
  sessions: FocusSession[],
  period: InsightPeriod,
  now: Date
): TrendStats {
  const today = getKstToday(now);
  const granularity: 'day' | 'week' = period === 'all' ? 'week' : 'day';
  const buckets: TrendBucket[] = [];
  const index = new Map<string, TrendBucket>();

  let startKey: string;
  if (period === 'all') {
    const first = sessions.map((s) => getKstToday(new Date(s.startedAt))).sort()[0];
    startKey = mondayOf(first ?? today);
  } else {
    startKey = addDays(today, -((period === '7d' ? 7 : 30) - 1));
  }

  const step = granularity === 'week' ? 7 : 1;
  const endKey = granularity === 'week' ? mondayOf(today) : today;
  for (let k = startKey; k <= endKey; k = addDays(k, step)) {
    const b: TrendBucket = {
      key: k,
      label: granularity === 'week' ? `${formatBucketLabel(k)}~` : formatBucketLabel(k),
      seconds: 0,
      sessions: 0,
      completed: 0,
    };
    buckets.push(b);
    index.set(k, b);
  }

  for (const s of sessions) {
    const day = getKstToday(new Date(s.startedAt));
    const b = index.get(granularity === 'week' ? mondayOf(day) : day);
    if (!b) continue;
    b.seconds += s.actualSeconds;
    b.sessions += 1;
    if (s.outcome === 'completed') b.completed += 1;
  }

  // 전반/후반 비교는 충분히 긴 기간과 기록이 있을 때만 제공한다.
  let comparison: TrendStats['comparison'] = null;
  let comparisonReason: string | null = null;
  const spanDays = (dateKeyToUtcMs(today) - dateKeyToUtcMs(startKey)) / 86400000 + 1;
  if (spanDays < 14) {
    comparisonReason = '변화를 비교하려면 최소 2주 이상의 기록 기간이 필요해요.';
  } else {
    const midMs = dateKeyToUtcMs(startKey) + (spanDays / 2) * 86400000;
    const half = (pick: (ms: number) => boolean) => {
      const subset = sessions.filter((s) => pick(dateKeyToUtcMs(getKstToday(new Date(s.startedAt)))));
      const done = subset.filter((s) => s.outcome === 'completed').length;
      return {
        sessions: subset.length,
        seconds: subset.reduce((a, s) => a + s.actualSeconds, 0),
        completedPct: ratioPct(done, subset.length),
      };
    };
    const firstHalf = half((ms) => ms < midMs);
    const secondHalf = half((ms) => ms >= midMs);
    if (firstHalf.sessions < INSIGHT_MIN_RECORDS || secondHalf.sessions < INSIGHT_MIN_RECORDS) {
      comparisonReason = `기간의 전반과 후반 각각 ${INSIGHT_MIN_RECORDS}건 이상의 기록이 있어야 변화를 비교할 수 있어요.`;
    } else {
      comparison = { firstHalf, secondHalf };
    }
  }

  return { granularity, buckets, comparison, comparisonReason };
}

/**
 * 실제 저장된 세션·과제·추천 노출 기록으로부터 통계를 계산한다. (UI와 분리된 순수 함수)
 * 알 수 없는 값은 채우지 않고, 분모가 0인 비율은 null로 둔다.
 */
export function computeInsights(
  input: InsightInput,
  period: InsightPeriod,
  now: Date = new Date()
): InsightStats {
  const nowMs = now.getTime();
  const startDate = periodStartDate(period, now);

  const inRange = input.sessions.filter((s) => inPeriod(s.startedAt, startDate));
  const valid = inRange.filter((s) => isValidSession(s, nowMs));
  const excludedCount = inRange.length - valid.length;

  // A. 시간대
  const slotCounts = new Map<TimeSlotId, OutcomeCounts>(
    TIME_SLOTS.map((t) => [t.id, emptyCounts()])
  );
  for (const s of valid) addOutcome(slotCounts.get(getTimeSlot(s.startedAt))!, s.outcome);
  const timeSlots: TimeSlotStat[] = TIME_SLOTS.map((t) => {
    const c = slotCounts.get(t.id)!;
    return { ...t, ...c, completedPct: ratioPct(c.completed, c.total) };
  });

  // B. 카테고리
  const totalSeconds = valid.reduce((a, s) => a + s.actualSeconds, 0);
  const catMap = new Map<string, { seconds: number; sessions: number }>();
  for (const s of valid) {
    const key = s.taskCategory ?? UNKNOWN_CATEGORY;
    const cur = catMap.get(key) ?? { seconds: 0, sessions: 0 };
    cur.seconds += s.actualSeconds;
    cur.sessions += 1;
    catMap.set(key, cur);
  }
  const categories: CategoryStat[] = [...catMap.entries()]
    .map(([category, v]) => ({
      category,
      seconds: v.seconds,
      sessions: v.sessions,
      pct: totalSeconds > 0 ? (v.seconds / totalSeconds) * 100 : 0,
    }))
    .filter((c) => c.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds);

  // C. 집중 단위 (목표시간이 없는 세션, 도달 여부 미확인 세션 제외)
  const unitMap = new Map<number, { sessions: number; reached: number }>();
  for (const s of valid) {
    if (s.targetMinutes === null || s.reachedTarget === null) continue;
    const cur = unitMap.get(s.targetMinutes) ?? { sessions: 0, reached: 0 };
    cur.sessions += 1;
    if (s.reachedTarget) cur.reached += 1;
    unitMap.set(s.targetMinutes, cur);
  }
  const focusUnits: FocusUnitStat[] = [...unitMap.entries()]
    .map(([targetMinutes, v]) => ({
      targetMinutes,
      sessions: v.sessions,
      reached: v.reached,
      reachedPct: ratioPct(v.reached, v.sessions),
      enough: v.sessions >= INSIGHT_MIN_RECORDS,
    }))
    .sort((a, b) => a.targetMinutes - b.targetMinutes);
  const eligibleUnits = focusUnits.filter((u) => u.enough);
  let bestFocusUnit: FocusUnitStat | null = null;
  if (eligibleUnits.length >= 2) {
    const ranked = [...eligibleUnits].sort((a, b) => (b.reachedPct ?? 0) - (a.reachedPct ?? 0));
    const gap = (ranked[0].reachedPct ?? 0) - (ranked[1].reachedPct ?? 0);
    if (gap >= INSIGHT_MIN_FOCUS_UNIT_DIFF_PCT) bestFocusUnit = ranked[0];
  }

  // D. 에너지
  const energyCounts = new Map<EnergyLevel | 'unknown', OutcomeCounts>(
    ENERGY_ORDER.map((e) => [e, emptyCounts()])
  );
  for (const s of valid) addOutcome(energyCounts.get(s.userEnergy ?? 'unknown')!, s.outcome);
  const energy: EnergyStat[] = ENERGY_ORDER.map((e) => {
    const c = energyCounts.get(e)!;
    return {
      energy: e,
      ...c,
      completedPct: ratioPct(c.completed, c.total),
      partialPct: ratioPct(c.partial, c.total),
      stoppedPct: ratioPct(c.stopped, c.total),
    };
  });

  // E. 예상시간 vs 실제 누적 실행시간 (완료된 과제, 예상시간 확정, 세션 합산)
  const allValid = input.sessions.filter((s) => isValidSession(s, nowMs));
  const byTask = new Map<string, FocusSession[]>();
  for (const s of allValid) byTask.set(s.taskId, [...(byTask.get(s.taskId) ?? []), s]);
  const taskById = new Map(input.tasks.map((t) => [t.id, t]));
  const ratios: number[] = [];
  const actualMins: number[] = [];
  const estMins: number[] = [];
  let excludedUnconfirmed = 0;
  for (const [taskId, list] of byTask) {
    const completions = list.filter((s) => s.outcome === 'completed');
    if (completions.length === 0) continue;
    const completedInPeriod = completions.some((s) => inPeriod(s.startedAt, startDate));
    if (!completedInPeriod) continue;
    const latest = [...completions].sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
    const task = taskById.get(taskId);
    const confirmed =
      latest.taskEstimateConfirmed ?? (task ? !isEstimateUnconfirmed(task) : null);
    const estimate = latest.taskEstimatedMinutes;
    if (confirmed !== true || estimate === null || estimate <= 0) {
      excludedUnconfirmed += 1;
      continue;
    }
    const actualMin = list.reduce((a, s) => a + s.actualSeconds, 0) / 60;
    if (actualMin <= 0) continue;
    ratios.push(actualMin / estimate);
    actualMins.push(actualMin);
    estMins.push(estimate);
  }
  const estimateStats: EstimateStats = {
    tasks: ratios.length,
    excludedUnconfirmed,
    medianRatio: median(ratios),
    meanRatio: mean(ratios),
    medianActualMinutes: median(actualMins),
    medianEstimatedMinutes: median(estMins),
  };

  // 완료한 과제 수(고유 과제): 분석 기간 안에 '완료' 결과 세션이 있는 과제
  const completedTaskCount = new Set(
    valid.filter((s) => s.outcome === 'completed').map((s) => s.taskId)
  ).size;

  // F. 변화
  const trend = computeTrend(valid, period, now);

  // G. 요일×에너지, 카테고리×시간대
  const weekdayRows = WEEKDAY_LABELS;
  const energyCols = ['낮음', '보통', '높음'];
  const weekdayValues = weekdayRows.map(() => [0, 0, 0]);
  const weekdaySeconds = weekdayRows.map(() => [0, 0, 0]);
  let weekdayTotal = 0;
  for (const s of valid) {
    if (s.userEnergy === null) continue;
    const { weekday } = kstHourAndWeekday(s.startedAt);
    const col = s.userEnergy === 'low' ? 0 : s.userEnergy === 'medium' ? 1 : 2;
    weekdayValues[weekday][col] += 1;
    weekdaySeconds[weekday][col] += s.actualSeconds;
    weekdayTotal += 1;
  }
  const catRows = categories.map((c) => c.category);
  const slotCols = TIME_SLOTS.map((t) => t.label);
  const catValues = catRows.map(() => slotCols.map(() => 0));
  const catSeconds = catRows.map(() => slotCols.map(() => 0));
  let catTotal = 0;
  for (const s of valid) {
    const r = catRows.indexOf(s.taskCategory ?? UNKNOWN_CATEGORY);
    if (r === -1) continue;
    const c = TIME_SLOTS.findIndex((t) => t.id === getTimeSlot(s.startedAt));
    catValues[r][c] += 1;
    catSeconds[r][c] += s.actualSeconds;
    catTotal += 1;
  }

  // G. 추천 노출 이후 실행 전환율 (노출 기록은 30분 중복 제거·최대 300건 보관)
  const events = input.recommendationEvents.filter(
    (e) => inPeriod(e.shownAt, startDate) && new Date(e.shownAt).getTime() <= nowMs + FUTURE_TOLERANCE_MS
  );
  const modes: RecommendationEvent['mode'][] = ['now', 'top3', 'plan'];
  const conv = (mode: ConversionStat['mode'], list: RecommendationEvent[]): ConversionStat => {
    const started = list.filter((e) => e.startedSessionId !== null).length;
    return { mode, shown: list.length, started, startedPct: ratioPct(started, list.length) };
  };
  const conversion: ConversionStat[] = [
    conv('all', events),
    ...modes.map((m) => conv(m, events.filter((e) => e.mode === m))),
  ];

  return {
    period,
    sessionCount: valid.length,
    excludedCount,
    totalSeconds,
    completedTaskCount,
    timeSlots,
    categories,
    focusUnits,
    bestFocusUnit,
    energy,
    estimate: estimateStats,
    trend,
    weekdayEnergy: {
      rows: weekdayRows,
      cols: energyCols,
      values: weekdayValues,
      seconds: weekdaySeconds,
      total: weekdayTotal,
    },
    categorySlot: { rows: catRows, cols: slotCols, values: catValues, seconds: catSeconds, total: catTotal },
    conversion,
    conversionCapped: input.recommendationEvents.length >= 300,
  };
}
