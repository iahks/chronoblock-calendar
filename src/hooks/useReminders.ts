import { useEffect, useRef, useState } from 'react';
import { CalendarSettings, WorkBlock } from '../types';
import { addDays, formatDateShort, formatTimeDisplay, getTodayKey, parseDateKey } from '../utils/dates';
import { expandBlocksForRange } from '../utils/recurrence';

export interface ActiveReminderAlert {
  alertId: string;
  block: WorkBlock;
  minutesBefore: number;
  triggeredAt: number;
}

export function useReminders(blocks: WorkBlock[], settings: CalendarSettings) {
  const [activeAlerts, setActiveAlerts] = useState<ActiveReminderAlert[]>([]);
  const firedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const checkReminders = () => {
      const now = new Date();
      const nowMs = now.getTime();
      const todayKey = getTodayKey();
      const windowEnd = addDays(todayKey, 2);
      const expanded = expandBlocksForRange(blocks, todayKey, windowEnd);

      const newlyTriggered: ActiveReminderAlert[] = [];

      for (const blk of expanded) {
        if (blk.isHoliday) continue;
        const reminders = blk.reminders;
        if (!reminders || reminders.length === 0) continue;

        const startDateObj = parseDateKey(blk.startDate);
        const eventStartMin = blk.allDay ? 9 * 60 : blk.startMin;
        startDateObj.setHours(Math.floor(eventStartMin / 60), eventStartMin % 60, 0, 0);
        const eventStartMs = startDateObj.getTime();

        for (const rem of reminders) {
          if (rem.method !== 'popup') continue;
          const triggerMs = eventStartMs - rem.minutes * 60000;
          const deltaMs = nowMs - triggerMs;
          // Trigger if within [0, 90s] after scheduled reminder time
          if (deltaMs >= 0 && deltaMs <= 90_000) {
            const alertId = `${blk.id}::${rem.minutes}::${triggerMs}`;
            if (firedKeysRef.current.has(alertId)) continue;
            firedKeysRef.current.add(alertId);

            newlyTriggered.push({
              alertId,
              block: blk,
              minutesBefore: rem.minutes,
              triggeredAt: nowMs,
            });

            // Browser desktop notification if enabled and granted
            if (
              settings.notificationsEnabled &&
              typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              const timeStr = blk.allDay
                ? `${formatDateShort(blk.startDate)} 全天`
                : `${formatDateShort(blk.startDate)} ${formatTimeDisplay(
                    blk.startMin,
                    settings.timeFormat
                  )}`;
              const body =
                rem.minutes === 0
                  ? `現在開始 · ${timeStr}`
                  : `${rem.minutes} 分鐘後開始 · ${timeStr}`;
              try {
                new Notification(`ChronoBlock 提醒：${blk.title}`, {
                  body,
                  tag: alertId,
                });
              } catch {
                // Ignore Notification errors in restricted environments
              }
            }
          }
        }
      }

      if (newlyTriggered.length > 0) {
        setActiveAlerts((prev) => [...newlyTriggered, ...prev].slice(0, 5));
      }
    };

    checkReminders();
    const timer = window.setInterval(checkReminders, 20_000);
    return () => window.clearInterval(timer);
  }, [blocks, settings.notificationsEnabled, settings.timeFormat]);

  const dismissAlert = (alertId: string) => {
    setActiveAlerts((prev) => prev.filter((a) => a.alertId !== alertId));
  };

  return { activeAlerts, dismissAlert };
}
