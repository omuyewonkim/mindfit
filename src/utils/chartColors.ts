export const OUTCOME_COLORS = {
  completed: '#3478F6',
  partial: '#9DBFFB',
  stopped: '#CBD2DD',
};

/** 카테고리별 구분용 보조 색상 (블루 중심 + 구분 가능한 색). */
export const CATEGORY_COLORS = ['#3478F6', '#2BB3A3', '#F59E42', '#8B6CF0', '#E5658B', '#5AB0F0'];
export const UNKNOWN_COLOR = '#98A2B3';

export function categoryColor(index: number, category: string): string {
  return category === '카테고리 미확인' ? UNKNOWN_COLOR : CATEGORY_COLORS[index % CATEGORY_COLORS.length];
}
