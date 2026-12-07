import { CalendarData, WorkBlock, WorkType } from '../types';
import { DISTINCT_PALETTE } from '../utils/colors';
import { addDays, getStartOfWeek, getTodayKey } from '../utils/dates';

export function createDefaultData(): CalendarData {
  const today = getTodayKey();
  const monday = getStartOfWeek(today, true);

  const types: WorkType[] = [
    {
      id: 'type-work',
      name: '核心開發',
      color: { ...DISTINCT_PALETTE[0].rgb },
      visible: true,
      order: 0,
    },
    {
      id: 'type-meeting',
      name: '會議討論',
      color: { ...DISTINCT_PALETTE[1].rgb },
      visible: true,
      order: 1,
    },
    {
      id: 'type-study',
      name: '研究學習',
      color: { ...DISTINCT_PALETTE[2].rgb },
      visible: true,
      order: 2,
    },
    {
      id: 'type-personal',
      name: '個人生活',
      color: { ...DISTINCT_PALETTE[3].rgb },
      visible: true,
      order: 3,
    },
    {
      id: 'type-fitness',
      name: '運動健康',
      color: { ...DISTINCT_PALETTE[4].rgb },
      visible: true,
      order: 4,
    },
  ];

  const blocks: WorkBlock[] = [
    {
      id: 'blk-1',
      title: 'Sprint 核心架構實作（可拖曳邊緣拉寬或拉長）',
      typeId: 'type-work',
      startDate: monday,
      endDate: addDays(monday, 2),
      startMin: 540, // 09:00
      endMin: 720, // 12:00
      allDay: false,
      notes: '這是一個跨 3 天的 2D Work Block，你可以直接拖曳四邊或四角縮放！',
    },
    {
      id: 'blk-2',
      title: '產品週會 & 進度對齊',
      typeId: 'type-meeting',
      startDate: monday,
      endDate: monday,
      startMin: 840, // 14:00
      endMin: 930, // 15:30
      allDay: false,
      notes: '同步本週各模組里程碑',
    },
    {
      id: 'blk-3',
      title: 'UI 互動原型設計',
      typeId: 'type-work',
      startDate: addDays(monday, 1),
      endDate: addDays(monday, 3),
      startMin: 840, // 14:00
      endMin: 1050, // 17:30
      allDay: false,
      notes: '多尺度視圖互動與色彩系統打磨',
    },
    {
      id: 'blk-4',
      title: '系統設計論文精讀',
      typeId: 'type-study',
      startDate: addDays(monday, 3),
      endDate: addDays(monday, 4),
      startMin: 570, // 09:30
      endMin: 720, // 12:00
      allDay: false,
    },
    {
      id: 'blk-5',
      title: '晨間跑步訓練',
      typeId: 'type-fitness',
      startDate: addDays(monday, 1),
      endDate: addDays(monday, 4),
      startMin: 420, // 07:00
      endMin: 480, // 08:00
      allDay: false,
    },
    {
      id: 'blk-6',
      title: '版本發布衝刺週（全天跨日）',
      typeId: 'type-personal',
      startDate: addDays(monday, 2),
      endDate: addDays(monday, 5),
      startMin: 0,
      endMin: 1440,
      allDay: true,
      notes: '在月/年/日視圖及全天列可水平拉寬調整天數',
    },
    {
      id: 'blk-7',
      title: '週末放鬆與閱讀',
      typeId: 'type-personal',
      startDate: addDays(monday, 5),
      endDate: addDays(monday, 6),
      startMin: 600, // 10:00
      endMin: 840, // 14:00
      allDay: false,
    },
  ];

  return {
    version: 1,
    types,
    blocks,
  };
}
