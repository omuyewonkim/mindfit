/**
 * AI 기능 설정. 접근 코드는 비밀값이므로 앱 데이터(mindfit_data_v1)와 분리해 따로 저장하며,
 * JSON 백업 내보내기에 포함되지 않는다. API Key는 브라우저에 존재하지 않는다(서버 전용).
 */
export const AI_SETTINGS_KEY = 'mindfit_ai_settings_v1';

export interface AiSettings {
  enabled: boolean;
  accessCode: string;
}

export const DEFAULT_AI_SETTINGS: AiSettings = { enabled: false, accessCode: '' };

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadAiSettings(storage: Pick<Storage, 'getItem'> | null = defaultStorage()): AiSettings {
  try {
    const raw = storage?.getItem(AI_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_AI_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    return {
      enabled: parsed.enabled === true,
      accessCode: typeof parsed.accessCode === 'string' ? parsed.accessCode : '',
    };
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

export function saveAiSettings(settings: AiSettings, storage: Pick<Storage, 'setItem'> | null = defaultStorage()): void {
  try {
    storage?.setItem(AI_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 저장 실패 시 현재 세션에서만 유지된다.
  }
}

export function clearAiSettings(storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.removeItem(AI_SETTINGS_KEY);
  } catch {
    // 무시
  }
}

export function isAiAvailable(settings: AiSettings): boolean {
  return settings.enabled && settings.accessCode.trim().length > 0;
}
