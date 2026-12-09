import type { AiErrorCode } from '../../src/types/ai.js';

type Env = Record<string, string | undefined>;

export interface OpenAiCall {
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxOutputTokens: number;
}

export type OpenAiResult = { ok: true; json: unknown } | { ok: false; code: AiErrorCode };

export const OPENAI_TIMEOUT_MS = 20_000;

/**
 * OpenAI Chat Completions를 한 번만 호출한다(재시도 없음).
 * API Key와 사용자 입력은 로그에 남기지 않는다. 모델명은 환경변수 OPENAI_MODEL에서만 읽는다.
 */
export async function callOpenAi(
  call: OpenAiCall,
  env: Env = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<OpenAiResult> {
  const apiKey = env.OPENAI_API_KEY;
  const model = env.OPENAI_MODEL;
  if (!apiKey || !model) return { ok: false, code: 'not_configured' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OPENAI_TIMEOUT_MS);
  try {
    const res = await fetchImpl('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: call.system },
          { role: 'user', content: call.user },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: { name: call.schemaName, strict: true, schema: call.schema },
        },
        max_completion_tokens: call.maxOutputTokens,
      }),
    });
    if (res.status === 401 || res.status === 403) return { ok: false, code: 'key_invalid' };
    if (res.status === 429) return { ok: false, code: 'rate_limited' };
    if (!res.ok) return { ok: false, code: 'upstream_error' };

    const payload: unknown = await res.json();
    const content = (payload as { choices?: { message?: { content?: unknown; refusal?: unknown } }[] })
      ?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content) return { ok: false, code: 'invalid_response' };
    try {
      return { ok: true, json: JSON.parse(content) };
    } catch {
      return { ok: false, code: 'invalid_response' };
    }
  } catch (error) {
    if ((error as { name?: string })?.name === 'AbortError') return { ok: false, code: 'timeout' };
    return { ok: false, code: 'upstream_error' };
  } finally {
    clearTimeout(timer);
  }
}
