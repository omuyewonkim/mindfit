import { useState } from 'react';
import { ArrowLeft, Play, RefreshCw } from 'lucide-react';
import type { BarrierReason, UserCheckIn } from '../types/mindfit';
import { formatDueBadge } from '../utils/date';
import {
  FOCUS_LABELS,
  formatMinutes,
  STATUS_LABELS,
  TIME_PRESETS,
  USER_ENERGY_LABELS,
} from '../utils/labels';
import type { RecommendationOutput } from '../utils/recommendation';

interface MatchViewProps {
  checkIn: UserCheckIn;
  recommendation: RecommendationOutput;
  onStartTiny: (taskId: string) => void;
  onNextRecommendation: (currentTaskId: string) => void;
  onBarrierAction: (reason: BarrierReason, taskId: string, newMinutes?: number) => void;
  onResetExclusions: () => void;
  onBackToNow: () => void;
  onGoToBrainDump: () => void;
}

export function MatchView({
  checkIn,
  recommendation,
  onStartTiny,
  onNextRecommendation,
  onBarrierAction,
  onResetExclusions,
  onBackToNow,
  onGoToBrainDump,
}: MatchViewProps) {
  const [pickingShorterTime, setPickingShorterTime] = useState(false);

  const { status, primary, reason, alternatives, urgentMismatch, urgentMismatchReason } =
    recommendation;

  return (
    <section className="dump-section" aria-labelledby="match-heading">
      <div className="page-header">
        <div>
          <p className="page-eyebrow">Energy Match</p>
          <h1 id="match-heading" className="page-title">
            지금 하기 좋은 일
          </h1>
          <p className="page-subtitle">
            현재 컨디션 ‘{USER_ENERGY_LABELS[checkIn.energy]}’ · {formatMinutes(checkIn.availableMinutes)} · 범위 ‘{checkIn.scope}’
          </p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBackToNow}>
          <ArrowLeft size={14} />
          상태 다시 고르기
        </button>
      </div>

      {status === 'no_tasks' && (
        <div className="empty-state">
          <p>선택한 범위({checkIn.scope})에 아직 등록된 할 일이 없어요.</p>
          <div className="meta-row">
            <button type="button" className="btn btn-primary" onClick={onGoToBrainDump}>
              머릿속 할 일 비우기
            </button>
            <button type="button" className="btn btn-secondary" onClick={onBackToNow}>
              범위 다시 선택하기
            </button>
          </div>
        </div>
      )}

      {status === 'all_done' && (
        <div className="empty-state">
          <p>이 범위의 할 일을 모두 마쳤어요. 수고하셨어요.</p>
          <div className="meta-row">
            <button type="button" className="btn btn-primary" onClick={onGoToBrainDump}>
              새 할 일 추가하기
            </button>
            <button type="button" className="btn btn-secondary" onClick={onBackToNow}>
              다른 범위 확인하기
            </button>
          </div>
        </div>
      )}

      {status === 'all_excluded' && (
        <div className="empty-state">
          <p>이번 추천에서 잠시 넘긴 과제들 외에 남은 할 일이 없어요.</p>
          <div className="meta-row">
            <button type="button" className="btn btn-primary" onClick={onResetExclusions}>
              건너뛴 과제 다시 포함하기
            </button>
            <button type="button" className="btn btn-secondary" onClick={onBackToNow}>
              조건 바꾸기
            </button>
          </div>
        </div>
      )}

      {primary && (
        <>
          <article className="match-hero-card">
            <div className="meta-row">
              <span className="tag tag-accent">지금 추천하는 1가지</span>
              <span className="tag">{primary.category}</span>
              <span className="tag">{STATUS_LABELS[primary.status]}</span>
            </div>

            <h2 className="match-task-title">{primary.title}</h2>

            <div className="meta-row">
              <span className="tag">예상 {formatMinutes(primary.estimatedMinutes)}</span>
              <span
                className={`tag ${formatDueBadge(primary.dueDate).urgency === 'overdue'
                    ? 'tag-overdue'
                    : formatDueBadge(primary.dueDate).urgency === 'soon'
                      ? 'tag-soon'
                      : ''
                  }`}
              >
                {formatDueBadge(primary.dueDate).label}
              </span>
              <span className="tag">필요 집중도: {FOCUS_LABELS[primary.requiredFocus]}</span>
            </div>

            <p className="match-reason">{reason}</p>

            <div className="match-actions">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => onStartTiny(primary.id)}
              >
                <Play size={15} />
                작게 시작하기
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-lg"
                onClick={() => onNextRecommendation(primary.id)}
              >
                <RefreshCw size={15} />
                다른 일 추천받기
              </button>
            </div>

            <div className="barrier-section">
              <span className="selector-label">지금 바로 손대기 망설여진다면</span>
              <div className="barrier-grid">
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => onBarrierAction('too_hard', primary.id)}
                >
                  너무 어려워요.
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => setPickingShorterTime((prev) => !prev)}
                >
                  시간이 부족해요.
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => onBarrierAction('cant_focus', primary.id)}
                >
                  집중이 안 돼요.
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => onBarrierAction('not_now', primary.id)}
                >
                  지금 하고 싶지 않아요.
                </button>
              </div>

              {pickingShorterTime && (
                <div className="surface-box pad-12">
                  <p className="field-label mb-8">
                    지금 확보할 수 있는 시간을 다시 골라주세요
                  </p>
                  <div className="pill-row">
                    {TIME_PRESETS.filter((p) => p.minutes <= 30).map((preset) => (
                      <button
                        key={preset.minutes}
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setPickingShorterTime(false);
                          onBarrierAction('no_time', primary.id, preset.minutes);
                        }}
                      >
                        {preset.label} 이내로 다시 추천
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </article>

          {urgentMismatch && (
            <div className="alert-box warn row-between">
              <div className="urgent-text-col">
                <strong className="urgent-title">
                  마감이 임박한 일: {urgentMismatch.title}
                </strong>
                <span>{urgentMismatchReason}</span>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onStartTiny(urgentMismatch.id)}
              >
                첫 단계만 작게 시작하기
              </button>
            </div>
          )}

          {alternatives.length > 0 && (
            <div>
              <h3 className="section-heading">함께 고려해볼 수 있는 다른 할 일</h3>
              <div className="alt-list">
                {alternatives.map((alt) => (
                  <div key={alt.id} className="alt-row">
                    <div className="min-w-0">
                      <div className="text-strong-14">{alt.title}</div>
                      <div className="meta-row mt-4">
                        <span className="tag">{alt.category}</span>
                        <span className="tag">{formatMinutes(alt.estimatedMinutes)}</span>
                        <span className="tag">{formatDueBadge(alt.dueDate).label}</span>
                        <span className="tag">집중도 {FOCUS_LABELS[alt.requiredFocus]}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onStartTiny(alt.id)}
                    >
                      작게 시작하기
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
