export type Granularity = 'year' | 'month' | 'day' | 'period' | 'hour' | 'minute';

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
}

export interface CalendarData {
  version: 1;
  types: WorkType[];
  blocks: WorkBlock[];
}

export interface PeriodSlot {
  id: string;
  label: string;
  shortLabel: string;
  startMin: number;
  endMin: number;
}

export type ResizeEdge =
  | 'n'
  | 's'
  | 'e'
  | 'w'
  | 'ne'
  | 'nw'
  | 'se'
  | 'sw';

export const GRANULARITY_META: {
  id: Granularity;
  label: string;
  hint: string;
}[] = [
  { id: 'year', label: '年', hint: '全年度 12 個月總覽' },
  { id: 'month', label: '月', hint: '月曆格（支援跨日拉寬）' },
  { id: 'day', label: '日', hint: '多日粗粒度視圖（14 天）' },
  { id: 'period', label: '上中下午', hint: '時段區間（可上下拉長與左右拉寬）' },
  { id: 'hour', label: '小時', hint: '逐小時時間軸（8 向視窗縮放）' },
  { id: 'minute', label: '分鐘', hint: '精細分鐘時間軸（1/5/15 分鐘吸附）' },
];
