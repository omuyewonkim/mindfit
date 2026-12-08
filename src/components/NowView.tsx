import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  ListTodo,
  Play,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { NewTaskDraft } from '../hooks/useMindFitStore';
import type {
  BarrierReason,
  EnergyLevel,
  Importance,
  Task,
  TaskCategory,
  TaskStatus,
  UserCheckIn,
} from '../types/mindfit';
import { formatDueBadge, getDueDaysDiff } from '../utils/date';
import {
  ENERGY_OPTIONS,
  FOCUS_LABELS,
  formatMinutes,
  IMPORTANCE_LABELS,
  NOW_SCOPES,
  STATUS_LABELS,
  TASK_CATEGORIES,
  TIME_PRESETS,
} from '../utils/labels';
import type { RecommendationOutput } from '../utils/recommendation';
import { TaskTitleInput } from './TaskTitleInput';

interface NowViewProps {
  tasks: Task[];
  checkIn: UserCheckIn;
  recommendation: RecommendationOutput;
  resumeCandidate: Task | null;
  onUpdateCheckIn: (patch: Partial<UserCheckIn>) => void;
  onAddTasks: (drafts: NewTaskDraft[]) => Task[];
  onUpdateTask: (taskId: string, patch: Partial<Task>) => void;
  onSetStatus: (taskId: string, status: TaskStatus) => void;
  onDeleteTask: (taskId: string) => void;
  onToggleStep: (taskId: string, stepId: string) => void;
  onStartTiny: (taskId: string) => void;
  onNextRecommendation: (currentTaskId: string) => void;
  onBarrierAction: (reason: BarrierReason, taskId: string, newMinutes?: number) => void;
  onResetExclusions: () => void;
  onLoadSamples: () => void;
  onOpenBrainDump: () => void;
  onOpenLibrary: () => void;
}

type HomeTaskFilter = 'all' | 'active' | 'done';

export function NowView({
  tasks,
  checkIn,
  recommendation,
  resumeCandidate,
  onUpdateCheckIn,
  onAddTasks,
  onUpdateTask,
  onSetStatus,
  onDeleteTask,
  onToggleStep,
  onStartTiny,
  onNextRecommendation,
  onBarrierAction,
  onResetExclusions,
  onLoadSamples,
  onOpenBrainDump,
  onOpenLibrary,
}: NowViewProps) {
  // Quick add state
  const [quickTitle, setQuickTitle] = useState('');
  const [showQuickOptions, setShowQuickOptions] = useState(false);
  const [quickCategory, setQuickCategory] = useState<TaskCategory>('미분류');
  const [quickDueDate, setQuickDueDate] = useState('');
  const [quickMinutes, setQuickMinutes] = useState<number>(30);

  // Task list filter & inline edit state
  const [taskFilter, setTaskFilter] = useState<HomeTaskFilter>('active');
  const [categoryFilter, setCategoryFilter] = useState<'전체' | TaskCategory>('전체');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  // Right column state
  const isPresetTime = TIME_PRESETS.some((p) => p.minutes === checkIn.availableMinutes);
  const [customMode, setCustomMode] = useState<boolean>(!isPresetTime);
  const [customInput, setCustomInput] = useState<string>(
    !isPresetTime ? String(checkIn.availableMinutes) : '45'
  );
  const [pickingShorterTime, setPickingShorterTime] = useState(false);
  const [showBarriers, setShowBarriers] = useState(false);

  const totalCount = tasks.length;
  const doneCount = useMemo(() => tasks.filter((t) => t.status === 'done').length, [tasks]);
  const inProgressCount = useMemo(
    () => tasks.filter((t) => t.status === 'in_progress').length,
    [tasks]
  );
  const incompleteCount = totalCount - doneCount;

  const visibleTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (taskFilter === 'active' && t.status === 'done') return false;
        if (taskFilter === 'done' && t.status !== 'done') return false;
        if (categoryFilter !== '전체' && t.category !== categoryFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'done' && b.status !== 'done') return 1;
        if (a.status !== 'done' && b.status === 'done') return -1;
        if (a.status === 'in_progress' && b.status !== 'in_progress') return -1;
        if (a.status !== 'in_progress' && b.status === 'in_progress') return 1;
        const diffA = getDueDaysDiff(a.dueDate);
        const diffB = getDueDaysDiff(b.dueDate);
        if (diffA !== null && diffB !== null && diffA !== diffB) return diffA - diffB;
        if (diffA !== null && diffB === null) return -1;
        if (diffA === null && diffB !== null) return 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [tasks, taskFilter, categoryFilter]);

  const selectedTask = tasks.find((t) => t.id === selectedTaskId) ?? null;

  const handleQuickAdd = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed) return;
    onAddTasks([
      {
        title: trimmed,
        category:
          quickCategory !== '미분류'
            ? quickCategory
            : categoryFilter !== '전체'
              ? categoryFilter
              : '미분류',
        dueDate: quickDueDate || null,
        estimatedMinutes: quickMinutes,
      },
    ]);
    setQuickTitle('');
    setQuickDueDate('');
    if (taskFilter === 'done') setTaskFilter('active');
  };

  const handleSelectPreset = (minutes: number) => {
    setCustomMode(false);
    onUpdateCheckIn({ availableMinutes: minutes });
  };

  const handleEnableCustom = () => {
    setCustomMode(true);
    const parsed = Number(customInput);
    if (Number.isFinite(parsed) && parsed > 0) {
      onUpdateCheckIn({ availableMinutes: Math.round(parsed) });
    }
  };

  const handleCustomChange = (value: string) => {
    setCustomInput(value);
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 600) {
      onUpdateCheckIn({ availableMinutes: Math.round(parsed) });
    }
  };

  const { status, primary, reason, alternatives, urgentMismatch, urgentMismatchReason } =
    recommendation;

  const primaryFirstStep = primary
    ? primary.steps.find((s) => !s.completed) ?? primary.steps[0] ?? null
    : null;
  const primaryDoneSteps = primary ? primary.steps.filter((s) => s.completed).length : 0;

  const resumeNextStep = resumeCandidate
    ? resumeCandidate.steps.find((s) => !s.completed)?.text ?? '마무리 단계'
    : '';

  return (
    <section className="home-dashboard" aria-labelledby="home-heading">
      <header className="home-header">
        <div className="home-header-title-wrap">
          <span className="feature-icon feature-icon-blue" aria-hidden="true">
            <Layers size={16} strokeWidth={2.1} />
          </span>
          <div>
            <h1 id="home-heading" className="page-title">
              홈
            </h1>
            <p className="page-subtitle">
              남은 할 일 {incompleteCount}건 · 진행 중 {inProgressCount}건 · 완료 {doneCount}건
            </p>
          </div>
        </div>
        <div className="meta-row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenBrainDump}>
            <Plus size={14} />
            여러 줄 입력
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenLibrary}>
            전체 관리
          </button>
        </div>
      </header>

      <div className="home-grid">
        {/* Left Column (~55%): Full Task List + Quick Add + Management */}
        <div className="home-col-left">
          <div className="dashboard-card">
            <div className="card-header-row">
              <div className="card-title-group">
                <span className="feature-icon feature-icon-emerald" aria-hidden="true">
                  <ListTodo size={15} strokeWidth={2.1} />
                </span>
                <h2 className="card-title">전체 할 일</h2>
                <span className="count-pill">{visibleTasks.length}</span>
              </div>

              <div className="home-filter-controls">
                <div className="segmented-control" role="tablist" aria-label="할 일 상태 필터">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={taskFilter === 'active'}
                    className={`segment-btn ${taskFilter === 'active' ? 'active' : ''}`}
                    onClick={() => setTaskFilter('active')}
                  >
                    할 일 ({incompleteCount})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={taskFilter === 'all'}
                    className={`segment-btn ${taskFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setTaskFilter('all')}
                  >
                    전체 ({totalCount})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={taskFilter === 'done'}
                    className={`segment-btn ${taskFilter === 'done' ? 'active' : ''}`}
                    onClick={() => setTaskFilter('done')}
                  >
                    완료 ({doneCount})
                  </button>
                </div>

                <select
                  className="select home-category-select"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as '전체' | TaskCategory)}
                  aria-label="카테고리 필터"
                >
                  <option value="전체">카테고리: 전체</option>
                  {TASK_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <form className="home-quick-add" onSubmit={handleQuickAdd}>
              <div className="home-quick-input-row">
                <input
                  type="text"
                  className="input"
                  placeholder="새 할 일을 입력하고 Enter를 누르세요"
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  aria-label="빠른 할 일 입력"
                />
                <button
                  type="button"
                  className={`icon-btn ${showQuickOptions ? 'active' : ''}`}
                  onClick={() => setShowQuickOptions((prev) => !prev)}
                  title="카테고리 · 마감일 · 시간 설정"
                  aria-label="카테고리, 마감일, 예상 시간 설정 열기"
                  aria-expanded={showQuickOptions}
                >
                  <SlidersHorizontal size={15} />
                </button>
                <button type="submit" className="btn btn-primary" disabled={!quickTitle.trim()}>
                  <Plus size={15} />
                  추가
                </button>
              </div>

              {showQuickOptions && (
                <div className="home-quick-options">
                  <select
                    className="mini-select"
                    value={quickCategory}
                    onChange={(e) => setQuickCategory(e.target.value as TaskCategory)}
                    aria-label="카테고리"
                  >
                    {TASK_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    className="mini-input"
                    value={quickDueDate}
                    onChange={(e) => setQuickDueDate(e.target.value)}
                    aria-label="마감일"
                  />
                  <select
                    className="mini-select"
                    value={quickMinutes}
                    onChange={(e) => setQuickMinutes(Number(e.target.value))}
                    aria-label="예상 소요시간"
                  >
                    {[5, 15, 30, 45, 60, 90, 120].map((m) => (
                      <option key={m} value={m}>
                        {formatMinutes(m)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </form>

            {visibleTasks.length === 0 ? (
              <div className="home-empty-box">
                <p className="home-empty-title">
                  {totalCount === 0
                    ? '등록된 할 일이 없습니다.'
                    : taskFilter === 'active'
                      ? '남은 할 일을 모두 마쳤습니다.'
                      : '선택한 조건에 맞는 할 일이 없습니다.'}
                </p>
                <p className="text-sm-muted">
                  {totalCount === 0
                    ? '위 입력창에 제목만 적어 바로 추가하거나, 여러 줄을 한꺼번에 입력할 수 있습니다.'
                    : '필터를 변경하거나 새로운 할 일을 추가해 보세요.'}
                </p>
                {totalCount === 0 && (
                  <div className="meta-row mt-4">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenBrainDump}>
                      여러 줄 비우기
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={onLoadSamples}>
                      예시 과제로 둘러보기
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="home-task-list" role="list">
                {visibleTasks.map((task) => {
                  const dueBadge = formatDueBadge(task.dueDate);
                  const isSelected = selectedTask?.id === task.id;
                  const isPrimaryRecommended = primary?.id === task.id;
                  const completedSteps = task.steps.filter((s) => s.completed).length;

                  return (
                    <div
                      key={task.id}
                      role="listitem"
                      className={`home-task-item ${isSelected ? 'selected' : ''}`}
                    >
                      <div className="home-task-row">
                        <button
                          type="button"
                          className={`check-circle ${
                            task.status === 'done'
                              ? 'checked'
                              : task.status === 'in_progress'
                                ? 'in-progress'
                                : ''
                          }`}
                          onClick={() =>
                            onSetStatus(task.id, task.status === 'done' ? 'todo' : 'done')
                          }
                          title={task.status === 'done' ? '완료 해제' : '완료로 표시'}
                          aria-label={`${task.title} 완료 전환`}
                        >
                          {task.status === 'done' && <Check size={12} strokeWidth={2.5} />}
                        </button>

                        <button
                          type="button"
                          className="home-task-main"
                          onClick={() =>
                            setSelectedTaskId((prev) => (prev === task.id ? null : task.id))
                          }
                          aria-expanded={isSelected}
                        >
                          <div className="home-task-title-line">
                            <span
                              className={`home-task-title ${task.status === 'done' ? 'done' : ''}`}
                            >
                              {task.title}
                            </span>
                            {isPrimaryRecommended && task.status !== 'done' && (
                              <span className="tag tag-accent">추천</span>
                            )}
                            {task.status === 'in_progress' && (
                              <span className="tag tag-accent">{STATUS_LABELS[task.status]}</span>
                            )}
                          </div>

                          <div className="home-task-meta">
                            <span className="tag">{task.category}</span>
                            {task.dueDate && (
                              <span
                                className={`tag ${
                                  dueBadge.urgency === 'overdue'
                                    ? 'tag-overdue'
                                    : dueBadge.urgency === 'soon'
                                      ? 'tag-soon'
                                      : ''
                                }`}
                              >
                                {dueBadge.label}
                              </span>
                            )}
                            <span className="tag">{formatMinutes(task.estimatedMinutes)}</span>
                            {task.steps.length > 0 && (
                              <span className="home-step-count">
                                단계 {completedSteps}/{task.steps.length}
                              </span>
                            )}
                          </div>
                        </button>

                        <div className="home-task-actions">
                          {task.status !== 'done' && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => onStartTiny(task.id)}
                              title="작게 시작하기"
                            >
                              <Play size={12} />
                              시작
                            </button>
                          )}
                        </div>
                      </div>

                      {isSelected && (
                        <div className="home-task-inline-editor">
                          <div className="field-block">
                            <label className="field-label" htmlFor={`home-title-${task.id}`}>
                              제목
                            </label>
                            <TaskTitleInput
                              key={task.id}
                              id={`home-title-${task.id}`}
                              value={task.title}
                              onCommit={(title) => onUpdateTask(task.id, { title })}
                            />
                          </div>

                          <div className="detail-grid">
                            <div className="field-block">
                              <label className="field-label" htmlFor={`home-cat-${task.id}`}>
                                카테고리
                              </label>
                              <select
                                id={`home-cat-${task.id}`}
                                className="select"
                                value={task.category}
                                onChange={(e) =>
                                  onUpdateTask(task.id, {
                                    category: e.target.value as TaskCategory,
                                  })
                                }
                              >
                                {TASK_CATEGORIES.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="field-block">
                              <label className="field-label" htmlFor={`home-due-${task.id}`}>
                                마감일
                              </label>
                              <input
                                id={`home-due-${task.id}`}
                                type="date"
                                className="input"
                                value={task.dueDate ?? ''}
                                onChange={(e) =>
                                  onUpdateTask(task.id, { dueDate: e.target.value || null })
                                }
                              />
                            </div>

                            <div className="field-block">
                              <label className="field-label" htmlFor={`home-min-${task.id}`}>
                                예상 소요시간(분)
                              </label>
                              <input
                                id={`home-min-${task.id}`}
                                type="number"
                                min={1}
                                max={600}
                                className="input"
                                value={task.estimatedMinutes}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  if (Number.isFinite(val) && val > 0) {
                                    onUpdateTask(task.id, { estimatedMinutes: Math.round(val) });
                                  }
                                }}
                              />
                            </div>

                            <div className="field-block">
                              <label className="field-label" htmlFor={`home-focus-${task.id}`}>
                                필요 에너지
                              </label>
                              <select
                                id={`home-focus-${task.id}`}
                                className="select"
                                value={task.requiredFocus}
                                onChange={(e) =>
                                  onUpdateTask(task.id, {
                                    requiredFocus: e.target.value as EnergyLevel,
                                  })
                                }
                              >
                                {ENERGY_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {FOCUS_LABELS[opt.value]}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="field-block">
                              <label className="field-label" htmlFor={`home-imp-${task.id}`}>
                                중요도
                              </label>
                              <select
                                id={`home-imp-${task.id}`}
                                className="select"
                                value={task.importance}
                                onChange={(e) =>
                                  onUpdateTask(task.id, {
                                    importance: e.target.value as Importance,
                                  })
                                }
                              >
                                {(['low', 'medium', 'high'] as Importance[]).map((imp) => (
                                  <option key={imp} value={imp}>
                                    {IMPORTANCE_LABELS[imp]}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="field-block">
                              <label className="field-label" htmlFor={`home-status-${task.id}`}>
                                상태
                              </label>
                              <select
                                id={`home-status-${task.id}`}
                                className="select"
                                value={task.status}
                                onChange={(e) =>
                                  onSetStatus(task.id, e.target.value as TaskStatus)
                                }
                              >
                                <option value="todo">시작 전</option>
                                <option value="in_progress">진행 중</option>
                                <option value="done">완료</option>
                              </select>
                            </div>
                          </div>

                          <div className="field-block">
                            <label className="field-label" htmlFor={`home-memo-${task.id}`}>
                              메모
                            </label>
                            <input
                              id={`home-memo-${task.id}`}
                              type="text"
                              className="input"
                              placeholder="참고 내용이나 이어서 할 위치"
                              value={task.memo}
                              onChange={(e) => onUpdateTask(task.id, { memo: e.target.value })}
                            />
                          </div>

                          {task.steps.length > 0 && (
                            <div className="field-block">
                              <span className="field-label">
                                세부 단계 ({completedSteps}/{task.steps.length})
                              </span>
                              <div className="home-inline-steps">
                                {task.steps.map((step) => (
                                  <label key={step.id} className="checkbox-label">
                                    <input
                                      type="checkbox"
                                      checked={step.completed}
                                      onChange={() => onToggleStep(task.id, step.id)}
                                    />
                                    <span className={step.completed ? 'text-muted-line' : ''}>
                                      {step.text}
                                    </span>
                                  </label>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="row-between">
                            <button
                              type="button"
                              className="btn btn-danger-ghost btn-sm"
                              onClick={() => {
                                onDeleteTask(task.id);
                                setSelectedTaskId(null);
                              }}
                            >
                              <Trash2 size={14} />
                              할 일 삭제
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setSelectedTaskId(null)}
                            >
                              <X size={14} />
                              닫기
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column (~45%): Condition Check-in + Recommendation + Tiny Start */}
        <div className="home-col-right">
          {/* Card 1: Current Energy & Available Time */}
          <div className="dashboard-card">
            <div className="card-header-row">
              <div className="card-title-group">
                <span className="feature-icon feature-icon-amber" aria-hidden="true">
                  <Clock size={15} strokeWidth={2.1} />
                </span>
                <h2 className="card-title">현재 상태 설정</h2>
              </div>
            </div>

            <div className="checkin-stack">
              <fieldset className="selector-group">
                <legend className="selector-label">현재 에너지</legend>
                <div className="energy-grid">
                  {ENERGY_OPTIONS.map((opt) => {
                    const selected = checkIn.energy === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={selected}
                        className={`energy-option-btn ${selected ? 'selected' : ''}`}
                        onClick={() => onUpdateCheckIn({ energy: opt.value })}
                      >
                        <span className="energy-emoji" aria-hidden="true">
                          {opt.emoji}
                        </span>
                        <span className="energy-text">{opt.userLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset className="selector-group">
                <legend className="selector-label">가용 시간</legend>
                <div className="pill-row">
                  {TIME_PRESETS.map((preset) => {
                    const selected = !customMode && checkIn.availableMinutes === preset.minutes;
                    return (
                      <button
                        key={preset.minutes}
                        type="button"
                        aria-pressed={selected}
                        className={`choice-pill ${selected ? 'selected' : ''}`}
                        onClick={() => handleSelectPreset(preset.minutes)}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={customMode}
                    className={`choice-pill ${customMode ? 'selected' : ''}`}
                    onClick={handleEnableCustom}
                  >
                    직접 입력
                  </button>
                  {customMode && (
                    <label className="custom-time-inline">
                      <input
                        type="number"
                        min={1}
                        max={600}
                        className="custom-time-input"
                        value={customInput}
                        onChange={(e) => handleCustomChange(e.target.value)}
                        aria-label="가용 시간 분 단위 입력"
                      />
                      <span className="selector-label">분</span>
                    </label>
                  )}
                </div>
              </fieldset>

              <fieldset className="selector-group">
                <legend className="selector-label">추천 범위</legend>
                <div className="pill-row">
                  {NOW_SCOPES.map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      aria-pressed={checkIn.scope === scope}
                      className={`choice-pill choice-pill-sm ${checkIn.scope === scope ? 'selected' : ''}`}
                      onClick={() => onUpdateCheckIn({ scope })}
                    >
                      {scope}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>
          </div>

          {/* Resume Strip when there is an active in-progress task */}
          {resumeCandidate && resumeCandidate.id !== primary?.id && (
            <div className="resume-card">
              <div className="min-w-0">
                <span className="resume-eyebrow">진행 중인 과제 이어하기</span>
                <div className="resume-title">{resumeCandidate.title}</div>
                <div className="resume-step">다음 단계: {resumeNextStep}</div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onStartTiny(resumeCandidate.id)}
              >
                <Play size={12} />
                이어하기
              </button>
            </div>
          )}

          {/* Card 2: Personalized Recommendation + Tiny Start */}
          <div className="dashboard-card">
            <div className="card-header-row">
              <div className="card-title-group">
                <span className="feature-icon feature-icon-blue" aria-hidden="true">
                  <Sparkles size={15} strokeWidth={2.1} />
                </span>
                <h2 className="card-title">맞춤형 실행 추천</h2>
              </div>
              {primary && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onNextRecommendation(primary.id)}
                >
                  <RefreshCw size={13} />
                  다른 추천
                </button>
              )}
            </div>

            {status === 'no_tasks' && (
              <div className="home-empty-box">
                <p className="home-empty-title">
                  {checkIn.scope === '전체'
                    ? '추천할 할 일이 없습니다.'
                    : `'${checkIn.scope}' 범위에 등록된 할 일이 없습니다.`}
                </p>
                <p className="text-sm-muted">
                  왼쪽에서 할 일을 추가하거나 범위를 ‘전체’로 바꿔보세요.
                </p>
              </div>
            )}

            {status === 'all_done' && (
              <div className="home-empty-box">
                <p className="home-empty-title">이 범위의 할 일을 모두 완료했습니다.</p>
                <p className="text-sm-muted">새 할 일을 추가하거나 다른 범위를 선택하세요.</p>
              </div>
            )}

            {status === 'all_excluded' && (
              <div className="home-empty-box">
                <p className="home-empty-title">건너뛴 과제 외에 남은 할 일이 없습니다.</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={onResetExclusions}
                >
                  건너뛴 과제 다시 포함
                </button>
              </div>
            )}

            {primary && (
              <div className="recommend-body">
                <div className="recommend-task-head">
                  <div className="meta-row">
                    <span className="tag tag-accent">{primary.category}</span>
                    <span
                      className={`tag ${
                        formatDueBadge(primary.dueDate).urgency === 'overdue'
                          ? 'tag-overdue'
                          : formatDueBadge(primary.dueDate).urgency === 'soon'
                            ? 'tag-soon'
                            : ''
                      }`}
                    >
                      {formatDueBadge(primary.dueDate).label}
                    </span>
                    <span className="tag">예상 {formatMinutes(primary.estimatedMinutes)}</span>
                    <span className="tag">필요 집중도 {FOCUS_LABELS[primary.requiredFocus]}</span>
                  </div>
                  <h3 className="recommend-task-title">{primary.title}</h3>
                </div>

                <div className="recommend-reason-box">
                  <span className="recommend-reason-label">추천 이유</span>
                  <p className="recommend-reason-text">{reason}</p>
                </div>

                {primaryFirstStep && (
                  <div className="tiny-preview-box">
                    <div className="tiny-preview-header">
                      <span className="tiny-preview-label">Tiny Start · 첫 행동</span>
                      <span className="tiny-preview-count">
                        {primaryDoneSteps}/{primary.steps.length} 완료
                      </span>
                    </div>
                    <p className="tiny-preview-step">{primaryFirstStep.text}</p>
                  </div>
                )}

                <div className="recommend-cta-row">
                  <button
                    type="button"
                    className="btn btn-primary btn-lg flex-1"
                    onClick={() => onStartTiny(primary.id)}
                  >
                    <Play size={15} />
                    실행 시작하기
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-lg"
                    onClick={() => setShowBarriers((prev) => !prev)}
                    aria-expanded={showBarriers}
                  >
                    조정
                    {showBarriers ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>

                {showBarriers && (
                  <div className="barrier-panel">
                    <span className="selector-label">지금 시작하기 부담스럽다면</span>
                    <div className="barrier-grid">
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() => onBarrierAction('too_hard', primary.id)}
                      >
                        너무 어려워요
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() => setPickingShorterTime((prev) => !prev)}
                      >
                        시간이 부족해요
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() => onBarrierAction('cant_focus', primary.id)}
                      >
                        집중이 안 돼요
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() => onBarrierAction('not_now', primary.id)}
                      >
                        지금은 넘기기
                      </button>
                    </div>

                    {pickingShorterTime && (
                      <div className="surface-box pad-12">
                        <p className="field-label mb-8">확보 가능한 시간 선택</p>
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
                              {preset.label} 이내
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {urgentMismatch && (
                  <div className="alert-box warn row-between">
                    <div className="urgent-text-col">
                      <strong className="urgent-title">마감 임박: {urgentMismatch.title}</strong>
                      <span>{urgentMismatchReason}</span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onStartTiny(urgentMismatch.id)}
                    >
                      첫 단계 시작
                    </button>
                  </div>
                )}

                {alternatives.length > 0 && (
                  <div className="alt-compact-section">
                    <span className="selector-label">함께 고려할 과제</span>
                    <div className="alt-list">
                      {alternatives.map((alt) => (
                        <div key={alt.id} className="alt-row">
                          <div className="min-w-0">
                            <div className="text-strong-14 alt-title-truncate">{alt.title}</div>
                            <div className="meta-row mt-4">
                              <span className="tag">{alt.category}</span>
                              <span className="tag">{formatMinutes(alt.estimatedMinutes)}</span>
                              <span className="tag">{formatDueBadge(alt.dueDate).label}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onStartTiny(alt.id)}
                          >
                            시작
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
