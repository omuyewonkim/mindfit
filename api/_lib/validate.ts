import type {
  AiErrorCode,
  CoachRequest,
  CoachResponse,
  InterpretResponse,
  ParsedTask,
  ParseTasksResponse,
} from '../../src/types/ai.js';

export type Validated<T> = { ok: true; data: T } | { ok: false; code: AiErrorCode };

const CATEGORIES = ['회사', '대학원', '개인', '자기계발', '미분류'] as const;
const LEVELS = ['low', 'medium', 'high'] as const;
export const MAX_PARSED_TASKS = 15;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const level = (v: unknown): 'low' | 'medium' | 'high' | null =>
  (LEVELS as readonly unknown[]).includes(v) ? (v as 'low' | 'medium' | 'high') : null;
const clampInt = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : null;

function validDate(v: unknown, today: string): string | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const ms = Date.UTC(Number(v.slice(0, 4)), Number(v.slice(5, 7)) - 1, Number(v.slice(8, 10)));
  const check = new Date(ms);
  if (check.toISOString().slice(0, 10) !== v) return null;
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  // 너무 과거이거나 2년 넘게 먼 날짜는 잘못 해석한 것으로 보고 버린다.
  if (ms < todayMs - 30 * 86400000 || ms > todayMs + 730 * 86400000) return null;
  return v;
}

/** A. 할 일 정리 응답 검증과 값 보정 */
export function validateParseTasks(raw: unknown, today: string): Validated<ParseTasksResponse> {
  if (!isObj(raw) || !Array.isArray(raw.tasks)) return { ok: false, code: 'invalid_response' };
  const seen = new Set<string>();
  const tasks: ParsedTask[] = [];
  for (const item of raw.tasks) {
    if (!isObj(item)) continue;
    const title = str(item.title, 100);
    if (!title || seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    tasks.push({
      title,
      category: (CATEGORIES as readonly unknown[]).includes(item.category) ? (item.category as ParsedTask['category']) : '미분류',
      dueDate: validDate(item.dueDate, today),
      estimatedMinutes: clampInt(item.estimatedMinutes, 1, 600),
      importance: level(item.importance),
      requiredFocus: level(item.requiredFocus),
    });
    if (tasks.length >= MAX_PARSED_TASKS) break;
  }
  const state = isObj(raw.state) ? raw.state : {};
  return {
    ok: true,
    data: {
      tasks,
      state: { energy: level(state.energy), availableMinutes: clampInt(state.availableMinutes, 1, 600) },
    },
  };
}

/** B. 실행 코치 응답 검증: 별칭은 요청에 보낸 것만 허용하고, 추천 시간은 가용시간을 넘지 않게 보정한다. */
export function validateCoach(raw: unknown, req: CoachRequest): Validated<CoachResponse> {
  const aliases = new Set(req.tasks.map((t) => t.alias));
  if (!isObj(raw) || !isObj(raw.doNow)) return { ok: false, code: 'invalid_response' };
  const doNowAlias = str(raw.doNow.alias, 8);
  if (!aliases.has(doNowAlias)) return { ok: false, code: 'invalid_response' };
  const firstAction = str(raw.doNow.firstAction, 120);
  if (!firstAction) return { ok: false, code: 'invalid_response' };

  const minutes = clampInt(raw.doNow.minutes, 1, Math.max(1, req.state.availableMinutes)) ?? 1;
  const canDefer = (Array.isArray(raw.canDefer) ? raw.canDefer : [])
    .filter(isObj)
    .map((d) => ({ alias: str(d.alias, 8), reason: str(d.reason, 160) }))
    .filter((d) => aliases.has(d.alias) && d.alias !== doNowAlias && d.reason)
    .slice(0, 4);
  const strategies = (Array.isArray(raw.strategies) ? raw.strategies : [])
    .map((s) => str(s, 180))
    .filter(Boolean)
    .slice(0, 3);
  const splitSteps = (Array.isArray(raw.splitSteps) ? raw.splitSteps : [])
    .filter(isObj)
    .map((s) => ({
      alias: str(s.alias, 8),
      steps: (Array.isArray(s.steps) ? s.steps : []).map((x) => str(x, 80)).filter(Boolean).slice(0, 5),
    }))
    .filter((s) => aliases.has(s.alias) && s.steps.length > 0)
    .slice(0, 2);

  return {
    ok: true,
    data: {
      headline: str(raw.headline, 120),
      doNow: { alias: doNowAlias, reason: str(raw.doNow.reason, 200), firstAction, minutes },
      canDefer,
      strategies,
      splitSteps,
    },
  };
}

const NUMBER_PATTERN = /\d+(?:\.\d+)?/g;

export function extractNumbers(text: string): string[] {
  return text.match(NUMBER_PATTERN) ?? [];
}

/** 요청(통계 요약)에 실제로 들어 있던 숫자 집합. 응답에는 이 숫자만 쓸 수 있다. */
export function allowedNumbersOf(payload: unknown): Set<string> {
  return new Set(extractNumbers(JSON.stringify(payload)));
}

/** C. 인사이트 해석 응답 검증: 요청에 없던 숫자가 하나라도 있으면 통째로 거부한다. */
export function validateInterpret(raw: unknown, allowed: Set<string>): Validated<InterpretResponse> {
  if (!isObj(raw)) return { ok: false, code: 'invalid_response' };
  const summary = str(raw.summary, 300);
  const list = (v: unknown, max: number) =>
    (Array.isArray(v) ? v : []).map((s) => str(s, 240)).filter(Boolean).slice(0, max);
  const findings = list(raw.findings, 4);
  const strategies = list(raw.strategies, 3);
  if (!summary || strategies.length === 0) return { ok: false, code: 'invalid_response' };
  const all = [summary, ...findings, ...strategies].join(' ');
  for (const n of extractNumbers(all)) {
    if (!allowed.has(n)) return { ok: false, code: 'unverified_numbers' };
  }
  return { ok: true, data: { summary, findings, strategies } };
}
