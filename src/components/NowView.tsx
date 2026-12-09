import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Play,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { NewTaskDraft } from '../hooks/useMindFitStore';
import type {
  BarrierReason,
  EnergyLevel,
  Importance,
  SessionStartMethod,
  Task,
  TaskCategory,
  TaskStatus,
  UserCheckIn,
} from '../types/mindfit';
import { formatDueBadge, getDueDaysDiff } from '../utils/date';
import type { PersonalPattern } from '../utils/personalPattern';
import { AiCoachSection } from './AiCoachSection';
import { TaskLinks } from './TaskLinks';
import { StepAddForm } from './StepAddForm';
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
import {
  buildDayPlan,
  isEstimateUnconfirmed,
  pickTopPriorities,
  rankTasks,
  type RecommendationOutput,
} from '../utils/recommendation';
import { TaskTitleInput } from './TaskTitleInput';

interface NowViewProps {
  tasks: Task[];
  checkIn: UserCheckIn;
  recommendation: RecommendationOutput;
  excludedIds: string[];
  personalPattern: PersonalPattern | null;
  aiAvailable: boolean;
  onOpenSettings: () => void;
  onOpenAiOrganize: () => void;
  resumeCandidate: Task | null;
  onUpdateCheckIn: (patch: Partial<UserCheckIn>) => void;
  onAddTasks: (drafts: NewTaskDraft[]) => Task[];
  onUpdateTask: (taskId: string, patch: Partial<Task>) => void;
  onSetStatus: (taskId: string, status: TaskStatus) => void;
  onDeleteTask: (taskId: string) => void;
  onToggleStep: (taskId: string, stepId: string) => void;
  onAddStep: (taskId: string, text: string) => void;
  onStartTiny: (taskId: string, method?: SessionStartMethod) => void;
  onRecommendationShown: (
    mode: RecommendMode,
    items: { taskId: string; rank: number }[]
  ) => void;
  onNextRecommendation: (currentTaskId: string) => void;
  onBarrierAction: (reason: BarrierReason, taskId: string, newMinutes?: number) => void;
  onResetExclusions: () => void;
  onLoadSamples: () => void;
  onOpenBrainDump: () => void;
  onOpenLibrary: () => void;
  focusingTaskId?: string | null;
}

type HomeTaskFilter = 'all' | 'active' | 'done';
export type RecommendMode = 'now' | 'top3' | 'plan';

const RECOMMEND_MODES: { id: RecommendMode; label: string }[] = [
  { id: 'now', label: '지금 할 일' },
  { id: 'top3', label: '우선순위 3개' },
  { id: 'plan', label: '하루 계획' },
];

export function NowView({
  tasks,
  checkIn,
  recommendation,
  excludedIds,
  personalPattern,
  aiAvailable,
  onOpenSettings,
  onOpenAiOrganize,
  resumeCandidate,
  onUpdateCheckIn,
  onAddTasks,
  onUpdateTask,
  onSetStatus,
  onDeleteTask,
  onToggleStep,
  onAddStep,
  onStartTiny,
  onRecommendationShown,
  onNextRecommendation,
  onBarrierAction,
  onResetExclusions,
  onLoadSamples,
  onOpenBrainDump,
  onOpenLibrary,
  focusingTaskId = null,
}: NowViewProps) {
  // Quick add state
  const [quickTitle, setQuickTitle] = useState('');
  const [showQuickOptions, setShowQuickOptions] = useState(false);
  const [quickCategory, setQuickCategory] = useState<TaskCategory>('미분류');
  const [quickDueDate, setQuickDueDate] = useState('');
  const [quickMinutes, setQuickMinutes] = useState<number>(0); // 0 = 미정
  const [quickImportance, setQuickImportance] = useState<Importance>('medium');
  const [quickFocus, setQuickFocus] = useState<EnergyLevel>('medium');
  const [mode, setMode] = useState<RecommendMode>('now');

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
        ...(quickMinutes > 0 ? { estimatedMinutes: quickMinutes, estimateConfirmed: true } : { estimateConfirmed: false }),
        importance: quickImportance,
        requiredFocus: quickFocus,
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

  const ranked = useMemo(
    () => rankTasks(tasks, checkIn, excludedIds, personalPattern),
    [tasks, checkIn, excludedIds, personalPattern]
  );
  const topPicks = useMemo(() => pickTopPriorities(ranked), [ranked]);
  const dayPlan = useMemo(() => buildDayPlan(ranked, checkIn), [ranked, checkIn]);
  const shownItems = useMemo(() => {
    if (mode === 'now') return primary ? [{ taskId: primary.id, rank: 1 }] : [];
    if (mode === 'top3') return topPicks.map((e, i) => ({ taskId: e.task.id, rank: i + 1 }));
    return dayPlan.items.map((e, i) => ({ taskId: e.task.id, rank: i + 1 }));
  }, [mode, primary, topPicks, dayPlan]);
  const shownKey = `${mode}:${shownItems.map((i) => i.taskId).join(',')}`;
  useEffect(() => {
    if (shownItems.length > 0) onRecommendationShown(mode, shownItems);
    // 노출된 과제 구성이 바뀔 때만 기록한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey]);

  const [todayLabel] = useState(() =>
    new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    }).format(new Date())
  );

  const canSwitchRecommendation = ranked.length > 1;

  const resumeNextStep = resumeCandidate
    ? resumeCandidate.steps.find((s) => !s.completed)?.text ?? '마무리 단계'
    : '';

  return (
    <section className="home-dashboard" aria-labelledby="home-heading">
      <header className="home-header">
        <div className="home-header-title-wrap">
          <div>
            <p className="home-date">{todayLabel}</p>
            <h1 id="home-heading" className="page-title">
              오늘의 계획
            </h1>
            <div className="home-summary" aria-label="오늘의 진행 요약">
              <span>남은 할 일 <strong>{incompleteCount}</strong></span>
              <span>진행 중 <strong>{inProgressCount}</strong></span>
              <span>완료 <strong>{doneCount}</strong></span>
              {focusingTaskId && (
                <span className="home-summary-focus">지금 집중 중 <strong>1</strong></span>
              )}
            </div>
            {totalCount > 0 && (
              <div className="home-progress-row">
                <div
                  className="home-progress"
                  role="progressbar"
                  aria-label="전체 할 일 중 완료 비율"
                  aria-valuemin={0}
                  aria-valuemax={totalCount}
                  aria-valuenow={doneCount}
                >
                  <div className="home-progress-fill" style={{ width: `${(doneCount / totalCount) * 100}%` }} />
                </div>
                <span className="home-progress-text">
                  {doneCount}/{totalCount} 완료
                </span>
              </div>
            )}
          </div>
        </div>
        <div className="home-header-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenBrainDump}>
            여러 줄 추가
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenAiOrganize}>
            AI 정리
          </button>
        </div>
      </header>

      <div className="home-grid">
        {/* Left Column (~55%): Full Task List + Quick Add + Management */}
        <div className="home-col-left">
          <div className="dashboard-card">
            <div className="card-header-row">
              <div className="card-title-group">
                <h2 className="card-title">할 일</h2>
                <span className="count-text">{visibleTasks.length}</span>
              </div>
              <button type="button" className="link-quiet" onClick={onOpenLibrary}>
                전체 관리
              </button>

            </div>

            <div className="home-filter-row">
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
                    <option value={0}>예상시간 미정</option>
                    {[5, 15, 30, 45, 60, 90, 120].map((m) => (
                      <option key={m} value={m}>
                        {formatMinutes(m)}
                      </option>
                    ))}
                  </select>
                  <select
                    className="mini-select"
                    value={quickImportance}
                    onChange={(e) => setQuickImportance(e.target.value as Importance)}
                    aria-label="중요도"
                  >
                    {(['low', 'medium', 'high'] as Importance[]).map((imp) => (
                      <option key={imp} value={imp}>
                        중요도 {IMPORTANCE_LABELS[imp]}
                      </option>
                    ))}
                  </select>
                  <select
                    className="mini-select"
                    value={quickFocus}
                    onChange={(e) => setQuickFocus(e.target.value as EnergyLevel)}
                    aria-label="필요 에너지"
                  >
                    {ENERGY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        필요 에너지 {FOCUS_LABELS[opt.value]}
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
                              <span className="task-flag">추천</span>
                            )}
                            {task.status === 'in_progress' && (
                              <span className="task-flag">{STATUS_LABELS[task.status]}</span>
                            )}
                          </div>

                          <div className="home-task-meta">
                            <span className="cat-label">
                              <i className="cat-dot" data-cat={task.category} aria-hidden="true" />
                              {task.category}
                            </span>
                            <span>
                              {formatMinutes(task.estimatedMinutes)}
                              {isEstimateUnconfirmed(task) && ' (추정)'}
                            </span>
                            {task.steps.length > 0 && (
                              <span>
                                단계 {completedSteps}/{task.steps.length}
                              </span>
                            )}
                          </div>
                        </button>

                        {task.dueDate && (
                          <span
                            className={`home-task-due ${
                              dueBadge.urgency === 'overdue'
                                ? 'due-overdue'
                                : dueBadge.urgency === 'soon'
                                  ? 'due-soon'
                                  : ''
                            }`}
                          >
                            {dueBadge.label}
                          </span>
                        )}

                        <div className="home-task-actions">
                          {task.status !== 'done' && (
                            <button
                              type="button"
                              className="play-btn"
                              onClick={() => onStartTiny(task.id)}
                              title="작게 시작하기"
                              aria-label={`${task.title} 작게 시작하기`}
                            >
                              <Play size={13} fill="currentColor" />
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
                              메모 · 링크
                            </label>
                            <textarea
                              id={`home-memo-${task.id}`}
                              className="textarea"
                              rows={2}
                              placeholder="참고 내용, 이어서 할 위치, 링크(https://...)"
                              value={task.memo}
                              onChange={(e) => onUpdateTask(task.id, { memo: e.target.value })}
                            />
                            <TaskLinks memo={task.memo} />
                          </div>

                          {(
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
                              <StepAddForm onAdd={(text) => onAddStep(task.id, text)} />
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

        {/* Right Column (~45%): Condition Check-in + Recommendation */}
        <div className="home-col-right">
          {/* Compact current-state card */}
          <div className="dashboard-card checkin-card">
            <div className="card-title-group">
              <h2 className="card-title">현재 상태</h2>
            </div>

            <div className="checkin-stack">
              <div className="checkin-row" role="group" aria-label="현재 에너지">
                <span className="selector-label">에너지</span>
                <div className="energy-meter" role="radiogroup" aria-label="현재 에너지">
                  {ENERGY_OPTIONS.map((opt, idx) => {
                    const selectedIdx = ENERGY_OPTIONS.findIndex((o) => o.value === checkIn.energy);
                    const selected = checkIn.energy === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`energy-step ${idx <= selectedIdx ? 'filled' : ''} ${selected ? 'selected' : ''}`}
                        onClick={() => onUpdateCheckIn({ energy: opt.value })}
                      >
                        <span className="energy-bar" aria-hidden="true" />
                        <span className="energy-text">{opt.taskLabel}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="energy-desc">
                  {ENERGY_OPTIONS.find((o) => o.value === checkIn.energy)?.userLabel}
                </p>
              </div>

              <div className="checkin-row" role="group" aria-label="가용 시간">
                <span className="selector-label">가용 시간</span>
                <div className="time-control">
                  <div className="segmented-control segmented-control-full">
                    {TIME_PRESETS.map((preset) => {
                      const selected = !customMode && checkIn.availableMinutes === preset.minutes;
                      return (
                        <button
                          key={preset.minutes}
                          type="button"
                          aria-pressed={selected}
                          className={`segment-btn ${selected ? 'active' : ''}`}
                          onClick={() => handleSelectPreset(preset.minutes)}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      aria-pressed={customMode}
                      className={`segment-btn ${customMode ? 'active' : ''}`}
                      onClick={handleEnableCustom}
                    >
                      직접
                    </button>
                  </div>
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
              </div>

              <div className="checkin-row" role="group" aria-label="추천 범위">
                <span className="selector-label">범위</span>
                <select
                  className="select select-compact"
                  value={checkIn.scope}
                  onChange={(e) => onUpdateCheckIn({ scope: e.target.value as typeof checkIn.scope })}
                  aria-label="추천 범위"
                >
                  {NOW_SCOPES.map((scope) => (
                    <option key={scope} value={scope}>
                      {scope}
                    </option>
                  ))}
                </select>
              </div>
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

          {/* Recommendation card (emphasized) */}
          <div className="dashboard-card recommend-card">
            <div className="card-header-row">
              <div className="card-title-group">
                <h2 className="card-title">맞춤 실행 추천</h2>
              </div>
              {mode === 'now' && primary && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onNextRecommendation(primary.id)}
                  disabled={!canSwitchRecommendation}
                  title={canSwitchRecommendation ? undefined : recommendation.alternativeNote}
                >
                  
                  다른 추천
                </button>
              )}
            </div>

            <div className="segmented-control segmented-control-full" role="tablist" aria-label="추천 보기 모드">
              {RECOMMEND_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === m.id}
                  className={`segment-btn ${mode === m.id ? 'active' : ''}`}
                  onClick={() => setMode(m.id)}
                >
                  {m.label}
                </button>
              ))}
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

            {mode === 'now' && primary && (() => {
              const due = formatDueBadge(primary.dueDate);
              const urgent = due.urgency === 'overdue' || due.urgency === 'soon';
              const ringRatio =
                primary.estimatedMinutes > 0 &&
                !isEstimateUnconfirmed(primary) &&
                recommendation.primaryPartial
                  ? Math.min(1, recommendation.primaryMinutes / primary.estimatedMinutes)
                  : null;
              const R = 44;
              const C = 2 * Math.PI * R;
              return (
              <div className="recommend-body">
                <div className="reco-main">
                  <div className="reco-main-text">
                    {urgent && (
                      <span className={due.urgency === 'overdue' ? 'due-overdue reco-urgent' : 'due-soon reco-urgent'}>
                        마감 임박 · {due.label}
                      </span>
                    )}
                    <h3 className="reco-title">{primary.title}</h3>
                    <p className="reco-sub">
                      {primary.category}
                      {!urgent && due.label ? ` · ${due.label}` : ''}
                      {` · 예상 ${formatMinutes(primary.estimatedMinutes)}${isEstimateUnconfirmed(primary) ? ' (추정)' : ''}`}
                      {` · 필요 에너지 ${FOCUS_LABELS[primary.requiredFocus]}`}
                    </p>
                  </div>
                  <div
                    className="reco-ring"
                    role="img"
                    aria-label={`권장 실행 ${formatMinutes(recommendation.primaryMinutes)}${
                      ringRatio !== null ? `, 전체 예상시간 ${formatMinutes(primary.estimatedMinutes)} 중 일부` : ''
                    }`}
                  >
                    <svg viewBox="0 0 100 100" aria-hidden="true">
                      <circle cx="50" cy="50" r={R} className="reco-ring-track" />
                      {ringRatio !== null && (
                        <circle
                          cx="50"
                          cy="50"
                          r={R}
                          className="reco-ring-arc"
                          strokeDasharray={`${C * ringRatio} ${C}`}
                          transform="rotate(-90 50 50)"
                        />
                      )}
                    </svg>
                    <div className="reco-ring-label">
                      <strong>{recommendation.primaryMinutes}</strong>
                      <span>분 권장</span>
                    </div>
                  </div>
                </div>

                <p className="reco-reason">{reason}</p>
                {recommendation.personalized && (
                  <p className="reco-note">내 실행 기록을 보조 정보로 반영했어요. 마감과 중요도가 우선이에요.</p>
                )}

                {primaryFirstStep && (
                  <div className="reco-first-action">
                    <span className="reco-first-label">
                      2분 이내 첫 행동 · {primaryDoneSteps}/{primary.steps.length} 완료
                    </span>
                    <p>{primaryFirstStep.text}</p>
                  </div>
                )}

                <div className="recommend-cta-row">
                  <button
                    type="button"
                    className="btn btn-primary btn-lg flex-1"
                    onClick={() => onStartTiny(primary.id, 'recommended')}
                  >
                    집중 시작
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-lg"
                    onClick={() => setShowBarriers((prev) => !prev)}
                    aria-expanded={showBarriers}
                  >
                    계획 조정
                    {showBarriers ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>

                {recommendation.alternativeNote && (
                  <p className="reco-note">{recommendation.alternativeNote}</p>
                )}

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
                  <div className="alert-box warn row-between reco-alert">
                    <div className="urgent-text-col">
                      <strong className="urgent-title">마감 임박: {urgentMismatch.title}</strong>
                      <span>{urgentMismatchReason}</span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onStartTiny(urgentMismatch.id, 'recommended')}
                    >
                      첫 단계 시작
                    </button>
                  </div>
                )}

                {alternatives.length > 0 && (
                  <details className="reco-more">
                    <summary>함께 고려할 과제 {alternatives.length}개</summary>
                    <div className="alt-list">
                      {alternatives.map((alt) => (
                        <div key={alt.id} className="alt-row">
                          <div className="min-w-0">
                            <div className="text-strong-14 alt-title-truncate">{alt.title}</div>
                            <div className="reco-sub">
                              {alt.category} · {formatMinutes(alt.estimatedMinutes)} · {formatDueBadge(alt.dueDate).label}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onStartTiny(alt.id, 'recommended')}
                          >
                            시작
                          </button>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
              );
            })()}

            {mode === 'top3' && topPicks.length > 0 && (
              <ol className="priority-list">
                {topPicks.map((entry, index) => {
                  const due = formatDueBadge(entry.task.dueDate);
                  return (
                    <li key={entry.task.id} className="priority-row">
                      <span className="priority-rank" aria-label={`${index + 1}순위`}>
                        {index + 1}
                      </span>
                      <div className="priority-main">
                        <div className="text-strong-14">{entry.task.title}</div>
                        <div className="reco-sub">
                          {entry.task.category}
                          <span className={due.urgency === 'overdue' ? 'due-overdue' : due.urgency === 'soon' ? 'due-soon' : ''}>
                            {' · '}{due.label}
                          </span>
                          {` · 권장 ${formatMinutes(entry.minutes)}${entry.partial ? ' (일부)' : ''}`}
                          {entry.unconfirmed && ' · 예상시간 추정'}
                        </div>
                        <p className="priority-reason">{entry.reason}</p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onStartTiny(entry.task.id, 'recommended')}
                      >
                        집중 시작
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}

            {mode === 'plan' && ranked.length > 0 && (
              <div className="plan-body">
                <div className="plan-summary">
                  <div className="plan-summary-text">
                    <span>
                      계획 <strong>{formatMinutes(dayPlan.totalMinutes)}</strong> / 가용{' '}
                      {formatMinutes(dayPlan.availableMinutes)}
                    </span>
                  </div>
                  <div
                    className="plan-meter plan-meter-seg"
                    role="img"
                    aria-label="가용 시간 대비 과제별 배정 시간"
                  >
                    {dayPlan.items.map((item, idx) => (
                      <div
                        key={item.task.id}
                        className={`plan-seg plan-seg-${idx % 3}`}
                        style={{ width: `${(item.minutes / Math.max(dayPlan.availableMinutes, 1)) * 100}%` }}
                        title={`${item.task.title} ${formatMinutes(item.minutes)}`}
                      />
                    ))}
                  </div>
                </div>

                {dayPlan.items.length > 0 ? (
                  <ol className="priority-list">
                    {dayPlan.items.map((item, index) => (
                      <li key={item.task.id} className="priority-row">
                        <span className="priority-rank" aria-label={`${index + 1}번째`}>
                          {index + 1}
                        </span>
                        <div className="priority-main">
                          <div className="text-strong-14">{item.task.title}</div>
                          <div className="reco-sub">
                            <strong className="plan-min">{formatMinutes(item.minutes)}</strong>
                            {item.partial && ' · 일부만 진행'}
                            {item.unconfirmed && ' · 예상시간 추정, 확인 필요'}
                            {` · ${formatDueBadge(item.task.dueDate).label}`}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onStartTiny(item.task.id, 'recommended')}
                        >
                          집중 시작
                        </button>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-sm-muted">
                    가용 시간 안에 배정할 수 있는 과제가 없습니다. 가용 시간을 늘려 보세요.
                  </p>
                )}

                {dayPlan.overflow.length > 0 && (
                  <details className="reco-more">
                    <summary>지금 가용 시간으로는 어려운 과제 {dayPlan.overflow.length}개</summary>
                    <div className="alt-list">
                      {dayPlan.overflow.map((o) => (
                        <div key={o.task.id} className="alt-row">
                          <div className="min-w-0">
                            <div className="text-strong-14 alt-title-truncate">{o.task.title}</div>
                            <p className="priority-reason">
                              {o.reason}
                              {o.unconfirmed && ' (예상시간 추정)'}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}

          </div>

          {ranked.length > 0 && (
            <div className="dashboard-card ai-coach-card">
              <AiCoachSection
                key={`${checkIn.energy}:${checkIn.availableMinutes}:${checkIn.scope}:${ranked
                  .slice(0, 5)
                  .map((r) => r.task.id)
                  .join(',')}`}
                ranked={ranked}
                checkIn={checkIn}
                recommendation={recommendation}
                pattern={personalPattern}
                aiAvailable={aiAvailable}
                tasks={tasks}
                onAddStep={onAddStep}
                onStartTiny={onStartTiny}
                onOpenSettings={onOpenSettings}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
