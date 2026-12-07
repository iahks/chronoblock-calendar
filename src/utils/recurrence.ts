import { RecurrenceFreq, RecurrenceRule, WorkBlock } from '../types';
import {
  addDays,
  blockOverlapsDateRange,
  diffDays,
  getDaysInMonth,
  pad2,
  parseDateKey,
  toDateKey,
  WEEKDAYS_ZH,
} from './dates';

const ICS_DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
const MAX_EXPANSION_ITERATIONS = 3000;

/**
 * Returns which occurrence (1..5) of its weekday a date falls on within its month,
 * plus whether it's the last occurrence of that weekday in the month.
 */
export function getWeekdayOccurrenceInMonth(dateKey: string): {
  weekday: number;
  nth: number;
  isLast: boolean;
} {
  const d = parseDateKey(dateKey);
  const weekday = d.getDay();
  const day = d.getDate();
  const nth = Math.ceil(day / 7);
  const daysInMonth = getDaysInMonth(d.getFullYear(), d.getMonth());
  const isLast = day + 7 > daysInMonth;
  return { weekday, nth, isLast };
}

function getNthWeekdayDateInMonth(
  year: number,
  monthIndex: number,
  weekday: number,
  nth: number,
  preferLast: boolean
): string {
  const daysInMonth = getDaysInMonth(year, monthIndex);
  if (preferLast) {
    for (let day = daysInMonth; day >= 1; day--) {
      if (new Date(year, monthIndex, day).getDay() === weekday) {
        return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
      }
    }
  }
  const firstDow = new Date(year, monthIndex, 1).getDay();
  const delta = (weekday - firstDow + 7) % 7;
  let day = 1 + delta + (nth - 1) * 7;
  while (day > daysInMonth) day -= 7;
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

/**
 * Generates occurrence start dates for a recurring WorkBlock up to `rangeEnd`.
 */
export function generateOccurrenceStartDates(
  block: WorkBlock,
  rangeEnd: string
): string[] {
  const rule = block.recurrence;
  if (!rule) return [block.startDate];

  const interval = Math.max(1, Math.floor(rule.interval || 1));
  const hardEnd = rule.until && rule.until < rangeEnd ? rule.until : rangeEnd;
  const maxCount = rule.count && rule.count > 0 ? rule.count : Infinity;
  if (block.startDate > hardEnd) return [];

  const results: string[] = [];
  const baseDate = parseDateKey(block.startDate);
  const baseYear = baseDate.getFullYear();
  const baseMonth = baseDate.getMonth();
  const baseDay = baseDate.getDate();
  const baseWeekdayInfo = getWeekdayOccurrenceInMonth(block.startDate);

  if (rule.freq === 'DAILY') {
    let cur = block.startDate;
    let iter = 0;
    while (cur <= hardEnd && results.length < maxCount && iter < MAX_EXPANSION_ITERATIONS) {
      results.push(cur);
      cur = addDays(cur, interval);
      iter++;
    }
    return results;
  }

  if (rule.freq === 'WEEKLY') {
    const targetDays =
      rule.byDay && rule.byDay.length > 0
        ? Array.from(new Set(rule.byDay.filter((d) => d >= 0 && d <= 6))).sort((a, b) => a - b)
        : [baseDate.getDay()];

    // Start from Sunday of block.startDate's week
    const startSunday = addDays(block.startDate, -baseDate.getDay());
    let weekOffset = 0;
    let iter = 0;
    while (results.length < maxCount && iter < MAX_EXPANSION_ITERATIONS) {
      const weekStart = addDays(startSunday, weekOffset * interval * 7);
      if (weekStart > hardEnd) break;
      for (const dow of targetDays) {
        const candidate = addDays(weekStart, dow);
        if (candidate < block.startDate) continue;
        if (candidate > hardEnd) continue;
        if (results.length >= maxCount) break;
        results.push(candidate);
      }
      weekOffset++;
      iter++;
    }
    return results;
  }

  if (rule.freq === 'MONTHLY') {
    let step = 0;
    let iter = 0;
    while (results.length < maxCount && iter < MAX_EXPANSION_ITERATIONS) {
      const totalMonths = baseMonth + step * interval;
      const y = baseYear + Math.floor(totalMonths / 12);
      const m = ((totalMonths % 12) + 12) % 12;

      let candidate: string;
      if (rule.monthlyMode === 'nthWeekday') {
        candidate = getNthWeekdayDateInMonth(
          y,
          m,
          baseWeekdayInfo.weekday,
          baseWeekdayInfo.nth,
          baseWeekdayInfo.nth >= 5
        );
      } else {
        const maxDay = getDaysInMonth(y, m);
        candidate = `${y}-${pad2(m + 1)}-${pad2(Math.min(baseDay, maxDay))}`;
      }

      if (candidate > hardEnd) break;
      if (candidate >= block.startDate) {
        results.push(candidate);
      }
      step++;
      iter++;
    }
    return results;
  }

  if (rule.freq === 'YEARLY') {
    let step = 0;
    let iter = 0;
    while (results.length < maxCount && iter < MAX_EXPANSION_ITERATIONS) {
      const y = baseYear + step * interval;
      const maxDay = getDaysInMonth(y, baseMonth);
      const candidate = `${y}-${pad2(baseMonth + 1)}-${pad2(Math.min(baseDay, maxDay))}`;
      if (candidate > hardEnd) break;
      if (candidate >= block.startDate) {
        results.push(candidate);
      }
      step++;
      iter++;
    }
    return results;
  }

  return [block.startDate];
}

/**
 * Expands recurring and non-recurring WorkBlocks into concrete instances overlapping [rangeStart, rangeEnd].
 */
export function expandBlocksForRange(
  blocks: WorkBlock[],
  rangeStart: string,
  rangeEnd: string
): WorkBlock[] {
  const expanded: WorkBlock[] = [];

  for (const b of blocks) {
    if (!b.recurrence) {
      if (blockOverlapsDateRange(b, rangeStart, rangeEnd)) {
        expanded.push(b);
      }
      continue;
    }

    const spanDays = Math.max(0, diffDays(b.startDate, b.endDate));
    // We might have a multi-day occurrence starting before rangeStart that overlaps rangeStart
    const exSet = new Set(b.exDates ?? []);
    const occStarts = generateOccurrenceStartDates(b, rangeEnd);

    for (const occStart of occStarts) {
      if (exSet.has(occStart)) continue;
      const occEnd = spanDays > 0 ? addDays(occStart, spanDays) : occStart;
      if (occEnd < rangeStart || occStart > rangeEnd) continue;

      expanded.push({
        ...b,
        id: `${b.id}__occ__${occStart}`,
        sourceBlockId: b.id,
        occurrenceDate: occStart,
        startDate: occStart,
        endDate: occEnd,
      });
    }
  }

  return expanded;
}

/**
 * Returns the canonical master block ID (strips virtual occurrence suffix if present).
 */
export function getMasterBlockId(blockOrId: WorkBlock | string): string {
  if (typeof blockOrId !== 'string') {
    return blockOrId.sourceBlockId ?? blockOrId.id;
  }
  const idx = blockOrId.indexOf('__occ__');
  return idx >= 0 ? blockOrId.slice(0, idx) : blockOrId;
}

/**
 * Human-readable Traditional Chinese summary of a RecurrenceRule.
 */
export function formatRecurrenceSummary(
  rule?: RecurrenceRule,
  startDate?: string
): string {
  if (!rule) return '不重複';
  const interval = Math.max(1, rule.interval || 1);
  let base = '';

  if (rule.freq === 'DAILY') {
    base = interval === 1 ? '每天' : `每 ${interval} 天`;
  } else if (rule.freq === 'WEEKLY') {
    const days = rule.byDay && rule.byDay.length > 0 ? rule.byDay : [];
    const sorted = [...days].sort((a, b) => a - b);
    const isWeekdays =
      sorted.length === 5 &&
      sorted[0] === 1 &&
      sorted[1] === 2 &&
      sorted[2] === 3 &&
      sorted[3] === 4 &&
      sorted[4] === 5;

    if (interval === 1 && isWeekdays) {
      base = '每個工作日（週一至週五）';
    } else {
      const dayText =
        sorted.length > 0
          ? sorted.map((d) => WEEKDAYS_ZH[d].replace('週', '')).join('、')
          : startDate
          ? WEEKDAYS_ZH[parseDateKey(startDate).getDay()].replace('週', '')
          : '';
      base = interval === 1 ? `每週${dayText}` : `每 ${interval} 週的週${dayText}`;
    }
  } else if (rule.freq === 'MONTHLY') {
    const prefix = interval === 1 ? '每月' : `每 ${interval} 個月`;
    if (rule.monthlyMode === 'nthWeekday' && startDate) {
      const info = getWeekdayOccurrenceInMonth(startDate);
      const ord = info.nth >= 5 ? '最後一個' : `第 ${info.nth} 個`;
      base = `${prefix}${ord}${WEEKDAYS_ZH[info.weekday]}`;
    } else if (startDate) {
      const dayNum = parseDateKey(startDate).getDate();
      base = `${prefix} ${dayNum} 日`;
    } else {
      base = prefix;
    }
  } else if (rule.freq === 'YEARLY') {
    const prefix = interval === 1 ? '每年' : `每 ${interval} 年`;
    if (startDate) {
      const d = parseDateKey(startDate);
      base = `${prefix} ${d.getMonth() + 1}月${d.getDate()}日`;
    } else {
      base = prefix;
    }
  }

  const suffixParts: string[] = [];
  if (rule.until) {
    suffixParts.push(`直到 ${rule.until}`);
  } else if (rule.count && rule.count > 0) {
    suffixParts.push(`共 ${rule.count} 次`);
  }

  return suffixParts.length > 0 ? `${base}（${suffixParts.join('，')}）` : base;
}

/**
 * Serializes RecurrenceRule into RFC 5545 RRULE value (without "RRULE:" prefix).
 */
export function ruleToRRuleString(rule: RecurrenceRule, startDate: string): string {
  const parts: string[] = [`FREQ=${rule.freq}`];
  const interval = Math.max(1, Math.floor(rule.interval || 1));
  if (interval > 1) {
    parts.push(`INTERVAL=${interval}`);
  }

  if (rule.freq === 'WEEKLY' && rule.byDay && rule.byDay.length > 0) {
    const codes = Array.from(new Set(rule.byDay))
      .filter((d) => d >= 0 && d <= 6)
      .sort((a, b) => a - b)
      .map((d) => ICS_DAY_CODES[d]);
    if (codes.length > 0) {
      parts.push(`BYDAY=${codes.join(',')}`);
    }
  } else if (rule.freq === 'MONTHLY' && rule.monthlyMode === 'nthWeekday') {
    const info = getWeekdayOccurrenceInMonth(startDate);
    const pos = info.nth >= 5 ? -1 : info.nth;
    parts.push(`BYDAY=${pos}${ICS_DAY_CODES[info.weekday]}`);
  }

  if (rule.until && /^\d{4}-\d{2}-\d{2}$/.test(rule.until)) {
    parts.push(`UNTIL=${rule.until.replace(/-/g, '')}T235959Z`);
  } else if (rule.count && rule.count > 0) {
    parts.push(`COUNT=${Math.floor(rule.count)}`);
  }

  return parts.join(';');
}

/**
 * Parses an RFC 5545 RRULE value string into RecurrenceRule.
 */
export function parseRRuleString(rruleStr: string): RecurrenceRule | undefined {
  const clean = rruleStr.trim().replace(/^RRULE:/i, '');
  if (!clean) return undefined;

  const kv = new Map<string, string>();
  for (const part of clean.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      kv.set(part.slice(0, eq).toUpperCase(), part.slice(eq + 1).trim());
    }
  }

  const freqRaw = kv.get('FREQ')?.toUpperCase();
  if (
    freqRaw !== 'DAILY' &&
    freqRaw !== 'WEEKLY' &&
    freqRaw !== 'MONTHLY' &&
    freqRaw !== 'YEARLY'
  ) {
    return undefined;
  }

  const rule: RecurrenceRule = {
    freq: freqRaw as RecurrenceFreq,
    interval: Math.max(1, parseInt(kv.get('INTERVAL') || '1', 10) || 1),
  };

  const byDayRaw = kv.get('BYDAY');
  if (byDayRaw) {
    const tokens = byDayRaw.split(',').map((s) => s.trim().toUpperCase());
    if (rule.freq === 'MONTHLY' && tokens.some((t) => /^[+-]?\d/.test(t))) {
      rule.monthlyMode = 'nthWeekday';
    }
    const days: number[] = [];
    for (const tok of tokens) {
      const code = tok.replace(/^[+-]?\d+/, '');
      const idx = ICS_DAY_CODES.indexOf(code as (typeof ICS_DAY_CODES)[number]);
      if (idx >= 0) days.push(idx);
    }
    if (days.length > 0 && rule.freq === 'WEEKLY') {
      rule.byDay = Array.from(new Set(days)).sort((a, b) => a - b);
    }
  }

  const untilRaw = kv.get('UNTIL');
  if (untilRaw) {
    const m = untilRaw.match(/^(\d{4})(\d{2})(\d{2})/);
    if (m) {
      rule.until = `${m[1]}-${m[2]}-${m[3]}`;
    }
  }

  const countRaw = kv.get('COUNT');
  if (countRaw) {
    const c = parseInt(countRaw, 10);
    if (Number.isFinite(c) && c > 0) {
      rule.count = c;
    }
  }

  return rule;
}

export function isRecurringBlock(block: WorkBlock): boolean {
  return Boolean(block.recurrence || block.sourceBlockId);
}

/**
 * Helper to find the next occurrence date of a block on or after `fromDate` (for Search/Agenda).
 */
export function getNextOccurrenceDate(block: WorkBlock, fromDate: string): string {
  if (!block.recurrence) return block.startDate;
  const searchEnd = toDateKey(new Date(parseDateKey(fromDate).getFullYear() + 2, 11, 31));
  const dates = generateOccurrenceStartDates(block, searchEnd);
  return dates.find((d) => d >= fromDate) ?? dates[dates.length - 1] ?? block.startDate;
}
