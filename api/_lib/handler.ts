import type { AiErrorCode } from '../../src/types/ai.js';
import { errorResponse, okResponse } from './errors.js';
import { guardRequest } from './guard.js';
import { callOpenAi } from './openai.js';
import type { Validated } from './validate.js';

type Env = Record<string, string | undefined>;

export interface AiHandlerSpec<Req, Res> {
  maxBodyChars: number;
  maxOutputTokens: number;
  /** 요청 본문을 검증·정규화한다. 형식이 틀리면 null. */
  parse: (body: unknown) => Req | null;
  prompt: (req: Req) => { system: string; user: string; schemaName: string; schema: Record<string, unknown> };
  validate: (raw: unknown, req: Req) => Validated<Res>;
  /** AI_MOCK=1(비운영 환경)일 때 OpenAI 대신 돌려줄 고정 응답. */
  mock: (req: Req) => Res;
}

export function mockEnabled(env: Env): boolean {
  return env.AI_MOCK === '1' && env.VERCEL_ENV !== 'production';
}

/** 모든 AI 엔드포인트가 공유하는 처리 흐름: 보호 → 입력 검증 → (모의|OpenAI) → 응답 검증. */
export function createAiHandler<Req, Res>(spec: AiHandlerSpec<Req, Res>, env: Env = process.env) {
  return async function handle(request: Request): Promise<Response> {
    const guarded = await guardRequest(request, { maxBodyChars: spec.maxBodyChars }, env);
    if (!guarded.ok) return errorResponse(guarded.code, guarded.retryAfterSec);

    const req = spec.parse(guarded.body);
    if (req === null) return errorResponse('bad_request');

    if (mockEnabled(env)) return okResponse(spec.mock(req));

    const prompt = spec.prompt(req);
    const result = await callOpenAi({ ...prompt, maxOutputTokens: spec.maxOutputTokens }, env);
    if (!result.ok) return errorResponse(result.code as AiErrorCode);

    const validated = spec.validate(result.json, req);
    if (!validated.ok) return errorResponse(validated.code);
    return okResponse(validated.data);
  };
}
