import type { EnergyLevel, Importance, TaskCategory } from './mindfit.js';

/** AI 기능(서버 함수) 식별자. 요청 경로와 같다: /api/ai/<feature> */
export type AiFeature = 'parse-tasks' | 'coach' | 'interpret-insights';

export type AiErrorCode =
  | 'disabled' // 사용자가 AI 기능을 켜지 않음(클라이언트)
  | 'no_access_code' // 접근 코드를 입력하지 않음(클라이언트)
  | 'cooldown' // 너무 빠른 반복 요청(클라이언트)
  | 'daily_limit' // 로컬 일일 호출 한도(클라이언트)
  | 'network' // 네트워크 오류(클라이언트)
  | 'timeout'
  | 'unauthorized' // 접근 코드 불일치
  | 'forbidden_origin'
  | 'not_configured' // 서버 환경변수 미설정
  | 'rate_limited'
  | 'too_large'
  | 'bad_request'
  | 'key_invalid' // API Key 만료·무효·권한 없음
  | 'upstream_error'
  | 'invalid_response' // 응답 형식 검증 실패
  | 'unverified_numbers'; // 요청에 없던 수치가 응답에 포함됨

export type AiResult<T> = { ok: true; data: T } | { ok: false; code: AiErrorCode; message: string };

// --- A. AI 할 일 정리 ---------------------------------------------------------

export interface ParseTasksRequest {
  /** 사용자가 직접 입력한 자연어 (최대 2,000자). */
  text: string;
  /** 오늘 날짜(KST, YYYY-MM-DD)와 요일 — '내일', '다음 주 월요일' 같은 표현 해석용. */
  today: string;
  weekday: string;
}

export interface ParsedTask {
  title: string;
  category: TaskCategory;
  dueDate: string | null;
  estimatedMinutes: number | null;
  importance: Importance | null;
  requiredFocus: EnergyLevel | null;
}

export interface ParseTasksResponse {
  tasks: ParsedTask[];
  state: { energy: EnergyLevel | null; availableMinutes: number | null };
}

// --- B. AI 실행 코치 ----------------------------------------------------------

export interface CoachTaskInput {
  /** 서버로는 실제 ID 대신 T1..T5 별칭만 보낸다. */
  alias: string;
  title: string;
  category: string;
  /** 마감까지 남은 일수(음수=지남). 마감일이 없으면 null. */
  dueInDays: number | null;
  importance: Importance;
  estimatedMinutes: number;
  estimateConfirmed: boolean;
  requiredFocus: EnergyLevel;
  status: 'todo' | 'in_progress';
  stepsDone: number;
  stepsTotal: number;
}

export interface CoachPatternSummary {
  sessionCount: number;
  slotCompletedPct: Record<string, number>;
  energyCompletedPct: Record<string, number>;
  bestFocusUnitMinutes: number | null;
  estimateRatio: number | null;
}

export interface CoachRequest {
  state: { energy: EnergyLevel; availableMinutes: number };
  tasks: CoachTaskInput[];
  algorithm: { primaryAlias: string | null; reason: string; recommendedMinutes: number; partial: boolean };
  pattern: CoachPatternSummary | null;
}

export interface CoachResponse {
  headline: string;
  doNow: { alias: string; reason: string; firstAction: string; minutes: number };
  canDefer: { alias: string; reason: string }[];
  strategies: string[];
  splitSteps: { alias: string; steps: string[] }[];
}

// --- C. AI 개인 인사이트 해석 ---------------------------------------------------

export interface InterpretRequest {
  /** 이미 계산된 통계 요약. 이 안의 수치만 응답에 사용할 수 있다. */
  period: string;
  stats: Record<string, unknown>;
  ruleInsights: string[];
}

export interface InterpretResponse {
  summary: string;
  findings: string[];
  strategies: string[];
}
