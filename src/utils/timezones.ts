import { pad2, parseDateKey } from './dates';

export interface TimeZoneOption {
  id: string;
  label: string;
  short: string;
}

export const COMMON_TIMEZONES: TimeZoneOption[] = [
  { id: 'Asia/Taipei', label: '台北 (GMT+8)', short: '台北' },
  { id: 'Asia/Tokyo', label: '東京 (GMT+9)', short: '東京' },
  { id: 'Asia/Seoul', label: '首爾 (GMT+9)', short: '首爾' },
  { id: 'Asia/Shanghai', label: '上海 (GMT+8)', short: '上海' },
  { id: 'Asia/Singapore', label: '新加坡 (GMT+8)', short: '新加坡' },
  { id: 'Asia/Bangkok', label: '曼谷 (GMT+7)', short: '曼谷' },
  { id: 'Asia/Kolkata', label: '印度 (GMT+5:30)', short: '印度' },
  { id: 'UTC', label: '協調世界時 (UTC)', short: 'UTC' },
  { id: 'Europe/London', label: '倫敦 (GMT/BST)', short: '倫敦' },
  { id: 'Europe/Paris', label: '巴黎 / 柏林 (CET)', short: '中歐' },
  { id: 'America/New_York', label: '美東 / 紐約 (EST/EDT)', short: '紐約' },
  { id: 'America/Chicago', label: '美中 / 芝加哥 (CST/CDT)', short: '美中' },
  { id: 'America/Los_Angeles', label: '美西 / 洛杉磯 (PST/PDT)', short: '美西' },
  { id: 'Australia/Sydney', label: '雪梨 (AEST/AEDT)', short: '雪梨' },
];

export function getBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Taipei';
  } catch {
    return 'Asia/Taipei';
  }
}

/**
 * Returns timezone offset in minutes from UTC for a given instant (e.g. Asia/Taipei => +480).
 */
export function getTimeZoneOffsetMinutes(timeZone: string, date: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(date);

    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const h = get('hour') === 24 ? 0 : get('hour');
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), h, get('minute'), get('second'));
    return Math.round((asUtc - date.getTime()) / 60000);
  } catch {
    return -date.getTimezoneOffset();
  }
}

export function getShortTimeZoneLabel(timeZone: string, customLabel?: string): string {
  if (customLabel && customLabel.trim()) return customLabel.trim();
  const found = COMMON_TIMEZONES.find((t) => t.id === timeZone);
  if (found) return found.short;
  const parts = timeZone.split('/');
  return parts[parts.length - 1].replace(/_/g, ' ');
}

export function formatUtcOffset(timeZone: string, refDate: Date = new Date()): string {
  const mins = getTimeZoneOffsetMinutes(timeZone, refDate);
  const sign = mins >= 0 ? '+' : '-';
  const abs = Math.abs(mins);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `GMT${sign}${h}` : `GMT${sign}${h}:${pad2(m)}`;
}

/**
 * Formats an hour (0..23) from `primaryTz` into the equivalent wall-clock time in `secondaryTz`.
 */
export function formatHourInSecondaryTimeZone(
  dateKey: string,
  hour: number,
  primaryTz: string,
  secondaryTz: string,
  timeFormat: '24h' | '12h' = '24h'
): string {
  const refDate = parseDateKey(dateKey);
  refDate.setHours(12, 0, 0, 0);
  const primaryOffset = getTimeZoneOffsetMinutes(primaryTz, refDate);
  const secondaryOffset = getTimeZoneOffsetMinutes(secondaryTz, refDate);
  const diffMin = secondaryOffset - primaryOffset;
  const totalMin = ((hour * 60 + diffMin) % 1440 + 1440) % 1440;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;

  if (timeFormat === '12h') {
    const suffix = h < 12 ? 'AM' : 'PM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return m === 0 ? `${h12}${suffix}` : `${h12}:${pad2(m)}${suffix}`;
  }
  return `${pad2(h)}:${pad2(m)}`;
}
