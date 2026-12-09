import type { MindFitData, Task, UserCheckIn } from '../src/types/mindfit.ts';
import { getKstToday } from '../src/utils/date.ts';
import { getDefaultMindFitData } from '../src/utils/storage.ts';

let seq = 0;

export function dayOffset(days: number): string {
  return getKstToday(new Date(Date.now() + days * 864e5));
}

export function mkTask(title: string, overrides: Partial<Task> = {}): Task {
  seq += 1;
  return {
    id: `t${seq}`,
    title,
    category: '개인',
    dueDate: null,
    estimatedMinutes: 30,
    requiredFocus: 'medium',
    importance: 'medium',
    memo: '',
    status: 'todo',
    steps: [],
    createdAt: `2026-01-01T00:00:${String(seq % 60).padStart(2, '0')}Z`,
    startedAt: null,
    completedAt: null,
    lastTouchedAt: null,
    ...overrides,
  };
}

export function checkIn(energy: UserCheckIn['energy'], availableMinutes: number): UserCheckIn {
  return { energy, availableMinutes, scope: '전체' };
}

export function dataWith(tasks: Task[]): MindFitData {
  return { ...getDefaultMindFitData(), tasks };
}
