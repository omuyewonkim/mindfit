import type {
  ActiveFocusSession,
  ActivityLog,
  FocusSession,
  RecommendationEvent,
  SessionOutcome,
  SessionStartMethod,
  EnergyLevel,
  Importance,
  MindFitData,
  Task,
  TaskCategory,
  TaskFilterScope,
  TaskStatus,
  TinyStep,
  UserCheckIn,
} from '../types/mindfit';
import { createId, generateTinySteps } from './scaffolding';
import { getKstToday } from './date';

export const STORAGE_KEY = 'mindfit_data_v1';
export const BACKUP_KEY_PREFIX = 'mindfit_data_v1_backup_';
export const UNTITLED_TASK_TITLE = '제목 없음';

const VALID_CATEGORIES = new Set<TaskCategory>(['회사', '대학원', '개인', '자기계발', '미분류']);
const VALID_SCOPES = new Set<TaskFilterScope>(['전체', '회사', '대학원', '개인', '자기계발']);
const VALID_ENERGY = new Set<EnergyLevel>(['low', 'medium', 'high']);
const VALID_IMPORTANCE = new Set<Importance>(['low', 'medium', 'high']);
const VALID_STATUS = new Set<TaskStatus>(['todo', 'in_progress', 'done']);

export function getDefaultCheckIn(): UserCheckIn {
  return {
    energy: 'medium',
    availableMinutes: 30,
    scope: '전체',
  };
}

export function getDefaultMindFitData(): MindFitData {
  return {
    version: 1,
    tasks: [],
    logs: [],
    sessions: [],
    activeSession: null,
    recommendationEvents: [],
    checkIn: getDefaultCheckIn(),
    activeTaskId: null,
    sidebarCollapsed: false,
  };
}

function sanitizeStep(raw: unknown): TinyStep | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.text !== 'string' || !obj.text.trim()) return null;
  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : createId('step'),
    text: obj.text.trim(),
    baseText: typeof obj.baseText === 'string' ? obj.baseText : obj.text.trim(),
    completed: Boolean(obj.completed),
    shrinkLevel:
      typeof obj.shrinkLevel === 'number' && Number.isFinite(obj.shrinkLevel) && obj.shrinkLevel >= 0
        ? Math.floor(obj.shrinkLevel)
        : 0,
  };
}

function sanitizeTask(raw: unknown): Task | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  // 제목이 비어 있어도 기존 데이터를 잃지 않도록 대체 제목으로 보존한다.
  if (typeof obj.title !== 'string') return null;
  const title = obj.title.trim() || UNTITLED_TASK_TITLE;

  const category: TaskCategory = VALID_CATEGORIES.has(obj.category as TaskCategory)
    ? (obj.category as TaskCategory)
    : '미분류';

  const requiredFocus: EnergyLevel = VALID_ENERGY.has(obj.requiredFocus as EnergyLevel)
    ? (obj.requiredFocus as EnergyLevel)
    : 'medium';

  const importance: Importance = VALID_IMPORTANCE.has(obj.importance as Importance)
    ? (obj.importance as Importance)
    : 'medium';

  const status: TaskStatus = VALID_STATUS.has(obj.status as TaskStatus)
    ? (obj.status as TaskStatus)
    : 'todo';

  const estimatedMinutes =
    typeof obj.estimatedMinutes === 'number' &&
    Number.isFinite(obj.estimatedMinutes) &&
    obj.estimatedMinutes > 0
      ? Math.round(obj.estimatedMinutes)
      : 30;

  const dueDate =
    typeof obj.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dueDate)
      ? obj.dueDate
      : null;

  const parsedSteps = Array.isArray(obj.steps)
    ? obj.steps.map(sanitizeStep).filter((s): s is TinyStep => s !== null)
    : [];

  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : createId('task'),
    title,
    category,
    dueDate,
    estimatedMinutes,
    ...(typeof obj.estimateConfirmed === 'boolean'
      ? { estimateConfirmed: obj.estimateConfirmed }
      : {}),
    requiredFocus,
    importance,
    memo: typeof obj.memo === 'string' ? obj.memo : '',
    status,
    steps: parsedSteps.length > 0 ? parsedSteps : generateTinySteps(title),
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
    startedAt: typeof obj.startedAt === 'string' ? obj.startedAt : null,
    completedAt: typeof obj.completedAt === 'string' ? obj.completedAt : null,
    lastTouchedAt: typeof obj.lastTouchedAt === 'string' ? obj.lastTouchedAt : null,
  };
}

function sanitizeLog(raw: unknown): ActivityLog | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (
    obj.type !== 'task_started' &&
    obj.type !== 'step_completed' &&
    obj.type !== 'task_completed'
  ) {
    return null;
  }
  if (typeof obj.taskId !== 'string' || typeof obj.taskTitle !== 'string') return null;
  const timestamp = typeof obj.timestamp === 'string' ? obj.timestamp : new Date().toISOString();
  const kstDate =
    typeof obj.kstDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.kstDate)
      ? obj.kstDate
      : getKstToday(new Date(timestamp));

  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : createId('log'),
    type: obj.type,
    taskId: obj.taskId,
    taskTitle: obj.taskTitle,
    detail: typeof obj.detail === 'string' ? obj.detail : undefined,
    timestamp,
    kstDate,
  };
}

const VALID_OUTCOMES = new Set<SessionOutcome>(['completed', 'partial', 'stopped']);
const VALID_START_METHODS = new Set<SessionStartMethod>(['recommended', 'manual']);

function optEnergy(v: unknown): EnergyLevel | null {
  return VALID_ENERGY.has(v as EnergyLevel) ? (v as EnergyLevel) : null;
}
function optImportance(v: unknown): Importance | null {
  return VALID_IMPORTANCE.has(v as Importance) ? (v as Importance) : null;
}
function optCategory(v: unknown): TaskCategory | null {
  return VALID_CATEGORIES.has(v as TaskCategory) ? (v as TaskCategory) : null;
}
function optStartMethod(v: unknown): SessionStartMethod | null {
  return VALID_START_METHODS.has(v as SessionStartMethod) ? (v as SessionStartMethod) : null;
}
function optPositiveNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}
function isIso(v: unknown): v is string {
  return typeof v === 'string' && !Number.isNaN(new Date(v).getTime());
}

function sanitizeSession(raw: unknown): FocusSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id || typeof o.taskId !== 'string') return null;
  if (!isIso(o.startedAt) || !isIso(o.endedAt)) return null;
  if (!VALID_OUTCOMES.has(o.outcome as SessionOutcome)) return null;
  const seconds =
    typeof o.actualSeconds === 'number' && Number.isFinite(o.actualSeconds) && o.actualSeconds >= 0
      ? Math.round(o.actualSeconds)
      : 0;
  return {
    id: o.id,
    taskId: o.taskId,
    taskTitle: typeof o.taskTitle === 'string' && o.taskTitle ? o.taskTitle : UNTITLED_TASK_TITLE,
    taskCategory: optCategory(o.taskCategory),
    taskImportance: optImportance(o.taskImportance),
    taskRequiredFocus: optEnergy(o.taskRequiredFocus),
    taskEstimatedMinutes: optPositiveNumber(o.taskEstimatedMinutes),
    taskEstimateConfirmed: typeof o.taskEstimateConfirmed === 'boolean' ? o.taskEstimateConfirmed : null,
    startedAt: o.startedAt,
    endedAt: o.endedAt,
    actualSeconds: seconds,
    targetMinutes: optPositiveNumber(o.targetMinutes),
    reachedTarget: typeof o.reachedTarget === 'boolean' ? o.reachedTarget : null,
    userEnergy: optEnergy(o.userEnergy),
    outcome: o.outcome as SessionOutcome,
    startMethod: optStartMethod(o.startMethod),
    usedTinyStart: typeof o.usedTinyStart === 'boolean' ? o.usedTinyStart : null,
    ...(o.timeAdjusted === true ? { timeAdjusted: true } : {}),
  };
}

function sanitizeActiveSession(raw: unknown): ActiveFocusSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id || typeof o.taskId !== 'string') return null;
  if (!isIso(o.startedAt)) return null;
  return {
    id: o.id,
    taskId: o.taskId,
    startedAt: o.startedAt,
    pausedAt: isIso(o.pausedAt) ? o.pausedAt : null,
    pausedTotalMs:
      typeof o.pausedTotalMs === 'number' && Number.isFinite(o.pausedTotalMs) && o.pausedTotalMs > 0
        ? o.pausedTotalMs
        : 0,
    targetMinutes: optPositiveNumber(o.targetMinutes),
    startMethod: optStartMethod(o.startMethod),
    userEnergy: optEnergy(o.userEnergy),
    taskTitle: typeof o.taskTitle === 'string' && o.taskTitle ? o.taskTitle : UNTITLED_TASK_TITLE,
    taskCategory: optCategory(o.taskCategory),
    taskImportance: optImportance(o.taskImportance),
    taskRequiredFocus: optEnergy(o.taskRequiredFocus),
    taskEstimatedMinutes: optPositiveNumber(o.taskEstimatedMinutes),
    taskEstimateConfirmed: typeof o.taskEstimateConfirmed === 'boolean' ? o.taskEstimateConfirmed : null,
    stepsCompleted:
      typeof o.stepsCompleted === 'number' && o.stepsCompleted > 0 ? Math.floor(o.stepsCompleted) : 0,
  };
}

function sanitizeRecommendationEvent(raw: unknown): RecommendationEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || typeof o.taskId !== 'string' || !isIso(o.shownAt)) return null;
  if (o.mode !== 'now' && o.mode !== 'top3' && o.mode !== 'plan') return null;
  return {
    id: o.id,
    taskId: o.taskId,
    shownAt: o.shownAt,
    mode: o.mode,
    rank: typeof o.rank === 'number' && o.rank > 0 ? Math.floor(o.rank) : 1,
    startedSessionId: typeof o.startedSessionId === 'string' ? o.startedSessionId : null,
  };
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)));
}

export function validateAndMigrateData(raw: unknown): MindFitData {
  const defaults = getDefaultMindFitData();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;

  const tasks = Array.isArray(obj.tasks)
    ? obj.tasks.map(sanitizeTask).filter((t): t is Task => t !== null)
    : [];

  const logs = Array.isArray(obj.logs)
    ? obj.logs.map(sanitizeLog).filter((l): l is ActivityLog => l !== null)
    : [];

  const sessions = Array.isArray(obj.sessions)
    ? dedupeById(obj.sessions.map(sanitizeSession).filter((x): x is FocusSession => x !== null))
    : [];
  const activeCandidate = sanitizeActiveSession(obj.activeSession);
  // 이미 종료 기록이 있는 세션이 active로 남아 있으면(중복) 버린다.
  const activeSession =
    activeCandidate && !sessions.some((x) => x.id === activeCandidate.id) ? activeCandidate : null;
  const recommendationEvents = Array.isArray(obj.recommendationEvents)
    ? dedupeById(
        obj.recommendationEvents
          .map(sanitizeRecommendationEvent)
          .filter((x): x is RecommendationEvent => x !== null)
      )
    : [];

  const rawCheckIn =
    obj.checkIn && typeof obj.checkIn === 'object'
      ? (obj.checkIn as Record<string, unknown>)
      : {};

  const checkIn: UserCheckIn = {
    energy: VALID_ENERGY.has(rawCheckIn.energy as EnergyLevel)
      ? (rawCheckIn.energy as EnergyLevel)
      : 'medium',
    availableMinutes:
      typeof rawCheckIn.availableMinutes === 'number' &&
      Number.isFinite(rawCheckIn.availableMinutes) &&
      rawCheckIn.availableMinutes > 0
        ? Math.round(rawCheckIn.availableMinutes)
        : 30,
    scope: VALID_SCOPES.has(rawCheckIn.scope as TaskFilterScope)
      ? (rawCheckIn.scope as TaskFilterScope)
      : '전체',
  };

  const activeTaskId =
    typeof obj.activeTaskId === 'string' && tasks.some((t) => t.id === obj.activeTaskId)
      ? obj.activeTaskId
      : null;

  return {
    version: 1,
    tasks,
    logs,
    sessions,
    activeSession,
    recommendationEvents,
    checkIn,
    activeTaskId,
    sidebarCollapsed: Boolean(obj.sidebarCollapsed),
  };
}

export interface LoadStorageResult {
  data: MindFitData;
  error: string | null;
  /** true이면 원본을 읽거나 보존하지 못했으므로 자동 저장으로 덮어쓰면 안 된다. */
  persistBlocked: boolean;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 읽을 수 없는 원본을 별도 키에 복사해 둔다. 성공하면 true. */
function preserveRawData(raw: string): boolean {
  try {
    window.localStorage.setItem(`${BACKUP_KEY_PREFIX}${Date.now()}`, raw);
    return true;
  } catch {
    return false;
  }
}

export function loadMindFitData(): LoadStorageResult {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return {
      data: getDefaultMindFitData(),
      error: '브라우저 저장소에 접근할 수 없어 변경 내용이 저장되지 않습니다.',
      persistBlocked: true,
    };
  }

  if (!raw) {
    return { data: getDefaultMindFitData(), error: null, persistBlocked: false };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }

  if (isPlainObject(parsed)) {
    return { data: validateAndMigrateData(parsed), error: null, persistBlocked: false };
  }

  // 손상된 데이터: 원본을 백업한 뒤에만 기본 상태로 시작한다.
  const preserved = preserveRawData(raw);
  return {
    data: getDefaultMindFitData(),
    error: preserved
      ? '저장된 데이터를 읽을 수 없어 기본 상태로 시작했습니다. 원본은 브라우저에 백업해 두었습니다.'
      : '저장된 데이터를 읽을 수 없고 백업도 실패해, 원본 보호를 위해 이번 접속의 변경 내용은 저장하지 않습니다.',
    persistBlocked: !preserved,
  };
}

export type ParseBackupResult =
  | { ok: true; data: MindFitData; skipped: number }
  | { ok: false; message: string };

/** 백업 복원용 엄격 검증. 통과하지 못하면 기존 데이터를 건드리지 않는다. */
export function parseBackupJson(jsonText: string): ParseBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, message: 'JSON 형식이 올바르지 않아 복원하지 않았습니다. 기존 데이터는 그대로예요.' };
  }
  const notBackup = '올바른 MindFit 백업 파일이 아니어서 복원하지 않았습니다. 기존 데이터는 그대로예요.';
  if (!isPlainObject(parsed) || !Array.isArray(parsed.tasks)) {
    return { ok: false, message: notBackup };
  }
  if (parsed.logs !== undefined && !Array.isArray(parsed.logs)) {
    return { ok: false, message: notBackup };
  }
  if (typeof parsed.version === 'number' && parsed.version > 1) {
    return { ok: false, message: '더 새로운 버전의 백업 파일이라 복원하지 않았습니다. 기존 데이터는 그대로예요.' };
  }
  const data = validateAndMigrateData(parsed);
  if (parsed.tasks.length > 0 && data.tasks.length === 0) {
    return { ok: false, message: notBackup };
  }
  return { ok: true, data, skipped: parsed.tasks.length - data.tasks.length };
}

export function saveMindFitData(data: MindFitData): string | null {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return null;
  } catch {
    return '브라우저 저장 공간에 기록을 저장하지 못했습니다. 저장 용량을 확인해 주세요.';
  }
}

export function createSampleTasks(): Task[] {
  const today = new Date();
  const formatOffset = (days: number): string => {
    const d = new Date(today.getTime() + days * 24 * 60 * 60 * 1000);
    return getKstToday(d);
  };

  const samples: Array<{
    title: string;
    category: TaskCategory;
    dueDate: string | null;
    estimatedMinutes: number;
    requiredFocus: EnergyLevel;
    importance: Importance;
    memo: string;
  }> = [
    {
      title: '교육공학 기말 논문 초록 읽고 핵심 요약하기',
      category: '대학원',
      dueDate: formatOffset(1),
      estimatedMinutes: 30,
      requiredFocus: 'medium',
      importance: 'high',
      memo: '자기조절학습 관련 선행연구 1편 먼저 확인',
    },
    {
      title: '주간 업무 보고서 초안 작성하기',
      category: '회사',
      dueDate: formatOffset(0),
      estimatedMinutes: 45,
      requiredFocus: 'high',
      importance: 'high',
      memo: '이번 주 진행한 3가지 핵심 항목만 먼저 정리',
    },
    {
      title: '지도교수님께 미팅 일정 회신 메일 보내기',
      category: '대학원',
      dueDate: formatOffset(2),
      estimatedMinutes: 10,
      requiredFocus: 'low',
      importance: 'medium',
      memo: '목요일 오후 시간대 제안하기',
    },
    {
      title: '방 정리 및 책상 위 불필요한 서류 치우기',
      category: '개인',
      dueDate: null,
      estimatedMinutes: 15,
      requiredFocus: 'low',
      importance: 'low',
      memo: '딱 서류 뭉치 하나만 먼저 정리',
    },
  ];

  const nowIso = new Date().toISOString();
  return samples.map((s) => ({
    id: createId('task'),
    title: s.title,
    category: s.category,
    dueDate: s.dueDate,
    estimatedMinutes: s.estimatedMinutes,
    requiredFocus: s.requiredFocus,
    importance: s.importance,
    memo: s.memo,
    status: 'todo',
    steps: generateTinySteps(s.title),
    createdAt: nowIso,
    startedAt: null,
    completedAt: null,
    lastTouchedAt: null,
  }));
}
