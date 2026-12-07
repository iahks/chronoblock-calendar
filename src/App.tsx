import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Search } from 'lucide-react';
import { Granularity, GRANULARITY_META, WorkBlock, WorkType } from './types';
import { useCalendarStore } from './store/useCalendarStore';
import { getNextDistinctColor, rgbToCss } from './utils/colors';
import {
  addDays,
  addMonths,
  addYears,
  blockOverlapsDateRange,
  diffDays,
  formatDateShort,
  getStartOfWeek,
  getTodayKey,
  maxDateKey,
  minDateKey,
  pad2,
  parseDateKey,
} from './utils/dates';
import { exportBlocksToIcs } from './utils/ics';
import { TopToolbar } from './components/TopToolbar';
import { Sidebar } from './components/Sidebar';
import { TimelineView } from './components/TimelineView';
import { MonthView } from './components/MonthView';
import { DayCoarseView } from './components/DayCoarseView';
import { YearView } from './components/YearView';
import { BlockModal } from './components/BlockModal';
import { TypeModal } from './components/TypeModal';
import { AnalyticsModal } from './components/AnalyticsModal';
import { SearchModal } from './components/SearchModal';

const THEME_KEY = 'chronoblock_theme_v1';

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

export const App: React.FC = () => {
  const store = useCalendarStore();

  const [granularity, setGranularity] = useState<Granularity>('hour');
  const [anchorDate, setAnchorDate] = useState<string>(getTodayKey);
  const [daySpan, setDaySpan] = useState<1 | 3 | 7>(7);
  const [minuteSnap, setMinuteSnap] = useState<1 | 5 | 15>(5);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [activeTypeId, setActiveTypeId] = useState<string>(() => store.types[0]?.id ?? '');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  // Modals
  const [editingBlock, setEditingBlock] = useState<WorkBlock | null>(null);
  const [creatingBlock, setCreatingBlock] = useState(false);
  const [typeModalState, setTypeModalState] = useState<
    { mode: 'create' } | { mode: 'edit'; type: WorkType } | null
  >(null);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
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

  // Keep activeTypeId valid
  const activeType = useMemo(() => {
    return store.types.find((t) => t.id === activeTypeId) ?? store.types[0];
  }, [store.types, activeTypeId]);

  const typesMap = useMemo(() => {
    const m = new Map<string, WorkType>();
    for (const t of store.types) m.set(t.id, t);
    return m;
  }, [store.types]);

  const visibleBlocks = useMemo(() => {
    return store.blocks.filter((b) => typesMap.get(b.typeId)?.visible !== false);
  }, [store.blocks, typesMap]);

  // Compute visible date range & heading for current granularity
  const viewInfo = useMemo(() => {
    const parsed = parseDateKey(anchorDate);
    const year = parsed.getFullYear();
    const month = parsed.getMonth();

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
      const lastDay = new Date(year, month + 1, 0).getDate();
      return {
        heading: `${year}年 ${month + 1}月`,
        rangeStart: `${year}-${pad2(month + 1)}-01`,
        rangeEnd: `${year}-${pad2(month + 1)}-${pad2(lastDay)}`,
        days: [] as string[],
        year,
        month,
      };
    }

    if (granularity === 'day') {
      const start = getStartOfWeek(anchorDate, true);
      const days = Array.from({ length: 14 }, (_, i) => addDays(start, i));
      return {
        heading: `${year}年 · ${formatDateShort(days[0])} – ${formatDateShort(days[13])}`,
        rangeStart: days[0],
        rangeEnd: days[13],
        days,
        year,
        month,
      };
    }

    // Timeline views: period / hour / minute
    const start =
      daySpan === 7
        ? getStartOfWeek(anchorDate, true)
        : daySpan === 3
        ? addDays(anchorDate, -1)
        : anchorDate;
    const days = Array.from({ length: daySpan }, (_, i) => addDays(start, i));
    const heading =
      daySpan === 1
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
  }, [anchorDate, granularity, daySpan]);

  // Quick stats for bottom status bar
  const viewSummary = useMemo(() => {
    let count = 0;
    let hours = 0;
    for (const b of visibleBlocks) {
      if (!blockOverlapsDateRange(b, viewInfo.rangeStart, viewInfo.rangeEnd)) continue;
      count += 1;
      const effStart = maxDateKey(b.startDate, viewInfo.rangeStart);
      const effEnd = minDateKey(b.endDate, viewInfo.rangeEnd);
      const d = Math.max(1, diffDays(effStart, effEnd) + 1);
      hours += d * (b.allDay ? 8 : (b.endMin - b.startMin) / 60);
    }
    return { count, hours };
  }, [visibleBlocks, viewInfo.rangeStart, viewInfo.rangeEnd]);

  // Navigation handlers
  const handlePrev = useCallback(() => {
    setAnchorDate((prev) => {
      if (granularity === 'year') return addYears(prev, -1);
      if (granularity === 'month') return addMonths(prev, -1);
      if (granularity === 'day') return addDays(prev, -7);
      return addDays(prev, -daySpan);
    });
  }, [granularity, daySpan]);

  const handleNext = useCallback(() => {
    setAnchorDate((prev) => {
      if (granularity === 'year') return addYears(prev, 1);
      if (granularity === 'month') return addMonths(prev, 1);
      if (granularity === 'day') return addDays(prev, 7);
      return addDays(prev, daySpan);
    });
  }, [granularity, daySpan]);

  const handleToday = useCallback(() => {
    setAnchorDate(getTodayKey());
  }, []);

  const handleGranularityChange = useCallback((next: Granularity) => {
    setGranularity(next);
    if (next === 'minute' && daySpan === 7) {
      setDaySpan(3);
    }
  }, [daySpan]);

  const handleZoomToDate = useCallback((dateKey: string, target: Granularity) => {
    setAnchorDate(dateKey);
    setGranularity(target);
  }, []);

  // Global keyboard shortcuts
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
        if (searchOpen) setSearchOpen(false);
        else if (analyticsOpen) setAnalyticsOpen(false);
        else if (editingBlock) setEditingBlock(null);
        else if (creatingBlock) setCreatingBlock(false);
        else if (typeModalState) setTypeModalState(null);
        else setSelectedBlockId(null);
        return;
      }

      if (inEditable) return;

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

      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedBlockId &&
        !editingBlock &&
        !creatingBlock &&
        !typeModalState
      ) {
        e.preventDefault();
        store.deleteBlock(selectedBlockId);
        setSelectedBlockId(null);
        showToast('已刪除選取的 Work Block（可 Ctrl+Z 復原）');
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < GRANULARITY_META.length) {
          handleGranularityChange(GRANULARITY_META[idx].id);
        } else if (e.key.toLowerCase() === 't') {
          handleToday();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    analyticsOpen,
    creatingBlock,
    editingBlock,
    handleGranularityChange,
    handleToday,
    searchOpen,
    selectedBlockId,
    showToast,
    store,
    typeModalState,
  ]);

  // Import / Export / Reset
  const handleExportJson = () => {
    const json = store.exportJson();
    downloadFile(json, `chronoblock-backup-${getTodayKey()}.json`, 'application/json');
    showToast('已匯出 JSON 備份檔案');
  };

  const handleExportIcs = () => {
    const ics = exportBlocksToIcs(store.blocks, typesMap);
    downloadFile(ics, `chronoblock-calendar-${getTodayKey()}.ics`, 'text/calendar;charset=utf-8');
    showToast('已匯出 iCalendar (.ics) 檔案');
  };

  const handleImportJson = (text: string) => {
    const res = store.importJson(text);
    if (res.ok) {
      showToast('已成功匯入 JSON 排程資料');
    } else {
      showToast(`匯入失敗：${res.error}`);
    }
  };

  const handleResetDefaults = () => {
    if (window.confirm('確定要重設為預設範例資料嗎？（可用 Ctrl+Z 復原）')) {
      store.resetToDefaults();
      setSelectedBlockId(null);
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
        onExport={handleExportJson}
        onExportIcs={handleExportIcs}
        onImport={handleImportJson}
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
            onSelectActiveType={setActiveTypeId}
            onToggleTypeVisibility={store.toggleTypeVisibility}
            onOpenCreateType={() => setTypeModalState({ mode: 'create' })}
            onOpenEditType={(t) => setTypeModalState({ mode: 'edit', type: t })}
            onOpenCreateBlock={() => setCreatingBlock(true)}
            onSelectDate={(dateKey) => setAnchorDate(dateKey)}
          />
        )}

        <main className="calendar-stage">
          {granularity === 'year' && (
            <YearView
              year={viewInfo.year}
              blocks={visibleBlocks}
              typesMap={typesMap}
              activeType={activeType}
              selectedBlockId={selectedBlockId}
              onSelectBlock={setSelectedBlockId}
              onEditBlock={setEditingBlock}
              onUpdateBlock={store.updateBlock}
              onCreateBlock={store.addBlock}
              onZoomToDate={handleZoomToDate}
            />
          )}

          {granularity === 'month' && (
            <MonthView
              year={viewInfo.year}
              monthIndex={viewInfo.month}
              blocks={visibleBlocks}
              typesMap={typesMap}
              activeType={activeType}
              selectedBlockId={selectedBlockId}
              onSelectBlock={setSelectedBlockId}
              onEditBlock={setEditingBlock}
              onUpdateBlock={store.updateBlock}
              onCreateBlock={store.addBlock}
              onZoomToDate={handleZoomToDate}
            />
          )}

          {granularity === 'day' && (
            <DayCoarseView
              days={viewInfo.days}
              blocks={visibleBlocks}
              typesMap={typesMap}
              activeType={activeType}
              selectedBlockId={selectedBlockId}
              onSelectBlock={setSelectedBlockId}
              onEditBlock={setEditingBlock}
              onUpdateBlock={store.updateBlock}
              onCreateBlock={store.addBlock}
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
              blocks={visibleBlocks}
              typesMap={typesMap}
              activeType={activeType}
              selectedBlockId={selectedBlockId}
              onSelectBlock={setSelectedBlockId}
              onEditBlock={setEditingBlock}
              onUpdateBlock={store.updateBlock}
              onCreateBlock={store.addBlock}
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
            目前視圖：{viewSummary.count} 個區塊 / {viewSummary.hours.toFixed(1)} 小時
          </span>
        </div>

        <div className="status-right">
          <button
            type="button"
            className="status-link"
            onClick={() => setSearchOpen(true)}
          >
            <Search size={12} />
            <span>搜尋 (Ctrl+K)</span>
          </button>
          <button
            type="button"
            className="status-link"
            onClick={() => setAnalyticsOpen(true)}
          >
            <BarChart3 size={12} />
            <span>統計分析</span>
          </button>
          <span className="status-shortcuts">快捷鍵：1-6 切換粗細 · T 回今天 · Del 刪除</span>
        </div>
      </footer>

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
            endMin: 720,
            allDay: granularity === 'year' || granularity === 'month' || granularity === 'day',
          }}
          types={store.types}
          onSave={(blk) => {
            const created = store.addBlock(blk);
            setSelectedBlockId(created.id);
            setCreatingBlock(false);
            showToast('已建立新的 Work Block');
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
          onSave={(patch) => {
            store.updateBlock(editingBlock.id, patch);
            setEditingBlock(null);
          }}
          onDelete={() => {
            store.deleteBlock(editingBlock.id);
            setSelectedBlockId(null);
            setEditingBlock(null);
            showToast('已刪除 Work Block（可 Ctrl+Z 復原）');
          }}
          onDuplicate={() => {
            const dup = store.duplicateBlock(editingBlock.id);
            if (dup) setSelectedBlockId(dup.id);
            setEditingBlock(null);
            showToast('已複製 Work Block');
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
          blocks={store.blocks}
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
            setAnchorDate(block.startDate);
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

      {/* Toast Notification */}
      {toast && <div className="toast-banner">{toast}</div>}
    </div>
  );
};

export default App;
