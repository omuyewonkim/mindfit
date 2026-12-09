import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, Plus, Trash2 } from 'lucide-react';
import type { NewTaskDraft } from '../hooks/useMindFitStore';
import type {
  EnergyLevel,
  Importance,
  Task,
  TaskCategory,
} from '../types/mindfit';
import {
  ENERGY_OPTIONS,
  IMPORTANCE_LABELS,
  TASK_CATEGORIES,
  TIME_PRESETS,
} from '../utils/labels';
import { normalizeTitle, parseBrainDumpText } from '../utils/scaffolding';
import { callAi } from '../ai/client';
import { AI_PARSE_TEXT_MAX, buildParseRequest } from '../ai/payloads';
import type { ParseTasksResponse } from '../types/ai';

interface BrainDumpViewProps {
  existingTasks: Task[];
  onAddTasks: (drafts: NewTaskDraft[]) => Task[];
  onLoadSamples: () => void;
  onGoToLibrary: () => void;
  onGoToNow: () => void;
  aiAvailable: boolean;
  initialMode?: 'quick' | 'bulk' | 'ai';
  onApplyCheckIn: (patch: { energy?: EnergyLevel; availableMinutes?: number }) => void;
  onOpenSettings: () => void;
}

interface PreviewDraftItem {
  key: string;
  title: string;
  category: TaskCategory;
  dueDate: string;
  estimatedMinutes: number;
  estimateConfirmed: boolean;
  requiredFocus: EnergyLevel;
  importance: Importance;
  memo: string;
  isDuplicateInLibrary: boolean;
}

export function BrainDumpView({
  existingTasks,
  onAddTasks,
  onLoadSamples,
  onGoToLibrary,
  onGoToNow,
  aiAvailable,
  initialMode = 'quick',
  onApplyCheckIn,
  onOpenSettings,
}: BrainDumpViewProps) {
  const [mode, setMode] = useState<'quick' | 'bulk' | 'ai'>(initialMode);
  const [aiText, setAiText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiState, setAiState] = useState<ParseTasksResponse['state'] | null>(null);
  const [aiStateApplied, setAiStateApplied] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickCategory, setQuickCategory] = useState<TaskCategory>('미분류');
  const [quickDueDate, setQuickDueDate] = useState('');
  const [quickMinutes, setQuickMinutes] = useState<number>(30);
  const [quickMinutesTouched, setQuickMinutesTouched] = useState(false);
  const [quickFocus, setQuickFocus] = useState<EnergyLevel>('medium');
  const [quickImportance, setQuickImportance] = useState<Importance>('medium');
  const [quickMemo, setQuickMemo] = useState('');
  const [showQuickDetails, setShowQuickDetails] = useState(false);

  const [bulkText, setBulkText] = useState('');
  const [previewItems, setPreviewItems] = useState<PreviewDraftItem[]>([]);
  const [bulkWarnings, setBulkWarnings] = useState<string[]>([]);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const existingTitles = existingTasks.map((t) => t.title);
  const existingSet = new Set(existingTitles.map((t) => normalizeTitle(t)));

  const handleQuickSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed) return;

    const isDup = existingSet.has(normalizeTitle(trimmed));
    const created = onAddTasks([
      {
        title: trimmed,
        category: quickCategory,
        dueDate: quickDueDate || null,
        estimatedMinutes: quickMinutes,
        estimateConfirmed: quickMinutesTouched,
        requiredFocus: quickFocus,
        importance: quickImportance,
        memo: quickMemo,
      },
    ]);

    if (created.length > 0) {
      setQuickTitle('');
      setQuickMemo('');
      setQuickDueDate('');
      setSavedFeedback(
        isDup
          ? `'${trimmed}'을(를) 저장했어요. (비슷한 이름의 과제가 이미 보관함에 있어요)`
          : `'${trimmed}'을(를) 할 일 보관함에 저장했어요.`
      );
    }
  };

  const handleParseBulk = () => {
    setSavedFeedback(null);
    const parsed = parseBrainDumpText(bulkText, existingTitles);

    if (parsed.items.length === 0) {
      setBulkWarnings(['비어 있는 줄을 제외하고 추가할 수 있는 할 일을 찾지 못했어요.']);
      setPreviewItems([]);
      return;
    }

    const warnings: string[] = [];
    if (parsed.duplicatesInInput.length > 0) {
      warnings.push(
        `입력 내용 안의 중복 항목 ${parsed.duplicatesInInput.length}건(${parsed.duplicatesInInput.join(', ')})을 자동으로 제외했어요.`
      );
    }
    if (parsed.duplicatesInLibrary.length > 0) {
      warnings.push(
        `보관함에 이미 같은 제목의 과제가 있어요: ${parsed.duplicatesInLibrary.join(', ')} (필요 없으면 목록에서 지울 수 있어요)`
      );
    }
    setBulkWarnings(warnings);

    const dupSet = new Set(parsed.duplicatesInLibrary.map((t) => normalizeTitle(t)));
    setPreviewItems(
      parsed.items.map((title, index) => ({
        key: `preview_${Date.now()}_${index}`,
        title,
        category: '미분류',
        dueDate: '',
        estimatedMinutes: 30,
        estimateConfirmed: false,
        requiredFocus: 'medium',
        importance: 'medium',
        memo: '',
        isDuplicateInLibrary: dupSet.has(normalizeTitle(title)),
      }))
    );
  };

  const handleAiParse = async () => {
    setSavedFeedback(null);
    setAiError(null);
    setAiLoading(true);
    const res = await callAi<ParseTasksResponse>('parse-tasks', buildParseRequest(aiText));
    setAiLoading(false);
    if (!res.ok) {
      setAiError(res.message);
      return;
    }
    if (res.data.tasks.length === 0) {
      setBulkWarnings(['AI가 글에서 할 일을 찾지 못했어요. 표현을 바꿔 다시 시도하거나 직접 입력해 주세요.']);
      setPreviewItems([]);
      return;
    }
    const dupSet = new Set(existingTitles.map((t) => normalizeTitle(t)));
    setBulkWarnings([]);
    setAiState(res.data.state);
    setAiStateApplied(false);
    setPreviewItems(
      res.data.tasks.map((task, index) => ({
        key: `ai_${Date.now()}_${index}`,
        title: task.title,
        category: task.category,
        dueDate: task.dueDate ?? '',
        estimatedMinutes: task.estimatedMinutes ?? 30,
        // AI가 추정한 값은 사용자가 직접 확인(수정)하기 전까지 '추정'으로 취급한다.
        estimateConfirmed: false,
        requiredFocus: task.requiredFocus ?? 'medium',
        importance: task.importance ?? 'medium',
        memo: '',
        isDuplicateInLibrary: dupSet.has(normalizeTitle(task.title)),
      }))
    );
  };

  const updatePreviewItem = (key: string, patch: Partial<PreviewDraftItem>) => {
    setPreviewItems((prev) =>
      prev.map((item) => (item.key === key ? { ...item, ...patch } : item))
    );
  };

  const removePreviewItem = (key: string) => {
    setPreviewItems((prev) => prev.filter((item) => item.key !== key));
  };

  const handleSavePreview = () => {
    const valid = previewItems.filter((item) => item.title.trim().length > 0);
    if (valid.length === 0) return;

    const created = onAddTasks(
      valid.map((item) => ({
        title: item.title,
        category: item.category,
        dueDate: item.dueDate || null,
        estimatedMinutes: item.estimatedMinutes,
        estimateConfirmed: item.estimateConfirmed,
        requiredFocus: item.requiredFocus,
        importance: item.importance,
        memo: item.memo,
      }))
    );

    setPreviewItems([]);
    setBulkText('');
    setAiText('');
    setAiState(null);
    setBulkWarnings([]);
    setSavedFeedback(`${created.length}개의 할 일을 보관함에 저장했어요.`);
  };

  return (
    <section className="dump-section" aria-labelledby="dump-heading">
      <div className="page-header">
        <div>
          <p className="page-eyebrow">Brain Dump</p>
          <h1 id="dump-heading" className="page-title">
            여러 줄 추가
          </h1>
          <p className="page-subtitle">
            제목만 적고 Enter를 누르거나, 떠오르는 일들을 여러 줄로 한꺼번에 쏟아내세요.
          </p>
        </div>
        <div className="meta-row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onGoToLibrary}>
            보관함 보기
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onGoToNow}>
            지금 할 일 추천받기
            <ArrowRight size={14} />
          </button>
        </div>
      </div>

      <div className="dump-tabs" role="tablist" aria-label="입력 방식 선택">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'quick'}
          className={`dump-tab ${mode === 'quick' ? 'active' : ''}`}
          onClick={() => setMode('quick')}
        >
          한 줄 빠른 입력
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'bulk'}
          className={`dump-tab ${mode === 'bulk' ? 'active' : ''}`}
          onClick={() => setMode('bulk')}
        >
          여러 줄 한꺼번에 추가
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'ai'}
          className={`dump-tab ${mode === 'ai' ? 'active' : ''}`}
          onClick={() => setMode('ai')}
        >
          AI 정리
        </button>
      </div>

      {savedFeedback && (
        <div className="alert-box accent">
          <span>{savedFeedback}</span>
        </div>
      )}

      {mode === 'quick' ? (
        <form className="card-box dump-section" onSubmit={handleQuickSubmit}>
          <div className="dump-quick-form">
            <input
              type="text"
              className="input"
              placeholder="할 일 제목만 적고 Enter를 눌러 바로 저장하세요 (예: 논문 초록 읽기)"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={!quickTitle.trim()}>
              <Plus size={15} />
              저장
            </button>
          </div>

          {quickTitle.trim() && existingSet.has(normalizeTitle(quickTitle)) && (
            <div className="alert-box warn">
              같은 제목의 할 일이 이미 보관함에 있어요. 그대로 저장하거나 제목을 조금 구분해 주세요.
            </div>
          )}

          <div>
            <button
              type="button"
              className="text-link-btn"
              onClick={() => setShowQuickDetails((prev) => !prev)}
            >
              {showQuickDetails
                ? '세부 속성 접기 (기본값: 미분류 · 30분 · 보통)'
                : '필요하다면 카테고리·마감일·시간 먼저 설정하기 (선택)'}
            </button>
          </div>

          {showQuickDetails && (
            <div className="detail-grid">
              <div className="field-block">
                <label className="field-label" htmlFor="quick-cat">
                  카테고리
                </label>
                <select
                  id="quick-cat"
                  className="select"
                  value={quickCategory}
                  onChange={(e) => setQuickCategory(e.target.value as TaskCategory)}
                >
                  {TASK_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-block">
                <label className="field-label" htmlFor="quick-due">
                  마감일
                </label>
                <input
                  id="quick-due"
                  type="date"
                  className="input"
                  value={quickDueDate}
                  onChange={(e) => setQuickDueDate(e.target.value)}
                />
              </div>

              <div className="field-block">
                <label className="field-label" htmlFor="quick-min">
                  예상 소요 시간
                </label>
                <select
                  id="quick-min"
                  className="select"
                  value={quickMinutes}
                  onChange={(e) => {
                    setQuickMinutes(Number(e.target.value));
                    setQuickMinutesTouched(true);
                  }}
                >
                  {TIME_PRESETS.map((p) => (
                    <option key={p.minutes} value={p.minutes}>
                      {p.label}
                    </option>
                  ))}
                  <option value={45}>45분</option>
                  <option value={90}>1시간 30분</option>
                </select>
              </div>

              <div className="field-block">
                <label className="field-label" htmlFor="quick-focus">
                  필요 집중도
                </label>
                <select
                  id="quick-focus"
                  className="select"
                  value={quickFocus}
                  onChange={(e) => setQuickFocus(e.target.value as EnergyLevel)}
                >
                  {ENERGY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.taskLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-block">
                <label className="field-label" htmlFor="quick-imp">
                  중요도
                </label>
                <select
                  id="quick-imp"
                  className="select"
                  value={quickImportance}
                  onChange={(e) => setQuickImportance(e.target.value as Importance)}
                >
                  {(['low', 'medium', 'high'] as Importance[]).map((imp) => (
                    <option key={imp} value={imp}>
                      {IMPORTANCE_LABELS[imp]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-block">
                <label className="field-label" htmlFor="quick-memo">
                  간단 메모
                </label>
                <input
                  id="quick-memo"
                  type="text"
                  className="input"
                  placeholder="참고할 내용"
                  value={quickMemo}
                  onChange={(e) => setQuickMemo(e.target.value)}
                />
              </div>
            </div>
          )}
        </form>
      ) : (
        <div className="card-box dump-section">
          {mode === 'ai' ? (
            <>
              <div className="field-block">
                <label className="field-label" htmlFor="ai-textarea">
                  떠오르는 일과 지금 상태를 자유롭게 적어 보세요 (최대 {AI_PARSE_TEXT_MAX}자)
                </label>
                <textarea
                  id="ai-textarea"
                  className="textarea"
                  rows={6}
                  maxLength={AI_PARSE_TEXT_MAX}
                  placeholder="예시: 내일까지 주간 보고서 초안 쓰고, 금요일 전에 지도교수님께 메일 보내야 해요. 오늘은 좀 피곤하고 1시간 정도 쓸 수 있어요."
                  value={aiText}
                  onChange={(e) => setAiText(e.target.value)}
                />
                <span className="text-xs-muted">
                  {aiText.length}/{AI_PARSE_TEXT_MAX}자 · 입력한 글만 AI 서비스로 전송되고, 저장하기 전에 직접 확인·수정할 수 있어요.
                </span>
              </div>
              <div className="meta-row">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleAiParse}
                  disabled={!aiText.trim() || aiLoading || !aiAvailable}
                >
                  {aiLoading ? '정리하는 중…' : 'AI로 정리하기'}
                </button>
                {!aiAvailable && (
                  <span className="text-sm-muted">
                    설정에서 AI 기능을 켜고 접근 코드를 입력하면 사용할 수 있어요.{' '}
                    <button type="button" className="link-btn" onClick={onOpenSettings}>
                      설정 열기
                    </button>
                  </span>
                )}
              </div>
              {aiError && <div className="alert-box warn">{aiError}</div>}
              {aiState && (aiState.energy || aiState.availableMinutes) && (
                <div className="alert-box accent row-between">
                  <span>
                    글에서 현재 상태를 찾았어요:
                    {aiState.energy ? ` 에너지 ${aiState.energy === 'low' ? '낮음' : aiState.energy === 'medium' ? '보통' : '높음'}` : ''}
                    {aiState.availableMinutes ? ` · 가용 시간 ${aiState.availableMinutes}분` : ''}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={aiStateApplied}
                    onClick={() => {
                      onApplyCheckIn({
                        ...(aiState.energy ? { energy: aiState.energy } : {}),
                        ...(aiState.availableMinutes ? { availableMinutes: aiState.availableMinutes } : {}),
                      });
                      setAiStateApplied(true);
                    }}
                  >
                    {aiStateApplied ? '적용됨' : '현재 상태에 적용'}
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
          <div className="field-block">
            <label className="field-label" htmlFor="bulk-textarea">
              줄바꿈이나 글머리 기호(-, *, •, 1.)로 구분해 자유롭게 적어보세요
            </label>
            <textarea
              id="bulk-textarea"
              className="textarea"
              rows={6}
              placeholder={`예시:\n- 교육공학 논문 초록 읽고 요약하기\n- 주간 업무 보고서 초안 작성\n1. 지도교수님께 메일 답장하기\n책상 위 서류 정리`}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
            />
          </div>

          <div className="meta-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleParseBulk}
              disabled={!bulkText.trim()}
            >
              개별 할 일로 분리하기
            </button>
          </div>

            </>
          )}

          {bulkWarnings.map((warn) => (
            <div key={warn} className="alert-box warn">
              {warn}
            </div>
          ))}

          {previewItems.length > 0 && (
            <div className="dump-section">
              <div className="row-between">
                <span className="field-label">
                  {mode === 'ai' ? 'AI가 정리한 할 일' : '분리된 할 일'} {previewItems.length}건 (저장 전에 바로 수정할 수 있어요{mode === 'ai' ? ' · 값은 AI의 추정이에요' : ''})
                </span>
                <button type="button" className="btn btn-accent" onClick={handleSavePreview}>
                  <Check size={15} />
                  {previewItems.length}개 모두 저장하기
                </button>
              </div>

              <div className="dump-preview-list">
                {previewItems.map((item) => (
                  <div key={item.key} className="dump-preview-item">
                    <div>
                      <input
                        type="text"
                        className="input"
                        value={item.title}
                        onChange={(e) =>
                          updatePreviewItem(item.key, { title: e.target.value })
                        }
                        aria-label="할 일 제목 수정"
                      />
                      <div className="dump-item-controls">
                        <select
                          className="mini-select"
                          value={item.category}
                          onChange={(e) =>
                            updatePreviewItem(item.key, {
                              category: e.target.value as TaskCategory,
                            })
                          }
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
                          value={item.dueDate}
                          onChange={(e) =>
                            updatePreviewItem(item.key, { dueDate: e.target.value })
                          }
                          aria-label="마감일"
                        />
                        <select
                          className="mini-select"
                          value={item.estimatedMinutes}
                          onChange={(e) =>
                            updatePreviewItem(item.key, {
                              estimatedMinutes: Number(e.target.value),
                              estimateConfirmed: true,
                            })
                          }
                          aria-label="예상 시간"
                        >
                          <option value={5}>5분</option>
                          <option value={15}>15분</option>
                          <option value={30}>30분</option>
                          <option value={45}>45분</option>
                          <option value={60}>1시간</option>
                          <option value={120}>2시간</option>
                        </select>
                        <select
                          className="mini-select"
                          value={item.requiredFocus}
                          onChange={(e) =>
                            updatePreviewItem(item.key, {
                              requiredFocus: e.target.value as EnergyLevel,
                            })
                          }
                          aria-label="필요 집중도"
                        >
                          <option value="low">집중도: 낮음</option>
                          <option value="medium">집중도: 보통</option>
                          <option value="high">집중도: 높음</option>
                        </select>
                        {item.isDuplicateInLibrary && (
                          <span className="tag tag-soon">보관함에 동일 제목 있음</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => removePreviewItem(item.key)}
                      title="목록에서 제외"
                      aria-label="목록에서 제외"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {existingTasks.length === 0 && (
        <div className="surface-box row-between">
          <span className="text-sm-muted">
            먼저 서비스 흐름을 체험해보고 싶다면 예시 과제 4개를 넣어볼 수 있어요.
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onLoadSamples}>
            예시 과제 불러오기
          </button>
        </div>
      )}
    </section>
  );
}
