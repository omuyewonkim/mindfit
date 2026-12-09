import type {
  CategoryStat,
  HeatmapStat,
  OutcomeCounts,
  TrendBucket,
} from '../utils/insights';
import { categoryColor, OUTCOME_COLORS } from '../utils/chartColors';

export function OutcomeBar({ counts }: { counts: OutcomeCounts }) {
  if (counts.total === 0) return <div className="outcome-bar outcome-bar-empty" aria-hidden="true" />;
  const seg = (n: number, color: string, label: string) =>
    n > 0 ? (
      <div
        className="outcome-seg"
        style={{ width: `${(n / counts.total) * 100}%`, background: color }}
        title={`${label} ${n}건`}
      />
    ) : null;
  return (
    <div
      className="outcome-bar"
      role="img"
      aria-label={`완료 ${counts.completed}건, 일부 진행 ${counts.partial}건, 중단 ${counts.stopped}건`}
    >
      {seg(counts.completed, OUTCOME_COLORS.completed, '완료')}
      {seg(counts.partial, OUTCOME_COLORS.partial, '일부 진행')}
      {seg(counts.stopped, OUTCOME_COLORS.stopped, '중단')}
    </div>
  );
}

export function OutcomeLegend() {
  return (
    <div className="chart-legend">
      <span><i style={{ background: OUTCOME_COLORS.completed }} />완료</span>
      <span><i style={{ background: OUTCOME_COLORS.partial }} />일부 진행</span>
      <span><i style={{ background: OUTCOME_COLORS.stopped }} />중단</span>
    </div>
  );
}

const DONUT_R = 52;
const DONUT_C = 2 * Math.PI * DONUT_R;

export function Donut({ items, centerTop, centerBottom }: { items: CategoryStat[]; centerTop: string; centerBottom: string }) {
  const segments = items.map((item, i) => {
    const len = (item.pct / 100) * DONUT_C;
    const start = items.slice(0, i).reduce((acc, it) => acc + (it.pct / 100) * DONUT_C, 0);
    return { item, len, start, color: categoryColor(i, item.category) };
  });
  return (
    <div className="donut-wrap" role="img" aria-label="카테고리별 실행시간 비율">
      <svg viewBox="0 0 140 140" width="140" height="140" aria-hidden="true">
        <circle cx="70" cy="70" r={DONUT_R} fill="none" stroke="#EDF3FF" strokeWidth="16" />
        {segments.map(({ item, len, start, color }) => (
          <circle
            key={item.category}
            cx="70"
            cy="70"
            r={DONUT_R}
            fill="none"
            stroke={color}
            strokeWidth="16"
            strokeDasharray={`${len} ${DONUT_C - len}`}
            strokeDashoffset={-start}
            transform="rotate(-90 70 70)"
          />
        ))}
      </svg>
      <div className="donut-center">
        <strong>{centerTop}</strong>
        <span>{centerBottom}</span>
      </div>
    </div>
  );
}

export function MiniBars({ buckets, formatTitle }: { buckets: TrendBucket[]; formatTitle: (b: TrendBucket) => string }) {
  const max = Math.max(...buckets.map((b) => b.seconds), 1);
  const labelEvery = Math.ceil(buckets.length / 8);
  return (
    <div className="mini-bars" role="img" aria-label="기간별 실행시간 변화">
      {buckets.map((b, i) => (
        <div key={b.key} className="mini-bar-col" title={formatTitle(b)}>
          <div className="mini-bar-track">
            <div
              className={`mini-bar ${b.sessions === 0 ? 'empty' : ''}`}
              style={{ height: `${b.sessions === 0 ? 0 : Math.max(4, (b.seconds / max) * 100)}%` }}
            />
          </div>
          <span className="mini-bar-label">{i % labelEvery === 0 ? b.label : ''}</span>
        </div>
      ))}
    </div>
  );
}

export function Heatmap({ stat, unit = '건' }: { stat: HeatmapStat; unit?: string }) {
  const max = Math.max(...stat.values.flat(), 1);
  return (
    <div className="heatmap" style={{ gridTemplateColumns: `72px repeat(${stat.cols.length}, minmax(0, 1fr))` }}>
      <span />
      {stat.cols.map((c) => (
        <span key={c} className="heatmap-col">{c}</span>
      ))}
      {stat.rows.map((row, r) => (
        <div key={row} className="heatmap-row">
          <span className="heatmap-rowlabel">{row}</span>
          {stat.values[r].map((v, c) => (
            <span
              key={c}
              className="heatmap-cell"
              style={v > 0 ? { background: `rgba(52,120,246,${0.12 + 0.88 * (v / max)})`, color: v / max > 0.55 ? '#fff' : '#1D2433' } : undefined}
              title={`${row} · ${stat.cols[c]}: ${v}${unit}`}
            >
              {v > 0 ? v : ''}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
