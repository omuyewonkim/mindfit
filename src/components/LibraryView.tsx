import { useMemo, useState, type FormEvent } from 'react';
import { Check, Play, Plus, Search, Trash2, X } from 'lucide-react';
import type { NewTaskDraft } from '../hooks/useMindFitStore';
import type {
  EnergyLevel,
  Importance,
  Task,
  TaskCategory,
  TaskStatus,
} from '../types/mindfit';
import { formatDueBadge, getDueDaysDiff } from '../utils/date';
import {
  ENERGY_OPTIONS,
  FOCUS_LABELS,
  formatMinutes,
  IMPORTANCE_LABELS,
  STATUS_LABELS,
  TASK_CATEGORIES,
} from '../utils/labels';
import { TaskTitleInput } from './TaskTitleInput';
import { isEstimateUnconfirmed } from '../utils/recommendation';
import { TaskLinks } from './TaskLinks';
import { StepAddForm } from './StepAddForm';

interface LibraryViewProps {
  tasks: Task[];
  onAddTasks: (drafts: NewTaskDraft[]) => Task[];
  onUpdateTask: (taskId: string, patch: Partial<Task>) => void;
  onSetStatus: (taskId: string, status: TaskStatus) => void;
  onDeleteTask: (taskId: string) => void;
  onStartTiny: (taskId: string) => void;
  onToggleStep: (taskId: string, stepId: string) => void;
  onAddStep: (taskId: string, text: string) => void;
  onGoToBrainDump: () => void;
}

export function LibraryView({
  tasks,
  onAddTasks,
  onUpdateTask,
  onSetStatus,
  onDeleteTask,
  onStartTiny,
  onToggleStep,
  onAddStep,
  onGoToBrainDump,
}: LibraryViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'전체' | TaskCategory>('전체');
  const [statusFilter, setStatusFilter] = useState<'전체' | TaskStatus>('전체');
  const [hideDone, setHideDone] = useState(false);
  const [sortBy, setSortBy] = useState<'due' | 'recent'>('due');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [quickAddTitle, setQuickAddTitle] = useState('');

  const filteredTasks = useMemo(() => {
    const query = search.trim().toLowerCase();

    return tasks
      .filter((task) => {
        if (hideDone && task.status === 'done') return false;
        if (categoryFilter !== '전체' && task.category !== categoryFilter) return false;
        if (statusFilter !== '전체' && task.status !== statusFilter) return false;
        if (query && !task.title.toLowerCase().includes(query)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'due') {
          const diffA = getDueDaysDiff(a.dueDate);
          const diffB = getDueDaysDiff(b.dueDate);
          if (diffA !== null && diffB !== null && diffA !== diffB) {
            return diffA - diffB;
          }
          if (diffA !== null && diffB === null) return -1;
          if (diffA === null && diffB !== null) return 1;
        }
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [tasks, search, categoryFilter, statusFilter, hideDone, sortBy]);

  const selectedTask = tasks.find((t) => t.id === selectedTaskId) ?? null;

  const handleQuickAdd = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = quickAddTitle.trim();
    if (!trimmed) return;
    const created = onAddTasks([
      {
        title: trimmed,
        category: categoryFilter === '전체' ? '미분류' : categoryFilter,
      },
    ]);
    setQuickAddTitle('');
    if (created[0]) {
      setSelectedTaskId(created[0].id);
    }
  };

  return (
    <section aria-labelledby="library-heading">
      <div className="page-header">
        <div>
          <p className="page-eyebrow">Library</p>
          <h1 id="library-heading" className="page-title">
            할 일 보관함
          </h1>
          <p className="page-subtitle">
            제목을 눌러 세부 속성을 정리하거나, 원하는 일의 작은 시작을 바로 실행할 수 있어요.
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onGoToBrainDump}>
          여러 줄 추가
        </button>
      </div>

      <form className="dump-quick-form mb-14" onSubmit={handleQuickAdd}>
        <input
          type="text"
          className="input"
          placeholder="+ 보관함에 할 일 빠르게 추가 (Enter)"
          value={quickAddTitle}
          onChange={(e) => setQuickAddTitle(e.target.value)}
        />
        <button type="submit" className="btn btn-primary" disabled={!quickAddTitle.trim()}>
          <Plus size={15} />
          추가
        </button>
      </form>

      <div className="library-toolbar">
        <div className="search-wrap">
          <Search size={15} className="search-icon" />
          <input
            type="search"
            className="input search-input"
            placeholder="제목으로 검색"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className="select filter-select"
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

        <select
          className="select filter-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as '전체' | TaskStatus)}
          aria-label="상태 필터"
        >
          <option value="전체">상태: 전체</option>
          <option value="todo">시작 전</option>
          <option value="in_progress">진행 중</option>
          <option value="done">완료</option>
        </select>

        <select
          className="select filter-select"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'due' | 'recent')}
          aria-label="정렬 기준"
        >
          <option value="due">정렬: 마감일순</option>
          <option value="recent">정렬: 최신순</option>
        </select>

        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={hideDone}
            onChange={(e) => setHideDone(e.target.checked)}
          />
          완료 숨기기
        </label>
      </div>

      <div className="library-layout">
        {filteredTasks.length === 0 ? (
          <div className="empty-state">
            <p>
              {tasks.length === 0
                ? '아직 저장된 할 일이 없어요.'
                : '조건에 맞는 할 일이 없어요.'}
            </p>
            {tasks.length === 0 && (
              <button type="button" className="btn btn-primary btn-sm" onClick={onGoToBrainDump}>
                여러 줄 추가
              </button>
            )}
          </div>
        ) : (
          <div className="task-table">
            {filteredTasks.map((task) => {
              const dueBadge = formatDueBadge(task.dueDate);
              const isSelected = selectedTask?.id === task.id;
              return (
                <div key={task.id} className={`task-row ${isSelected ? 'selected' : ''}`}>
                  <div className="task-row-left">
                    <button
                      type="button"
                      className={`check-circle ${task.status === 'done'
                          ? 'checked'
                          : task.status === 'in_progress'
                            ? 'in-progress'
                            : ''
                        }`}
                      onClick={() =>
                        onSetStatus(task.id, task.status === 'done' ? 'todo' : 'done')
                      }
                      title={task.status === 'done' ? '완료 해제' : '전체 완료로 표시'}
                      aria-label={`${task.title} 완료 전환`}
                    >
                      {task.status === 'done' && <Check size={12} strokeWidth={2.5} />}
                    </button>

                    <button
                      type="button"
                      className={`task-title-btn ${task.status === 'done' ? 'done' : ''}`}
                      onClick={() =>
                        setSelectedTaskId((prev) => (prev === task.id ? null : task.id))
                      }
                    >
                      {task.title}
                    </button>
                  </div>

                  <div className="task-row-right">
                    <div className="meta-row">
                      <span className="tag">{task.category}</span>
                      {task.dueDate && (
                        <span
                          className={`tag ${dueBadge.urgency === 'overdue'
                              ? 'tag-overdue'
                              : dueBadge.urgency === 'soon'
                                ? 'tag-soon'
                                : ''
                            }`}
                        >
                          {dueBadge.label}
                        </span>
                      )}
                      <span className="tag">
                        {formatMinutes(task.estimatedMinutes)}
                        {isEstimateUnconfirmed(task) && ' (추정)'}
                      </span>
                      <span
                        className={`tag ${task.status === 'in_progress' ? 'tag-accent' : ''
                          }`}
                      >
                        {STATUS_LABELS[task.status]}
                      </span>
                    </div>

                    {task.status !== 'done' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onStartTiny(task.id)}
                      >
                        <Play size={12} />
                        작게 시작
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {selectedTask && (
          <div className="detail-panel" aria-label="할 일 상세 편집">
            <div className="row-between">
              <span className="page-eyebrow mb-0">
                과제 상세 설정
              </span>
              <div className="meta-row">
                {selectedTask.status !== 'done' && (
                  <button
                    type="button"
                    className="btn btn-accent btn-sm"
                    onClick={() => onStartTiny(selectedTask.id)}
                  >
                    <Play size={13} />
                    Tiny Start 시작
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-danger-ghost btn-sm"
                  onClick={() => {
                    onDeleteTask(selectedTask.id);
                    setSelectedTaskId(null);
                  }}
                >
                  <Trash2 size={14} />
                  삭제
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setSelectedTaskId(null)}
                  aria-label="상세 패널 닫기"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="field-block">
              <label className="field-label" htmlFor="detail-title">
                제목
              </label>
              <TaskTitleInput
                key={selectedTask.id}
                id="detail-title"
                value={selectedTask.title}
                onCommit={(title) => onUpdateTask(selectedTask.id, { title })}
              />
            </div>

            <div className="detail-grid">
              <div className="field-block">
                <label className="field-label" htmlFor="detail-category">
                  카테고리
                </label>
                <select
                  id="detail-category"
                  className="select"
                  value={selectedTask.category}
                  onChange={(e) =>
                    onUpdateTask(selectedTask.id, {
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
                <label className="field-label" htmlFor="detail-due">
                  마감일
                </label>
                <input
                  id="detail-due"
                  type="date"
                  className="input"
                  value={selectedTask.dueDate ?? ''}
                  onChange={(e) =>
                    onUpdateTask(selectedTask.id, {
                      dueDate: e.target.value || null,
                    })
                  }
                />
              </div>

              <div className="field-block">
                <label className="field-label" htmlFor="detail-minutes">
                  예상 소요 시간 (분)
                </label>
                <input
                  id="detail-minutes"
                  type="number"
                  min={1}
                  max={600}
                  className="input"
                  value={selectedTask.estimatedMinutes}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val > 0) {
                      onUpdateTask(selectedTask.id, { estimatedMinutes: Math.round(val) });
                    }
                  }}
                />
              </div>

              <div className="field-block">
                <label className="field-label" htmlFor="detail-focus">
                  필요 집중도
                </label>
                <select
                  id="detail-focus"
                  className="select"
                  value={selectedTask.requiredFocus}
                  onChange={(e) =>
                    onUpdateTask(selectedTask.id, {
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
                <label className="field-label" htmlFor="detail-importance">
                  중요도
                </label>
                <select
                  id="detail-importance"
                  className="select"
                  value={selectedTask.importance}
                  onChange={(e) =>
                    onUpdateTask(selectedTask.id, {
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
                <label className="field-label" htmlFor="detail-status">
                  상태
                </label>
                <select
                  id="detail-status"
                  className="select"
                  value={selectedTask.status}
                  onChange={(e) =>
                    onSetStatus(selectedTask.id, e.target.value as TaskStatus)
                  }
                >
                  <option value="todo">시작 전</option>
                  <option value="in_progress">진행 중</option>
                  <option value="done">완료</option>
                </select>
              </div>
            </div>

            <div className="field-block">
              <label className="field-label" htmlFor="detail-memo">
                메모 · 링크
              </label>
              <textarea
                id="detail-memo"
                className="textarea"
                rows={3}
                placeholder="참고 링크(https://...), 주의할 점, 이어서 할 부분 등을 적어두세요"
                value={selectedTask.memo}
                onChange={(e) => onUpdateTask(selectedTask.id, { memo: e.target.value })}
              />
              <TaskLinks memo={selectedTask.memo} />
            </div>

            <div className="field-block">
              <span className="field-label">작은 행동 단계 ({selectedTask.steps.filter((s) => s.completed).length}/{selectedTask.steps.length})</span>
              <div className="step-list-panel">
                {selectedTask.steps.map((step) => (
                  <div
                    key={step.id}
                    className={`step-item-row ${step.completed ? 'completed' : ''}`}
                  >
                    <label className="checkbox-label flex-1">
                      <input
                        type="checkbox"
                        checked={step.completed}
                        onChange={() => onToggleStep(selectedTask.id, step.id)}
                      />
                      <span className={step.completed ? 'text-muted-line' : ''}>
                        {step.text}
                      </span>
                    </label>
                  </div>
                ))}
              </div>
              <StepAddForm onAdd={(text) => onAddStep(selectedTask.id, text)} />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
