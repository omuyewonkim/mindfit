import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Minimize2,
  PauseCircle,
  Pencil,
  Plus,
} from 'lucide-react';
import type { ActiveFocusSession, SessionOutcome, Task } from '../types/mindfit';
import { FocusSessionPanel } from './FocusSessionPanel';
import { formatDueBadge } from '../utils/date';
import { FOCUS_LABELS, formatMinutes, STATUS_LABELS } from '../utils/labels';

interface TinyStartViewProps {
  task: Task | null;
  autoShrinkFeedback?: string | null;
  onCompleteStep: (taskId: string, stepId: string) => void;
  onShrinkStep: (taskId: string, stepId: string) => { changed: boolean; isMinimum: boolean };
  onEditStepText: (taskId: string, stepId: string, newText: string) => void;
  onAddCustomStep: (taskId: string, text: string) => void;
  onUpdateEstimatedMinutes: (taskId: string, minutes: number) => void;
  onCompleteWholeTask: (taskId: string) => void;
  onPauseAndGoNow: () => void;
  onPickAnother: () => void;
  onBackToMatch: () => void;
  activeSession: ActiveFocusSession | null;
  defaultTargetMinutes: number | null;
  onStartSession: (targetMinutes: number | null) => void;
  onPauseSession: () => void;
  onResumeSession: () => void;
  onEndSession: (outcome: SessionOutcome, options?: { adjustedMinutes?: number }) => void;
  onDiscardSession: () => void;
  onGoToActiveSession: () => void;
}

export function TinyStartView({
  task,
  autoShrinkFeedback,
  onCompleteStep,
  onShrinkStep,
  onEditStepText,
  onAddCustomStep,
  onUpdateEstimatedMinutes,
  onCompleteWholeTask,
  onPauseAndGoNow,
  onPickAnother,
  onBackToMatch,
  activeSession,
  defaultTargetMinutes,
  onStartSession,
  onPauseSession,
  onResumeSession,
  onEndSession,
  onDiscardSession,
  onGoToActiveSession,
}: TinyStartViewProps) {
  const [showAllSteps, setShowAllSteps] = useState(true);
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [newStepText, setNewStepText] = useState('');
  const [feedback, setFeedback] = useState<string | null>(autoShrinkFeedback ?? null);
  const [pausedPanelOpen, setPausedPanelOpen] = useState(false);

  if (!task && activeSession) {
    return (
      <section className="dump-section" aria-labelledby="tiny-heading">
        <div className="page-header">
          <div>
            <p className="page-eyebrow">집중 모드</p>
            <h1 id="tiny-heading" className="page-title">
              {activeSession.taskTitle}
            </h1>
            <p className="page-subtitle">이 과제는 삭제되었지만 진행 중이던 집중은 기록할 수 있어요.</p>
          </div>
        </div>
        <FocusSessionPanel
        taskId={activeSession.taskId}
        taskTitle={activeSession.taskTitle}
        activeSession={activeSession}
        defaultTargetMinutes={defaultTargetMinutes}
        onStart={onStartSession}
        onPause={onPauseSession}
        onResume={onResumeSession}
        onEnd={onEndSession}
        onDiscard={onDiscardSession}
        onGoToActiveSession={onGoToActiveSession}
      />
      </section>
    );
  }

  if (!task) {
    return (
      <section className="empty-state">
        <p>선택된 과제가 없어요. 지금 상태에 맞는 과제를 다시 골라볼까요?</p>
        <button type="button" className="btn btn-primary" onClick={onPauseAndGoNow}>
          첫 화면으로 돌아가기
        </button>
      </section>
    );
  }

  const currentStepIndex = task.steps.findIndex((s) => !s.completed);
  const currentStep = currentStepIndex !== -1 ? task.steps[currentStepIndex] : null;
  const completedCount = task.steps.filter((s) => s.completed).length;
  const allStepsCompleted = task.steps.length > 0 && currentStep === null;

  const handleCompleteCurrent = () => {
    if (!currentStep) return;
    const wasUnstarted = task.startedAt === null;
    onCompleteStep(task.id, currentStep.id);
    setFeedback(
      wasUnstarted
        ? '첫 발을 뗐어요. 과제가 진행 중으로 전환되었고 최초 착수가 기록되었습니다.'
        : '작은 행동 하나를 마쳤어요. 다음 단계로 이어가거나 여기서 잠시 멈춰도 좋아요.'
    );
  };

  const handleShrinkCurrent = () => {
    if (!currentStep) return;
    const outcome = onShrinkStep(task.id, currentStep.id);
    if (outcome.isMinimum) {
      setFeedback('이미 가장 작은 시작 단위예요. 부담 없이 이 한 가지만 가볍게 해볼까요?');
    } else if (outcome.changed) {
      setFeedback('지금 당장 손대기 쉽도록 행동 단위를 한 단계 더 작게 줄였어요.');
    }
  };

  const startEditingStep = (stepId: string, text: string) => {
    setEditingStepId(stepId);
    setEditDraft(text);
  };

  const saveEditingStep = (stepId: string) => {
    if (editDraft.trim()) {
      onEditStepText(task.id, stepId, editDraft);
    }
    setEditingStepId(null);
  };

  const handleAddStep = (e: FormEvent) => {
    e.preventDefault();
    if (!newStepText.trim()) return;
    onAddCustomStep(task.id, newStepText);
    setNewStepText('');
  };

  return (
    <section className="dump-section" aria-labelledby="tiny-heading">
      <div className="page-header">
        <div>
          <p className="page-eyebrow">집중 모드 · {task.category}</p>
          <h1 id="tiny-heading" className="page-title">
            {task.title}
          </h1>
          <div className="meta-row mt-8">
            <span className={`tag ${task.status === 'in_progress' ? 'tag-accent' : ''}`}>
              {STATUS_LABELS[task.status]}
            </span>
            <span className="tag">{formatDueBadge(task.dueDate).label}</span>
            <span className="tag">필요 집중도: {FOCUS_LABELS[task.requiredFocus]}</span>
            <label className="tag tag-gap-4">
              <span>예상</span>
              <select
                value={task.estimatedMinutes}
                onChange={(e) => onUpdateEstimatedMinutes(task.id, Number(e.target.value))}
                className="tag-select-inline"
                aria-label="예상 소요 시간 수정"
              >
                {[5, 10, 15, 20, 30, 45, 60, 90, 120].map((m) => (
                  <option key={m} value={m}>
                    {formatMinutes(m)}
                  </option>
                ))}
                {![5, 10, 15, 20, 30, 45, 60, 90, 120].includes(task.estimatedMinutes) && (
                  <option value={task.estimatedMinutes}>
                    {formatMinutes(task.estimatedMinutes)}
                  </option>
                )}
              </select>
            </label>
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBackToMatch}>
          <ArrowLeft size={14} />
          홈으로
        </button>
      </div>

      <FocusSessionPanel
        taskId={task.id}
        taskTitle={task.title}
        activeSession={activeSession}
        defaultTargetMinutes={defaultTargetMinutes}
        onStart={onStartSession}
        onPause={onPauseSession}
        onResume={onResumeSession}
        onEnd={onEndSession}
        onDiscard={onDiscardSession}
        onGoToActiveSession={onGoToActiveSession}
      />

      {task.memo && (
        <div className="surface-box compact-box text-sm-muted">
          메모: {task.memo}
        </div>
      )}

      {feedback && (
        <div className="alert-box accent">
          <span>{feedback}</span>
        </div>
      )}

      {task.status === 'done' ? (
        <div className="tiny-step-focus">
          <div className="tiny-step-eyebrow">
            <span>완료된 과제</span>
          </div>
          <p className="tiny-step-text">이 과제는 이미 전체 완료로 기록되었어요.</p>
          <div className="tiny-step-actions">
            <button type="button" className="btn btn-primary" onClick={onPauseAndGoNow}>
              첫 화면으로 이동
            </button>
            <button type="button" className="btn btn-secondary" onClick={onPickAnother}>
              다른 과제 추천받기
            </button>
          </div>
        </div>
      ) : allStepsCompleted ? (
        <div className="tiny-step-focus">
          <div className="tiny-step-eyebrow">
            <span>Tiny Start 완료 ({completedCount}/{task.steps.length})</span>
          </div>
          <p className="tiny-step-text">
            준비된 작은 행동들을 모두 마쳤어요. 실제 과제까지 마무리했다면 완료를 눌러주세요.
          </p>
          <div className="tiny-step-actions">
            <button
              type="button"
              className="btn btn-accent btn-lg"
              onClick={() => onCompleteWholeTask(task.id)}
            >
              <Check size={16} />
              전체 과제 완료하기
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-lg"
              onClick={() => setPausedPanelOpen((prev) => !prev)}
            >
              <PauseCircle size={16} />
              나중에 이어하기
            </button>
          </div>
        </div>
      ) : (
        currentStep && (
          <div className="tiny-step-focus">
            <div className="tiny-step-eyebrow">
              <span>
                지금 할 작은 행동 ({completedCount + 1} / {task.steps.length})
              </span>
              {currentStep.shrinkLevel > 0 && (
                <span>더 작게 나눈 단계 ({currentStep.shrinkLevel}단계 축소)</span>
              )}
            </div>

            {editingStepId === currentStep.id ? (
              <div className="dump-quick-form">
                <input
                  type="text"
                  className="input"
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') saveEditingStep(currentStep.id);
                    if (e.key === 'Escape') setEditingStepId(null);
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => saveEditingStep(currentStep.id)}
                >
                  저장
                </button>
              </div>
            ) : (
              <div className="row-between-start">
                <p className="tiny-step-text">{currentStep.text}</p>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => startEditingStep(currentStep.id, currentStep.text)}
                  title="행동 문구 직접 수정하기"
                  aria-label="행동 문구 직접 수정하기"
                >
                  <Pencil size={15} />
                </button>
              </div>
            )}

            <div className="tiny-step-actions">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={handleCompleteCurrent}
              >
                <Check size={16} />
                했어요!
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-lg"
                onClick={handleShrinkCurrent}
              >
                <Minimize2 size={15} />
                더 작게 나누기
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-lg"
                onClick={() => setPausedPanelOpen((prev) => !prev)}
              >
                <PauseCircle size={15} />
                나중에 이어하기
              </button>
            </div>
          </div>
        )
      )}

      {pausedPanelOpen && task.status !== 'done' && (
        <div className="surface-box dump-section gap-12">
          <div>
            <strong className="text-bold-14">지금까지의 진행 기록은 그대로 유지돼요</strong>
            <p className="text-sm-muted mt-4">
              중단해도 괜찮아요. 언제든 마지막으로 진행하던 단계부터 다시 이어서 시작할 수 있습니다.
            </p>
          </div>
          <div className="meta-row">
            <button type="button" className="btn btn-primary btn-sm" onClick={onPauseAndGoNow}>
              컨디션·가용 시간 다시 선택하기
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onPickAnother}>
              다른 과제 추천받기
            </button>
          </div>
        </div>
      )}

      <div>
        <div className="row-between mb-10">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowAllSteps((prev) => !prev)}
          >
            {showAllSteps ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            전체 단계 목록 ({completedCount}/{task.steps.length})
          </button>

          {task.status !== 'done' && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onCompleteWholeTask(task.id)}
            >
              <Check size={14} />
              전체 과제 완료하기
            </button>
          )}
        </div>

        {showAllSteps && (
          <div className="dump-section gap-10">
            <div className="step-list-panel">
              {task.steps.map((step, index) => {
                const isCurrent = currentStep?.id === step.id;
                return (
                  <div
                    key={step.id}
                    className={`step-item-row ${step.completed ? 'completed' : isCurrent ? 'current' : ''
                      }`}
                  >
                    {editingStepId === step.id ? (
                      <div className="dump-quick-form flex-1">
                        <input
                          type="text"
                          className="input"
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveEditingStep(step.id);
                            if (e.key === 'Escape') setEditingStepId(null);
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => saveEditingStep(step.id)}
                        >
                          저장
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          className={`check-circle ${step.completed ? 'checked' : ''}`}
                          onClick={() => !step.completed && onCompleteStep(task.id, step.id)}
                          disabled={step.completed}
                          aria-label={step.completed ? '완료된 단계' : `단계 완료: ${step.text}`}
                        >
                          {step.completed && <Check size={12} strokeWidth={2.5} />}
                        </button>
                        <span
                          className={`flex-1 ${step.completed ? 'text-muted-line' : ''}`}
                        >
                          {index + 1}. {step.text}
                        </span>
                        <div className="meta-row">
                          {step.completed && <span className="tag tag-accent">완료</span>}
                          {!step.completed && (
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => startEditingStep(step.id, step.text)}
                              aria-label="단계 수정"
                            >
                              <Pencil size={13} />
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {task.status !== 'done' && (
              <form className="dump-quick-form" onSubmit={handleAddStep}>
                <input
                  type="text"
                  className="input"
                  placeholder="다음에 할 작은 단계 직접 추가하기"
                  value={newStepText}
                  onChange={(e) => setNewStepText(e.target.value)}
                />
                <button type="submit" className="btn btn-secondary" disabled={!newStepText.trim()}>
                  <Plus size={14} />
                  추가
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
