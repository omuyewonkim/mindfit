import type {
  CoachRequest,
  CoachResponse,
  CoachTaskInput,
  InterpretRequest,
  InterpretResponse,
  ParseTasksRequest,
  ParseTasksResponse,
} from '../../src/types/ai.js';
import type { AiHandlerSpec } from './handler.js';
import {
  COACH_SYSTEM,
  coachSchema,
  INTERPRET_SCHEMA,
  INTERPRET_SYSTEM,
  PARSE_TASKS_SCHEMA,
  PARSE_TASKS_SYSTEM,
} from './prompts.js';
import { allowedNumbersOf, validateCoach, validateInterpret, validateParseTasks } from './validate.js';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const LEVELS = ['low', 'medium', 'high'];

export const PARSE_TEXT_MAX = 2000;

export const parseTasksSpec: AiHandlerSpec<ParseTasksRequest, ParseTasksResponse> = {
  maxBodyChars: PARSE_TEXT_MAX + 400,
  maxOutputTokens: 1200,
  parse(body) {
    if (!isObj(body) || typeof body.text !== 'string') return null;
    const text = body.text.trim();
    if (!text || text.length > PARSE_TEXT_MAX) return null;
    if (typeof body.today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.today)) return null;
    if (typeof body.weekday !== 'string' || body.weekday.length > 3) return null;
    return { text, today: body.today, weekday: body.weekday };
  },
  prompt: (req) => ({
    system: PARSE_TASKS_SYSTEM,
    user: JSON.stringify({ today: req.today, weekday: req.weekday, text: req.text }),
    schemaName: 'parsed_tasks',
    schema: PARSE_TASKS_SCHEMA,
  }),
  validate: (raw, req) => validateParseTasks(raw, req.today),
  mock: (req) => ({
    tasks: [
      {
        title: `[모의 응답] ${req.text.split('\n')[0].slice(0, 30)}`,
        category: '미분류',
        dueDate: null,
        estimatedMinutes: 30,
        importance: 'medium',
        requiredFocus: 'medium',
      },
    ],
    state: { energy: null, availableMinutes: null },
  }),
};

function parseCoachTask(v: unknown): CoachTaskInput | null {
  if (!isObj(v)) return null;
  if (typeof v.alias !== 'string' || !/^T[1-9]$/.test(v.alias)) return null;
  if (typeof v.title !== 'string' || !v.title.trim()) return null;
  if (!LEVELS.includes(v.importance as string) || !LEVELS.includes(v.requiredFocus as string)) return null;
  if (v.status !== 'todo' && v.status !== 'in_progress') return null;
  if (typeof v.estimatedMinutes !== 'number' || typeof v.estimateConfirmed !== 'boolean') return null;
  return {
    alias: v.alias,
    title: v.title.trim().slice(0, 100),
    category: typeof v.category === 'string' ? v.category.slice(0, 10) : '미분류',
    dueInDays: typeof v.dueInDays === 'number' ? Math.round(v.dueInDays) : null,
    importance: v.importance as CoachTaskInput['importance'],
    estimatedMinutes: Math.max(1, Math.min(600, Math.round(v.estimatedMinutes))),
    estimateConfirmed: v.estimateConfirmed,
    requiredFocus: v.requiredFocus as CoachTaskInput['requiredFocus'],
    status: v.status,
    stepsDone: typeof v.stepsDone === 'number' ? Math.max(0, Math.round(v.stepsDone)) : 0,
    stepsTotal: typeof v.stepsTotal === 'number' ? Math.max(0, Math.round(v.stepsTotal)) : 0,
  };
}

export const coachSpec: AiHandlerSpec<CoachRequest, CoachResponse> = {
  maxBodyChars: 6000,
  maxOutputTokens: 900,
  parse(body) {
    if (!isObj(body) || !isObj(body.state) || !Array.isArray(body.tasks) || !isObj(body.algorithm)) return null;
    if (!LEVELS.includes(body.state.energy as string)) return null;
    if (typeof body.state.availableMinutes !== 'number') return null;
    const tasks = body.tasks.slice(0, 5).map(parseCoachTask);
    if (tasks.length === 0 || tasks.some((t) => t === null)) return null;
    const algo = body.algorithm;
    const pattern = isObj(body.pattern) ? body.pattern : null;
    return {
      state: {
        energy: body.state.energy as CoachRequest['state']['energy'],
        availableMinutes: Math.max(1, Math.min(600, Math.round(body.state.availableMinutes))),
      },
      tasks: tasks as CoachTaskInput[],
      algorithm: {
        primaryAlias: typeof algo.primaryAlias === 'string' ? algo.primaryAlias : null,
        reason: typeof algo.reason === 'string' ? algo.reason.slice(0, 300) : '',
        recommendedMinutes: typeof algo.recommendedMinutes === 'number' ? Math.round(algo.recommendedMinutes) : 0,
        partial: algo.partial === true,
      },
      pattern: pattern
        ? {
            sessionCount: typeof pattern.sessionCount === 'number' ? pattern.sessionCount : 0,
            slotCompletedPct: isObj(pattern.slotCompletedPct) ? (pattern.slotCompletedPct as Record<string, number>) : {},
            energyCompletedPct: isObj(pattern.energyCompletedPct) ? (pattern.energyCompletedPct as Record<string, number>) : {},
            bestFocusUnitMinutes: typeof pattern.bestFocusUnitMinutes === 'number' ? pattern.bestFocusUnitMinutes : null,
            estimateRatio: typeof pattern.estimateRatio === 'number' ? pattern.estimateRatio : null,
          }
        : null,
    };
  },
  prompt: (req) => ({
    system: COACH_SYSTEM,
    user: JSON.stringify(req),
    schemaName: 'coach_plan',
    schema: coachSchema(req),
  }),
  validate: (raw, req) => validateCoach(raw, req),
  mock: (req) => {
    const first = req.tasks.find((t) => t.alias === req.algorithm.primaryAlias) ?? req.tasks[0];
    return {
      headline: '[모의 응답] 가장 급한 일부터 가볍게 시작해요.',
      doNow: {
        alias: first.alias,
        reason: '모의 응답입니다. 실제 AI 호출이 아니에요.',
        firstAction: `‘${first.title.slice(0, 20)}’ 파일이나 메모를 열어 보기`,
        minutes: Math.min(req.state.availableMinutes, 15),
      },
      canDefer: req.tasks.filter((t) => t.alias !== first.alias).slice(0, 1).map((t) => ({ alias: t.alias, reason: '모의 응답: 지금은 미뤄도 돼요.' })),
      strategies: ['모의 응답: 첫 행동 하나만 끝내고 이어갈지 정해요.'],
      splitSteps: [],
    };
  },
};

export const interpretSpec: AiHandlerSpec<InterpretRequest, InterpretResponse> = {
  maxBodyChars: 7000,
  maxOutputTokens: 700,
  parse(body) {
    if (!isObj(body) || typeof body.period !== 'string' || !isObj(body.stats)) return null;
    const rule = Array.isArray(body.ruleInsights)
      ? body.ruleInsights.filter((s): s is string => typeof s === 'string').slice(0, 5).map((s) => s.slice(0, 400))
      : [];
    return { period: body.period.slice(0, 20), stats: body.stats, ruleInsights: rule };
  },
  prompt: (req) => ({
    system: INTERPRET_SYSTEM,
    user: JSON.stringify(req),
    schemaName: 'insight_interpretation',
    schema: INTERPRET_SCHEMA,
  }),
  validate: (raw, req) => validateInterpret(raw, allowedNumbersOf(req)),
  mock: () => ({
    summary: '[모의 응답] 실제 AI 해석이 아닌 화면 확인용 문구예요.',
    findings: [],
    strategies: ['모의 응답: 기록이 쌓이면 실제 해석이 표시돼요.'],
  }),
};
