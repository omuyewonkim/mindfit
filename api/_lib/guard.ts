import { createHash, timingSafeEqual } from 'node:crypto';
import type { AiErrorCode } from '../../src/types/ai.js';

export const ACCESS_CODE_HEADER = 'x-mindfit-access-code';

type Env = Record<string, string | undefined>;

interface Window {
  count: number;
  resetAt: number;
}

// 서버리스 인스턴스 메모리 기반의 best-effort 제한이다(인스턴스마다 따로 센다).
// 실제 비용 상한은 OpenAI 프로젝트의 월 지출 한도로 반드시 함께 걸어 둔다.
const perMinute = new Map<string, Window>();
const perDay = new Map<string, Window>();
const failures = new Map<string, Window>();
const globalDay: Window = { count: 0, resetAt: 0 };

export function resetGuardState(): void {
  perMinute.clear();
  perDay.clear();
  failures.clear();
  globalDay.count = 0;
  globalDay.resetAt = 0;
}

function hit(map: Map<string, Window>, key: string, windowMs: number, now: number): number {
  const cur = map.get(key);
  if (!cur || cur.resetAt <= now) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return 1;
  }
  cur.count += 1;
  return cur.count;
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded ? forwarded.split(',')[0].trim() : 'unknown';
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export function accessCodeMatches(provided: string, expected: string): boolean {
  return timingSafeEqual(digest(provided), digest(expected));
}

function sameOrigin(request: Request, env: Env): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? new URL(request.url).host;
  if (originHost === host) return true;
  const extra = (env.AI_ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return extra.includes(origin);
}

export type GuardResult = { ok: true; body: unknown } | { ok: false; code: AiErrorCode; retryAfterSec?: number };

function intEnv(env: Env, key: string, fallback: number): number {
  const n = Number(env[key]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/**
 * 요청 검증: POST만, 같은 출처만, 서버 접근 코드 필수, 속도 제한, 본문 크기 제한.
 * 접근 코드가 서버에 설정되어 있지 않으면 어떤 요청도 처리하지 않는다(fail closed).
 */
export async function guardRequest(
  request: Request,
  options: { maxBodyChars: number },
  env: Env = process.env,
  now: number = Date.now()
): Promise<GuardResult> {
  if (request.method !== 'POST') return { ok: false, code: 'bad_request' };
  if (!sameOrigin(request, env)) return { ok: false, code: 'forbidden_origin' };

  const expectedCode = env.AI_ACCESS_CODE;
  if (!expectedCode) return { ok: false, code: 'not_configured' };

  const ip = clientIp(request);

  // 접근 코드 무차별 대입 방지: 실패가 반복되면 일정 시간 차단한다.
  const failState = failures.get(ip);
  if (failState && failState.resetAt > now && failState.count >= 5) {
    return { ok: false, code: 'rate_limited', retryAfterSec: Math.ceil((failState.resetAt - now) / 1000) };
  }
  const provided = request.headers.get(ACCESS_CODE_HEADER) ?? '';
  if (!provided || !accessCodeMatches(provided, expectedCode)) {
    hit(failures, ip, 10 * 60 * 1000, now);
    return { ok: false, code: 'unauthorized' };
  }

  if (hit(perMinute, ip, 60 * 1000, now) > intEnv(env, 'AI_PER_IP_PER_MINUTE', 6)) {
    return { ok: false, code: 'rate_limited', retryAfterSec: 60 };
  }
  if (hit(perDay, ip, 24 * 60 * 60 * 1000, now) > intEnv(env, 'AI_PER_IP_PER_DAY', 40)) {
    return { ok: false, code: 'rate_limited', retryAfterSec: 3600 };
  }
  if (globalDay.resetAt <= now) {
    globalDay.count = 0;
    globalDay.resetAt = now + 24 * 60 * 60 * 1000;
  }
  globalDay.count += 1;
  if (globalDay.count > intEnv(env, 'AI_DAILY_LIMIT', 150)) {
    return { ok: false, code: 'rate_limited', retryAfterSec: 3600 };
  }

  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > options.maxBodyChars * 4) return { ok: false, code: 'too_large' };
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, code: 'bad_request' };
  }
  if (text.length > options.maxBodyChars) return { ok: false, code: 'too_large' };
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, code: 'bad_request' };
  }
}
