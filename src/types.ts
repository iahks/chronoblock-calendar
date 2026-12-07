export type Granularity = 'year' | 'month' | 'day' | 'period' | 'hour' | 'minute' | 'agenda';

export type DaySpanOption = 1 | 3 | 4 | 7;

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface WorkType {
  id: string;
  name: string;
  color: RGB;
  visible: boolean;
  order: number;
}

export type EventType = 'default' | 'task' | 'focusTime' | 'outOfOffice' | 'workingLocation';

export type RecurrenceFreq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export interface RecurrenceRule {
  freq: RecurrenceFreq;
  interval: number; // >= 1
  /** 0 = Sunday .. 6 = Saturday */
  byDay?: number[];
  /** For MONTHLY: repeat on same date (dayOfMonth) or Nth weekday (nthWeekday) */
  monthlyMode?: 'dayOfMonth' | 'nthWeekday';
  /** Inclusive end date YYYY-MM-DD */
  until?: string;
  /** Maximum number of occurrences */
  count?: number;
}

export type RecurrenceEditScope = 'this' | 'following' | 'all';

export interface ReminderItem {
  method: 'popup' | 'email';
  /** Minutes before event start (0 = at time of event) */
  minutes: number;
}

export type AttendeeResponseStatus = 'needsAction' | 'accepted' | 'declined' | 'tentative';

export interface Attendee {
  email: string;
  displayName?: string;
  responseStatus: AttendeeResponseStatus;
  organizer?: boolean;
}

export type BusyStatus = 'busy' | 'free';
export type EventVisibility = 'default' | 'public' | 'private';
export type WorkingLocationKind = 'office' | 'home' | 'custom';

export interface WorkBlock {
  id: string;
  title: string;
  typeId: string;
  /** Start date YYYY-MM-DD */
  startDate: string;
  /** End date YYYY-MM-DD (inclusive, >= startDate) */
  endDate: string;
  /** Minutes from 00:00 (0..1439) */
  startMin: number;
  /** Minutes from 00:00 (1..1440, > startMin) */
  endMin: number;
  /** True for whole-day / coarse multi-day blocks */
  allDay: boolean;
  notes?: string;

  // --- Google Calendar Compatible Fields ---
  eventType?: EventType;
  completed?: boolean;
  workingLocation?: WorkingLocationKind;
  location?: string;
  meetingUrl?: string;
  attendees?: Attendee[];
  reminders?: ReminderItem[];
  recurrence?: RecurrenceRule;
  /** Excluded occurrence start dates (YYYY-MM-DD) */
  exDates?: string[];
  /** Links an overridden single occurrence back to its master series */
  recurringMasterId?: string;
  busyStatus?: BusyStatus;
  visibility?: EventVisibility;
  /** Per-event custom color override (like Google Calendar event color) */
  colorOverride?: RGB;
  /** IANA timezone identifier */
  timeZone?: string;

  // --- Soft-delete metadata (Trash) ---
  deletedAt?: string;

  // --- Runtime-only expanded occurrence metadata (not persisted) ---
  sourceBlockId?: string;
  occurrenceDate?: string;
  isHoliday?: boolean;
}

export interface CalendarSettings {
  /** 0 = Sunday, 1 = Monday */
  weekStartsOn: 0 | 1;
  showWeekends: boolean;
  primaryTimeZone: string;
  secondaryTimeZone: string | null;
  secondaryTimeZoneLabel?: string;
  showHolidays: boolean;
  defaultReminderMinutes: number | null;
  notificationsEnabled: boolean;
  timeFormat: '24h' | '12h';
}

export interface CalendarData {
  version: 2;
  types: WorkType[];
  blocks: WorkBlock[];
  trashedBlocks: WorkBlock[];
  settings: CalendarSettings;
}

export interface PeriodSlot {
  id: string;
  label: string;
  shortLabel: string;
  startMin: number;
  endMin: number;
}

export type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export const GRANULARITY_META: {
  id: Granularity;
  label: string;
  hint: string;
}[] = [
  { id: 'year', label: '年', hint: '全年度 12 個月總覽 (快捷鍵 1 / Y)' },
  { id: 'month', label: '月', hint: '月曆格（支援跨日拉寬，快捷鍵 2 / M）' },
  { id: 'day', label: '日', hint: '多日粗粒度視圖（14 天，快捷鍵 3）' },
  { id: 'period', label: '上中下午', hint: '時段區間（可上下拉長與左右拉寬，快捷鍵 4）' },
  { id: 'hour', label: '小時', hint: '逐小時時間軸（8 向視窗縮放，快捷鍵 5 / W / D）' },
  { id: 'minute', label: '分鐘', hint: '精細分鐘時間軸（1/5/15 分鐘吸附，快捷鍵 6）' },
  { id: 'agenda', label: '時間表', hint: 'Google Calendar 議程清單視圖 (快捷鍵 7 / A)' },
];

export const EVENT_TYPE_META: {
  id: EventType;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  { id: 'default', label: '活動', shortLabel: '活動', description: '一般行事曆活動或工作區塊' },
  { id: 'task', label: '待辦事項', shortLabel: '待辦', description: '可勾選完成狀態的 Task' },
  { id: 'focusTime', label: '專注時間', shortLabel: '專注', description: '深度專注不被打擾的時段' },
  { id: 'outOfOffice', label: '外出', shortLabel: '外出', description: '休假或外出狀態標記' },
  { id: 'workingLocation', label: '工作地點', shortLabel: '地點', description: '標記當日辦公地點（辦公室/遠端）' },
];
