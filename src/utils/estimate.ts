import type { Task } from '../types/mindfit';

/**
 * 예상시간을 사용자가 직접 정했는지 여부.
 * 기존 데이터(필드 없음)는 기본값 30분이면 '추정'으로 간주한다.
 */
export function isEstimateUnconfirmed(task: Task): boolean {
  if (task.estimateConfirmed !== undefined) return !task.estimateConfirmed;
  return task.estimatedMinutes === 30;
}
