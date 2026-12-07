import { PeriodSlot, WorkBlock } from '../types';

export const PERIOD_SLOTS: PeriodSlot[] = [
  { id: 'dawn', label: '凌晨', shortLabel: '凌晨', startMin: 0, endMin: 360 },
  { id: 'morning', label: '上午', shortLabel: '上午', startMin: 360, endMin: 720 },
  { id: 'noon', label: '中午', shortLabel: '中午', startMin: 720, endMin: 840 },
  { id: 'afternoon', label: '下午', shortLabel: '下午', startMin: 840, endMin: 1080 },
  { id: 'evening', label: '晚上', shortLabel: '晚上', startMin: 1080, endMin: 1440 },
];

export const PERIOD_BOUNDARIES = [0, 360, 720, 840, 1080, 1440];

export const WEEKDAYS_ZH = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
export const MONTHS_ZH = [
  '1月',
  '2月',
  '3月',
  '4月',
  '5月',
  '6月',
  '7月',
  '8月',
  '9月',
  '10月',
  '11月',
  '12月',
];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getTodayKey(): string {
  return toDateKey(new Date());
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(key: string, delta: number): string {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + delta);
  return toDateKey(d);
}

export function addMonths(key: string, delta: number): string {
  const d = parseDateKey(key);
  const targetMonth = d.getMonth() + delta;
  const targetYear = d.getFullYear() + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;
  const maxDay = getDaysInMonth(targetYear, normalizedMonth);
  return `${targetYear}-${pad2(normalizedMonth + 1)}-${pad2(Math.min(d.getDate(), maxDay))}`;
}

export function addYears(key: string, delta: number): string {
  const d = parseDateKey(key);
  const targetYear = d.getFullYear() + delta;
  const maxDay = getDaysInMonth(targetYear, d.getMonth());
  return `${targetYear}-${pad2(d.getMonth() + 1)}-${pad2(Math.min(d.getDate(), maxDay))}`;
}

export function diffDays(startKey: string, endKey: string): number {
  const a = parseDateKey(startKey);
  const b = parseDateKey(endKey);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

export function compareDateKeys(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function minDateKey(a: string, b: string): string {
  return a <= b ? a : b;
}

export function maxDateKey(a: string, b: string): string {
  return a >= b ? a : b;
}

export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function getWeekday(key: string): number {
  return parseDateKey(key).getDay();
}

/**
 * Returns Monday of the week containing `key` (or Sunday if weekStartsOnMonday=false).
 */
export function getStartOfWeek(key: string, weekStartsOnMonday = true): string {
  const dow = getWeekday(key);
  const offset = weekStartsOnMonday ? (dow === 0 ? -6 : 1 - dow) : -dow;
  return addDays(key, offset);
}

/**
 * Returns 42 date keys (6 weeks x 7 days) for the Month calendar grid.
 */
export function getMonthGridDays(year: number, monthIndex: number, weekStartsOnMonday = true): string[] {
  const firstDayKey = `${year}-${pad2(monthIndex + 1)}-01`;
  const gridStart = getStartOfWeek(firstDayKey, weekStartsOnMonday);
  return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
}

export function formatTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(minutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

export function formatTimeDisplay(minutes: number, timeFormat: '24h' | '12h' = '24h'): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(minutes)));
  if (timeFormat === '24h') return formatTime(clamped);
  if (clamped === 1440) return '12:00 AM';
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  const suffix = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad2(m)} ${suffix}`;
}

export function getOrderedWeekdays(weekStartsOn: 0 | 1, showWeekends = true): number[] {
  const full = weekStartsOn === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
  return showWeekends ? full : full.filter((d) => d !== 0 && d !== 6);
}

export function formatReminderLabel(minutes: number): string {
  if (minutes <= 0) return '活動開始時';
  if (minutes < 60) return `${minutes} 分鐘前`;
  if (minutes % 1440 === 0) return `${minutes / 1440} 天前`;
  if (minutes % 60 === 0) return `${minutes / 60} 小時前`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} 小時 ${m} 分前`;
}

export function parseTimeToMinutes(timeStr: string): number {
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return Math.max(0, Math.min(1440, h * 60 + m));
}

export function formatDateShort(key: string): string {
  const d = parseDateKey(key);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function formatDateFull(key: string): string {
  const d = parseDateKey(key);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 (${WEEKDAYS_ZH[d.getDay()]})`;
}

export function formatBlockRange(block: WorkBlock): string {
  const multiDay = block.startDate !== block.endDate;
  const datePart = multiDay
    ? `${formatDateShort(block.startDate)} – ${formatDateShort(block.endDate)}`
    : formatDateShort(block.startDate);
  if (block.allDay) {
    return `${datePart} 全天`;
  }
  return `${datePart} ${formatTime(block.startMin)}–${formatTime(block.endMin)}`;
}

export function getPeriodForMinute(min: number): PeriodSlot {
  const clamped = Math.max(0, Math.min(1439, min));
  for (const slot of PERIOD_SLOTS) {
    if (clamped >= slot.startMin && clamped < slot.endMin) return slot;
  }
  return PERIOD_SLOTS[PERIOD_SLOTS.length - 1];
}

export function snapMinutes(min: number, step: number): number {
  return Math.max(0, Math.min(1440, Math.round(min / step) * step));
}

export function snapToNearestPeriodBoundary(min: number): number {
  let best = PERIOD_BOUNDARIES[0];
  let bestDist = Math.abs(min - best);
  for (const b of PERIOD_BOUNDARIES) {
    const dist = Math.abs(min - b);
    if (dist < bestDist) {
      bestDist = dist;
      best = b;
    }
  }
  return best;
}

export function getPeriodSpanLabel(startMin: number, endMin: number): string {
  const matched = PERIOD_SLOTS.filter((p) => p.endMin > startMin && p.startMin < endMin);
  if (matched.length === 0) return `${formatTime(startMin)}–${formatTime(endMin)}`;
  if (matched.length === 1) return matched[0].label;
  return `${matched[0].shortLabel}–${matched[matched.length - 1].shortLabel}`;
}

export function blockOverlapsDateRange(
  block: WorkBlock,
  rangeStart: string,
  rangeEnd: string
): boolean {
  return block.startDate <= rangeEnd && block.endDate >= rangeStart;
}

export interface PackedTrackItem {
  block: WorkBlock;
  track: number;
  startCol: number;
  endCol: number; // inclusive
  clippedLeft: boolean;
  clippedRight: boolean;
}

/**
 * Packs multi-day bars into non-overlapping horizontal rows (tracks)
 * within [rangeStart, rangeEnd] inclusive.
 */
export function layoutSpanningTracks(
  blocks: WorkBlock[],
  rangeStart: string,
  rangeEnd: string
): { items: PackedTrackItem[]; trackCount: number } {
  const totalCols = diffDays(rangeStart, rangeEnd) + 1;
  const overlapping = blocks
    .filter((b) => blockOverlapsDateRange(b, rangeStart, rangeEnd))
    .map((block) => {
      const clippedLeft = block.startDate < rangeStart;
      const clippedRight = block.endDate > rangeEnd;
      const startCol = Math.max(0, diffDays(rangeStart, block.startDate));
      const endCol = Math.min(totalCols - 1, diffDays(rangeStart, block.endDate));
      return { block, startCol, endCol, clippedLeft, clippedRight };
    })
    .sort((a, b) => {
      if (a.startCol !== b.startCol) return a.startCol - b.startCol;
      const spanA = a.endCol - a.startCol;
      const spanB = b.endCol - b.startCol;
      if (spanA !== spanB) return spanB - spanA;
      return a.block.startMin - b.block.startMin;
    });

  const trackEnds: number[] = [];
  const items: PackedTrackItem[] = [];

  for (const item of overlapping) {
    let assignedTrack = -1;
    for (let t = 0; t < trackEnds.length; t++) {
      if (trackEnds[t] < item.startCol) {
        assignedTrack = t;
        trackEnds[t] = item.endCol;
        break;
      }
    }
    if (assignedTrack === -1) {
      assignedTrack = trackEnds.length;
      trackEnds.push(item.endCol);
    }
    items.push({ ...item, track: assignedTrack });
  }

  return { items, trackCount: trackEnds.length };
}
