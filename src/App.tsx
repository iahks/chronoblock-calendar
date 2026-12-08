import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Bell, Search, Settings, Trash2, X } from 'lucide-react';
import {
  DaySpanOption,
  Granularity,
  GRANULARITY_META,
  RecurrenceEditScope,
  WorkBlock,
  WorkType,
} from './types';
import { useCalendarStore } from './store/useCalendarStore';
import { useReminders } from './hooks/useReminders';
import { getNextDistinctColor, rgbToCss } from './utils/colors';
import {
  addDays,
  addMonths,
  addYears,
  blockOverlapsDateRange,
  diffDays,
  formatDateShort,
  formatTimeDisplay,
  getMonthGridDays,
  getStartOfWeek,
  getTodayKey,
  maxDateKey,
  minDateKey,
  parseDateKey,
} from './utils/dates';
import { exportBlocksToIcs } from './utils/ics';
import { getHolidayBlocksForRange } from './utils/holidays';
import {
  expandBlocksForRange,
  getMasterBlockId,
  getNextOccurrenceDate,
  isRecurringBlock,
} from './utils/recurrence';
import { TopToolbar } from './components/TopToolbar';
import { Sidebar } from './components/Sidebar';
import { TimelineView } from './components/TimelineView';
import { MonthView } from './components/MonthView';
import { DayCoarseView } from './components/DayCoarseView';
import { YearView } from './components/YearView';
import { AgendaView } from './components/AgendaView';
import { BlockModal } from './components/BlockModal';
import { TypeModal } from './components/TypeModal';
import { AnalyticsModal } from './components/AnalyticsModal';
import { SearchModal } from './components/SearchModal';
import { EventPopover } from './components/EventPopover';
import { RecurrenceScopeModal } from './components/RecurrenceScopeModal';
import { SettingsModal } from './components/SettingsModal';
import { TrashModal } from './components/TrashModal';

const THEME_KEY = 'spanslate_theme_v1';
const LEGACY_THEME_KEY = 'chronoblock_theme_v1';

function downloadFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface PendingRecurringAction {
  action: 'edit' | 'delete';
  block: WorkBlock;
  patch?: Partial<Omit<WorkBlock, 'id'>>;
}

export const App: React.FC = () => {
  const store = useCalendarStore();
  const { settings } = store;

  const [granularity, setGranularity] = useState<Granularity>('hour');
  const [anchorDate, setAnchorDate] = useState<string>(getTodayKey);
  const [daySpan, setDaySpan] = useState<DaySpanOption>(7);
  const [minuteSnap, setMinuteSnap] = useState<1 | 5 | 15>(5);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [activeTypeId, setActiveTypeId] = useState<string>(() => store.types[0]?.id ?? '');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY) ?? localStorage.getItem(LEGACY_THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  // Popover & Modals
  const [inspected, setInspected] = useState<{
    block: WorkBlock;
    pos: { x: number; y: number };
  } | null>(null);
  const [editingBlock, setEditingBlock] = useState<WorkBlock | null>(null);
  const [creatingBlock, setCreatingBlock] = useState(false);
  const [pendingRecurring, setPendingRecurring] = useState<PendingRecurringAction | null>(null);
  const [typeModalState, setTypeModalState] = useState<
    { mode: 'create' } | { mode: 'edit'; type: WorkType } | null
  >(null);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);

  // Reminders engine
  const { activeAlerts, dismissAlert } = useReminders(store.blocks, settings);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const activeType = useMemo(() => {
    return store.types.find((t) => t.id === activeTypeId) ?? store.types[0];
  }, [store.types, activeTypeId]);

  const typesMap = useMemo(() => {
    const m = new Map<string, WorkType>();
    for (const t of store.types) m.set(t.id, t);
    return m;
  }, [store.types]);

  const visibleRawBlocks = useMemo(() => {
    return store.blocks.filter((b) => typesMap.get(b.typeId)?.visible !== false);
  }, [store.blocks, typesMap]);

  // Compute visible date range & heading for current granularity
  const viewInfo = useMemo(() => {
    const parsed = parseDateKey(anchorDate);
    const year = parsed.getFullYear();
    const month = parsed.getMonth();
    const weekStartsOnMonday = settings.weekStartsOn === 1;

    if (granularity === 'year') {
      return {
        heading: `${year}年 全年總覽`,
        rangeStart: `${year}-01-01`,
        rangeEnd: `${year}-12-31`,
        days: [] as string[],
        year,
        month,
      };
    }

    if (granularity === 'month') {
      const gridDays = getMonthGridDays(year, month, weekStartsOnMonday);
      return {
        heading: `${year}年 ${month + 1}月`,
        rangeStart: gridDays[0],
        rangeEnd: gridDays[gridDays.length - 1],
        days: [] as string[],
        year,
        month,
      };
    }

    if (granularity === 'agenda') {
      const rangeStart = anchorDate;
      const rangeEnd = addDays(anchorDate, 59);
      return {
        heading: `時間表 · ${formatDateShort(rangeStart)} – ${formatDateShort(rangeEnd)}`,
        rangeStart,
        rangeEnd,
        days: [] as string[],
        year,
        month,
      };
    }

    if (granularity === 'day') {
      const start = getStartOfWeek(anchorDate, weekStartsOnMonday);
      const rawDays = Array.from({ length: 14 }, (_, i) => addDays(start, i));
      const days = settings.showWeekends
        ? rawDays
        : rawDays.filter((dk) => {
            const dow = parseDateKey(dk).getDay();
            return dow !== 0 && dow !== 6;
          });
      return {
        heading: `${year}年 · ${formatDateShort(days[0])} – ${formatDateShort(
          days[days.length - 1]
        )}`,
        rangeStart: days[0],
        rangeEnd: days[days.length - 1],
        days,
        year,
        month,
      };
    }

    // Timeline views: period / hour / minute
    let days: string[];
    if (daySpan === 7) {
      const start = getStartOfWeek(anchorDate, weekStartsOnMonday);
      const fullWeek = Array.from({ length: 7 }, (_, i) => addDays(start, i));
      days = settings.showWeekends
        ? fullWeek
        : fullWeek.filter((dk) => {
            const dow = parseDateKey(dk).getDay();
            return dow !== 0 && dow !== 6;
          });
    } else if (daySpan === 4) {
      days = Array.from({ length: 4 }, (_, i) => addDays(anchorDate, i));
    } else if (daySpan === 3) {
      days = Array.from({ length: 3 }, (_, i) => addDays(anchorDate, i - 1));
    } else {
      days = [anchorDate];
    }

    const heading =
      days.length === 1
        ? `${year}年 ${month + 1}月 ${parsed.getDate()}日`
        : `${year}年 · ${formatDateShort(days[0])} – ${formatDateShort(days[days.length - 1])}`;
    return {
      heading,
      rangeStart: days[0],
      rangeEnd: days[days.length - 1],
      days,
      year,
      month,
    };
  }, [anchorDate, granularity, daySpan, settings.weekStartsOn, settings.showWeekends]);

  // Expand recurring events + optional Taiwan holidays for current visible range
  const expandedVisibleBlocks = useMemo(() => {
    const expanded = expandBlocksForRange(
      visibleRawBlocks,
      viewInfo.rangeStart,
      viewInfo.rangeEnd
    );
    if (!settings.showHolidays) return expanded;
    const holidays = getHolidayBlocksForRange(viewInfo.rangeStart, viewInfo.rangeEnd);
    return [...holidays, ...expanded];
  }, [visibleRawBlocks, viewInfo.rangeStart, viewInfo.rangeEnd, settings.showHolidays]);

  // Expanded blocks without holidays (for accurate analytics & status bar hours)
  const expandedUserBlocks = useMemo(
    () => expandedVisibleBlocks.filter((b) => !b.isHoliday),
    [expandedVisibleBlocks]
  );

  // Quick stats for bottom status bar
  const viewSummary = useMemo(() => {
    let count = 0;
    let hours = 0;
    for (const b of expandedUserBlocks) {
      if (!blockOverlapsDateRange(b, viewInfo.rangeStart, viewInfo.rangeEnd)) continue;
      count += 1;
      const effStart = maxDateKey(b.startDate, viewInfo.rangeStart);
      const effEnd = minDateKey(b.endDate, viewInfo.rangeEnd);
      const d = Math.max(1, diffDays(effStart, effEnd) + 1);
      hours += d * (b.allDay ? 8 : (b.endMin - b.startMin) / 60);
    }
    return { count, hours };
  }, [expandedUserBlocks, viewInfo.rangeStart, viewInfo.rangeEnd]);

  // Navigation handlers
  const handlePrev = useCallback(() => {
    setInspected(null);
    setAnchorDate((prev) => {
      if (granularity === 'year') return addYears(prev, -1);
      if (granularity === 'month') return addMonths(prev, -1);
      if (granularity === 'agenda') return addDays(prev, -30);
      if (granularity === 'day') return addDays(prev, -7);
      return addDays(prev, -daySpan);
    });
  }, [granularity, daySpan]);

  const handleNext = useCallback(() => {
    setInspected(null);
    setAnchorDate((prev) => {
      if (granularity === 'year') return addYears(prev, 1);
      if (granularity === 'month') return addMonths(prev, 1);
      if (granularity === 'agenda') return addDays(prev, 30);
      if (granularity === 'day') return addDays(prev, 7);
      return addDays(prev, daySpan);
    });
  }, [granularity, daySpan]);

  const handleToday = useCallback(() => {
    setInspected(null);
    setAnchorDate(getTodayKey());
  }, []);

  const handleGranularityChange = useCallback(
    (next: Granularity) => {
      setInspected(null);
      setGranularity(next);
      if (next === 'minute' && daySpan === 7) {
        setDaySpan(3);
      }
    },
    [daySpan]
  );

  const handleZoomToDate = useCallback((dateKey: string, target: Granularity) => {
    setInspected(null);
    setAnchorDate(dateKey);
    setGranularity(target);
  }, []);

  // --- Recurrence-aware Edit / Drag / Delete handlers ---
  const handleMoveOrResizeBlock = useCallback(
    (block: WorkBlock, patch: Partial<Omit<WorkBlock, 'id'>>) => {
      if (block.isHoliday) return;
      setInspected(null);
      if (isRecurringBlock(block)) {
        setPendingRecurring({ action: 'edit', block, patch });
      } else {
        store.updateBlock(block.id, patch);
      }
    },
    [store]
  );

  const handleRequestDeleteBlock = useCallback(
    (block: WorkBlock) => {
      if (block.isHoliday) return;
      setInspected(null);
      setEditingBlock(null);
      if (isRecurringBlock(block)) {
        setPendingRecurring({ action: 'delete', block });
      } else {
        store.deleteBlock(block.id);
        setSelectedBlockId(null);
        showToast('已移至垃圾桶（可至垃圾桶還原或按 Ctrl+Z 復原）');
      }
    },
    [store, showToast]
  );

  const handleConfirmRecurringScope = useCallback(
    (scope: RecurrenceEditScope) => {
      if (!pendingRecurring) return;
      const { action, block, patch } = pendingRecurring;
      const masterId = getMasterBlockId(block);
      const occDate = block.occurrenceDate ?? block.startDate;

      if (action === 'delete') {
        store.deleteRecurringBlock(masterId, occDate, scope);
        setSelectedBlockId(null);
        showToast(
          scope === 'this'
            ? '已刪除此場次重複活動'
            : scope === 'following'
            ? '已刪除此活動及之後的場次'
            : '已將整個重複系列移至垃圾桶'
        );
      } else if (action === 'edit' && patch) {
        store.updateRecurringBlock(masterId, occDate, patch, scope);
        showToast(
          scope === 'this'
            ? '已更新此場次活動'
            : scope === 'following'
            ? '已更新此活動及之後的場次'
            : '已更新整個重複系列'
        );
      }
      setPendingRecurring(null);
    },
    [pendingRecurring, store, showToast]
  );

  const handleSaveEditedBlock = useCallback(
    (patch: Omit<WorkBlock, 'id'>) => {
      if (!editingBlock) return;
      if (isRecurringBlock(editingBlock)) {
        setPendingRecurring({ action: 'edit', block: editingBlock, patch });
        setEditingBlock(null);
      } else {
        store.updateBlock(editingBlock.id, patch);
        setEditingBlock(null);
        showToast('已儲存活動變更');
      }
    },
    [editingBlock, store, showToast]
  );

  const handleCreateQuickBlock = useCallback(
    (blk: Omit<WorkBlock, 'id'>): WorkBlock => {
      const withDefaults: Omit<WorkBlock, 'id'> = {
        ...blk,
        reminders:
          blk.reminders ??
          (settings.defaultReminderMinutes !== null
            ? [{ method: 'popup', minutes: settings.defaultReminderMinutes }]
            : undefined),
      };
      return store.addBlock(withDefaults);
    },
    [store, settings.defaultReminderMinutes]
  );

  // Keep inspected block synced with latest store state (e.g. toggling task checkbox)
  const activeInspectedBlock = useMemo(() => {
    if (!inspected) return null;
    const live = expandedVisibleBlocks.find((b) => b.id === inspected.block.id);
    return live ?? inspected.block;
  }, [inspected, expandedVisibleBlocks]);

  // Global keyboard shortcuts (SpanSlate + Google Calendar compatible)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
        return;
      }

      if (e.key === 'Escape') {
        if (pendingRecurring) setPendingRecurring(null);
        else if (searchOpen) setSearchOpen(false);
        else if (analyticsOpen) setAnalyticsOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (trashOpen) setTrashOpen(false);
        else if (editingBlock) setEditingBlock(null);
        else if (creatingBlock) setCreatingBlock(false);
        else if (typeModalState) setTypeModalState(null);
        else if (inspected) setInspected(null);
        else setSelectedBlockId(null);
        return;
      }

      if (inEditable) return;

      const anyModalOpen =
        Boolean(editingBlock) ||
        creatingBlock ||
        Boolean(typeModalState) ||
        analyticsOpen ||
        searchOpen ||
        settingsOpen ||
        trashOpen ||
        Boolean(pendingRecurring);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          store.redo();
          showToast('已重做操作');
        } else {
          store.undo();
          showToast('已復原上一步');
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        store.redo();
        showToast('已重做操作');
        return;
      }

      if (anyModalOpen) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedBlockId) {
        const targetBlock =
          expandedVisibleBlocks.find((b) => b.id === selectedBlockId) ??
          store.blocks.find((b) => b.id === selectedBlockId);
        if (targetBlock && !targetBlock.isHoliday) {
          e.preventDefault();
          handleRequestDeleteBlock(targetBlock);
        }
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const key = e.key.toLowerCase();
        const idx = Number(e.key) - 1;
        if (e.key >= '1' && e.key <= '7' && idx >= 0 && idx < GRANULARITY_META.length) {
          handleGranularityChange(GRANULARITY_META[idx].id);
        } else if (key === 't') {
          handleToday();
        } else if (key === 'j' || key === 'n') {
          handleNext();
        } else if (key === 'k' || key === 'p') {
          handlePrev();
        } else if (key === 'c') {
          e.preventDefault();
          setInspected(null);
          setCreatingBlock(true);
        } else if (e.key === '/') {
          e.preventDefault();
          setSearchOpen(true);
        } else if (key === 'd') {
          setGranularity('hour');
          setDaySpan(1);
        } else if (key === 'w') {
          setGranularity('hour');
          setDaySpan(7);
        } else if (key === 'x') {
          setGranularity('hour');
          setDaySpan(4);
        } else if (key === 'm') {
          setGranularity('month');
        } else if (key === 'y') {
          setGranularity('year');
        } else if (key === 'a') {
          setGranularity('agenda');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    analyticsOpen,
    creatingBlock,
    editingBlock,
    expandedVisibleBlocks,
    handleGranularityChange,
    handleNext,
    handlePrev,
    handleRequestDeleteBlock,
    handleToday,
    inspected,
    pendingRecurring,
    searchOpen,
    selectedBlockId,
    settingsOpen,
    showToast,
    store,
    trashOpen,
    typeModalState,
  ]);

  // Import / Export / Reset
  const handleExportJson = () => {
    const json = store.exportJson();
    downloadFile(json, `spanslate-backup-${getTodayKey()}.json`, 'application/json');
    showToast('已匯出 JSON 完整備份');
  };

  const handleExportIcs = () => {
    const ics = exportBlocksToIcs(store.blocks, typesMap, settings.primaryTimeZone);
    downloadFile(ics, `spanslate-calendar-${getTodayKey()}.ics`, 'text/calendar;charset=utf-8');
    showToast('已匯出 Google Calendar 相容 .ics 檔案');
  };

  const handleImportJson = (text: string) => {
    const res = store.importJson(text);
    if (res.ok) {
      showToast('已成功匯入 JSON 排程資料');
    } else {
      showToast(`匯入失敗：${res.error}`);
    }
  };

  const handleImportIcs = (text: string) => {
    const res = store.importIcs(text);
    if (res.ok) {
      const typeMsg = res.newTypeCount > 0 ? `，並自動建立 ${res.newTypeCount} 個分類` : '';
      showToast(`已成功從 .ics 匯入 ${res.importedCount} 個活動${typeMsg}`);
    } else {
      showToast(`ICS 匯入失敗：${res.error}`);
    }
  };

  const handleResetDefaults = () => {
    if (window.confirm('確定要重設為預設範例資料嗎？（可用 Ctrl+Z 復原）')) {
      store.resetToDefaults();
      setSelectedBlockId(null);
      setInspected(null);
      showToast('已重設為預設範例資料');
    }
  };

  return (
    <div className="app-shell">
      <TopToolbar
        granularity={granularity}
        heading={viewInfo.heading}
        daySpan={daySpan}
        minuteSnap={minuteSnap}
        canUndo={store.canUndo}
        canRedo={store.canRedo}
        theme={theme}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onGranularityChange={handleGranularityChange}
        onDaySpanChange={setDaySpan}
        onMinuteSnapChange={setMinuteSnap}
        onPrev={handlePrev}
        onNext={handleNext}
        onToday={handleToday}
        onUndo={() => {
          store.undo();
          showToast('已復原上一步');
        }}
        onRedo={() => {
          store.redo();
          showToast('已重做操作');
        }}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenAnalytics={() => setAnalyticsOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onExport={handleExportJson}
        onExportIcs={handleExportIcs}
        onImportJson={handleImportJson}
        onImportIcs={handleImportIcs}
        onResetDefaults={handleResetDefaults}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />

      <div className="app-workspace">
        {sidebarOpen && (
          <Sidebar
            types={store.types}
            blocks={store.blocks}
            activeTypeId={activeType.id}
            anchorDate={anchorDate}
            weekStartsOn={settings.weekStartsOn}
            showHolidays={settings.showHolidays}
            trashedCount={store.trashedBlocks.length}
            onSelectActiveType={setActiveTypeId}
            onToggleTypeVisibility={store.toggleTypeVisibility}
            onToggleHolidays={() =>
              store.updateSettings({ showHolidays: !settings.showHolidays })
            }
            onOpenCreateType={() => setTypeModalState({ mode: 'create' })}
            onOpenEditType={(t) => setTypeModalState({ mode: 'edit', type: t })}
            onOpenCreateBlock={() => {
              setInspected(null);
              setCreatingBlock(true);
            }}
            onOpenTrash={() => setTrashOpen(true)}
            onSelectDate={(dateKey) => {
              setInspected(null);
              setAnchorDate(dateKey);
            }}
          />
        )}

        <main className="calendar-stage">
          {granularity === 'year' && (
            <YearView
              year={viewInfo.year}
              blocks={expandedVisibleBlocks}
              typesMap={typesMap}
              activeType={activeType}
              selectedBlockId={selectedBlockId}
              onSelectBlock={setSelectedBlockId}
              onInspectBlock={(block, pos) => setInspected({ block, pos })}
              onEditBlock={(block) => {
                setInspected(null);
                setEditingBlock(block);
              }}
              onMoveOrResizeBlock={handleMoveOrResizeBlock}
              onCreateBlock={handleCreateQuickBlock}
              onZoomToDate={handleZoomToDate}
            />
          )}

          {granularity === 'month' && (
            <MonthView
              year={viewInfo.year}
              monthIndex={viewInfo.month}
              blocks={expandedVisibleBlocks}
              typesMap={typesMap}
              activeType={activeType}
              selectedBlockId={selectedBlockId}
              weekStartsOn={settings.weekStartsOn}
              showWeekends={settings.showWeekends}
              timeFormat={settings.timeFormat}
              onSelectBlock={setSelectedBlockId}
              onInspectBlock={(block, pos) => setInspected({ block, pos })}
              onEditBlock={(block) => {
                setInspected(null);
                setEditingBlock(block);
              }}
              onMoveOrResizeBlock={handleMoveOrResizeBlock}
              onCreateBlock={handleCreateQuickBlock}
              onToggleTaskCompleted={store.toggleTaskCompleted}
              onZoomToDate={handleZoomToDate}
            />
          )}

          {granularity === 'day' && (
            <DayCoarseView
              days={viewInfo.days}
              blocks={expandedVisibleBlocks}
              typesMap={typesMap}
              activeType={activeType}
              selectedBlockId={selectedBlockId}
              timeFormat={settings.timeFormat}
              onSelectBlock={setSelectedBlockId}
              onInspectBlock={(block, pos) => setInspected({ block, pos })}
              onEditBlock={(block) => {
                setInspected(null);
                setEditingBlock(block);
              }}
              onMoveOrResizeBlock={handleMoveOrResizeBlock}
              onCreateBlock={handleCreateQuickBlock}
              onToggleTaskCompleted={store.toggleTaskCompleted}
              onZoomToDate={handleZoomToDate}
            />
          )}

          {(granularity === 'period' ||
            granularity === 'hour' ||
            granularity === 'minute') && (
            <TimelineView
              granularity={granularity}
              days={viewInfo.days}
              minuteSnap={minuteSnap}
              blocks={expandedVisibleBlocks}
              typesMap={typesMap}
              activeType={activeType}
              selectedBlockId={selectedBlockId}
              timeFormat={settings.timeFormat}
              primaryTimeZone={settings.primaryTimeZone}
              secondaryTimeZone={settings.secondaryTimeZone}
              secondaryTimeZoneLabel={settings.secondaryTimeZoneLabel}
              onSelectBlock={setSelectedBlockId}
              onInspectBlock={(block, pos) => setInspected({ block, pos })}
              onEditBlock={(block) => {
                setInspected(null);
                setEditingBlock(block);
              }}
              onMoveOrResizeBlock={handleMoveOrResizeBlock}
              onCreateBlock={handleCreateQuickBlock}
              onToggleTaskCompleted={store.toggleTaskCompleted}
              onZoomToDate={handleZoomToDate}
            />
          )}

          {granularity === 'agenda' && (
            <AgendaView
              rangeStart={viewInfo.rangeStart}
              rangeEnd={viewInfo.rangeEnd}
              blocks={expandedVisibleBlocks}
              typesMap={typesMap}
              activeType={activeType}
              selectedBlockId={selectedBlockId}
              timeFormat={settings.timeFormat}
              onSelectBlock={setSelectedBlockId}
              onInspectBlock={(block, pos) => setInspected({ block, pos })}
              onToggleTaskCompleted={store.toggleTaskCompleted}
              onZoomToDate={handleZoomToDate}
            />
          )}
        </main>
      </div>

      {/* Bottom Status Bar */}
      <footer className="status-bar">
        <div className="status-left">
          <span className="status-chip">
            <span
              className="type-color-dot"
              style={{ backgroundColor: rgbToCss(activeType.color) }}
            />
            預設分類：{activeType.name}
          </span>
          <span className="status-sep">·</span>
          <span>
            目前視圖：{viewSummary.count} 個活動 / {viewSummary.hours.toFixed(1)} 小時
          </span>
          {!settings.showWeekends && (
            <>
              <span className="status-sep">·</span>
              <span className="status-badge">工作日模式</span>
            </>
          )}
        </div>

        <div className="status-right">
          <button
            type="button"
            className="status-link"
            onClick={() => setSearchOpen(true)}
          >
            <Search size={12} />
            <span>搜尋 (/)</span>
          </button>
          <button
            type="button"
            className="status-link"
            onClick={() => setAnalyticsOpen(true)}
          >
            <BarChart3 size={12} />
            <span>統計分析</span>
          </button>
          <button
            type="button"
            className="status-link"
            onClick={() => setTrashOpen(true)}
          >
            <Trash2 size={12} />
            <span>垃圾桶 ({store.trashedBlocks.length})</span>
          </button>
          <button
            type="button"
            className="status-link"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings size={12} />
            <span>設定</span>
          </button>
          <span className="status-shortcuts">快捷鍵：1-7 / D W X M Y A · C 建立 · T 今天</span>
        </div>
      </footer>

      {/* Event Preview Popover (Single Click) */}
      {inspected && activeInspectedBlock && (
        <EventPopover
          block={activeInspectedBlock}
          type={typesMap.get(activeInspectedBlock.typeId) ?? activeType}
          anchorPos={inspected.pos}
          timeFormat={settings.timeFormat}
          onEdit={() => {
            setEditingBlock(activeInspectedBlock);
            setInspected(null);
          }}
          onDuplicate={() => {
            const dup = store.duplicateBlock(activeInspectedBlock);
            if (dup) setSelectedBlockId(dup.id);
            setInspected(null);
            showToast('已複製活動');
          }}
          onDelete={() => handleRequestDeleteBlock(activeInspectedBlock)}
          onToggleTaskCompleted={() => store.toggleTaskCompleted(activeInspectedBlock)}
          onClose={() => setInspected(null)}
        />
      )}

      {/* Recurrence Scope Confirmation Modal */}
      {pendingRecurring && (
        <RecurrenceScopeModal
          action={pendingRecurring.action}
          blockTitle={pendingRecurring.block.title}
          onConfirm={handleConfirmRecurringScope}
          onClose={() => setPendingRecurring(null)}
        />
      )}

      {/* Create Block Modal */}
      {creatingBlock && (
        <BlockModal
          mode="create"
          initialBlock={{
            title: '',
            typeId: activeType.id,
            startDate: anchorDate,
            endDate: anchorDate,
            startMin: 540,
            endMin: 600,
            allDay: granularity === 'year' || granularity === 'month' || granularity === 'day',
            eventType: 'default',
            busyStatus: 'busy',
            visibility: 'default',
          }}
          types={store.types}
          defaultReminderMinutes={settings.defaultReminderMinutes}
          onSave={(blk) => {
            const created = store.addBlock(blk);
            setSelectedBlockId(created.id);
            setCreatingBlock(false);
            showToast('已建立新活動');
          }}
          onClose={() => setCreatingBlock(false)}
        />
      )}

      {/* Edit Block Modal */}
      {editingBlock && (
        <BlockModal
          mode="edit"
          initialBlock={editingBlock}
          types={store.types}
          defaultReminderMinutes={settings.defaultReminderMinutes}
          onSave={handleSaveEditedBlock}
          onDelete={() => handleRequestDeleteBlock(editingBlock)}
          onDuplicate={() => {
            const dup = store.duplicateBlock(editingBlock);
            if (dup) setSelectedBlockId(dup.id);
            setEditingBlock(null);
            showToast('已複製活動');
          }}
          onClose={() => setEditingBlock(null)}
        />
      )}

      {/* Create / Edit Type Modal */}
      {typeModalState && (
        <TypeModal
          mode={typeModalState.mode}
          initialName={typeModalState.mode === 'edit' ? typeModalState.type.name : ''}
          initialColor={
            typeModalState.mode === 'edit'
              ? typeModalState.type.color
              : getNextDistinctColor(store.types.map((t) => t.color))
          }
          canDelete={typeModalState.mode === 'edit' && store.types.length > 1}
          blockCount={
            typeModalState.mode === 'edit'
              ? store.blocks.filter((b) => b.typeId === typeModalState.type.id).length
              : 0
          }
          otherTypes={
            typeModalState.mode === 'edit'
              ? store.types.filter((t) => t.id !== typeModalState.type.id)
              : []
          }
          onSave={(name, color) => {
            if (typeModalState.mode === 'create') {
              const created = store.addType(name, color);
              setActiveTypeId(created.id);
              showToast(`已新增分類「${name}」`);
            } else {
              store.updateType(typeModalState.type.id, { name, color });
              showToast(`已更新分類「${name}」`);
            }
            setTypeModalState(null);
          }}
          onDelete={(reassignId) => {
            if (typeModalState.mode === 'edit') {
              store.deleteType(typeModalState.type.id, reassignId);
              showToast(`已刪除分類「${typeModalState.type.name}」`);
            }
            setTypeModalState(null);
          }}
          onClose={() => setTypeModalState(null)}
        />
      )}

      {/* Analytics Modal */}
      {analyticsOpen && (
        <AnalyticsModal
          rangeLabel={viewInfo.heading}
          rangeStart={viewInfo.rangeStart}
          rangeEnd={viewInfo.rangeEnd}
          blocks={expandedUserBlocks}
          types={store.types}
          onClose={() => setAnalyticsOpen(false)}
        />
      )}

      {/* Search Modal */}
      {searchOpen && (
        <SearchModal
          blocks={store.blocks}
          typesMap={typesMap}
          onSelectResult={(block) => {
            const targetDate = getNextOccurrenceDate(block, getTodayKey());
            setAnchorDate(targetDate);
            setSelectedBlockId(block.id);
            if (block.allDay && granularity === 'minute') {
              setGranularity('month');
            } else if (!block.allDay && (granularity === 'year' || granularity === 'month')) {
              setGranularity('hour');
            }
            setSearchOpen(false);
            setEditingBlock(block);
          }}
          onClose={() => setSearchOpen(false)}
        />
      )}

      {/* Settings Modal */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onUpdateSettings={store.updateSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* Trash Modal */}
      {trashOpen && (
        <TrashModal
          trashedBlocks={store.trashedBlocks}
          typesMap={typesMap}
          onRestore={(id) => {
            store.restoreTrashedBlock(id);
            showToast('已從垃圾桶還原活動');
          }}
          onPermanentDelete={(id) => {
            store.permanentlyDeleteTrashedBlock(id);
            showToast('已永久刪除活動');
          }}
          onEmptyTrash={() => {
            store.emptyTrash();
            showToast('已清空垃圾桶');
          }}
          onClose={() => setTrashOpen(false)}
        />
      )}

      {/* Active Reminder Floating Alerts */}
      {activeAlerts.length > 0 && (
        <div className="reminder-alert-stack">
          {activeAlerts.map((alert) => (
            <div key={alert.alertId} className="reminder-alert-card">
              <div className="reminder-alert-icon">
                <Bell size={16} />
              </div>
              <div className="reminder-alert-content">
                <div className="reminder-alert-title">{alert.block.title}</div>
                <div className="reminder-alert-sub">
                  {alert.minutesBefore === 0
                    ? '活動現在開始'
                    : `${alert.minutesBefore} 分鐘後開始`}{' '}
                  ·{' '}
                  {alert.block.allDay
                    ? `${formatDateShort(alert.block.startDate)} 全天`
                    : `${formatDateShort(alert.block.startDate)} ${formatTimeDisplay(
                        alert.block.startMin,
                        settings.timeFormat
                      )}`}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => {
                  setAnchorDate(alert.block.startDate);
                  setGranularity(alert.block.allDay ? 'month' : 'hour');
                  setEditingBlock(alert.block);
                  dismissAlert(alert.alertId);
                }}
              >
                查看
              </button>
              <button
                type="button"
                className="icon-btn icon-btn-xs"
                onClick={() => dismissAlert(alert.alertId)}
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Toast Notification */}
      {toast && <div className="toast-banner">{toast}</div>}
    </div>
  );
};

export default App;
