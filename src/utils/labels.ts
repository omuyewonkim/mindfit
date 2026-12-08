import type {
  EnergyLevel,
  Importance,
  TaskCategory,
  TaskFilterScope,
  TaskStatus,
} from '../types/mindfit';

export const TASK_CATEGORIES: TaskCategory[] = ['회사', '대학원', '개인', '자기계발', '미분류'];

export const NOW_SCOPES: TaskFilterScope[] = ['전체', '회사', '대학원', '개인', '자기계발'];

export const ENERGY_OPTIONS: {
  value: EnergyLevel;
  emoji: string;
  userLabel: string;
  taskLabel: string;
}[] = [
  { value: 'low', emoji: '🪫', userLabel: '조금 지쳤어요', taskLabel: '낮음' },
  { value: 'medium', emoji: '🙂', userLabel: '평소와 같아요', taskLabel: '보통' },
  { value: 'high', emoji: '⚡', userLabel: '집중할 수 있어요', taskLabel: '높음' },
];

export const TIME_PRESETS = [
  { minutes: 5, label: '5분' },
  { minutes: 15, label: '15분' },
  { minutes: 30, label: '30분' },
  { minutes: 60, label: '1시간' },
  { minutes: 120, label: '2시간' },
];

export const IMPORTANCE_LABELS: Record<Importance, string> = {
  low: '낮음',
  medium: '보통',
  high: '높음',
};

export const FOCUS_LABELS: Record<EnergyLevel, string> = {
  low: '낮음',
  medium: '보통',
  high: '높음',
};

export const USER_ENERGY_LABELS: Record<EnergyLevel, string> = {
  low: '조금 지쳤어요',
  medium: '평소와 같아요',
  high: '집중할 수 있어요',
};

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: '시작 전',
  in_progress: '진행 중',
  done: '완료',
};

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hours}시간` : `${hours}시간 ${mins}분`;
}

export function energyRank(level: EnergyLevel): number {
  if (level === 'low') return 1;
  if (level === 'medium') return 2;
  return 3;
}

export function importanceRank(level: Importance): number {
  if (level === 'low') return 1;
  if (level === 'medium') return 2;
  return 3;
}
