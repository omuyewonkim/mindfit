import { useMemo, useState } from 'react';
import { BarChart3, Brain, Clock, Eye, Flame, Gauge, Layers, PieChart, Sparkles, Target, X, Zap } from 'lucide-react';
import type { ActivityLog, FocusSession, RecommendationEvent, Task } from '../types/mindfit';
import { buildExampleInput, EXAMPLE_DATA_LABEL } from '../utils/insightExample';
import { generateInsights, formatSeconds, TENTATIVE_NOTE } from '../utils/insightText';
import {
  computeInsights,
  INSIGHT_MIN_RECORDS,
  PERIOD_LABELS,
  type InsightPeriod,
  type TrendBucket,
} from '../utils/insights';
import { ActivityView } from './ActivityView';
import { AiInsightPanel } from './AiInsightPanel';
import { categoryColor } from '../utils/chartColors';
import {
  Donut,
  Heatmap,
  MiniBars,
  OutcomeBar,
  OutcomeLegend,
} from './InsightCharts';

interface InsightsViewProps {
  tasks: Task[];
  logs: ActivityLog[];
  sessions: FocusSession[];
  recommendationEvents: RecommendationEvent[];
  onResumeTask: (taskId: string) => void;
  onGoToNow: () => void;
  aiAvailable: boolean;
  onOpenSettings: () => void;
}

const ENERGY_LABEL: Record<string, string> = {
  low: '🪫 낮음',
  medium: '🙂 보통',
  high: '⚡ 높음',
  unknown: '에너지 미기록',
};
const MODE_LABEL: Record<string, string> = {
  all: '전체',
  now: '지금 할 일',
  top3: '우선순위 3개',
  plan: '하루 계획',
};

const pct = (v: number | null) => (v === null ? '-' : `${Math.round(v)}%`);

function Collecting({ current, need = INSIGHT_MIN_RECORDS, unit = '건', hint }: { current: number; need?: number; unit?: string; hint?: string }) {
  return (
    <div className="collecting-note">
      <span className="collecting-badge">기록 수집 중</span>
      <p>
        현재 {current}
        {unit} · 비교하려면 항목별로 최소 {need}
        {unit}이 필요해요.{hint ? ` ${hint}` : ''}
      </p>
    </div>
  );
}

function InsightCard({
  icon,
  tone,
  title,
  purpose,
  children,
  wide,
}: {
  icon: React.ReactNode;
  tone: 'blue' | 'emerald' | 'amber';
  title: string;
  purpose: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <section className={`dashboard-card insight-card ${wide ? 'insight-card-wide' : ''}`}>
      <div className="card-title-group">
        <span className={`feature-icon feature-icon-${tone}`} aria-hidden="true">
          {icon}
        </span>
        <div>
          <h2 className="card-title">{title}</h2>
          <p className="insight-purpose">{purpose}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

export function InsightsView({
  tasks,
  logs,
  sessions,
  recommendationEvents,
  onResumeTask,
  onGoToNow,
  aiAvailable,
  onOpenSettings,
}: InsightsViewProps) {
  const [period, setPeriod] = useState<InsightPeriod>('30d');
  const [showExample, setShowExample] = useState(false);

  // 예시 데이터는 이 화면의 메모리에서만 쓰이며 저장·추천에 반영되지 않는다.
  const exampleInput = useMemo(() => (showExample ? buildExampleInput() : null), [showExample]);
  const input = useMemo(
    () => exampleInput ?? { sessions, tasks, recommendationEvents },
    [exampleInput, sessions, tasks, recommendationEvents]
  );
  const stats = useMemo(() => computeInsights(input, period), [input, period]);
  const insights = useMemo(() => generateInsights(stats), [stats]);

  const totalForConv = stats.conversion.find((c) => c.mode === 'all')!;
  const hasSessions = stats.sessionCount > 0;
  const needMore = stats.sessionCount < INSIGHT_MIN_RECORDS;

  const trendTitle = (b: TrendBucket) =>
    b.sessions === 0 ? `${b.label}: 기록 없음` : `${b.label}: ${formatSeconds(b.seconds)} · 세션 ${b.sessions}건 · 완료 ${b.completed}건`;

  return (
    <section className="home-dashboard insights-page" aria-labelledby="insights-heading">
      <header className="home-header">
        <div className="home-header-title-wrap">
          <span className="feature-icon feature-icon-blue" aria-hidden="true">
            <BarChart3 size={16} strokeWidth={2.1} />
          </span>
          <div>
            <h1 id="insights-heading" className="page-title">나의 인사이트</h1>
            <p className="page-subtitle">
              {PERIOD_LABELS[period]} · 분석에 사용된 실행 세션 {stats.sessionCount}건
              {stats.excludedCount > 0 && ` · 제외된 기록 ${stats.excludedCount}건(미래 시각·비정상적으로 긴 시간)`}
            </p>
          </div>
        </div>
        <div className="meta-row">
          <div className="segmented-control" role="tablist" aria-label="분석 기간">
            {(Object.keys(PERIOD_LABELS) as InsightPeriod[]).map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={period === p}
                className={`segment-btn ${period === p ? 'active' : ''}`}
                onClick={() => setPeriod(p)}
              >
                {PERIOD_LABELS[p]}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowExample((v) => !v)}>
            <Eye size={14} />
            {showExample ? '예시 데이터 끄기' : '예시 데이터 미리보기'}
          </button>
        </div>
      </header>

      {showExample && (
        <div className="alert-box warn row-between" role="status">
          <span>
            <strong>{EXAMPLE_DATA_LABEL} 미리보기</strong> · 화면 구성을 보여주기 위한 가상의 기록이에요. 실제 기록이 아니며
            저장되거나 추천에 반영되지 않아요.
          </span>
          <button type="button" className="icon-btn" onClick={() => setShowExample(false)} aria-label="예시 데이터 닫기">
            <X size={15} />
          </button>
        </div>
      )}

      {/* 주요 발견 */}
      <section className="dashboard-card insight-hero">
        <div className="card-title-group">
          <span className="feature-icon feature-icon-amber" aria-hidden="true">
            <Sparkles size={15} strokeWidth={2.1} />
          </span>
          <h2 className="card-title">나에 대한 새로운 발견</h2>
          {showExample && <span className="tag tag-accent">{EXAMPLE_DATA_LABEL}</span>}
        </div>
        {insights.main ? (
          <div className="insight-hero-body">
            <p className="insight-finding">{insights.main.finding}</p>
            <div className="insight-hero-grid">
              <div>
                <span className="insight-label">근거</span>
                <p>{insights.main.evidence}</p>
              </div>
              <div>
                <span className="insight-label">다음 실행에 적용해 보기</span>
                <p>{insights.main.strategy}</p>
              </div>
            </div>
            {insights.others.length > 0 && (
              <ul className="insight-others">
                {insights.others.map((o) => (
                  <li key={o.id}>
                    <strong>{o.finding}</strong> <span>{o.evidence}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="insight-hero-body">
            <p className="insight-finding insight-finding-muted">
              {hasSessions ? '아직 뚜렷한 패턴을 말하기엔 기록이 부족해요.' : '아직 분석할 실행 기록이 없어요.'}
            </p>
            <Collecting
              current={stats.sessionCount}
              hint="시간대·에너지·집중 단위 등 비교 항목마다 기록이 쌓이면 잠정적인 발견을 알려드려요."
            />
            <div className="meta-row">
              <button type="button" className="btn btn-primary btn-sm" onClick={onGoToNow}>
                홈에서 첫 실행 시작
              </button>
            </div>
          </div>
        )}
      </section>

      <AiInsightPanel
        key={`${period}:${stats.sessionCount}:${showExample}`}
        stats={stats}
        period={period}
        ruleInsights={[...(insights.main ? [insights.main] : []), ...insights.others]}
        aiAvailable={aiAvailable}
        isExample={showExample}
        onOpenSettings={onOpenSettings}
      />

      {/* 요약 지표 */}
      <div className="insight-summary-grid">
        <div className="summary-tile">
          <span className="summary-tile-label"><Clock size={13} /> 기록된 누적 실행시간</span>
          <span className="summary-tile-value">{hasSessions ? formatSeconds(stats.totalSeconds) : '기록 없음'}</span>
        </div>
        <div className="summary-tile">
          <span className="summary-tile-label"><Target size={13} /> 완료한 과제</span>
          <span className="summary-tile-value">{hasSessions ? `${stats.completedTaskCount}개` : '기록 없음'}</span>
        </div>
        <div className="summary-tile">
          <span className="summary-tile-label"><Flame size={13} /> 실행 세션</span>
          <span className="summary-tile-value">{stats.sessionCount}건</span>
        </div>
        <div className="summary-tile">
          <span className="summary-tile-label"><Gauge size={13} /> 목표 달성률이 높은 집중 단위</span>
          <span className="summary-tile-value">
            {stats.bestFocusUnit
              ? `${stats.bestFocusUnit.targetMinutes}분 · ${pct(stats.bestFocusUnit.reachedPct)}`
              : '기록 수집 중'}
          </span>
        </div>
      </div>

      <div className="insight-grid">
        {/* A */}
        <InsightCard
          icon={<Clock size={15} />}
          tone="blue"
          title="시간대별 실행 결과"
          purpose="언제 시작한 세션이 과제 완료로 이어졌는지 비교해요."
        >
          {!hasSessions ? (
            <Collecting current={0} />
          ) : (
            <>
              <div className="stack-rows">
                {stats.timeSlots.map((t) => (
                  <div key={t.id} className="stack-row">
                    <div className="stack-row-head">
                      <span className="stack-row-title">
                        {t.label} <small>{t.range}</small>
                      </span>
                      <span className="stack-row-meta">
                        {t.total === 0 ? (
                          '기록 없음'
                        ) : (
                          <>
                            세션 {t.total}건 · 완료 {t.completed} · 일부 {t.partial} · 중단 {t.stopped}
                            {t.total < INSIGHT_MIN_RECORDS && <span className="tag">수집 중</span>}
                          </>
                        )}
                      </span>
                    </div>
                    <OutcomeBar counts={t} />
                    {t.total > 0 && <span className="stack-row-pct">세션별 과제 완료 비율 {pct(t.completedPct)}</span>}
                  </div>
                ))}
              </div>
              <OutcomeLegend />
              {needMore && <Collecting current={stats.sessionCount} />}
              <p className="insight-footnote">세션 기준 집계예요. 한 과제를 여러 세션에 나눠 했다면 각각 별도 세션으로 계산되며 고유 과제의 완료율이 아니에요.</p>
            </>
          )}
        </InsightCard>

        {/* B */}
        <InsightCard
          icon={<PieChart size={15} />}
          tone="emerald"
          title="카테고리별 실행시간"
          purpose="기록된 실행시간이 어떤 카테고리에 쓰였는지 보여줘요."
        >
          {stats.categories.length === 0 ? (
            <Collecting current={stats.sessionCount} />
          ) : (
            <div className="donut-layout">
              <Donut
                items={stats.categories}
                centerTop={formatSeconds(stats.totalSeconds)}
                centerBottom={`${PERIOD_LABELS[period]} 기록`}
              />
              <ul className="category-list">
                {stats.categories.map((c, i) => (
                  <li key={c.category}>
                    <i style={{ background: categoryColor(i, c.category) }} />
                    <span className="category-name">{c.category}</span>
                    <span className="category-time">{formatSeconds(c.seconds)}</span>
                    <span className="category-pct">{pct(c.pct)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="insight-footnote">이 앱에 기록된 실행시간만 집계해요. 전체 생활시간이나 업무시간이 아니에요.</p>
        </InsightCard>

        {/* C */}
        <InsightCard
          icon={<Target size={15} />}
          tone="amber"
          title="나에게 적합한 집중 단위"
          purpose="설정한 목표 시간별로 목표 시간까지 이어간 비율을 비교해요."
        >
          {stats.focusUnits.length === 0 ? (
            <Collecting current={0} hint="타이머 목표 시간을 정하고 집중한 세션만 비교해요." />
          ) : (
            <>
              <div className="stack-rows">
                {stats.focusUnits.map((u) => (
                  <div key={u.targetMinutes} className="stack-row">
                    <div className="stack-row-head">
                      <span className="stack-row-title">{u.targetMinutes}분 목표</span>
                      <span className="stack-row-meta">
                        세션 {u.sessions}건 중 {u.reached}건 도달
                        {!u.enough && <span className="tag">수집 중</span>}
                      </span>
                    </div>
                    <div className="single-bar" aria-hidden="true">
                      <div className="single-bar-fill" style={{ width: `${u.reachedPct ?? 0}%` }} />
                    </div>
                    <span className="stack-row-pct">목표 시간 도달 {pct(u.reachedPct)}</span>
                  </div>
                ))}
              </div>
              <p className="insight-suggestion">
                {stats.bestFocusUnit
                  ? `기록상 ${stats.bestFocusUnit.targetMinutes}분 단위의 도달 비율이 상대적으로 높아요.`
                  : '비교할 만큼 기록이 쌓이지 않았거나 단위 간 차이가 뚜렷하지 않아 아직 제안하지 않아요.'}
              </p>
              <p className="insight-footnote">목표 시간 도달은 과제 완료와 다른 지표예요. 타이머 없이 한 세션은 제외했어요.</p>
            </>
          )}
        </InsightCard>

        {/* D */}
        <InsightCard
          icon={<Zap size={15} />}
          tone="amber"
          title="에너지와 실행 결과"
          purpose="시작할 때 고른 에너지와 실행 결과의 관찰된 관계를 보여줘요."
        >
          {!hasSessions ? (
            <Collecting current={0} />
          ) : (
            <>
              <div className="stack-rows">
                {stats.energy
                  .filter((e) => e.total > 0 || e.energy !== 'unknown')
                  .map((e) => (
                    <div key={e.energy} className="stack-row">
                      <div className="stack-row-head">
                        <span className="stack-row-title">{ENERGY_LABEL[e.energy]}</span>
                        <span className="stack-row-meta">
                          {e.total === 0 ? (
                            '기록 없음'
                          ) : (
                            <>
                              세션 {e.total}건 · 완료 {pct(e.completedPct)} · 일부 {pct(e.partialPct)} · 중단 {pct(e.stoppedPct)}
                              {e.total < INSIGHT_MIN_RECORDS && <span className="tag">수집 중</span>}
                            </>
                          )}
                        </span>
                      </div>
                      <OutcomeBar counts={e} />
                    </div>
                  ))}
              </div>
              <OutcomeLegend />
              <p className="insight-footnote">스스로 선택한 컨디션과 결과 사이에 관찰된 관계예요. 원인이나 실제 집중력을 뜻하지 않아요.</p>
            </>
          )}
        </InsightCard>

        {/* E */}
        <InsightCard
          icon={<Brain size={15} />}
          tone="blue"
          title="예상시간과 실제 기록시간"
          purpose="완료한 과제의 예상시간과 기록된 누적 실행시간을 비교해요."
        >
          {stats.estimate.tasks === 0 ? (
            <Collecting
              current={0}
              unit="개"
              hint="예상시간을 직접 정하고 완료한 과제만 비교해요."
            />
          ) : (
            <>
              <div className="estimate-grid">
                <div>
                  <span className="insight-label">분석 대상 과제</span>
                  <strong>{stats.estimate.tasks}개</strong>
                </div>
                <div>
                  <span className="insight-label">실제/예상 (중앙값)</span>
                  <strong>{stats.estimate.medianRatio?.toFixed(1)}배</strong>
                </div>
                <div>
                  <span className="insight-label">실제/예상 (평균)</span>
                  <strong>{stats.estimate.meanRatio?.toFixed(1)}배</strong>
                </div>
                <div>
                  <span className="insight-label">중앙값 예상 → 실제</span>
                  <strong>
                    {Math.round(stats.estimate.medianEstimatedMinutes ?? 0)}분 → {Math.round(stats.estimate.medianActualMinutes ?? 0)}분
                  </strong>
                </div>
              </div>
              {stats.estimate.tasks < INSIGHT_MIN_RECORDS && (
                <Collecting current={stats.estimate.tasks} unit="개" hint="아직은 참고용 수치예요." />
              )}
            </>
          )}
          {stats.estimate.excludedUnconfirmed > 0 && (
            <p className="insight-footnote">예상시간이 확정되지 않은 과제 {stats.estimate.excludedUnconfirmed}개는 제외했어요.</p>
          )}
          <p className="insight-footnote">같은 과제의 여러 세션을 합산해요. 앱에 기록되지 않은 작업 시간은 포함되지 않아 실제보다 적을 수 있어요.</p>
        </InsightCard>

        {/* F */}
        <InsightCard
          icon={<Layers size={15} />}
          tone="emerald"
          title="실행 습관 변화"
          purpose={`${stats.trend.granularity === 'week' ? '주' : '일'}별 실행시간과 세션을 보여줘요.`}
        >
          {!hasSessions ? (
            <Collecting current={0} />
          ) : (
            <>
              <MiniBars buckets={stats.trend.buckets} formatTitle={trendTitle} />
              <p className="insight-footnote">막대는 기록된 실행시간이며, 막대가 없는 날은 기록이 없는 날이에요.</p>
              {stats.trend.comparison ? (
                <p className="insight-suggestion">
                  기간 전반: 세션 {stats.trend.comparison.firstHalf.sessions}건 · {formatSeconds(stats.trend.comparison.firstHalf.seconds)} · 완료 {pct(stats.trend.comparison.firstHalf.completedPct)}
                  <br />
                  기간 후반: 세션 {stats.trend.comparison.secondHalf.sessions}건 · {formatSeconds(stats.trend.comparison.secondHalf.seconds)} · 완료 {pct(stats.trend.comparison.secondHalf.completedPct)}
                </p>
              ) : (
                <Collecting current={stats.sessionCount} hint={stats.trend.comparisonReason ?? undefined} />
              )}
            </>
          )}
        </InsightCard>

        {/* G */}
        <InsightCard
          icon={<Zap size={15} />}
          tone="amber"
          title="요일별 에너지 패턴"
          purpose="요일마다 어떤 에너지로 시작했는지 세션 수로 보여줘요."
        >
          {stats.weekdayEnergy.total === 0 ? (
            <Collecting current={0} hint="에너지가 기록된 세션만 집계해요." />
          ) : (
            <>
              <Heatmap stat={stats.weekdayEnergy} />
              {stats.weekdayEnergy.total < INSIGHT_MIN_RECORDS && <Collecting current={stats.weekdayEnergy.total} />}
            </>
          )}
        </InsightCard>

        <InsightCard
          icon={<Layers size={15} />}
          tone="blue"
          title="카테고리 × 시간대"
          purpose="어떤 카테고리를 주로 어느 시간대에 시작했는지 보여줘요."
        >
          {stats.categorySlot.total === 0 ? (
            <Collecting current={0} />
          ) : (
            <>
              <Heatmap stat={stats.categorySlot} />
              {stats.categorySlot.total < INSIGHT_MIN_RECORDS && <Collecting current={stats.categorySlot.total} />}
            </>
          )}
          <p className="insight-footnote">과제 유형 정보가 없어 카테고리로 분석해요. 칸의 숫자는 세션 수예요.</p>
        </InsightCard>

        <InsightCard
          icon={<Sparkles size={15} />}
          tone="emerald"
          title="추천 노출 이후 실행 전환"
          purpose="추천이 보인 뒤 추천 화면에서 집중을 시작한 비율이에요."
        >
          {totalForConv.shown === 0 ? (
            <Collecting current={0} hint="홈의 맞춤 실행 추천이 보이면 기록돼요." />
          ) : (
            <>
              <div className="stack-rows">
                {stats.conversion
                  .filter((c) => c.shown > 0)
                  .map((c) => (
                    <div key={c.mode} className="stack-row">
                      <div className="stack-row-head">
                        <span className="stack-row-title">{MODE_LABEL[c.mode]}</span>
                        <span className="stack-row-meta">
                          노출 {c.shown}건 중 {c.started}건 실행
                          {c.shown < INSIGHT_MIN_RECORDS && <span className="tag">수집 중</span>}
                        </span>
                      </div>
                      <div className="single-bar" aria-hidden="true">
                        <div className="single-bar-fill" style={{ width: `${c.startedPct ?? 0}%` }} />
                      </div>
                      <span className="stack-row-pct">실행 전환 {pct(c.startedPct)}</span>
                    </div>
                  ))}
              </div>
              <p className="insight-footnote">
                같은 과제·모드의 노출은 30분 안에 한 번만, 최대 300건까지 보관해요
                {stats.conversionCapped && ' (보관 한도에 도달해 오래된 노출 기록은 삭제됐어요)'}. 추천 화면이 아닌 곳에서 시작한 실행은 포함되지 않아요.
              </p>
            </>
          )}
        </InsightCard>
      </div>

      <p className="insight-footnote insight-disclaimer">
        모든 분석은 이 브라우저에 저장된 실행 기록으로 계산해요. {TENTATIVE_NOTE} 타이머 실행시간은 실제 집중력을 뜻하지 않아요.
      </p>

      {/* 기존 실행 기록 */}
      <ActivityView
        embedded
        tasks={tasks}
        logs={logs}
        sessions={sessions}
        onResumeTask={onResumeTask}
        onGoToNow={onGoToNow}
      />
    </section>
  );
}
