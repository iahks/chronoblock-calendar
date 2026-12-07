import { WorkBlock } from '../types';

interface HolidayDef {
  date: string; // YYYY-MM-DD
  title: string;
}

// Fixed solar holidays in Taiwan
const FIXED_SOLAR_HOLIDAYS: { monthDay: string; title: string }[] = [
  { monthDay: '01-01', title: '中華民國開國紀念日（元旦）' },
  { monthDay: '02-28', title: '和平紀念日' },
  { monthDay: '04-04', title: '兒童節' },
  { monthDay: '04-05', title: '清明節' },
  { monthDay: '05-01', title: '勞動節' },
  { monthDay: '10-10', title: '國慶日' },
  { monthDay: '12-25', title: '行憲紀念日 / 聖誕節' },
];

// Accurate lunar public holidays in Taiwan for 2024–2029
const LUNAR_HOLIDAYS_BY_YEAR: Record<number, { monthDay: string; title: string }[]> = {
  2024: [
    { monthDay: '02-09', title: '農曆除夕' },
    { monthDay: '02-10', title: '春節（初一）' },
    { monthDay: '02-11', title: '春節（初二）' },
    { monthDay: '02-12', title: '春節（初三）' },
    { monthDay: '06-10', title: '端午節' },
    { monthDay: '09-17', title: '中秋節' },
  ],
  2025: [
    { monthDay: '01-28', title: '農曆除夕' },
    { monthDay: '01-29', title: '春節（初一）' },
    { monthDay: '01-30', title: '春節（初二）' },
    { monthDay: '01-31', title: '春節（初三）' },
    { monthDay: '05-31', title: '端午節' },
    { monthDay: '10-06', title: '中秋節' },
  ],
  2026: [
    { monthDay: '02-16', title: '農曆除夕' },
    { monthDay: '02-17', title: '春節（初一）' },
    { monthDay: '02-18', title: '春節（初二）' },
    { monthDay: '02-19', title: '春節（初三）' },
    { monthDay: '06-19', title: '端午節' },
    { monthDay: '09-25', title: '中秋節' },
  ],
  2027: [
    { monthDay: '02-05', title: '農曆除夕' },
    { monthDay: '02-06', title: '春節（初一）' },
    { monthDay: '02-07', title: '春節（初二）' },
    { monthDay: '02-08', title: '春節（初三）' },
    { monthDay: '06-09', title: '端午節' },
    { monthDay: '09-15', title: '中秋節' },
  ],
  2028: [
    { monthDay: '01-25', title: '農曆除夕' },
    { monthDay: '01-26', title: '春節（初一）' },
    { monthDay: '01-27', title: '春節（初二）' },
    { monthDay: '01-28', title: '春節（初三）' },
    { monthDay: '05-28', title: '端午節' },
    { monthDay: '10-03', title: '中秋節' },
  ],
  2029: [
    { monthDay: '02-12', title: '農曆除夕' },
    { monthDay: '02-13', title: '春節（初一）' },
    { monthDay: '02-14', title: '春節（初二）' },
    { monthDay: '02-15', title: '春節（初三）' },
    { monthDay: '06-16', title: '端午節' },
    { monthDay: '09-22', title: '中秋節' },
  ],
};

export const HOLIDAY_COLOR = { r: 16, g: 124, b: 65 }; // Google Calendar Holiday green

/**
 * Generates read-only Taiwan public holiday blocks overlapping [rangeStart, rangeEnd].
 */
export function getHolidayBlocksForRange(
  rangeStart: string,
  rangeEnd: string
): WorkBlock[] {
  const startYear = parseInt(rangeStart.slice(0, 4), 10);
  const endYear = parseInt(rangeEnd.slice(0, 4), 10);
  if (!Number.isFinite(startYear) || !Number.isFinite(endYear)) return [];

  const defs: HolidayDef[] = [];
  for (let y = startYear; y <= endYear; y++) {
    for (const f of FIXED_SOLAR_HOLIDAYS) {
      defs.push({ date: `${y}-${f.monthDay}`, title: f.title });
    }
    const lunars = LUNAR_HOLIDAYS_BY_YEAR[y] ?? [];
    for (const l of lunars) {
      defs.push({ date: `${y}-${l.monthDay}`, title: l.title });
    }
  }

  return defs
    .filter((h) => h.date >= rangeStart && h.date <= rangeEnd)
    .map((h) => ({
      id: `__holiday__${h.date}__${h.title}`,
      title: h.title,
      typeId: '__holidays__',
      startDate: h.date,
      endDate: h.date,
      startMin: 0,
      endMin: 1440,
      allDay: true,
      eventType: 'default',
      busyStatus: 'free',
      colorOverride: HOLIDAY_COLOR,
      notes: '台灣國定假日（內建假日曆）',
      isHoliday: true,
    }));
}
