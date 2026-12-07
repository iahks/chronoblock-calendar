import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Attendee,
  CalendarData,
  CalendarSettings,
  EventType,
  RecurrenceEditScope,
  RecurrenceRule,
  ReminderItem,
  RGB,
  WorkBlock,
  WorkType,
} from '../types';
import { createDefaultData, createDefaultSettings } from '../data/defaults';
import { getNextDistinctColor, normalizeRgb } from '../utils/colors';
import { addDays, diffDays } from '../utils/dates';
import { importBlocksFromIcs } from '../utils/ics';

const STORAGE_KEY_V2 = 'chronoblock_calendar_data_v2';
const STORAGE_KEY_V1 = 'chronoblock_calendar_data_v1';
const MAX_HISTORY = 60;

function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function sanitizeRecurrence(raw: unknown): RecurrenceRule | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (
    r.freq !== 'DAILY' &&
    r.freq !== 'WEEKLY' &&
    r.freq !== 'MONTHLY' &&
    r.freq !== 'YEARLY'
  ) {
    return undefined;
  }
  const rule: RecurrenceRule = {
    freq: r.freq,
    interval: Math.max(1, Math.floor(Number(r.interval ?? 1) || 1)),
  };
  if (Array.isArray(r.byDay)) {
    const valid = r.byDay
      .map((d) => Number(d))
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    if (valid.length > 0) rule.byDay = Array.from(new Set(valid)).sort((a, b) => a - b);
  }
  if (r.monthlyMode === 'dayOfMonth' || r.monthlyMode === 'nthWeekday') {
    rule.monthlyMode = r.monthlyMode;
  }
  if (typeof r.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.until)) {
    rule.until = r.until;
  }
  if (typeof r.count === 'number' && Number.isFinite(r.count) && r.count > 0) {
    rule.count = Math.floor(r.count);
  }
  return rule;
}

function sanitizeReminders(raw: unknown): ReminderItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list: ReminderItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const method = obj.method === 'email' ? 'email' : 'popup';
    const minutes = Math.max(0, Math.min(40320, Math.round(Number(obj.minutes ?? 10) || 0)));
    list.push({ method, minutes });
  }
  return list.length > 0 ? list : undefined;
}

function sanitizeAttendees(raw: unknown): Attendee[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list: Attendee[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const email = typeof obj.email === 'string' ? obj.email.trim() : '';
    if (!email) continue;
    const status =
      obj.responseStatus === 'accepted' ||
      obj.responseStatus === 'declined' ||
      obj.responseStatus === 'tentative' ||
      obj.responseStatus === 'needsAction'
        ? obj.responseStatus
        : 'needsAction';
    list.push({
      email,
      displayName:
        typeof obj.displayName === 'string' && obj.displayName.trim()
          ? obj.displayName.trim()
          : undefined,
      responseStatus: status,
      organizer: Boolean(obj.organizer) || undefined,
    });
  }
  return list.length > 0 ? list : undefined;
}

function sanitizeBlock(
  raw: Record<string, unknown>,
  typeIds: Set<string>,
  fallbackTypeId: string
): WorkBlock {
  const startDate =
    typeof raw.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.startDate)
      ? raw.startDate
      : '2026-01-01';
  const rawEndDate =
    typeof raw.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.endDate)
      ? raw.endDate
      : startDate;
  const endDate = rawEndDate < startDate ? startDate : rawEndDate;
  const allDay = Boolean(raw.allDay);
  const startMin = allDay ? 0 : Math.max(0, Math.min(1439, Number(raw.startMin ?? 540)));
  const endMin = allDay
    ? 1440
    : Math.max(startMin + 1, Math.min(1440, Number(raw.endMin ?? 600)));
  const typeId =
    typeof raw.typeId === 'string' && typeIds.has(raw.typeId) ? raw.typeId : fallbackTypeId;

  const eventType: EventType =
    raw.eventType === 'task' ||
    raw.eventType === 'focusTime' ||
    raw.eventType === 'outOfOffice' ||
    raw.eventType === 'workingLocation'
      ? raw.eventType
      : 'default';

  let colorOverride: RGB | undefined;
  if (raw.colorOverride && typeof raw.colorOverride === 'object') {
    const c = raw.colorOverride as Record<string, unknown>;
    colorOverride = normalizeRgb({
      r: Number(c.r ?? 37),
      g: Number(c.g ?? 99),
      b: Number(c.b ?? 235),
    });
  }

  const exDates = Array.isArray(raw.exDates)
    ? raw.exDates.filter(
        (d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
      )
    : undefined;

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : generateId('blk'),
    title: typeof raw.title === 'string' ? raw.title : '未命名工作區塊',
    typeId,
    startDate,
    endDate,
    startMin,
    endMin,
    allDay,
    notes: typeof raw.notes === 'string' && raw.notes ? raw.notes : undefined,
    eventType,
    completed: eventType === 'task' ? Boolean(raw.completed) : undefined,
    workingLocation:
      raw.workingLocation === 'office' ||
      raw.workingLocation === 'home' ||
      raw.workingLocation === 'custom'
        ? raw.workingLocation
        : undefined,
    location: typeof raw.location === 'string' && raw.location ? raw.location : undefined,
    meetingUrl: typeof raw.meetingUrl === 'string' && raw.meetingUrl ? raw.meetingUrl : undefined,
    attendees: sanitizeAttendees(raw.attendees),
    reminders: sanitizeReminders(raw.reminders),
    recurrence: sanitizeRecurrence(raw.recurrence),
    exDates: exDates && exDates.length > 0 ? Array.from(new Set(exDates)) : undefined,
    recurringMasterId:
      typeof raw.recurringMasterId === 'string' ? raw.recurringMasterId : undefined,
    busyStatus: raw.busyStatus === 'free' ? 'free' : 'busy',
    visibility:
      raw.visibility === 'public' || raw.visibility === 'private' ? raw.visibility : 'default',
    colorOverride,
    timeZone: typeof raw.timeZone === 'string' && raw.timeZone ? raw.timeZone : undefined,
    deletedAt: typeof raw.deletedAt === 'string' ? raw.deletedAt : undefined,
  };
}

function sanitizeSettings(raw: unknown): CalendarSettings {
  const defaults = createDefaultSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  const s = raw as Record<string, unknown>;
  return {
    weekStartsOn: s.weekStartsOn === 0 ? 0 : 1,
    showWeekends: typeof s.showWeekends === 'boolean' ? s.showWeekends : defaults.showWeekends,
    primaryTimeZone:
      typeof s.primaryTimeZone === 'string' && s.primaryTimeZone
        ? s.primaryTimeZone
        : defaults.primaryTimeZone,
    secondaryTimeZone:
      typeof s.secondaryTimeZone === 'string' && s.secondaryTimeZone
        ? s.secondaryTimeZone
        : null,
    secondaryTimeZoneLabel:
      typeof s.secondaryTimeZoneLabel === 'string' ? s.secondaryTimeZoneLabel : '',
    showHolidays: typeof s.showHolidays === 'boolean' ? s.showHolidays : defaults.showHolidays,
    defaultReminderMinutes:
      typeof s.defaultReminderMinutes === 'number' && Number.isFinite(s.defaultReminderMinutes)
        ? Math.max(0, Math.round(s.defaultReminderMinutes))
        : s.defaultReminderMinutes === null
        ? null
        : defaults.defaultReminderMinutes,
    notificationsEnabled:
      typeof s.notificationsEnabled === 'boolean'
        ? s.notificationsEnabled
        : defaults.notificationsEnabled,
    timeFormat: s.timeFormat === '12h' ? '12h' : '24h',
  };
}

function validateCalendarData(raw: unknown): CalendarData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.types) || !Array.isArray(obj.blocks)) return null;

  const types: WorkType[] = obj.types
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .map((t, index) => {
      const c = (t.color as Record<string, unknown>) || {};
      return {
        id: typeof t.id === 'string' && t.id ? t.id : generateId('type'),
        name: typeof t.name === 'string' && t.name.trim() ? t.name.trim() : `分類 ${index + 1}`,
        color: normalizeRgb({
          r: Number(c.r ?? 37),
          g: Number(c.g ?? 99),
          b: Number(c.b ?? 235),
        }),
        visible: typeof t.visible === 'boolean' ? t.visible : true,
        order: typeof t.order === 'number' ? t.order : index,
      };
    });

  if (types.length === 0) return null;
  const typeIds = new Set(types.map((t) => t.id));
  const fallbackTypeId = types[0].id;

  const blocks = obj.blocks
    .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
    .map((b) => sanitizeBlock(b, typeIds, fallbackTypeId));

  const trashedBlocks = Array.isArray(obj.trashedBlocks)
    ? obj.trashedBlocks
        .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
        .map((b) => sanitizeBlock(b, typeIds, fallbackTypeId))
    : [];

  return {
    version: 2,
    types,
    blocks,
    trashedBlocks,
    settings: sanitizeSettings(obj.settings),
  };
}

function stripRuntimeFields(block: WorkBlock): WorkBlock {
  const { sourceBlockId: _s, occurrenceDate: _o, isHoliday: _h, ...clean } = block;
  return clean;
}

function loadInitialData(): CalendarData {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsed = validateCalendarData(JSON.parse(rawV2));
      if (parsed) return parsed;
    }
    // Seamless migration from v1
    const rawV1 = localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) {
      const parsed = validateCalendarData(JSON.parse(rawV1));
      if (parsed) return parsed;
    }
  } catch {
    // Ignore malformed localStorage data and use defaults
  }
  return createDefaultData();
}

export function useCalendarStore() {
  const [data, setData] = useState<CalendarData>(loadInitialData);
  const pastRef = useRef<CalendarData[]>([]);
  const futureRef = useRef<CalendarData[]>([]);
  const [, forceHistoryTick] = useState(0);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(data));
    } catch {
      // Ignore quota errors
    }
  }, [data]);

  const commit = useCallback((updater: (prev: CalendarData) => CalendarData) => {
    setData((prev) => {
      const next = updater(prev);
      if (next === prev) return prev;
      pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), prev];
      futureRef.current = [];
      forceHistoryTick((n) => n + 1);
      return next;
    });
  }, []);

  const undo = useCallback(() => {
    setData((prev) => {
      if (pastRef.current.length === 0) return prev;
      const previous = pastRef.current[pastRef.current.length - 1];
      pastRef.current = pastRef.current.slice(0, -1);
      futureRef.current = [prev, ...futureRef.current.slice(0, MAX_HISTORY - 1)];
      forceHistoryTick((n) => n + 1);
      return previous;
    });
  }, []);

  const redo = useCallback(() => {
    setData((prev) => {
      if (futureRef.current.length === 0) return prev;
      const next = futureRef.current[0];
      futureRef.current = futureRef.current.slice(1);
      pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), prev];
      forceHistoryTick((n) => n + 1);
      return next;
    });
  }, []);

  // --- Settings ---
  const updateSettings = useCallback((patch: Partial<CalendarSettings>) => {
    setData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
      },
    }));
  }, []);

  // --- Type operations ---
  const addType = useCallback(
    (name: string, color?: RGB): WorkType => {
      const id = generateId('type');
      let created: WorkType | null = null;
      commit((prev) => {
        const chosenColor = color
          ? normalizeRgb(color)
          : getNextDistinctColor(prev.types.map((t) => t.color));
        const newType: WorkType = {
          id,
          name: name.trim() || `新分類 ${prev.types.length + 1}`,
          color: chosenColor,
          visible: true,
          order: prev.types.length,
        };
        created = newType;
        return {
          ...prev,
          types: [...prev.types, newType],
        };
      });
      return (
        created ?? {
          id,
          name: name.trim() || '新分類',
          color: color ? normalizeRgb(color) : { r: 37, g: 99, b: 235 },
          visible: true,
          order: 0,
        }
      );
    },
    [commit]
  );

  const updateType = useCallback(
    (id: string, patch: Partial<Omit<WorkType, 'id'>>) => {
      commit((prev) => ({
        ...prev,
        types: prev.types.map((t) =>
          t.id === id
            ? {
                ...t,
                ...patch,
                color: patch.color ? normalizeRgb(patch.color) : t.color,
              }
            : t
        ),
      }));
    },
    [commit]
  );

  const toggleTypeVisibility = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      types: prev.types.map((t) => (t.id === id ? { ...t, visible: !t.visible } : t)),
    }));
  }, []);

  const deleteType = useCallback(
    (id: string, reassignTypeId?: string) => {
      commit((prev) => {
        if (prev.types.length <= 1) return prev;
        const remainingTypes = prev.types.filter((t) => t.id !== id);
        const fallbackId =
          reassignTypeId && remainingTypes.some((t) => t.id === reassignTypeId)
            ? reassignTypeId
            : remainingTypes[0].id;
        return {
          ...prev,
          types: remainingTypes,
          blocks: prev.blocks.map((b) =>
            b.typeId === id ? { ...b, typeId: fallbackId } : b
          ),
        };
      });
    },
    [commit]
  );

  // --- Block operations ---
  const addBlock = useCallback(
    (block: Omit<WorkBlock, 'id'>): WorkBlock => {
      const id = generateId('blk');
      const cleaned = stripRuntimeFields({ ...block, id });
      commit((prev) => ({
        ...prev,
        blocks: [...prev.blocks, cleaned],
      }));
      return cleaned;
    },
    [commit]
  );

  const updateBlock = useCallback(
    (id: string, patch: Partial<Omit<WorkBlock, 'id'>>) => {
      commit((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) => {
          if (b.id !== id) return b;
          const merged = stripRuntimeFields({ ...b, ...patch, id: b.id });
          if (merged.endDate < merged.startDate) {
            merged.endDate = merged.startDate;
          }
          if (!merged.allDay && merged.endMin <= merged.startMin) {
            merged.endMin = Math.min(1440, merged.startMin + 15);
          }
          return merged;
        }),
      }));
    },
    [commit]
  );

  /**
   * Google Calendar-compatible recurring event update with scope: 'this' | 'following' | 'all'
   */
  const updateRecurringBlock = useCallback(
    (
      masterId: string,
      occurrenceDate: string,
      patch: Partial<Omit<WorkBlock, 'id'>>,
      scope: RecurrenceEditScope
    ) => {
      commit((prev) => {
        const master = prev.blocks.find((b) => b.id === masterId);
        if (!master) return prev;

        const origSpan = Math.max(0, diffDays(master.startDate, master.endDate));
        const newStartDate = patch.startDate ?? occurrenceDate;
        const newEndDate =
          patch.endDate ?? (origSpan > 0 ? addDays(newStartDate, origSpan) : newStartDate);
        const dayDelta = diffDays(occurrenceDate, newStartDate);

        if (scope === 'all') {
          const shiftedStart = addDays(master.startDate, dayDelta);
          const newSpan = Math.max(0, diffDays(newStartDate, newEndDate));
          const updated: WorkBlock = stripRuntimeFields({
            ...master,
            ...patch,
            id: master.id,
            startDate: shiftedStart,
            endDate: addDays(shiftedStart, newSpan),
          });
          if (!updated.allDay && updated.endMin <= updated.startMin) {
            updated.endMin = Math.min(1440, updated.startMin + 15);
          }
          return {
            ...prev,
            blocks: prev.blocks.map((b) => (b.id === masterId ? updated : b)),
          };
        }

        if (scope === 'this') {
          const exDates = Array.from(new Set([...(master.exDates ?? []), occurrenceDate]));
          const overrideBlock: WorkBlock = stripRuntimeFields({
            ...master,
            ...patch,
            id: generateId('blk'),
            startDate: newStartDate,
            endDate: newEndDate < newStartDate ? newStartDate : newEndDate,
            recurrence: undefined,
            exDates: undefined,
            recurringMasterId: master.id,
          });
          if (!overrideBlock.allDay && overrideBlock.endMin <= overrideBlock.startMin) {
            overrideBlock.endMin = Math.min(1440, overrideBlock.startMin + 15);
          }
          return {
            ...prev,
            blocks: [
              ...prev.blocks.map((b) => (b.id === masterId ? { ...b, exDates } : b)),
              overrideBlock,
            ],
          };
        }

        // scope === 'following'
        if (occurrenceDate <= master.startDate) {
          const updated: WorkBlock = stripRuntimeFields({
            ...master,
            ...patch,
            id: master.id,
            startDate: newStartDate,
            endDate: newEndDate < newStartDate ? newStartDate : newEndDate,
          });
          return {
            ...prev,
            blocks: prev.blocks.map((b) => (b.id === masterId ? updated : b)),
          };
        }

        const prevDay = addDays(occurrenceDate, -1);
        const truncatedMaster: WorkBlock = {
          ...master,
          recurrence: master.recurrence
            ? { ...master.recurrence, until: prevDay, count: undefined }
            : undefined,
        };
        const newSeries: WorkBlock = stripRuntimeFields({
          ...master,
          ...patch,
          id: generateId('blk'),
          startDate: newStartDate,
          endDate: newEndDate < newStartDate ? newStartDate : newEndDate,
          exDates: (master.exDates ?? []).filter((d) => d >= newStartDate),
        });
        if (!newSeries.allDay && newSeries.endMin <= newSeries.startMin) {
          newSeries.endMin = Math.min(1440, newSeries.startMin + 15);
        }
        return {
          ...prev,
          blocks: [
            ...prev.blocks.map((b) => (b.id === masterId ? truncatedMaster : b)),
            newSeries,
          ],
        };
      });
    },
    [commit]
  );

  // Soft-delete to Trash
  const deleteBlock = useCallback(
    (id: string) => {
      commit((prev) => {
        const target = prev.blocks.find((b) => b.id === id);
        if (!target) return prev;
        const trashed: WorkBlock = {
          ...stripRuntimeFields(target),
          deletedAt: new Date().toISOString(),
        };
        return {
          ...prev,
          blocks: prev.blocks.filter((b) => b.id !== id),
          trashedBlocks: [trashed, ...prev.trashedBlocks].slice(0, 100),
        };
      });
    },
    [commit]
  );

  const deleteRecurringBlock = useCallback(
    (masterId: string, occurrenceDate: string, scope: RecurrenceEditScope) => {
      commit((prev) => {
        const master = prev.blocks.find((b) => b.id === masterId);
        if (!master) return prev;

        if (scope === 'all' || (scope === 'following' && occurrenceDate <= master.startDate)) {
          const trashed: WorkBlock = {
            ...stripRuntimeFields(master),
            deletedAt: new Date().toISOString(),
          };
          return {
            ...prev,
            blocks: prev.blocks.filter((b) => b.id !== masterId),
            trashedBlocks: [trashed, ...prev.trashedBlocks].slice(0, 100),
          };
        }

        if (scope === 'this') {
          const exDates = Array.from(new Set([...(master.exDates ?? []), occurrenceDate]));
          return {
            ...prev,
            blocks: prev.blocks.map((b) => (b.id === masterId ? { ...b, exDates } : b)),
          };
        }

        // scope === 'following'
        const prevDay = addDays(occurrenceDate, -1);
        return {
          ...prev,
          blocks: prev.blocks.map((b) =>
            b.id === masterId && b.recurrence
              ? {
                  ...b,
                  recurrence: { ...b.recurrence, until: prevDay, count: undefined },
                }
              : b
          ),
        };
      });
    },
    [commit]
  );

  const toggleTaskCompleted = useCallback(
    (block: WorkBlock) => {
      const nextCompleted = !block.completed;
      if (block.sourceBlockId && block.occurrenceDate) {
        updateRecurringBlock(
          block.sourceBlockId,
          block.occurrenceDate,
          { completed: nextCompleted },
          'this'
        );
      } else {
        updateBlock(block.id, { completed: nextCompleted });
      }
    },
    [updateBlock, updateRecurringBlock]
  );

  // --- Trash operations ---
  const restoreTrashedBlock = useCallback(
    (id: string) => {
      commit((prev) => {
        const target = prev.trashedBlocks.find((b) => b.id === id);
        if (!target) return prev;
        const { deletedAt: _d, ...restored } = target;
        const validTypeId = prev.types.some((t) => t.id === restored.typeId)
          ? restored.typeId
          : prev.types[0]?.id ?? restored.typeId;
        return {
          ...prev,
          blocks: [...prev.blocks, { ...restored, typeId: validTypeId }],
          trashedBlocks: prev.trashedBlocks.filter((b) => b.id !== id),
        };
      });
    },
    [commit]
  );

  const permanentlyDeleteTrashedBlock = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        trashedBlocks: prev.trashedBlocks.filter((b) => b.id !== id),
      }));
    },
    [commit]
  );

  const emptyTrash = useCallback(() => {
    commit((prev) => ({
      ...prev,
      trashedBlocks: [],
    }));
  }, [commit]);

  const duplicateBlock = useCallback(
    (blockOrId: WorkBlock | string): WorkBlock | null => {
      const found =
        typeof blockOrId === 'string'
          ? data.blocks.find((b) => b.id === blockOrId)
          : blockOrId;
      if (!found) return null;
      const clean = stripRuntimeFields(found);
      const { id: _id, exDates: _ex, recurringMasterId: _rm, ...rest } = clean;
      return addBlock({
        ...rest,
        title: `${found.title} (副本)`,
      });
    },
    [addBlock, data.blocks]
  );

  // --- Data import/export/reset ---
  const exportJson = useCallback((): string => {
    return JSON.stringify(data, null, 2);
  }, [data]);

  const importJson = useCallback(
    (jsonText: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(jsonText);
        const validated = validateCalendarData(parsed);
        if (!validated) {
          return { ok: false, error: 'JSON 格式不正確或缺少 types / blocks 資料' };
        }
        commit(() => validated);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : '無法解析 JSON 檔案',
        };
      }
    },
    [commit]
  );

  const importIcs = useCallback(
    (icsText: string): { ok: boolean; importedCount: number; newTypeCount: number; error?: string } => {
      try {
        const parsed = importBlocksFromIcs(icsText, data.types);
        if (parsed.importedCount === 0) {
          return {
            ok: false,
            importedCount: 0,
            newTypeCount: 0,
            error: '檔案中找不到有效的 VEVENT / VTODO 活動資料',
          };
        }
        commit((prev) => {
          const existingTypeIds = new Set(prev.types.map((t) => t.id));
          const mergedTypes = [
            ...prev.types,
            ...parsed.newTypes.filter((t) => !existingTypeIds.has(t.id)),
          ];
          const newBlocks: WorkBlock[] = parsed.blocks.map((b) => ({
            ...b,
            id: generateId('blk'),
          }));
          return {
            ...prev,
            types: mergedTypes,
            blocks: [...prev.blocks, ...newBlocks],
          };
        });
        return {
          ok: true,
          importedCount: parsed.importedCount,
          newTypeCount: parsed.newTypes.length,
        };
      } catch (err) {
        return {
          ok: false,
          importedCount: 0,
          newTypeCount: 0,
          error: err instanceof Error ? err.message : '無法解析 .ics 檔案',
        };
      }
    },
    [commit, data.types]
  );

  const resetToDefaults = useCallback(() => {
    commit(() => createDefaultData());
  }, [commit]);

  const clearAllBlocks = useCallback(() => {
    commit((prev) => ({ ...prev, blocks: [] }));
  }, [commit]);

  return {
    types: data.types,
    blocks: data.blocks,
    trashedBlocks: data.trashedBlocks,
    settings: data.settings,
    canUndo: pastRef.current.length > 0,
    canRedo: futureRef.current.length > 0,
    undo,
    redo,
    updateSettings,
    addType,
    updateType,
    toggleTypeVisibility,
    deleteType,
    addBlock,
    updateBlock,
    updateRecurringBlock,
    deleteBlock,
    deleteRecurringBlock,
    toggleTaskCompleted,
    restoreTrashedBlock,
    permanentlyDeleteTrashedBlock,
    emptyTrash,
    duplicateBlock,
    exportJson,
    importJson,
    importIcs,
    resetToDefaults,
    clearAllBlocks,
  };
}
