import type {
  ActiveFocusSession,
  ActivityLog,
  FocusSession,
  MindFitData,
  RecommendationEvent,
  SessionOutcome,
  SessionStartMethod,
} from '../types/mindfit';
import { getKstToday } from './date';
import { isEstimateUnconfirmed } from './recommendation';
import { createId } from './scaffolding';

const HOUR_MS = 60 * 60 * 1000;
/** 이보다 긴 세션은 자동으로 확정하지 않고 사용자에게 확인한다. */
export const ABNORMAL_MIN_ACTIVE_MS = 3 * HOUR_MS;
export const ABNORMAL_WALL_MS = 24 * HOUR_MS;
const MAX_RECOMMENDATION_EVENTS = 300;
const EXPOSURE_DEDUPE_MS = 30 * 60 * 1000;

export const FOCUS_TARGET_PRESETS = [5, 15, 25, 30, 45, 60];

export const OUTCOME_LABELS: Record<SessionOutcome, string> = {
  completed: '완료',
  partial: '일부 진행',
  stopped: '중단',
};

/** 일시정지 시간을 제외한 실제 경과시간(ms). 저장된 시각만으로 계산한다. */
export function computeElapsedMs(session: ActiveFocusSession, nowMs: number): number {
  const startMs = new Date(session.startedAt).getTime();
  const endMs = session.pausedAt ? new Date(session.pausedAt).getTime() : nowMs;
  return Math.max(0, endMs - startMs - session.pausedTotalMs);
}

export function isAbnormalSession(session: ActiveFocusSession, nowMs: number): boolean {
  const elapsed = computeElapsedMs(session, nowMs);
  const limit = Math.max(
    ABNORMAL_MIN_ACTIVE_MS,
    session.targetMinutes ? session.targetMinutes * 60 * 1000 * 2.5 : 0
  );
  const wall = nowMs - new Date(session.startedAt).getTime();
  return elapsed > limit || wall > ABNORMAL_WALL_MS;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatActualDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}초`;
  const totalMin = Math.round(seconds / 60);
  if (totalMin < 60) return `${totalMin}분`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

export interface StartSessionParams {
  taskId: string;
  /** null이면 타이머 없이 실행(경과시간만 측정). */
  targetMinutes: number | null;
  startMethod: SessionStartMethod;
}

/** 이미 진행 중인 세션이 있거나 과제가 없으면 데이터를 그대로 돌려준다(동시 세션 방지). */
export function startSessionInData(
  data: MindFitData,
  params: StartSessionParams,
  now: Date = new Date()
): MindFitData {
  if (data.activeSession) return data;
  const task = data.tasks.find((t) => t.id === params.taskId);
  if (!task) return data;

  const target =
    params.targetMinutes && params.targetMinutes > 0 ? Math.round(params.targetMinutes) : null;
  const session: ActiveFocusSession = {
    id: createId('session'),
    taskId: task.id,
    startedAt: now.toISOString(),
    pausedAt: null,
    pausedTotalMs: 0,
    targetMinutes: target,
    startMethod: params.startMethod,
    userEnergy: data.checkIn.energy,
    taskTitle: task.title,
    taskCategory: task.category,
    taskImportance: task.importance,
    taskRequiredFocus: task.requiredFocus,
    taskEstimatedMinutes: task.estimatedMinutes,
    taskEstimateConfirmed: !isEstimateUnconfirmed(task),
    stepsCompleted: 0,
  };

  let recommendationEvents = data.recommendationEvents;
  if (params.startMethod === 'recommended') {
    const latest = [...recommendationEvents]
      .reverse()
      .find((e) => e.taskId === task.id && e.startedSessionId === null);
    if (latest) {
      recommendationEvents = recommendationEvents.map((e) =>
        e.id === latest.id ? { ...e, startedSessionId: session.id } : e
      );
    }
  }

  return { ...data, activeSession: session, activeTaskId: task.id, recommendationEvents };
}

export function pauseSessionInData(data: MindFitData, now: Date = new Date()): MindFitData {
  const s = data.activeSession;
  if (!s || s.pausedAt) return data;
  return { ...data, activeSession: { ...s, pausedAt: now.toISOString() } };
}

export function resumeSessionInData(data: MindFitData, now: Date = new Date()): MindFitData {
  const s = data.activeSession;
  if (!s || !s.pausedAt) return data;
  const pausedFor = Math.max(0, now.getTime() - new Date(s.pausedAt).getTime());
  return {
    ...data,
    activeSession: { ...s, pausedAt: null, pausedTotalMs: s.pausedTotalMs + pausedFor },
  };
}

export function discardSessionInData(data: MindFitData): MindFitData {
  return data.activeSession ? { ...data, activeSession: null } : data;
}

export interface EndSessionOptions {
  /** 비정상적으로 긴 세션을 사용자가 직접 입력한 실제 집중시간(분)으로 확정할 때. */
  adjustedMinutes?: number;
}

/**
 * 세션을 종료하고 결과를 기록한다.
 * - 타이머 종료와 과제 완료는 분리된다: 과제는 outcome === 'completed'일 때만 완료 처리한다.
 * - 이미 종료된 세션 ID는 다시 기록하지 않고, 이미 완료된 과제는 다시 완료 처리하지 않는다.
 */
export function endSessionInData(
  data: MindFitData,
  outcome: SessionOutcome,
  now: Date = new Date(),
  options: EndSessionOptions = {}
): MindFitData {
  const active = data.activeSession;
  if (!active) return data;

  const nowIso = now.toISOString();
  const kstDate = getKstToday(now);
  const adjusted =
    typeof options.adjustedMinutes === 'number' &&
    Number.isFinite(options.adjustedMinutes) &&
    options.adjustedMinutes >= 0;
  const actualMs = adjusted
    ? Math.round((options.adjustedMinutes as number) * 60 * 1000)
    : computeElapsedMs(active, now.getTime());

  const record: FocusSession = {
    id: active.id,
    taskId: active.taskId,
    taskTitle: active.taskTitle,
    taskCategory: active.taskCategory,
    taskImportance: active.taskImportance,
    taskRequiredFocus: active.taskRequiredFocus,
    taskEstimatedMinutes: active.taskEstimatedMinutes,
    taskEstimateConfirmed: active.taskEstimateConfirmed,
    startedAt: active.startedAt,
    endedAt: nowIso,
    actualSeconds: Math.round(actualMs / 1000),
    targetMinutes: active.targetMinutes,
    reachedTarget: active.targetMinutes ? actualMs >= active.targetMinutes * 60 * 1000 : null,
    userEnergy: active.userEnergy,
    outcome,
    startMethod: active.startMethod,
    usedTinyStart: active.stepsCompleted > 0,
    ...(adjusted ? { timeAdjusted: true } : {}),
  };

  const sessions = data.sessions.some((s) => s.id === record.id)
    ? data.sessions
    : [record, ...data.sessions];

  const task = data.tasks.find((t) => t.id === active.taskId);
  let tasks = data.tasks;
  let logs: ActivityLog[] = data.logs;
  let activeTaskId = data.activeTaskId;

  if (task && outcome !== 'stopped' && task.status !== 'done') {
    const newLogs: ActivityLog[] = [];
    const alreadyStartedLog = data.logs.some(
      (l) => l.type === 'task_started' && l.taskId === task.id
    );
    if (task.startedAt === null && !alreadyStartedLog) {
      newLogs.push({
        id: createId('log'),
        type: 'task_started',
        taskId: task.id,
        taskTitle: task.title,
        timestamp: active.startedAt,
        kstDate: getKstToday(new Date(active.startedAt)),
      });
    }
    if (outcome === 'completed') {
      newLogs.push({
        id: createId('log'),
        type: 'task_completed',
        taskId: task.id,
        taskTitle: task.title,
        timestamp: nowIso,
        kstDate,
      });
      if (activeTaskId === task.id) activeTaskId = null;
    }
    logs = [...newLogs, ...data.logs];
    tasks = data.tasks.map((t) =>
      t.id !== task.id
        ? t
        : {
            ...t,
            status: outcome === 'completed' ? 'done' : 'in_progress',
            startedAt: t.startedAt ?? active.startedAt,
            completedAt: outcome === 'completed' ? nowIso : t.completedAt,
            lastTouchedAt: nowIso,
          }
    );
  }

  return { ...data, tasks, logs, sessions, activeSession: null, activeTaskId };
}

export interface ExposureItem {
  taskId: string;
  rank: number;
}

/** 추천 노출을 기록한다. 같은 모드·과제의 최근 노출이 있으면 중복 기록하지 않는다. */
export function addExposuresInData(
  data: MindFitData,
  mode: RecommendationEvent['mode'],
  items: ExposureItem[],
  now: Date = new Date()
): MindFitData {
  const nowMs = now.getTime();
  const added: RecommendationEvent[] = [];
  for (const item of items) {
    const recent = data.recommendationEvents.some(
      (e) =>
        e.taskId === item.taskId &&
        e.mode === mode &&
        nowMs - new Date(e.shownAt).getTime() < EXPOSURE_DEDUPE_MS
    );
    if (recent) continue;
    added.push({
      id: createId('rec'),
      taskId: item.taskId,
      shownAt: now.toISOString(),
      mode,
      rank: item.rank,
      startedSessionId: null,
    });
  }
  if (added.length === 0) return data;
  return {
    ...data,
    recommendationEvents: [...data.recommendationEvents, ...added].slice(-MAX_RECOMMENDATION_EVENTS),
  };
}
