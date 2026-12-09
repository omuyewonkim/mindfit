import { useEffect, useState } from 'react';

/**
 * 1초마다 현재 시각(ms)을 갱신한다. 경과시간은 이 값이 아니라 저장된 시각으로 계산하므로,
 * 탭이 백그라운드에서 멈춰도 복귀 시 즉시 정확한 값으로 다시 맞춰진다.
 */
export function useNow(enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    const sync = () => setNow(Date.now());
    sync();
    const timer = window.setInterval(sync, 1000);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
    };
  }, [enabled]);

  return now;
}
