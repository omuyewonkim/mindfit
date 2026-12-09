import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { callAi } from '../ai/client';
import { buildInterpretRequest } from '../ai/payloads';
import type { InterpretResponse } from '../types/ai';
import { INSIGHT_MIN_RECORDS, PERIOD_LABELS, type InsightPeriod, type InsightStats } from '../utils/insights';
import type { PersonalInsight } from '../utils/insightText';

interface AiInsightPanelProps {
  stats: InsightStats;
  period: InsightPeriod;
  ruleInsights: PersonalInsight[];
  aiAvailable: boolean;
  /** 예시 데이터 미리보기 중에는 AI로 보내지 않는다. */
  isExample: boolean;
  onOpenSettings: () => void;
}

/** AI 개인 인사이트 해석. 계산된 통계 요약만 보내고, 응답의 숫자는 서버가 검증한다. */
export function AiInsightPanel({ stats, period, ruleInsights, aiAvailable, isExample, onOpenSettings }: AiInsightPanelProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InterpretResponse | null>(null);

  const enoughData = stats.sessionCount >= INSIGHT_MIN_RECORDS;
  const disabledReason = isExample
    ? '예시 데이터는 AI로 보내지 않아요.'
    : !enoughData
      ? `기록이 ${INSIGHT_MIN_RECORDS}건 이상 쌓이면 사용할 수 있어요.`
      : !aiAvailable
        ? '설정에서 AI 기능을 켜고 접근 코드를 입력해 주세요.'
        : null;

  const run = async () => {
    setLoading(true);
    setError(null);
    const payload = buildInterpretRequest(
      stats,
      ruleInsights.map((r) => `${r.finding} ${r.evidence}`),
      PERIOD_LABELS[period]
    );
    const res = await callAi<InterpretResponse>('interpret-insights', payload);
    setLoading(false);
    if (res.ok) setResult(res.data);
    else setError(res.message);
  };

  return (
    <div className="dashboard-card ai-section ai-section-card">
      <div className="ai-section-head">
        <span className="ai-section-title">
          <Sparkles size={14} aria-hidden="true" /> AI 해석
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={run}
          disabled={loading || disabledReason !== null}
          title={disabledReason ?? undefined}
        >
          {loading ? '해석하는 중…' : result ? '다시 해석하기' : 'AI로 해석하기'}
        </button>
      </div>
      {disabledReason && (
        <p className="text-sm-muted">
          {disabledReason}{' '}
          {!isExample && enoughData && !aiAvailable && (
            <button type="button" className="link-btn" onClick={onOpenSettings}>
              설정 열기
            </button>
          )}
        </p>
      )}
      {error && <p className="ai-error">{error}</p>}
      {result && (
        <div className="ai-result">
          <p className="ai-headline">{result.summary}</p>
          {result.findings.length > 0 && (
            <ul>
              {result.findings.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          )}
          <div className="ai-block">
            <span className="insight-label">다음 실행에 적용해 보기</span>
            <ul>
              {result.strategies.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
          <p className="insight-footnote">
            위 통계 수치만 근거로 한 잠정적인 해석이에요. 새 수치를 계산하지 않았고, 실제 집중력이나 원인을 뜻하지 않아요.
          </p>
        </div>
      )}
    </div>
  );
}
