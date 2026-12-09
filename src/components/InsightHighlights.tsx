import { INSIGHT_MIN_RECORDS, type InsightStats } from '../utils/insights';
import type { PersonalInsight } from '../utils/insightText';
import { formatMinutes } from '../utils/labels';

const ENERGY_NAME: Record<string, string> = { low: '낮음', medium: '보통', high: '높음' };
const pct = (v: number | null) => (v === null ? '-' : `${Math.round(v)}%`);

interface Bar {
  label: string;
  value: number; // 0~100
  text: string;
  emphasis?: boolean;
}

interface Visual {
  name: string;
  value: string;
  unit?: string;
  headline: string;
  basis: string;
  bars: Bar[];
}

/** 이미 계산된 통계에서 표시용 수치만 뽑는다. 새 통계를 계산하지 않는다. */
function describeInsight(id: string, stats: InsightStats): Visual | null {
  switch (id) {
    case 'time-slot': {
      const rows = stats.timeSlots.filter((t) => t.total >= INSIGHT_MIN_RECORDS && t.completedPct !== null);
      if (rows.length === 0) return null;
      const best = rows.reduce((a, b) => ((b.completedPct ?? 0) > (a.completedPct ?? 0) ? b : a));
      return {
        name: '시간대별 실행 결과',
        value: pct(best.completedPct),
        headline: `${best.label} 세션의 과제 완료 비율`,
        basis: `세션 ${rows.reduce((n, r) => n + r.total, 0)}건 기준`,
        bars: rows.map((r) => ({
          label: r.label,
          value: r.completedPct ?? 0,
          text: `${pct(r.completedPct)} · ${r.total}건`,
          emphasis: r.id === best.id,
        })),
      };
    }
    case 'focus-unit': {
      const best = stats.bestFocusUnit;
      if (!best) return null;
      const rows = stats.focusUnits.filter((u) => u.enough);
      return {
        name: '집중 단위',
        value: `${best.targetMinutes}`,
        unit: '분',
        headline: `목표시간 도달률 ${pct(best.reachedPct)}`,
        basis: `세션 ${rows.reduce((n, r) => n + r.sessions, 0)}건 기준`,
        bars: rows.map((u) => ({
          label: `${u.targetMinutes}분`,
          value: u.reachedPct ?? 0,
          text: `${pct(u.reachedPct)} · ${u.sessions}건`,
          emphasis: u.targetMinutes === best.targetMinutes,
        })),
      };
    }
    case 'energy': {
      const rows = stats.energy.filter((e) => e.energy !== 'unknown' && e.total >= INSIGHT_MIN_RECORDS && e.completedPct !== null);
      if (rows.length === 0) return null;
      const best = rows.reduce((a, b) => ((b.completedPct ?? 0) > (a.completedPct ?? 0) ? b : a));
      return {
        name: '에너지와 실행 결과',
        value: pct(best.completedPct),
        headline: `에너지 ‘${ENERGY_NAME[best.energy]}’ 세션의 과제 완료 비율`,
        basis: `세션 ${rows.reduce((n, r) => n + r.total, 0)}건 기준`,
        bars: rows.map((r) => ({
          label: ENERGY_NAME[r.energy] ?? r.energy,
          value: r.completedPct ?? 0,
          text: `${pct(r.completedPct)} · ${r.total}건`,
          emphasis: r.energy === best.energy,
        })),
      };
    }
    case 'estimate': {
      const e = stats.estimate;
      if (e.medianRatio === null || e.medianEstimatedMinutes === null) return null;
      const est = e.medianEstimatedMinutes;
      const act = e.medianActualMinutes ?? est * e.medianRatio;
      const max = Math.max(est, act, 1);
      return {
        name: '예상 대비 실제 시간',
        value: e.medianRatio.toFixed(1),
        unit: '배',
        headline: '예상시간 대비 기록된 실행시간(중앙값)',
        basis: `완료 과제 ${e.tasks}개 기준`,
        bars: [
          { label: '예상', value: (est / max) * 100, text: formatMinutes(Math.round(est)) },
          { label: '실제', value: (act / max) * 100, text: formatMinutes(Math.round(act)), emphasis: true },
        ],
      };
    }
    case 'conversion': {
      const all = stats.conversion.find((c) => c.mode === 'all');
      if (!all || all.startedPct === null) return null;
      return {
        name: '추천 후 실행',
        value: pct(all.startedPct),
        headline: '추천 노출 후 집중을 시작한 비율',
        basis: `추천 노출 ${all.shown}건 기준`,
        bars: [{ label: '시작', value: all.startedPct, text: `${all.started}/${all.shown}건`, emphasis: true }],
      };
    }
    default:
      return null;
  }
}

function Bars({ bars }: { bars: Bar[] }) {
  return (
    <div className="hl-bars">
      {bars.map((b) => (
        <div key={b.label} className="hl-bar-row">
          <span className="hl-bar-label">{b.label}</span>
          <div className="hl-bar-track" role="img" aria-label={`${b.label} ${b.text}`}>
            <div className={`hl-bar-fill ${b.emphasis ? 'on' : ''}`} style={{ width: `${Math.max(2, Math.min(100, b.value))}%` }} />
          </div>
          <span className="hl-bar-text">{b.text}</span>
        </div>
      ))}
    </div>
  );
}

interface Props {
  main: PersonalInsight;
  others: PersonalInsight[];
  stats: InsightStats;
  exampleLabel: string | null;
}

export function InsightHighlights({ main, others, stats, exampleLabel }: Props) {
  const hero = describeInsight(main.id, stats);
  return (
    <>
      <section className="dashboard-card insight-hero hl-hero">
        <div className="card-title-group">
          <h2 className="card-title">나에 대한 새로운 발견</h2>
          {exampleLabel && <span className="hl-example">{exampleLabel}</span>}
        </div>
        <div className="hl-hero-grid">
          <div className="hl-hero-main">
            {hero && (
              <div className="hl-big">
                <strong>{hero.value}</strong>
                {hero.unit && <span>{hero.unit}</span>}
              </div>
            )}
            <p className="hl-finding">{main.finding}</p>
            {hero && <p className="hl-basis">{hero.basis}</p>}
          </div>
          {hero && <Bars bars={hero.bars} />}
        </div>
        <div className="hl-strategy">
          <span className="insight-label">다음 실행에 적용해 보기</span>
          <p>{main.strategy}</p>
        </div>
        <details className="reco-more">
          <summary>분석 근거와 한계</summary>
          <p className="hl-evidence">{main.evidence}</p>
        </details>
      </section>

      {others.length > 0 && (
        <section className="hl-others" aria-label="그 밖의 발견">
          <div className="hl-card-grid">
            {others.map((o) => {
              const v = describeInsight(o.id, stats);
              if (!v) return null;
              return (
                <div key={o.id} className="hl-card">
                  <span className="hl-card-name">{v.name}</span>
                  <div className="hl-big hl-big-sm">
                    <strong>{v.value}</strong>
                    {v.unit && <span>{v.unit}</span>}
                  </div>
                  <span className="hl-card-sub">{v.headline}</span>
                  <Bars bars={v.bars} />
                  <span className="hl-basis">{v.basis}</span>
                </div>
              );
            })}
          </div>
          <details className="reco-more hl-all">
            <summary>전체 발견 내용 보기</summary>
            <ul className="insight-others">
              {others.map((o) => (
                <li key={o.id}>
                  <strong>{o.finding}</strong> <span>{o.evidence}</span>
                  <span className="hl-strategy-line">{o.strategy}</span>
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
    </>
  );
}
