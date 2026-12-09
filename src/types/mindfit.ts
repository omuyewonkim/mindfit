export type TaskCategory = '회사' | '대학원' | '개인' | '자기계발' | '미분류';

export type TaskFilterScope = '전체' | '회사' | '대학원' | '개인' | '자기계발';

export type EnergyLevel = 'low' | 'medium' | 'high';

export type Importance = 'low' | 'medium' | 'high';

export type TaskStatus = 'todo' | 'in_progress' | 'done';

export type SessionOutcome = 'completed' | 'partial' | 'stopped';

export type SessionStartMethod = 'recommended' | 'manual';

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

/** 진행 중인 집중 세션. 경과시간은 저장된 시각들로 매번 계산한다(타이머 틱 횟수에 의존하지 않음). */
export interface ActiveFocusSession {
  id: string;
  taskId: string;
  startedAt: string;
  /** 일시정지 중이면 일시정지를 시작한 시각. */
  pausedAt: string | null;
  /** 지금까지 누적된 일시정지 시간(ms). */
  pausedTotalMs: number;
  /** 목표 집중시간(분). null이면 타이머 없이 실행. */
  targetMinutes: number | null;
  startMethod: SessionStartMethod | null;
  userEnergy: EnergyLevel | null;
  /** 실행 당시 과제 정보 스냅샷(과제가 나중에 바뀌거나 삭제돼도 기록을 보존). */
  taskTitle: string;
  taskCategory: TaskCategory | null;
  taskImportance: Importance | null;
  taskRequiredFocus: EnergyLevel | null;
  taskEstimatedMinutes: number | null;
  /** 실행 당시 예상시간을 사용자가 직접 정했는지. 알 수 없으면 null. */
  taskEstimateConfirmed: boolean | null;
  /** 세션 중 완료한 세부 단계 수. */
  stepsCompleted: number;
}

/** 종료된 집중 세션 기록. null은 '미확인'을 뜻한다. */
export interface FocusSession {
  id: string;
  taskId: string;
  taskTitle: string;
  taskCategory: TaskCategory | null;
  taskImportance: Importance | null;
  taskRequiredFocus: EnergyLevel | null;
  /** 과제의 최초(실행 당시) 예상 소요시간(분). */
  taskEstimatedMinutes: number | null;
  taskEstimateConfirmed: boolean | null;
  startedAt: string;
  endedAt: string;
  /** 일시정지를 제외한 실제 실행시간(초). */
  actualSeconds: number;
  targetMinutes: number | null;
  /** 목표 시간 도달 여부. 타이머 없이 실행했으면 null. */
  reachedTarget: boolean | null;
  userEnergy: EnergyLevel | null;
  outcome: SessionOutcome;
  startMethod: SessionStartMethod | null;
  /** 세션 중 세부 단계(첫 행동 포함)를 하나 이상 완료했는지. */
  usedTinyStart: boolean | null;
  /** 비정상적으로 긴 세션을 사용자가 직접 입력한 시간으로 확정한 경우. */
  timeAdjusted?: boolean;
}

/** 추천이 사용자에게 노출된 기록. 이후 실행 여부는 startedSessionId로 구분한다. */
export interface RecommendationEvent {
  id: string;
  taskId: string;
  shownAt: string;
  mode: 'now' | 'top3' | 'plan';
  rank: number;
  startedSessionId: string | null;
}

export interface MindFitData {
  version: number;
  tasks: Task[];
  logs: ActivityLog[];
  sessions: FocusSession[];
  activeSession: ActiveFocusSession | null;
  recommendationEvents: RecommendationEvent[];
  checkIn: UserCheckIn;
  activeTaskId: string | null;
  sidebarCollapsed: boolean;
}

export type BarrierReason = 'too_hard' | 'no_time' | 'cant_focus' | 'not_now';
