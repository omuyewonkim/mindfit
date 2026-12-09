import type { AiErrorCode } from '../../src/types/ai.js';

const STATUS: Record<string, number> = {
  unauthorized: 401,
  forbidden_origin: 403,
  not_configured: 503,
  rate_limited: 429,
  too_large: 413,
  bad_request: 400,
  key_invalid: 502,
  upstream_error: 502,
  timeout: 504,
  invalid_response: 502,
  unverified_numbers: 502,
};

const MESSAGE: Record<string, string> = {
  unauthorized: '접근 코드가 올바르지 않아요.',
  forbidden_origin: '허용되지 않은 요청이에요.',
  not_configured: 'AI 기능이 아직 서버에 설정되지 않았어요.',
  rate_limited: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.',
  too_large: '입력이 너무 길어요.',
  bad_request: '요청 형식이 올바르지 않아요.',
  key_invalid: 'AI 서비스 인증에 실패했어요. API Key가 만료되었거나 사용할 수 없는 상태일 수 있어요.',
  upstream_error: 'AI 서비스에서 응답을 받지 못했어요.',
  timeout: 'AI 응답이 늦어 중단했어요.',
  invalid_response: 'AI 응답 형식이 올바르지 않아 사용하지 않았어요.',
  unverified_numbers: 'AI 응답에 확인되지 않은 수치가 있어 사용하지 않았어요.',
};

export function errorResponse(code: AiErrorCode, retryAfterSec?: number): Response {
  const headers: Record<string, string> = { 'cache-control': 'no-store' };
  if (retryAfterSec) headers['retry-after'] = String(retryAfterSec);
  return Response.json(
    { error: { code, message: MESSAGE[code] ?? '요청을 처리하지 못했어요.' } },
    { status: STATUS[code] ?? 500, headers }
  );
}

export function okResponse<T>(data: T): Response {
  return Response.json({ data }, { headers: { 'cache-control': 'no-store' } });
}
