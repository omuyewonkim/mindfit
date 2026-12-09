import { ArrowRight } from 'lucide-react';
import type { ActivityLog, FocusSession, Task } from '../types/mindfit';
import { formatActualDuration, OUTCOME_LABELS } from '../utils/sessions';
import { formatKstTime, getKstToday } from '../utils/date';

interface ActivityViewProps {
  tasks: Task[];
  logs: ActivityLog[];
  sessions: FocusSession[];
  onResumeTask: (taskId: string) => void;
  onGoToNow: () => void;
  /** 나의 인사이트 화면 안에 포함될 때 자체 페이지 헤더를 숨긴다. */
  embedded?: boolean;
}

const LOG_LABELS: Record<ActivityLog['type'], string> = {
  task_started: '최초 착수',
  step_completed: '작은 행동 완료',
  task_completed: '전체 과제 완료',
};

export function ActivityView({
  tasks,
  logs,
  sessions,
  onResumeTask,
  onGoToNow,
  embedded = false,
}: ActivityViewProps) {
  const todayKst = getKstToday();

  const todayStartedTaskIds = new Set(
    logs
      .filter((l) => l.kstDate === todayKst && l.type === 'task_started')
      .map((l) => l.taskId)
  );
  const todayCompletedTaskIds = new Set(
    logs
      .filter((l) => l.kstDate === todayKst && l.type === 'task_completed')
      .map((l) => l.taskId)
  );
  const todayStepsCompleted = logs.filter(
    (l) => l.kstDate === todayKst && l.type === 'step_completed'
  ).length;

  const inProgressTasks = tasks.filter((t) => t.status === 'in_progress');
  const recentLogs = logs.slice(0, 20);
  const recentSessions = [...sessions]
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, 30);

  return (
    <section className="dump-section" aria-labelledby="activity-heading">
      {embedded ? (
        <div className="insight-activity-head">
          <h2 id="activity-heading" className="card-title">실행 기록</h2>
          <p className="text-sm-muted">저장된 집중 세션과 작은 행동 기록을 그대로 확인할 수 있어요.</p>
        </div>
      ) : (
        <div className="page-header">
          <div>
            <p className="page-eyebrow">Activity</p>
            <h1 id="activity-heading" className="page-title">
              실행 기록
            </h1>
            <p className="page-subtitle">
              완벽한 완료만이 아니라, 오늘 작게 시작한 모든 발걸음을 차분하게 남겨둡니다.
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onGoToNow}>
            지금 시작하기
            <ArrowRight size={14} />
          </button>
        </div>
      )}

      <div className="activity-summary-grid">
        <div className="summary-tile">
          <span className="summary-tile-label">오늘 처음 시작한 과제</span>
          <span className="summary-tile-value">{todayStartedTaskIds.size}건</span>
        </div>
        <div className="summary-tile">
          <span className="summary-tile-label">오늘 완료한 작은 행동</span>
          <span className="summary-tile-value">{todayStepsCompleted}회</span>
        </div>
        <div className="summary-tile">
          <span className="summary-tile-label">오늘 전체 완료한 과제</span>
          <span className="summary-tile-value">{todayCompletedTaskIds.size}건</span>
        </div>
      </div>

      <div>
        <h2 className="section-heading">이어서 할 수 있는 진행 중 과제 ({inProgressTasks.length})</h2>
        {inProgressTasks.length === 0 ? (
          <div className="surface-box text-sm-muted">
            현재 진행 중인 과제가 없어요. ‘지금 시작(Now)’에서 부담 없는 한 가지를 골라 시작해 보세요.
          </div>
        ) : (
          <div className="alt-list">
            {inProgressTasks.map((task) => {
              const nextStep = task.steps.find((s) => !s.completed);
              const doneSteps = task.steps.filter((s) => s.completed).length;
              return (
                <div key={task.id} className="alt-row">
                  <div className="min-w-0">
                    <div className="text-strong-14">{task.title}</div>
                    <div className="text-xs-muted mt-3">
                      단계 {doneSteps}/{task.steps.length} 완료
                      {nextStep ? ` · 다음 행동: ${nextStep.text}` : ' · 마무리 단계'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onResumeTask(task.id)}
                  >
                    이어서 하기
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <h2 className="section-heading">집중 세션 기록 ({sessions.length})</h2>
        {recentSessions.length === 0 ? (
          <div className="surface-box text-sm-muted">
            아직 저장된 집중 세션이 없어요. 과제에서 집중을 시작하고 종료하면 실제 실행시간과 결과가 여기에 기록됩니다.
          </div>
        ) : (
          <div className="log-list">
            {recentSessions.map((session) => (
              <div key={session.id} className="log-row">
                <div className="min-w-0">
                  <span
                    className={`tag mr-8 ${session.outcome === 'completed' ? 'tag-accent' : ''}`}
                  >
                    {OUTCOME_LABELS[session.outcome]}
                  </span>
                  <span className="text-strong-14">{session.taskTitle}</span>
                  <span className="text-sm-muted ml-6">
                    — {session.taskCategory ?? '카테고리 미확인'} · 실제 {formatActualDuration(session.actualSeconds)}
                    {session.timeAdjusted ? ' (직접 입력)' : ''}
                  </span>
                </div>
                <span className="text-meta-time">{formatKstTime(session.startedAt)} 시작</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="section-heading">최근 실행 기록</h2>
        {recentLogs.length === 0 ? (
          <div className="surface-box text-sm-muted">
            아직 기록된 실행 내역이 없어요. 첫 작은 행동을 마치고 ‘했어요!’를 누르면 여기에 차곡차곡 쌓입니다.
          </div>
        ) : (
          <div className="log-list">
            {recentLogs.map((log) => (
              <div key={log.id} className="log-row">
                <div className="min-w-0">
                  <span
                    className={`tag mr-8 ${log.type === 'task_completed' || log.type === 'task_started' ? 'tag-accent' : ''}`}
                  >
                    {LOG_LABELS[log.type]}
                  </span>
                  <span className="text-strong-14">{log.taskTitle}</span>
                  {log.detail && (
                    <span className="text-sm-muted ml-6">
                      — {log.detail}
                    </span>
                  )}
                </div>
                <span className="text-meta-time">
                  {formatKstTime(log.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
