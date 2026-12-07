import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarData, RGB, WorkBlock, WorkType } from '../types';
import { createDefaultData } from '../data/defaults';
import { getNextDistinctColor, normalizeRgb } from '../utils/colors';

const STORAGE_KEY = 'chronoblock_calendar_data_v1';
const MAX_HISTORY = 60;

function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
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

  const blocks: WorkBlock[] = obj.blocks
    .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
    .map((b) => {
      const startDate =
        typeof b.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.startDate)
          ? b.startDate
          : '2026-01-01';
      const rawEndDate =
        typeof b.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.endDate)
          ? b.endDate
          : startDate;
      const endDate = rawEndDate < startDate ? startDate : rawEndDate;
      const startMin = Math.max(0, Math.min(1439, Number(b.startMin ?? 540)));
      const endMin = Math.max(startMin + 1, Math.min(1440, Number(b.endMin ?? 600)));
      const typeId =
        typeof b.typeId === 'string' && typeIds.has(b.typeId) ? b.typeId : fallbackTypeId;
      return {
        id: typeof b.id === 'string' && b.id ? b.id : generateId('blk'),
        title: typeof b.title === 'string' ? b.title : '未命名工作區塊',
        typeId,
        startDate,
        endDate,
        startMin,
        endMin,
        allDay: Boolean(b.allDay),
        notes: typeof b.notes === 'string' ? b.notes : undefined,
      };
    });

  return { version: 1, types, blocks };
}

function loadInitialData(): CalendarData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = validateCalendarData(JSON.parse(raw));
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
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

  const toggleTypeVisibility = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        types: prev.types.map((t) => (t.id === id ? { ...t, visible: !t.visible } : t)),
      }));
    },
    []
  );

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
      const newBlock: WorkBlock = { ...block, id };
      commit((prev) => ({
        ...prev,
        blocks: [...prev.blocks, newBlock],
      }));
      return newBlock;
    },
    [commit]
  );

  const updateBlock = useCallback(
    (id: string, patch: Partial<Omit<WorkBlock, 'id'>>) => {
      commit((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) => {
          if (b.id !== id) return b;
          const merged = { ...b, ...patch };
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

  const deleteBlock = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        blocks: prev.blocks.filter((b) => b.id !== id),
      }));
    },
    [commit]
  );

  const duplicateBlock = useCallback(
    (id: string): WorkBlock | null => {
      const found = data.blocks.find((b) => b.id === id);
      if (!found) return null;
      return addBlock({
        ...found,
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

  const resetToDefaults = useCallback(() => {
    commit(() => createDefaultData());
  }, [commit]);

  const clearAllBlocks = useCallback(() => {
    commit((prev) => ({ ...prev, blocks: [] }));
  }, [commit]);

  return {
    types: data.types,
    blocks: data.blocks,
    canUndo: pastRef.current.length > 0,
    canRedo: futureRef.current.length > 0,
    undo,
    redo,
    addType,
    updateType,
    toggleTypeVisibility,
    deleteType,
    addBlock,
    updateBlock,
    deleteBlock,
    duplicateBlock,
    exportJson,
    importJson,
    resetToDefaults,
    clearAllBlocks,
  };
}
