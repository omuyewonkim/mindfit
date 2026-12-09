import { useEffect } from 'react';
import { Pause, Play } from 'lucide-react';
import { useNow } from '../hooks/useNow';
import type { ActiveFocusSession } from '../types/mindfit';
import { computeElapsedMs, formatClock } from '../utils/sessions';

interface SessionMiniBarProps {
  session: ActiveFocusSession;
  onOpen: () => void;
  onPause: () => void;
  onResume: () => void;
}

/** 어느 화면에서든 진행 중인 집중 세션을 보여주는 작은 상태 바. */
export function SessionMiniBar({ session, onOpen, onPause, onResume }: SessionMiniBarProps) {
  const now = useNow(true);
  const elapsedSec = Math.floor(computeElapsedMs(session, now) / 1000);
  const targetSec = session.targetMinutes ? session.targetMinutes * 60 : null;
  const paused = session.pausedAt !== null;
  const clock = targetSec
    ? elapsedSec >= targetSec
      ? `+${formatClock(elapsedSec - targetSec)}`
      : formatClock(targetSec - elapsedSec)
    : formatClock(elapsedSec);

  useEffect(() => {
    const original = document.title;
    document.title = `${clock} · ${session.taskTitle} — MindFit`;
    return () => {
      document.title = original;
    };
  }, [clock, session.taskTitle]);

  return (
    <div className={`session-bar ${paused ? 'paused' : ''}`} role="status">
      <button type="button" className="session-bar-main" onClick={onOpen} aria-label="집중 화면으로 돌아가기">
        <span className="session-dot" aria-hidden="true" />
        <span className="session-bar-label">{paused ? '일시정지' : '집중 중'}</span>
        <span className="session-bar-title">{session.taskTitle}</span>
        <span className="session-bar-clock">{clock}</span>
      </button>
      <button
        type="button"
        className="icon-btn session-bar-btn"
        onClick={paused ? onResume : onPause}
        aria-label={paused ? '재개' : '일시정지'}
      >
        {paused ? <Play size={14} /> : <Pause size={14} />}
      </button>
    </div>
  );
}
