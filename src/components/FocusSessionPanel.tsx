import { useState } from 'react';
import { Pause, Play, Square, TimerReset } from 'lucide-react';
import { useNow } from '../hooks/useNow';
import type { ActiveFocusSession, SessionOutcome } from '../types/mindfit';
import {
  computeElapsedMs,
  FOCUS_TARGET_PRESETS,
  formatClock,
  isAbnormalSession,
  OUTCOME_LABELS,
} from '../utils/sessions';

interface FocusSessionPanelProps {
  /** 화면의 과제 ID (과제가 삭제된 경우에도 세션이 있으면 표시한다). */
  taskId: string | null;
  taskTitle: string;
  activeSession: ActiveFocusSession | null;
  /** 개인 기록상 도달률이 높은 집중 단위(프리셋에 있을 때만 기본 선택에 사용). */
  defaultTargetMinutes?: number | null;
  onStart: (targetMinutes: number | null) => void;
  onPause: () => void;
  onResume: () => void;
  onEnd: (outcome: SessionOutcome, options?: { adjustedMinutes?: number }) => void;
  onDiscard: () => void;
  onGoToActiveSession: () => void;
}

const RING_SIZE = 232;
const RING_STROKE = 10;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRC = 2 * Math.PI * RING_RADIUS;

const OUTCOME_OPTIONS: { outcome: SessionOutcome; hint: string }[] = [
  { outcome: 'completed', hint: '과제를 끝냈어요' },
  { outcome: 'partial', hint: '일부만 했어요' },
  { outcome: 'stopped', hint: '여기서 멈춰요' },
];

export function FocusSessionPanel({
  taskId,
  taskTitle,
  activeSession,
  defaultTargetMinutes = null,
  onStart,
  onPause,
  onResume,
  onEnd,
  onDiscard,
  onGoToActiveSession,
}: FocusSessionPanelProps) {
  const [target, setTarget] = useState<number | 'custom'>(
    defaultTargetMinutes !== null && FOCUS_TARGET_PRESETS.includes(defaultTargetMinutes) ? defaultTargetMinutes : 25
  );
  const [customInput, setCustomInput] = useState('20');
  const [choosingOutcome, setChoosingOutcome] = useState(false);
  const [adjustInput, setAdjustInput] = useState('');

  const isMine = activeSession !== null && activeSession.taskId === taskId;
  const now = useNow(isMine);

  // 다른 과제의 세션이 진행 중이면 새 세션을 시작할 수 없다.
  if (activeSession && !isMine) {
    return (
      <div className="focus-card focus-card-blocked">
        <p className="focus-blocked-title">다른 과제의 집중이 진행 중이에요</p>
        <p className="text-sm-muted">‘{activeSession.taskTitle}’을(를) 먼저 종료해야 새로 시작할 수 있어요.</p>
        <button type="button" className="btn btn-primary btn-sm" onClick={onGoToActiveSession}>
          진행 중인 집중으로 이동
        </button>
      </div>
    );
  }

  if (!activeSession) {
    const customValue = Math.round(Number(customInput));
    const customValid = Number.isFinite(customValue) && customValue >= 1 && customValue <= 600;
    const targetMinutes = target === 'custom' ? (customValid ? customValue : null) : target;

    return (
      <div className="focus-card">
        <h2 className="focus-card-title">집중 시간 선택</h2>
        <div className="pill-row focus-presets" role="group" aria-label="집중 시간">
          {FOCUS_TARGET_PRESETS.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={target === m}
              className={`choice-pill ${target === m ? 'selected' : ''}`}
              onClick={() => setTarget(m)}
            >
              {m}분
            </button>
          ))}
          <button
            type="button"
            aria-pressed={target === 'custom'}
            className={`choice-pill ${target === 'custom' ? 'selected' : ''}`}
            onClick={() => setTarget('custom')}
          >
            직접 입력
          </button>
          {target === 'custom' && (
            <label className="custom-time-inline">
              <input
                type="number"
                min={1}
                max={600}
                className="custom-time-input"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                aria-label="집중 시간 분 단위 입력"
              />
              <span className="selector-label">분</span>
            </label>
          )}
        </div>
        <div className="focus-start-row">
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={targetMinutes === null}
            onClick={() => targetMinutes !== null && onStart(targetMinutes)}
          >
            <Play size={16} />
            타이머 시작
          </button>
          <button type="button" className="btn btn-secondary btn-lg" onClick={() => onStart(null)}>
            타이머 없이 시작
          </button>
        </div>
        <p className="text-sm-muted">
          타이머 없이 시작해도 실제 실행시간은 기록돼요. 끝낼 때 결과를 한 번만 선택하면 됩니다.
        </p>
      </div>
    );
  }

  // --- 진행 중인 세션 ---
  const elapsedMs = computeElapsedMs(activeSession, now);
  const elapsedSec = Math.floor(elapsedMs / 1000);
  const paused = activeSession.pausedAt !== null;
  const targetSec = activeSession.targetMinutes ? activeSession.targetMinutes * 60 : null;
  const reached = targetSec !== null && elapsedSec >= targetSec;
  const progress = targetSec ? Math.min(1, elapsedSec / targetSec) : 0;
  const mainClock = targetSec ? formatClock(Math.max(0, targetSec - elapsedSec)) : formatClock(elapsedSec);

  if (isAbnormalSession(activeSession, now)) {
    const minutes = Math.round(Number(adjustInput));
    const valid = Number.isFinite(minutes) && minutes >= 0 && minutes <= 600;
    return (
      <div className="focus-card">
        <h2 className="focus-card-title">오래 진행된 세션이 있어요</h2>
        <p className="text-sm-muted">
          ‘{taskTitle}’ 세션이 비정상적으로 오래 이어졌어요(기록상 {formatClock(elapsedSec)}). 자동으로
          집중시간에 반영하지 않아요. 실제로 집중한 시간을 입력하거나 기록 없이 닫아 주세요.
        </p>
        <label className="focus-adjust">
          <span className="selector-label">실제 집중한 시간</span>
          <input
            type="number"
            min={0}
            max={600}
            className="custom-time-input"
            value={adjustInput}
            placeholder="분"
            onChange={(e) => setAdjustInput(e.target.value)}
            aria-label="실제 집중한 시간(분)"
          />
          <span className="selector-label">분</span>
        </label>
        <div className="focus-outcome-grid">
          {OUTCOME_OPTIONS.map(({ outcome }) => (
            <button
              key={outcome}
              type="button"
              className="btn btn-secondary"
              disabled={!valid || adjustInput === ''}
              onClick={() => onEnd(outcome, { adjustedMinutes: minutes })}
            >
              {OUTCOME_LABELS[outcome]}으로 기록
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-danger-ghost btn-sm" onClick={onDiscard}>
          기록하지 않고 닫기
        </button>
      </div>
    );
  }

  return (
    <div className="focus-card focus-card-active">
      <div
        className={`focus-ring-wrap ${paused ? 'paused' : ''} ${reached ? 'reached' : ''}`}
        role="timer"
        aria-label="집중 타이머"
      >
        <svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`} aria-hidden="true">
          <circle
            className="focus-ring-track"
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={RING_RADIUS}
            strokeWidth={RING_STROKE}
            fill="none"
          />
          <circle
            className="focus-ring-progress"
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={RING_RADIUS}
            strokeWidth={RING_STROKE}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={RING_CIRC}
            strokeDashoffset={RING_CIRC * (1 - progress)}
            transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
          />
        </svg>
        <div className="focus-ring-center">
          <span className="focus-clock">{mainClock}</span>
          <span className="focus-clock-label">
            {targetSec ? (reached ? '목표 도달' : '남은 시간') : '경과 시간'}
            {paused ? ' · 일시정지' : ''}
          </span>
        </div>
      </div>

      <p className="focus-elapsed-line">
        실제 경과 <strong>{formatClock(elapsedSec)}</strong>
        {targetSec ? ` · 목표 ${activeSession.targetMinutes}분` : ' · 타이머 없이 진행 중'}
      </p>

      {reached && (
        <p className="focus-reached-note">
          목표 시간에 도달했어요. 과제는 자동으로 완료되지 않아요. 계속하거나 결과를 기록해 주세요.
        </p>
      )}

      {!choosingOutcome ? (
        <div className="focus-controls">
          {paused ? (
            <button type="button" className="btn btn-primary btn-lg" onClick={onResume}>
              <Play size={16} />
              재개
            </button>
          ) : (
            <button type="button" className="btn btn-secondary btn-lg" onClick={onPause}>
              <Pause size={16} />
              일시정지
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-lg" onClick={() => setChoosingOutcome(true)}>
            <Square size={15} />
            종료
          </button>
        </div>
      ) : (
        <div className="focus-outcome">
          <p className="focus-outcome-title">이번 집중은 어땠나요?</p>
          <div className="focus-outcome-grid">
            {OUTCOME_OPTIONS.map(({ outcome, hint }) => (
              <button
                key={outcome}
                type="button"
                className={`btn btn-lg ${outcome === 'completed' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setChoosingOutcome(false);
                  onEnd(outcome);
                }}
              >
                <span>{OUTCOME_LABELS[outcome]}</span>
                <span className="focus-outcome-hint">{hint}</span>
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChoosingOutcome(false)}>
            <TimerReset size={14} />
            계속하기
          </button>
        </div>
      )}
    </div>
  );
}
