import { CalendarData, CalendarSettings, WorkBlock, WorkType } from '../types';
import { DISTINCT_PALETTE } from '../utils/colors';
import { addDays, getStartOfWeek, getTodayKey } from '../utils/dates';
import { getBrowserTimeZone } from '../utils/timezones';

export function createDefaultSettings(): CalendarSettings {
  return {
    weekStartsOn: 1,
    showWeekends: true,
    primaryTimeZone: getBrowserTimeZone(),
    secondaryTimeZone: null,
    secondaryTimeZoneLabel: '',
    showHolidays: true,
    defaultReminderMinutes: 10,
    notificationsEnabled: false,
    timeFormat: '24h',
  };
}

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
      title: 'Sprint 核心架構專注開發',
      typeId: 'type-work',
      startDate: monday,
      endDate: addDays(monday, 2),
      startMin: 540, // 09:00
      endMin: 720, // 12:00
      allDay: false,
      eventType: 'focusTime',
      busyStatus: 'busy',
      reminders: [{ method: 'popup', minutes: 10 }],
      notes: '跨 3 天的 2D Work Block，可直接拖曳四邊或四角縮放！',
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
      eventType: 'default',
      location: '3F 創新會議室 / 線上',
      meetingUrl: 'https://meet.google.com',
      recurrence: { freq: 'WEEKLY', interval: 1, byDay: [1] },
      attendees: [
        { email: 'pm@team.local', displayName: '產品經理', responseStatus: 'accepted' },
        { email: 'design@team.local', displayName: 'UI 設計師', responseStatus: 'tentative' },
      ],
      reminders: [{ method: 'popup', minutes: 15 }],
      busyStatus: 'busy',
      notes: '每週一固定同步各模組里程碑與設計進度',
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
      eventType: 'default',
      busyStatus: 'busy',
      notes: '多尺度視圖互動與色彩系統打磨',
    },
    {
      id: 'blk-4',
      title: '整理本週里程碑檢核清單',
      typeId: 'type-study',
      startDate: addDays(monday, 2),
      endDate: addDays(monday, 2),
      startMin: 780, // 13:00
      endMin: 840, // 14:00
      allDay: false,
      eventType: 'task',
      completed: false,
      reminders: [{ method: 'popup', minutes: 10 }],
      notes: '完成後可直接勾選待辦事項核取方塊',
    },
    {
      id: 'blk-5',
      title: '晨間跑步訓練',
      typeId: 'type-fitness',
      startDate: addDays(monday, 1),
      endDate: addDays(monday, 1),
      startMin: 420, // 07:00
      endMin: 480, // 08:00
      allDay: false,
      eventType: 'default',
      location: '河濱公園步道',
      recurrence: { freq: 'WEEKLY', interval: 1, byDay: [2, 4, 6] },
      reminders: [{ method: 'popup', minutes: 15 }],
      busyStatus: 'free',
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
      eventType: 'default',
      busyStatus: 'free',
      notes: '在月/年/日視圖及全天列可水平拉寬調整天數',
    },
    {
      id: 'blk-7',
      title: '遠端居家辦公',
      typeId: 'type-work',
      startDate: addDays(monday, 4),
      endDate: addDays(monday, 4),
      startMin: 0,
      endMin: 1440,
      allDay: true,
      eventType: 'workingLocation',
      workingLocation: 'home',
      busyStatus: 'free',
    },
  ];

  return {
    version: 2,
    types,
    blocks,
    trashedBlocks: [],
    settings: createDefaultSettings(),
  };
}
