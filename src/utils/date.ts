const KST_TIMEZONE = 'Asia/Seoul';

/**
 * Returns today's date in Korea Standard Time (YYYY-MM-DD).
 */
export function getKstToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: KST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Converts a YYYY-MM-DD string into a UTC midnight timestamp for exact day-difference arithmetic.
 */
function parseDateKeyToUtcMs(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utc;
}

/**
 * Returns the day difference between dueDate and KST today:
 * < 0 = overdue, 0 = today, 1 = tomorrow, etc.
 */
export function getDueDaysDiff(dueDate: string | null, now: Date = new Date()): number | null {
  if (!dueDate) return null;
  const dueMs = parseDateKeyToUtcMs(dueDate);
  const todayMs = parseDateKeyToUtcMs(getKstToday(now));
  if (dueMs === null || todayMs === null) return null;
  return Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
}

export interface DueBadgeInfo {
  label: string;
  urgency: 'overdue' | 'soon' | 'normal' | 'none';
}

export function formatDueBadge(dueDate: string | null, now: Date = new Date()): DueBadgeInfo {
  const diff = getDueDaysDiff(dueDate, now);
  if (diff === null || !dueDate) {
    return { label: '마감일 없음', urgency: 'none' };
  }
  if (diff < 0) {
    return { label: `${Math.abs(diff)}일 지남 (${dueDate.slice(5)})`, urgency: 'overdue' };
  }
  if (diff === 0) {
    return { label: '오늘 마감', urgency: 'overdue' };
  }
  if (diff === 1) {
    return { label: '내일 마감', urgency: 'soon' };
  }
  if (diff <= 3) {
    return { label: `D-${diff} (${dueDate.slice(5)})`, urgency: 'soon' };
  }
  return { label: `${dueDate} (D-${diff})`, urgency: 'normal' };
}

export function formatKstTime(isoTimestamp: string): string {
  try {
    const date = new Date(isoTimestamp);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('ko-KR', {
      timeZone: KST_TIMEZONE,
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return '';
  }
}
