export type TaskCategory = '회사' | '대학원' | '개인' | '자기계발' | '미분류';

export type TaskFilterScope = '전체' | '회사' | '대학원' | '개인' | '자기계발';

export type EnergyLevel = 'low' | 'medium' | 'high';

export type Importance = 'low' | 'medium' | 'high';

export type TaskStatus = 'todo' | 'in_progress' | 'done';

export type AppView = 'now' | 'brain-dump' | 'library' | 'match' | 'tiny-start' | 'activity' | 'settings';

export interface TinyStep {
  id: string;
  text: string;
  completed: boolean;
  shrinkLevel: number;
  baseText?: string;
}

export interface Task {
  id: string;
  title: string;
  category: TaskCategory;
  dueDate: string | null; // YYYY-MM-DD (Asia/Seoul)
  estimatedMinutes: number;
  /** 예상시간을 사용자가 직접 정했는지. 없으면(기존 데이터) 기본값 30분은 추정으로 본다. */
  estimateConfirmed?: boolean;
  requiredFocus: EnergyLevel;
  importance: Importance;
  memo: string;
  status: TaskStatus;
  steps: TinyStep[];
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  lastTouchedAt: string | null;
}

export type ActivityType = 'task_started' | 'step_completed' | 'task_completed';

export interface ActivityLog {
  id: string;
  type: ActivityType;
  taskId: string;
  taskTitle: string;
  detail?: string;
  timestamp: string;
  kstDate: string; // YYYY-MM-DD (Asia/Seoul)
}

export interface UserCheckIn {
  energy: EnergyLevel;
  availableMinutes: number;
  scope: TaskFilterScope;
}

export interface MindFitData {
  version: number;
  tasks: Task[];
  logs: ActivityLog[];
  checkIn: UserCheckIn;
  activeTaskId: string | null;
  sidebarCollapsed: boolean;
}

export type BarrierReason = 'too_hard' | 'no_time' | 'cant_focus' | 'not_now';
