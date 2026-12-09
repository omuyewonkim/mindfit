import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActivityLog,
  EnergyLevel,
  Importance,
  MindFitData,
  RecommendationEvent,
  SessionOutcome,
  Task,
  TaskCategory,
  TaskFilterScope,
  TaskStatus,
  TinyStep,
  UserCheckIn,
} from '../types/mindfit';
import { getKstToday } from '../utils/date';
import { createId, generateTinySteps, getSmallerStep } from '../utils/scaffolding';
import {
  addExposuresInData,
  discardSessionInData,
  endSessionInData,
  pauseSessionInData,
  resumeSessionInData,
  startSessionInData,
  type EndSessionOptions,
  type ExposureItem,
  type StartSessionParams,
} from '../utils/sessions';
import {
  createSampleTasks,
  getDefaultMindFitData,
  loadMindFitData,
  parseBackupJson,
  saveMindFitData,
  STORAGE_KEY,
} from '../utils/storage';

export interface NewTaskDraft {
  title: string;
  category?: TaskCategory;
  dueDate?: string | null;
  estimatedMinutes?: number;
  estimateConfirmed?: boolean;
  requiredFocus?: EnergyLevel;
  importance?: Importance;
  memo?: string;
}

export function useMindFitStore() {
  const [initialResult] = useState(() => loadMindFitData());
  const [data, setData] = useState<MindFitData>(initialResult.data);
  const [storageNotice, setStorageNotice] = useState<string | null>(initialResult.error);

  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const persistBlockedRef = useRef(initialResult.persistBlocked);
  const [lastDeleted, setLastDeleted] = useState<{
    task: Task;
    index: number;
    wasActive: boolean;
  } | null>(null);

  useEffect(() => {
    if (persistBlockedRef.current) return;
    const err = saveMindFitData(data);
    if (err) {
      queueMicrotask(() => setStorageNotice(err));
    }
  }, [data]);

  const dismissNotice = useCallback(() => setStorageNotice(null), []);

  const updateCheckIn = useCallback((patch: Partial<UserCheckIn>) => {
    setData((prev) => ({
      ...prev,
      checkIn: { ...prev.checkIn, ...patch },
    }));
  }, []);

  const toggleSidebar = useCallback(() => {
    setData((prev) => ({
      ...prev,
      sidebarCollapsed: !prev.sidebarCollapsed,
    }));
  }, []);

  const setActiveTaskId = useCallback((taskId: string | null) => {
    setData((prev) => ({
      ...prev,
      activeTaskId: taskId,
    }));
  }, []);

  const addTasks = useCallback((drafts: NewTaskDraft[]): Task[] => {
    const nowIso = new Date().toISOString();
    const created: Task[] = drafts
      .map((d) => d.title.trim())
      .filter(Boolean)
      .map((trimmedTitle, idx) => {
        const draft = drafts[idx];
        return {
          id: createId('task'),
          title: trimmedTitle,
          category: draft.category ?? '미분류',
          dueDate: draft.dueDate ?? null,
          estimatedMinutes:
            draft.estimatedMinutes && draft.estimatedMinutes > 0 ? draft.estimatedMinutes : 30,
          estimateConfirmed:
            draft.estimateConfirmed ??
            (draft.estimatedMinutes !== undefined && draft.estimatedMinutes !== 30),
          requiredFocus: draft.requiredFocus ?? 'medium',
          importance: draft.importance ?? 'medium',
          memo: draft.memo?.trim() ?? '',
          status: 'todo' as TaskStatus,
          steps: generateTinySteps(trimmedTitle),
          createdAt: nowIso,
          startedAt: null,
          completedAt: null,
          lastTouchedAt: null,
        };
      });

    if (created.length === 0) return [];

    setData((prev) => ({
      ...prev,
      tasks: [...created, ...prev.tasks],
    }));

    return created;
  }, []);

  const updateTask = useCallback((taskId: string, patch: Partial<Task>) => {
    if (typeof patch.title === 'string') {
      const trimmedTitle = patch.title.trim();
      if (!trimmedTitle) return; // 빈 제목은 저장하지 않는다.
      patch = { ...patch, title: trimmedTitle };
    }
    if (typeof patch.estimatedMinutes === 'number') {
      patch = { ...patch, estimateConfirmed: true };
    }
    const nowIso = new Date().toISOString();
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((task) => {
        if (task.id !== taskId) return task;
        const nextTask: Task = {
          ...task,
          ...patch,
          lastTouchedAt: nowIso,
        };
        return nextTask;
      }),
    }));
  }, []);

  const deleteTask = useCallback(
    (taskId: string) => {
      const index = data.tasks.findIndex((t) => t.id === taskId);
      if (index === -1) return;
      setLastDeleted({
        task: data.tasks[index],
        index,
        wasActive: data.activeTaskId === taskId,
      });
      setData((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== taskId),
        activeTaskId: prev.activeTaskId === taskId ? null : prev.activeTaskId,
      }));
    },
    [data.tasks, data.activeTaskId]
  );

  const undoDelete = useCallback(() => {
    if (!lastDeleted) return;
    const { task, index, wasActive } = lastDeleted;
    setData((prev) => {
      if (prev.tasks.some((t) => t.id === task.id)) return prev;
      const tasks = [...prev.tasks];
      tasks.splice(Math.min(index, tasks.length), 0, task);
      return { ...prev, tasks, activeTaskId: wasActive ? task.id : prev.activeTaskId };
    });
    setLastDeleted(null);
  }, [lastDeleted]);

  const dismissDeleted = useCallback(() => setLastDeleted(null), []);

  const completeStep = useCallback((taskId: string, stepId: string) => {
    const now = new Date();
    const nowIso = now.toISOString();
    const kstDate = getKstToday(now);

    setData((prev) => {
      const targetTask = prev.tasks.find((t) => t.id === taskId);
      if (!targetTask) return prev;

      const targetStep = targetTask.steps.find((s) => s.id === stepId);
      if (!targetStep || targetStep.completed) return prev;

      const isFirstStart =
        targetTask.startedAt === null &&
        !prev.logs.some((l) => l.type === 'task_started' && l.taskId === taskId);

      const newLogs: ActivityLog[] = [];
      if (isFirstStart) {
        newLogs.push({
          id: createId('log'),
          type: 'task_started',
          taskId,
          taskTitle: targetTask.title,
          timestamp: nowIso,
          kstDate,
        });
      }

      newLogs.push({
        id: createId('log'),
        type: 'step_completed',
        taskId,
        taskTitle: targetTask.title,
        detail: targetStep.text,
        timestamp: nowIso,
        kstDate,
      });

      return {
        ...prev,
        activeTaskId: taskId,
        activeSession:
          prev.activeSession && prev.activeSession.taskId === taskId
            ? { ...prev.activeSession, stepsCompleted: prev.activeSession.stepsCompleted + 1 }
            : prev.activeSession,
        logs: [...newLogs, ...prev.logs],
        tasks: prev.tasks.map((t) => {
          if (t.id !== taskId) return t;
          return {
            ...t,
            status: t.status === 'done' ? 'done' : 'in_progress',
            startedAt: t.startedAt ?? nowIso,
            lastTouchedAt: nowIso,
            steps: t.steps.map((s) => (s.id === stepId ? { ...s, completed: true } : s)),
          };
        }),
      };
    });
  }, []);

  const shrinkStep = useCallback(
    (taskId: string, stepId: string): { changed: boolean; isMinimum: boolean } => {
      let result = { changed: false, isMinimum: false };

      setData((prev) => {
        const targetTask = prev.tasks.find((t) => t.id === taskId);
        if (!targetTask) return prev;

        const stepIndex = targetTask.steps.findIndex((s) => s.id === stepId);
        if (stepIndex === -1) return prev;

        const step = targetTask.steps[stepIndex];
        const shrinkOutcome = getSmallerStep(step, stepIndex, targetTask.title);

        if (shrinkOutcome.isMinimum) {
          result = { changed: false, isMinimum: true };
          return prev;
        }

        result = { changed: true, isMinimum: false };
        const nowIso = new Date().toISOString();

        return {
          ...prev,
          tasks: prev.tasks.map((t) => {
            if (t.id !== taskId) return t;
            return {
              ...t,
              lastTouchedAt: nowIso,
              steps: t.steps.map((s) =>
                s.id === stepId
                  ? {
                      ...s,
                      text: shrinkOutcome.nextText,
                      shrinkLevel: shrinkOutcome.nextLevel,
                    }
                  : s
              ),
            };
          }),
        };
      });

      return result;
    },
    []
  );

  const editStepText = useCallback((taskId: string, stepId: string, newText: string) => {
    const trimmed = newText.trim();
    if (!trimmed) return;
    const nowIso = new Date().toISOString();

    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== taskId) return t;
        return {
          ...t,
          lastTouchedAt: nowIso,
          steps: t.steps.map((s) => (s.id === stepId ? { ...s, text: trimmed } : s)),
        };
      }),
    }));
  }, []);

  const addCustomStep = useCallback((taskId: string, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const nowIso = new Date().toISOString();
    const newStep: TinyStep = {
      id: createId('step'),
      text: trimmed,
      baseText: trimmed,
      completed: false,
      shrinkLevel: 0,
    };

    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              lastTouchedAt: nowIso,
              steps: [...t.steps, newStep],
            }
          : t
      ),
    }));
  }, []);

  const toggleStepCompletedInLibrary = useCallback((taskId: string, stepId: string) => {
    const nowIso = new Date().toISOString();
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== taskId) return t;
        return {
          ...t,
          lastTouchedAt: nowIso,
          steps: t.steps.map((s) => (s.id === stepId ? { ...s, completed: !s.completed } : s)),
        };
      }),
    }));
  }, []);

  const completeWholeTask = useCallback((taskId: string) => {
    const now = new Date();
    const nowIso = now.toISOString();
    const kstDate = getKstToday(now);

    setData((prev) => {
      const targetTask = prev.tasks.find((t) => t.id === taskId);
      if (!targetTask || targetTask.status === 'done') return prev;

      const completionLog: ActivityLog = {
        id: createId('log'),
        type: 'task_completed',
        taskId,
        taskTitle: targetTask.title,
        timestamp: nowIso,
        kstDate,
      };

      return {
        ...prev,
        activeTaskId: prev.activeTaskId === taskId ? null : prev.activeTaskId,
        logs: [completionLog, ...prev.logs],
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: 'done',
                completedAt: nowIso,
                lastTouchedAt: nowIso,
              }
            : t
        ),
      };
    });
  }, []);

  const setTaskStatus = useCallback((taskId: string, status: TaskStatus) => {
    const now = new Date();
    const nowIso = now.toISOString();
    const kstDate = getKstToday(now);

    setData((prev) => {
      const targetTask = prev.tasks.find((t) => t.id === taskId);
      if (!targetTask || targetTask.status === status) return prev;

      const addedLogs: ActivityLog[] = [];
      let nextStartedAt = targetTask.startedAt;
      let nextCompletedAt = targetTask.completedAt;

      if (status === 'in_progress' && !targetTask.startedAt) {
        nextStartedAt = nowIso;
        if (!prev.logs.some((l) => l.type === 'task_started' && l.taskId === taskId)) {
          addedLogs.push({
            id: createId('log'),
            type: 'task_started',
            taskId,
            taskTitle: targetTask.title,
            timestamp: nowIso,
            kstDate,
          });
        }
      }

      if (status === 'done') {
        nextCompletedAt = nowIso;
        addedLogs.push({
          id: createId('log'),
          type: 'task_completed',
          taskId,
          taskTitle: targetTask.title,
          timestamp: nowIso,
          kstDate,
        });
      } else {
        nextCompletedAt = null;
      }

      return {
        ...prev,
        activeTaskId:
          status === 'done' && prev.activeTaskId === taskId ? null : prev.activeTaskId,
        logs: [...addedLogs, ...prev.logs],
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status,
                startedAt: nextStartedAt,
                completedAt: nextCompletedAt,
                lastTouchedAt: nowIso,
              }
            : t
        ),
      };
    });
  }, []);

  /** 진행 중인 세션이 없을 때만 시작한다. 시작했으면 true. */
  const startSession = useCallback((params: StartSessionParams): boolean => {
    if (dataRef.current.activeSession) return false;
    setData((prev) => startSessionInData(prev, params));
    return true;
  }, []);

  const pauseSession = useCallback(() => setData((prev) => pauseSessionInData(prev)), []);
  const resumeSession = useCallback(() => setData((prev) => resumeSessionInData(prev)), []);
  const discardSession = useCallback(() => setData((prev) => discardSessionInData(prev)), []);
  const endSession = useCallback(
    (outcome: SessionOutcome, options?: EndSessionOptions) =>
      setData((prev) => endSessionInData(prev, outcome, new Date(), options)),
    []
  );
  const recordRecommendationShown = useCallback(
    (mode: RecommendationEvent['mode'], items: ExposureItem[]) =>
      setData((prev) => addExposuresInData(prev, mode, items)),
    []
  );

  const loadSampleTasks = useCallback(() => {
    const samples = createSampleTasks();
    setData((prev) => ({
      ...prev,
      tasks: [...samples, ...prev.tasks],
    }));
  }, []);

  const importDataJson = useCallback((jsonText: string): { ok: boolean; message: string } => {
    const result = parseBackupJson(jsonText);
    if (!result.ok) return { ok: false, message: result.message };

    // 복원 직전의 현재 데이터를 별도 키에 보관해 실수로 덮어써도 되돌릴 수 있게 한다.
    try {
      window.localStorage.setItem(
        `${STORAGE_KEY}_before_import`,
        window.localStorage.getItem(STORAGE_KEY) ?? JSON.stringify(data)
      );
    } catch {
      return {
        ok: false,
        message: '복원 전 현재 데이터를 보관하지 못해 복원하지 않았습니다. 저장 공간을 확인해 주세요.',
      };
    }

    persistBlockedRef.current = false;
    setData(result.data);
    setLastDeleted(null);
    const skippedNote = result.skipped > 0 ? ` (읽을 수 없는 항목 ${result.skipped}개 제외)` : '';
    return {
      ok: true,
      message: `할 일 ${result.data.tasks.length}개와 실행 기록 ${result.data.logs.length}건을 복원했습니다.${skippedNote}`,
    };
  }, [data]);

  const resetAllData = useCallback(() => {
    setData(getDefaultMindFitData());
  }, []);

  const updateCheckInScope = useCallback((scope: TaskFilterScope) => {
    updateCheckIn({ scope });
  }, [updateCheckIn]);

  return {
    data,
    storageNotice,
    dismissNotice,
    updateCheckIn,
    updateCheckInScope,
    toggleSidebar,
    setActiveTaskId,
    addTasks,
    updateTask,
    deleteTask,
    lastDeleted,
    undoDelete,
    dismissDeleted,
    completeStep,
    shrinkStep,
    editStepText,
    addCustomStep,
    toggleStepCompletedInLibrary,
    completeWholeTask,
    setTaskStatus,
    startSession,
    pauseSession,
    resumeSession,
    discardSession,
    endSession,
    recordRecommendationShown,
    loadSampleTasks,
    importDataJson,
    resetAllData,
  };
}
