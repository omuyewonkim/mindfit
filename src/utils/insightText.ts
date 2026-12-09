import { formatMinutes } from './labels';
import {
  INSIGHT_MIN_DIFF_PCT,
  INSIGHT_MIN_RECORDS,
  type EnergyStat,
  type InsightStats,
} from './insights';

export const TENTATIVE_NOTE = '기록이 쌓이며 달라질 수 있는 잠정적인 관찰이에요.';

export interface PersonalInsight {
  id: string;
  /** 1. 발견 */
  finding: string;
  /** 2. 실제 수치와 근거 */
  evidence: string;
  /** 3. 다음 행동에 적용할 수 있는 제안 */
  strategy: string;
  /** 우선순위 산정용 (표본 크기 × 차이). */
  score: number;
}

export interface InsightSummary {
  main: PersonalInsight | null;
  others: PersonalInsight[];
}

const ENERGY_NAME: Record<string, string> = { low: '낮음', medium: '보통', high: '높음' };

const pct = (v: number | null) => (v === null ? '-' : `${Math.round(v)}%`);

/** 통계에서 규칙 기반으로 인사이트 문장을 만든다. 근거가 충분한 항목만 생성한다. */
export function generateInsights(stats: InsightStats): InsightSummary {
  const list: PersonalInsight[] = [];

  // A. 시간대별 세션 완료 비율
  const slots = stats.timeSlots.filter((t) => t.total >= INSIGHT_MIN_RECORDS && t.completedPct !== null);
  if (slots.length >= 2) {
    const sorted = [...slots].sort((a, b) => (b.completedPct ?? 0) - (a.completedPct ?? 0));
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    const gap = (best.completedPct ?? 0) - (worst.completedPct ?? 0);
    if (gap >= INSIGHT_MIN_DIFF_PCT) {
      list.push({
        id: 'time-slot',
        finding: `${best.label}에 시작한 세션에서 과제 완료로 이어진 비율이 더 높았어요.`,
        evidence: `${best.label}은 ${best.total}건 중 ${best.completed}건(${pct(best.completedPct)}), ${worst.label}은 ${worst.total}건 중 ${worst.completed}건(${pct(worst.completedPct)})이 과제 완료로 기록됐어요. 세션 기준이며 같은 과제를 여러 번 나눠 한 경우도 포함돼요.`,
        strategy: `중요한 과제는 ${best.label}(${best.range})에 배치해 보세요. ${TENTATIVE_NOTE}`,
        score: gap * Math.sqrt(Math.min(best.total, worst.total)),
      });
    }
  }

  // C. 집중 단위
  if (stats.bestFocusUnit) {
    const best = stats.bestFocusUnit;
    const others = stats.focusUnits.filter((u) => u.enough && u.targetMinutes !== best.targetMinutes);
    const compare = others
      .map((u) => `${u.targetMinutes}분 ${u.sessions}건 중 ${u.reached}건(${pct(u.reachedPct)})`)
      .join(', ');
    const gap =
      (best.reachedPct ?? 0) - Math.max(...others.map((u) => u.reachedPct ?? 0), 0);
    list.push({
      id: 'focus-unit',
      finding: `${best.targetMinutes}분 단위로 설정했을 때 목표 시간까지 이어간 비율이 상대적으로 높았어요.`,
      evidence: `${best.targetMinutes}분은 ${best.sessions}건 중 ${best.reached}건(${pct(best.reachedPct)})이 목표 시간에 도달했고, ${compare}이에요. 목표 시간 도달은 과제 완료와 다른 지표예요.`,
      strategy: `다음 집중은 ${best.targetMinutes}분으로 시작해 보세요. 짧은 목표가 도달하기 쉬운 영향도 있을 수 있어요. ${TENTATIVE_NOTE}`,
      score: gap * Math.sqrt(best.sessions),
    });
  }

  // D. 에너지와 실행 결과
  const known = stats.energy.filter(
    (e): e is EnergyStat & { energy: 'low' | 'medium' | 'high' } =>
      e.energy !== 'unknown' && e.total >= INSIGHT_MIN_RECORDS && e.completedPct !== null
  );
  if (known.length >= 2) {
    const sorted = [...known].sort((a, b) => (b.completedPct ?? 0) - (a.completedPct ?? 0));
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    const gap = (best.completedPct ?? 0) - (worst.completedPct ?? 0);
    if (gap >= INSIGHT_MIN_DIFF_PCT) {
      list.push({
        id: 'energy',
        finding: `시작 때 에너지를 ‘${ENERGY_NAME[best.energy]}’으로 선택한 세션에서 과제 완료 비율이 더 높았어요.`,
        evidence: `‘${ENERGY_NAME[best.energy]}’은 ${best.total}건 중 ${best.completed}건(${pct(best.completedPct)}), ‘${ENERGY_NAME[worst.energy]}’은 ${worst.total}건 중 ${worst.completed}건(${pct(worst.completedPct)})이에요. 자기 보고한 컨디션과 결과의 관찰된 관계일 뿐 원인이나 실제 집중력을 뜻하지 않아요.`,
        strategy: `에너지가 ‘${ENERGY_NAME[worst.energy]}’일 때는 첫 행동만 가볍게 시작하는 방식을 시도해 보세요. ${TENTATIVE_NOTE}`,
        score: gap * Math.sqrt(Math.min(best.total, worst.total)),
      });
    }
  }

  // E. 예상시간 대비 실제 누적 실행시간
  const est = stats.estimate;
  if (est.tasks >= INSIGHT_MIN_RECORDS && est.medianRatio !== null && est.medianEstimatedMinutes !== null) {
    const r = est.medianRatio;
    const word = r >= 1.15 ? '더 길었어요' : r <= 0.85 ? '더 짧았어요' : '비슷했어요';
    const advice =
      r >= 1.15
        ? `비슷한 과제의 예상시간을 지금보다 ${Math.round((r - 1) * 100)}% 정도 여유 있게 잡아 보세요.`
        : r <= 0.85
          ? '비슷한 과제의 예상시간을 조금 줄여 잡아도 괜찮을 수 있어요.'
          : '지금의 예상시간 감각을 유지해도 좋아요.';
    list.push({
      id: 'estimate',
      finding: `완료한 과제의 기록된 실행시간이 예상시간보다 ${word}.`,
      evidence: `예상시간을 직접 정한 완료 과제 ${est.tasks}개 기준, 실제 기록된 누적 실행시간은 예상의 중앙값 ${r.toFixed(1)}배예요. 이 앱에 기록되지 않은 작업 시간은 포함되지 않아요.`,
      strategy: `${advice} ${TENTATIVE_NOTE}`,
      score: Math.abs(r - 1) * 50 * Math.sqrt(est.tasks),
    });
  }

  // G. 추천 노출 → 실행 전환
  const all = stats.conversion.find((c) => c.mode === 'all');
  if (all && all.shown >= INSIGHT_MIN_RECORDS && all.startedPct !== null) {
    list.push({
      id: 'conversion',
      finding:
        all.startedPct >= 50
          ? '추천이 보이면 실제 실행으로 이어지는 경우가 많았어요.'
          : '추천이 보여도 실행으로 이어지지 않은 경우가 많았어요.',
      evidence: `추천 노출 ${all.shown}건 중 ${all.started}건(${pct(all.startedPct)})에서 추천 화면으로 집중을 시작했어요. 노출 기록은 같은 과제·모드를 30분 안에 중복 저장하지 않고 최대 ${stats.conversionCapped ? '300건(오래된 기록은 삭제됨)' : '300건'}까지 보관해요.`,
      strategy:
        all.startedPct >= 50
          ? `지금의 추천 사용 흐름을 유지해 보세요. ${TENTATIVE_NOTE}`
          : `추천 과제가 부담스럽다면 ‘조정’에서 시간을 줄이거나 첫 행동만 시작해 보세요. ${TENTATIVE_NOTE}`,
      score: 8 * Math.sqrt(all.shown),
    });
  }

  list.sort((a, b) => b.score - a.score);
  return { main: list[0] ?? null, others: list.slice(1) };
}

export function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}초`;
  return formatMinutes(Math.round(seconds / 60));
}
