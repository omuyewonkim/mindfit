import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import './App.css';
import { InsightsView } from './components/InsightsView';
import { BrainDumpView } from './components/BrainDumpView';
import { LibraryView } from './components/LibraryView';
import { MatchView } from './components/MatchView';
import { NowView } from './components/NowView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { SessionMiniBar } from './components/SessionMiniBar';
import { TinyStartView } from './components/TinyStartView';
import { isAiAvailable, loadAiSettings, saveAiSettings, type AiSettings } from './ai/settings';
import { useMindFitStore } from './hooks/useMindFitStore';
import type { AppView, BarrierReason, SessionStartMethod } from './types/mindfit';
import { buildPersonalPattern } from './utils/personalPattern';
import { recommendTasks } from './utils/recommendation';

export function App() {
  const {
    data,
    storageNotice,
    dismissNotice,
    updateCheckIn,
    toggleSidebar,
    setActiveTaskId,
    addTasks,
    updateTask,
    deleteTask,
    lastDeleted,
    undoDelete,
    dismissDeleted,
    startSession,
    pauseSession,
    resumeSession,
    discardSession,
    endSession,
    recordRecommendationShown,
    completeStep,
    shrinkStep,
    editStepText,
    addCustomStep,
    toggleStepCompletedInLibrary,
    completeWholeTask,
    setTaskStatus,
    loadSampleTasks,
    importDataJson,
    resetAllData,
  } = useMindFitStore();

  // 진행 중이던 세션이 있으면(새로고침/재접속) 바로 집중 화면으로 복귀한다.
  const [currentView, setCurrentView] = useState<AppView>(() =>
    data.activeSession ? 'tiny-start' : 'now'
  );
  const [tinyTaskId, setTinyTaskId] = useState<string | null>(
    data.activeSession?.taskId ?? data.activeTaskId
  );
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => loadAiSettings());
  const [brainDumpMode, setBrainDumpMode] = useState<'quick' | 'ai'>('quick');
  const aiAvailable = isAiAvailable(aiSettings);
  const handleChangeAiSettings = (next: AiSettings) => {
    setAiSettings(next);
    saveAiSettings(next);
  };
  const [startMethod, setStartMethod] = useState<SessionStartMethod>('manual');
  const [autoShrinkFeedback, setAutoShrinkFeedback] = useState<string | null>(null);
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [recentShownIds, setRecentShownIds] = useState<string[]>([]);

  useEffect(() => {
    if (!lastDeleted) return;
    const timer = window.setTimeout(dismissDeleted, 8000);
    return () => window.clearTimeout(timer);
  }, [lastDeleted, dismissDeleted]);

  const incompleteTasks = useMemo(
    () => data.tasks.filter((t) => t.status !== 'done'),
    [data.tasks]
  );

  const inProgressTasks = useMemo(
    () => data.tasks.filter((t) => t.status === 'in_progress'),
    [data.tasks]
  );

  const resumeCandidate = useMemo(() => {
    if (data.activeTaskId) {
      const active = inProgressTasks.find((t) => t.id === data.activeTaskId);
      if (active) return active;
    }
    if (inProgressTasks.length === 0) return null;
    return [...inProgressTasks].sort((a, b) =>
      (b.lastTouchedAt ?? b.createdAt).localeCompare(a.lastTouchedAt ?? a.createdAt)
    )[0];
  }, [data.activeTaskId, inProgressTasks]);

  // 실제 저장된 실행 기록으로만 만든 개인 패턴(예시 데이터는 이 경로에 들어오지 않는다).
  // 기록이 부족하면 null이 되어 기존 규칙 기반 추천 그대로 동작한다.
  const personalPattern = useMemo(
    () =>
      buildPersonalPattern({
        sessions: data.sessions,
        tasks: data.tasks,
        recommendationEvents: data.recommendationEvents,
      }),
    [data.sessions, data.tasks, data.recommendationEvents]
  );

  const recommendation = useMemo(
    () => recommendTasks(data.tasks, data.checkIn, excludedIds, recentShownIds, personalPattern),
    [data.tasks, data.checkIn, excludedIds, recentShownIds, personalPattern]
  );

  const tinyTask = useMemo(
    () => data.tasks.find((t) => t.id === tinyTaskId) ?? null,
    [data.tasks, tinyTaskId]
  );

  const activeSession = data.activeSession;

  // 진행 중인 세션이 있는 과제의 '전체 과제 완료'는 세션 종료(완료)로 처리해 중복 기록을 막는다.
  const handleCompleteTask = (taskId: string) => {
    if (activeSession && activeSession.taskId === taskId) {
      endSession('completed');
      return;
    }
    completeWholeTask(taskId);
  };

  const handleNavigate = (view: AppView) => {
    setAutoShrinkFeedback(null);
    if (view === 'brain-dump') setBrainDumpMode('quick');
    setCurrentView(view);
  };

  const handleOpenTinyStart = (
    taskId: string,
    shrinkFeedback: string | null = null,
    method: SessionStartMethod = 'manual'
  ) => {
    setStartMethod(method);
    setTinyTaskId(taskId);
    setActiveTaskId(taskId);
    setAutoShrinkFeedback(shrinkFeedback);
    setCurrentView('tiny-start');
  };

  const handleNextRecommendation = (currentTaskId: string) => {
    setRecentShownIds((prev) => {
      const next = [currentTaskId, ...prev.filter((id) => id !== currentTaskId)];
      // Keep enough history to rotate cleanly across active tasks
      return next.slice(0, Math.max(1, incompleteTasks.length - 1));
    });
  };

  const handleBarrierAction = (
    reason: BarrierReason,
    taskId: string,
    newMinutes?: number
  ) => {
    if (reason === 'too_hard') {
      const target = data.tasks.find((t) => t.id === taskId);
      const firstIncomplete = target?.steps.find((s) => !s.completed);
      let msg = '부담을 덜 수 있도록 가장 작은 첫 행동을 준비했어요.';
      if (firstIncomplete) {
        const res = shrinkStep(taskId, firstIncomplete.id);
        if (res.changed) {
          msg = '지금 바로 시작하기 쉽도록 첫 행동을 한 단계 더 작게 줄였어요.';
        } else if (res.isMinimum) {
          msg = '이미 가장 작은 시작 단위예요. 이 한 가지만 가볍게 시도해 볼까요?';
        }
      }
      handleOpenTinyStart(taskId, msg, 'recommended');
      return;
    }

    if (reason === 'no_time' && newMinutes) {
      updateCheckIn({ availableMinutes: newMinutes });
      setRecentShownIds([]);
      return;
    }

    if (reason === 'cant_focus') {
      if (data.checkIn.energy === 'high') {
        updateCheckIn({ energy: 'medium' });
        setRecentShownIds([]);
      } else if (data.checkIn.energy === 'medium') {
        updateCheckIn({ energy: 'low' });
        setRecentShownIds([]);
      } else {
        // Already at low energy -> shrink step and switch to low-friction Tiny Start
        const target = data.tasks.find((t) => t.id === taskId);
        const firstIncomplete = target?.steps.find((s) => !s.completed);
        if (firstIncomplete) {
          shrinkStep(taskId, firstIncomplete.id);
        }
        handleOpenTinyStart(
          taskId,
          '집중이 어려운 상태에 맞춰, 더 적은 에너지로 손댈 수 있는 아주 작은 행동을 꺼냈어요.',
          'recommended'
        );
      }
      return;
    }

    if (reason === 'not_now') {
      setExcludedIds((prev) => (prev.includes(taskId) ? prev : [...prev, taskId]));
    }
  };

  return (
    <div className="app-shell">
      <Sidebar
        currentView={currentView}
        collapsed={data.sidebarCollapsed}
        activeCount={incompleteTasks.length}
        inProgressCount={inProgressTasks.length}
        onNavigate={handleNavigate}
        onToggleCollapse={toggleSidebar}
      />

      <main className="main-area">
        {storageNotice && (
          <div className="notice-banner" role="alert">
            <span>{storageNotice}</span>
            <button
              type="button"
              className="icon-btn"
              onClick={dismissNotice}
              aria-label="안내 닫기"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {lastDeleted && (
          <div className="notice-banner" role="status">
            <span>‘{lastDeleted.task.title}’ 할 일을 삭제했습니다.</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={undoDelete}>
              실행 취소
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={dismissDeleted}
              aria-label="삭제 안내 닫기"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {activeSession && !(currentView === 'tiny-start' && tinyTaskId === activeSession.taskId) && (
          <SessionMiniBar
            session={activeSession}
            onOpen={() => handleOpenTinyStart(activeSession.taskId)}
            onPause={pauseSession}
            onResume={resumeSession}
          />
        )}

        <div className={`main-scroll ${currentView === 'now' ? 'main-scroll-home' : ''}`}>
          {currentView === 'now' && (
            <NowView
              tasks={data.tasks}
              checkIn={data.checkIn}
              recommendation={recommendation}
              excludedIds={excludedIds}
              personalPattern={personalPattern}
              focusingTaskId={activeSession?.taskId ?? null}
              aiAvailable={aiAvailable}
              onOpenSettings={() => handleNavigate('settings')}
              onOpenAiOrganize={() => {
                handleNavigate('brain-dump');
                setBrainDumpMode('ai');
              }}
              resumeCandidate={resumeCandidate}
              onUpdateCheckIn={updateCheckIn}
              onAddTasks={addTasks}
              onUpdateTask={updateTask}
              onSetStatus={setTaskStatus}
              onDeleteTask={deleteTask}
              onToggleStep={toggleStepCompletedInLibrary}
              onAddStep={addCustomStep}
              onStartTiny={(taskId, method) => handleOpenTinyStart(taskId, null, method ?? 'manual')}
              onRecommendationShown={recordRecommendationShown}
              onNextRecommendation={handleNextRecommendation}
              onBarrierAction={handleBarrierAction}
              onResetExclusions={() => setExcludedIds([])}
              onLoadSamples={loadSampleTasks}
              onOpenBrainDump={() => handleNavigate('brain-dump')}
              onOpenLibrary={() => handleNavigate('library')}
            />
          )}

          {currentView === 'brain-dump' && (
            <BrainDumpView
              key={brainDumpMode}
              initialMode={brainDumpMode}
              aiAvailable={aiAvailable}
              onApplyCheckIn={updateCheckIn}
              onOpenSettings={() => handleNavigate('settings')}
              existingTasks={data.tasks}
              onAddTasks={addTasks}
              onLoadSamples={loadSampleTasks}
              onGoToLibrary={() => handleNavigate('library')}
              onGoToNow={() => handleNavigate('now')}
            />
          )}

          {currentView === 'library' && (
            <LibraryView
              tasks={data.tasks}
              onAddTasks={addTasks}
              onUpdateTask={updateTask}
              onSetStatus={setTaskStatus}
              onDeleteTask={deleteTask}
              onStartTiny={(taskId) => handleOpenTinyStart(taskId)}
              onToggleStep={toggleStepCompletedInLibrary}
              onAddStep={addCustomStep}
              onGoToBrainDump={() => handleNavigate('brain-dump')}
            />
          )}

          {currentView === 'match' && (
            <MatchView
              checkIn={data.checkIn}
              recommendation={recommendation}
              onStartTiny={(taskId) => handleOpenTinyStart(taskId)}
              onNextRecommendation={handleNextRecommendation}
              onBarrierAction={handleBarrierAction}
              onResetExclusions={() => setExcludedIds([])}
              onBackToNow={() => handleNavigate('now')}
              onGoToBrainDump={() => handleNavigate('brain-dump')}
            />
          )}

          {currentView === 'tiny-start' && (
            <TinyStartView
              key={`${tinyTask?.id ?? 'none'}_${autoShrinkFeedback ?? ''}`}
              task={tinyTask}
              autoShrinkFeedback={autoShrinkFeedback}
              onCompleteStep={completeStep}
              onShrinkStep={shrinkStep}
              onEditStepText={editStepText}
              onAddCustomStep={addCustomStep}
              onUpdateEstimatedMinutes={(taskId, minutes) =>
                updateTask(taskId, { estimatedMinutes: minutes })
              }
              onCompleteWholeTask={handleCompleteTask}
              activeSession={activeSession}
              defaultTargetMinutes={personalPattern?.bestFocusUnit ?? null}
              onStartSession={(targetMinutes) => {
                if (tinyTask) {
                  startSession({ taskId: tinyTask.id, targetMinutes, startMethod });
                }
              }}
              onPauseSession={pauseSession}
              onResumeSession={resumeSession}
              onEndSession={endSession}
              onDiscardSession={discardSession}
              onGoToActiveSession={() => {
                if (activeSession) handleOpenTinyStart(activeSession.taskId);
              }}
              onPauseAndGoNow={() => handleNavigate('now')}
              onPickAnother={() => {
                if (tinyTask) {
                  setExcludedIds((prev) =>
                    prev.includes(tinyTask.id) ? prev : [...prev, tinyTask.id]
                  );
                }
                handleNavigate('now');
              }}
              onBackToMatch={() => handleNavigate('now')}
            />
          )}

          {currentView === 'activity' && (
            <InsightsView
              tasks={data.tasks}
              logs={data.logs}
              sessions={data.sessions}
              recommendationEvents={data.recommendationEvents}
              aiAvailable={aiAvailable}
              onOpenSettings={() => handleNavigate('settings')}
              onResumeTask={(taskId) => handleOpenTinyStart(taskId)}
              onGoToNow={() => handleNavigate('now')}
            />
          )}

          {currentView === 'settings' && (
            <SettingsView
              data={data}
              onImportJson={importDataJson}
              onResetAll={resetAllData}
              aiSettings={aiSettings}
              onChangeAiSettings={handleChangeAiSettings}
            />
          )}
        </div>
      </main>
    </div>
  );
}

export default App;
