import type {
  ActivityLog,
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
  if (typeof obj.title !== 'string' || !obj.title.trim()) return null;
  const title = obj.title.trim();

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
    checkIn,
    activeTaskId,
    sidebarCollapsed: Boolean(obj.sidebarCollapsed),
  };
}

export interface LoadStorageResult {
  data: MindFitData;
  error: string | null;
}

export function loadMindFitData(): LoadStorageResult {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { data: getDefaultMindFitData(), error: null };
    }
    const parsed: unknown = JSON.parse(raw);
    return { data: validateAndMigrateData(parsed), error: null };
  } catch {
    return {
      data: getDefaultMindFitData(),
      error: '저장된 데이터를 불러오는 중 문제가 생겨 기본 상태로 시작했습니다.',
    };
  }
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
