import { useMemo, useState } from 'react';
import { Play, Sparkles } from 'lucide-react';
import { callAi } from '../ai/client';
import { buildCoachRequest } from '../ai/payloads';
import type { CoachResponse } from '../types/ai';
import type { SessionStartMethod, Task, UserCheckIn } from '../types/mindfit';
import type { PersonalPattern } from '../utils/personalPattern';
import type { RankedTask, RecommendationOutput } from '../utils/recommendation';

interface AiCoachSectionProps {
  ranked: RankedTask[];
  checkIn: UserCheckIn;
  recommendation: RecommendationOutput;
  pattern: PersonalPattern | null;
  aiAvailable: boolean;
  tasks: Task[];
  onAddStep: (taskId: string, text: string) => void;
  onStartTiny: (taskId: string, method?: SessionStartMethod) => void;
  onOpenSettings: () => void;
}

/**
 * AI 실행 코치. 버튼을 눌렀을 때만 호출하고, 실패해도 위쪽의 규칙 기반 추천은 그대로 유지된다.
 * 과제 조건이 바뀌면 부모가 key를 바꿔 이전 결과를 초기화한다.
 */
export function AiCoachSection({
  ranked,
  checkIn,
  recommendation,
  pattern,
  aiAvailable,
  tasks,
  onAddStep,
  onStartTiny,
  onOpenSettings,
}: AiCoachSectionProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CoachResponse | null>(null);
  const [addedSteps, setAddedSteps] = useState<Set<string>>(new Set());

  const build = useMemo(
    () => buildCoachRequest(ranked, checkIn, recommendation, pattern),
    [ranked, checkIn, recommendation, pattern]
  );
  const titleOf = (alias: string) => {
    const id = build.aliasToTaskId[alias];
    return tasks.find((t) => t.id === id)?.title ?? '';
  };

  const ask = async () => {
    setLoading(true);
    setError(null);
    const res = await callAi<CoachResponse>('coach', build.request);
    setLoading(false);
    if (res.ok) setResult(res.data);
    else setError(res.message);
  };

  return (
    <div className="ai-section">
      <div className="ai-section-head">
        <span className="ai-section-title">
          <Sparkles size={14} aria-hidden="true" /> AI 실행 코치
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={ask}
          disabled={loading || !aiAvailable}
          title={aiAvailable ? undefined : '설정에서 AI 기능을 켜고 접근 코드를 입력해 주세요.'}
        >
          {loading ? '생각하는 중…' : result ? '다시 물어보기' : '코치에게 물어보기'}
        </button>
      </div>
      {!aiAvailable && (
        <p className="text-sm-muted">
          AI 기능은 꺼져 있어요. 상위 과제 {Math.min(ranked.length, 5)}개의 제목과 속성이 AI 서비스로 전송돼요.{' '}
          <button type="button" className="link-btn" onClick={onOpenSettings}>
            설정 열기
          </button>
        </p>
      )}
      {error && <p className="ai-error">{error}</p>}

      {result && (
        <div className="ai-result">
          <p className="ai-headline">{result.headline}</p>
          <div className="ai-block">
            <span className="insight-label">지금 할 일</span>
            <strong>{titleOf(result.doNow.alias)}</strong>
            <p>{result.doNow.reason}</p>
            <p className="ai-first-action">2분 첫 행동: {result.doNow.firstAction}</p>
            <div className="meta-row">
              <span className="tag tag-accent">권장 {result.doNow.minutes}분</span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const id = build.aliasToTaskId[result.doNow.alias];
                  if (id) onStartTiny(id, 'recommended');
                }}
              >
                <Play size={12} />
                집중 시작
              </button>
            </div>
          </div>

          {result.canDefer.length > 0 && (
            <div className="ai-block">
              <span className="insight-label">미뤄도 되는 일</span>
              <ul>
                {result.canDefer.map((d) => (
                  <li key={d.alias}>
                    <strong>{titleOf(d.alias)}</strong> — {d.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.strategies.length > 0 && (
            <div className="ai-block">
              <span className="insight-label">실행 전략</span>
              <ul>
                {result.strategies.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          )}

          {result.splitSteps.map((split) => (
            <div key={split.alias} className="ai-block">
              <span className="insight-label">‘{titleOf(split.alias)}’ 세분화 제안</span>
              <ul>
                {split.steps.map((step) => {
                  const key = `${split.alias}:${step}`;
                  return (
                    <li key={key} className="ai-step-row">
                      <span>{step}</span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={addedSteps.has(key)}
                        onClick={() => {
                          const id = build.aliasToTaskId[split.alias];
                          if (!id) return;
                          onAddStep(id, step);
                          setAddedSteps((prev) => new Set(prev).add(key));
                        }}
                      >
                        {addedSteps.has(key) ? '추가됨' : '단계로 추가'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <p className="insight-footnote">AI 제안은 참고용이에요. 마감과 중요도를 우선한 규칙 기반 추천은 위에 그대로 유지돼요.</p>
        </div>
      )}
    </div>
  );
}
