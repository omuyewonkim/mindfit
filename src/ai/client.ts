import type { AiErrorCode, AiFeature, AiResult } from '../types/ai';
import { loadAiSettings, type AiSettings } from './settings';

export const AI_COOLDOWN_MS = 5000;
export const AI_LOCAL_DAILY_LIMIT = 30;
export const AI_CLIENT_TIMEOUT_MS = 25_000;
export const AI_USAGE_KEY = 'mindfit_ai_usage_v1';

const ACCESS_CODE_HEADER = 'x-mindfit-access-code';

const MESSAGES: Record<AiErrorCode, string> = {
  disabled: '설정에서 AI 기능을 켜 주세요.',
  no_access_code: '설정에서 접근 코드를 입력해 주세요.',
  cooldown: '잠시 후 다시 시도해 주세요.',
  daily_limit: `오늘 AI 호출 한도(${AI_LOCAL_DAILY_LIMIT}회)에 도달했어요. 내일 다시 사용할 수 있어요.`,
  network: '네트워크에 연결할 수 없어요. 기존 기능은 그대로 사용할 수 있어요.',
  timeout: 'AI 응답이 늦어 중단했어요. 기존 기능은 그대로 사용할 수 있어요.',
  unauthorized: '접근 코드가 올바르지 않아요.',
  forbidden_origin: '허용되지 않은 요청이에요.',
  not_configured: 'AI 기능이 서버에 설정되지 않았어요(로컬에서는 서버 함수 실행이 필요해요).',
  rate_limited: '요청이 많아 잠시 제한됐어요. 잠시 후 다시 시도해 주세요.',
  too_large: '입력이 너무 길어요.',
  bad_request: '요청을 처리하지 못했어요.',
  key_invalid: 'AI 서비스 인증에 실패했어요(API Key 만료 가능). 기존 기능은 그대로 사용할 수 있어요.',
  upstream_error: 'AI 서비스에서 응답을 받지 못했어요. 기존 기능은 그대로 사용할 수 있어요.',
  invalid_response: 'AI 응답 형식이 올바르지 않아 사용하지 않았어요.',
  unverified_numbers: 'AI 응답에 확인되지 않은 수치가 있어 사용하지 않았어요.',
};

export function aiErrorMessage(code: AiErrorCode): string {
  return MESSAGES[code];
}

const KNOWN_CODES = new Set<string>(Object.keys(MESSAGES));

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export interface AiDeps {
  fetchImpl?: typeof fetch;
  storage?: StorageLike | null;
  settings?: AiSettings;
  now?: () => number;
}

const lastCallAt = new Map<AiFeature, number>();
const cache = new Map<string, unknown>();

/** 테스트용: 쿨다운과 캐시 초기화 */
export function resetAiClientState(): void {
  lastCallAt.clear();
  cache.clear();
}

function kstDay(ms: number): string {
  return new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function readUsage(storage: StorageLike | null, today: string): number {
  try {
    const raw = storage?.getItem(AI_USAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { date?: string; count?: number };
    return parsed.date === today && typeof parsed.count === 'number' ? parsed.count : 0;
  } catch {
    return 0;
  }
}

function fail<T>(code: AiErrorCode): AiResult<T> {
  return { ok: false, code, message: MESSAGES[code] };
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * 서버 함수(/api/ai/<feature>)를 한 번 호출한다. 사용자가 버튼을 눌렀을 때만 호출해야 하며,
 * 자동 재시도는 하지 않는다. 어떤 실패든 예외 없이 {ok:false}로 돌려주어 기존 기능이 영향받지 않게 한다.
 */
export async function callAi<Res>(
  feature: AiFeature,
  payload: unknown,
  deps: AiDeps = {}
): Promise<AiResult<Res>> {
  const storage = deps.storage === undefined ? defaultStorage() : deps.storage;
  const settings = deps.settings ?? loadAiSettings(storage);
  const now = (deps.now ?? Date.now)();
  const fetchImpl = deps.fetchImpl ?? fetch;

  if (!settings.enabled) return fail('disabled');
  const code = settings.accessCode.trim();
  if (!code) return fail('no_access_code');

  // 같은 요청은 다시 보내지 않고 이전 결과를 쓴다(비용 절감).
  const cacheKey = `${feature}:${JSON.stringify(payload)}`;
  if (cache.has(cacheKey)) return { ok: true, data: cache.get(cacheKey) as Res };

  const last = lastCallAt.get(feature);
  if (last !== undefined && now - last < AI_COOLDOWN_MS) return fail('cooldown');

  const today = kstDay(now);
  const used = readUsage(storage, today);
  if (used >= AI_LOCAL_DAILY_LIMIT) return fail('daily_limit');

  // 실제로 서버에 보내는 순간부터 호출로 계산한다.
  lastCallAt.set(feature, now);
  try {
    storage?.setItem(AI_USAGE_KEY, JSON.stringify({ date: today, count: used + 1 }));
  } catch {
    // 사용량 저장 실패는 무시
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_CLIENT_TIMEOUT_MS);
  try {
    const res = await fetchImpl(`/api/ai/${feature}`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'content-type': 'application/json', [ACCESS_CODE_HEADER]: code },
      body: JSON.stringify(payload),
    });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (!res.ok) {
      const serverCode = (body as { error?: { code?: string } } | null)?.error?.code;
      if (serverCode && KNOWN_CODES.has(serverCode)) return fail(serverCode as AiErrorCode);
      return fail(res.status === 404 ? 'not_configured' : 'upstream_error');
    }
    const data = (body as { data?: unknown } | null)?.data;
    if (data === undefined || data === null) return fail('invalid_response');
    cache.set(cacheKey, data);
    return { ok: true, data: data as Res };
  } catch (error) {
    if ((error as { name?: string })?.name === 'AbortError') return fail('timeout');
    return fail('network');
  } finally {
    clearTimeout(timer);
  }
}
