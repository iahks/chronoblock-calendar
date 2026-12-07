import React, { useRef } from 'react';
import {
  BarChart3,
  Calendar as CalendarIcon,
  CalendarArrowDown,
  CalendarArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  Moon,
  PanelLeft,
  Redo2,
  RotateCcw,
  Search,
  Settings,
  Sun,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DaySpanOption, Granularity, GRANULARITY_META } from '../types';

interface TopToolbarProps {
  granularity: Granularity;
  heading: string;
  daySpan: DaySpanOption;
  minuteSnap: 1 | 5 | 15;
  canUndo: boolean;
  canRedo: boolean;
  theme: 'light' | 'dark';
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onGranularityChange: (g: Granularity) => void;
  onDaySpanChange: (span: DaySpanOption) => void;
  onMinuteSnapChange: (snap: 1 | 5 | 15) => void;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenSearch: () => void;
  onOpenAnalytics: () => void;
  onOpenSettings: () => void;
  onExport: () => void;
  onExportIcs: () => void;
  onImportJson: (jsonText: string) => void;
  onImportIcs: (icsText: string) => void;
  onResetDefaults: () => void;
  onToggleTheme: () => void;
}

const ZOOM_SCALE_ORDER: Granularity[] = ['year', 'month', 'day', 'period', 'hour', 'minute'];

export const TopToolbar: React.FC<TopToolbarProps> = ({
  granularity,
  heading,
  daySpan,
  minuteSnap,
  canUndo,
  canRedo,
  theme,
  sidebarOpen,
  onToggleSidebar,
  onGranularityChange,
  onDaySpanChange,
  onMinuteSnapChange,
  onPrev,
  onNext,
  onToday,
  onUndo,
  onRedo,
  onOpenSearch,
  onOpenAnalytics,
  onOpenSettings,
  onExport,
  onExportIcs,
  onImportJson,
  onImportIcs,
  onResetDefaults,
  onToggleTheme,
}) => {
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const icsInputRef = useRef<HTMLInputElement>(null);

  const zoomIdx = ZOOM_SCALE_ORDER.indexOf(granularity);
  const canZoomOut = zoomIdx > 0;
  const canZoomIn = zoomIdx >= 0 && zoomIdx < ZOOM_SCALE_ORDER.length - 1;

  const isTimelineView =
    granularity === 'period' || granularity === 'hour' || granularity === 'minute';

  const handleJsonFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (file.name.toLowerCase().endsWith('.ics')) {
          onImportIcs(reader.result);
        } else {
          onImportJson(reader.result);
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleIcsFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportIcs(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <header className="top-toolbar">
      {/* Left: Brand & Date Navigation */}
      <div className="toolbar-left">
        <button
          type="button"
          className={`icon-btn ${sidebarOpen ? 'active' : ''}`}
          onClick={onToggleSidebar}
          title="切換側邊欄"
        >
          <PanelLeft size={18} />
        </button>

        <div className="brand">
          <div className="brand-icon">
            <CalendarIcon size={16} />
          </div>
          <span className="brand-name">ChronoBlock</span>
        </div>

        <div className="nav-controls">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onToday} title="回到今天 (T)">
            今天
          </button>
          <div className="nav-arrows">
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={onPrev}
              title="上一個區間 (K)"
            >
              <ChevronLeft size={17} />
            </button>
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={onNext}
              title="下一個區間 (J)"
            >
              <ChevronRight size={17} />
            </button>
          </div>
          <h1 className="toolbar-heading">{heading}</h1>
        </div>
      </div>

      {/* Center: Multi-Granularity + Agenda Switcher */}
      <div className="toolbar-center">
        <button
          type="button"
          className="icon-btn icon-btn-sm"
          disabled={!canZoomOut}
          onClick={() => canZoomOut && onGranularityChange(ZOOM_SCALE_ORDER[zoomIdx - 1])}
          title="拉遠（較粗時段）"
        >
          <ZoomOut size={16} />
        </button>

        <div className="granularity-tabs" role="tablist" aria-label="時段粗細度與視圖">
          {GRANULARITY_META.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={granularity === item.id}
              className={`gran-tab ${granularity === item.id ? 'active' : ''}`}
              title={item.hint}
              onClick={() => onGranularityChange(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="icon-btn icon-btn-sm"
          disabled={!canZoomIn}
          onClick={() => canZoomIn && onGranularityChange(ZOOM_SCALE_ORDER[zoomIdx + 1])}
          title="拉近（較細時段）"
        >
          <ZoomIn size={16} />
        </button>
      </div>

      {/* Right: Contextual controls + Undo/Redo + ICS/JSON + Settings + Theme */}
      <div className="toolbar-right">
        {isTimelineView && (
          <div className="pill-group" title="顯示天數（多天模式可左右拉寬跨日）">
            {([1, 3, 4, 7] as const).map((span) => (
              <button
                key={span}
                type="button"
                className={`pill-btn ${daySpan === span ? 'active' : ''}`}
                onClick={() => onDaySpanChange(span)}
              >
                {span}天
              </button>
            ))}
          </div>
        )}

        {granularity === 'minute' && (
          <div className="pill-group" title="拖曳時間吸附精度">
            {([1, 5, 15] as const).map((snap) => (
              <button
                key={snap}
                type="button"
                className={`pill-btn ${minuteSnap === snap ? 'active' : ''}`}
                onClick={() => onMinuteSnapChange(snap)}
              >
                {snap}分
              </button>
            ))}
          </div>
        )}

        <div className="toolbar-divider" />

        <div className="action-group">
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={onOpenSearch}
            title="快速搜尋活動 (Ctrl+K 或 /)"
          >
            <Search size={16} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={onOpenAnalytics}
            title="工時與分類統計分析"
          >
            <BarChart3 size={16} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={onOpenSettings}
            title="行事曆設定（時區 / 起始日 / 週末 / 通知 / 快捷鍵）"
          >
            <Settings size={16} />
          </button>
        </div>

        <div className="toolbar-divider" />

        <div className="action-group">
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            disabled={!canUndo}
            onClick={onUndo}
            title="復原 (Ctrl+Z)"
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            disabled={!canRedo}
            onClick={onRedo}
            title="重做 (Ctrl+Y)"
          >
            <Redo2 size={16} />
          </button>
        </div>

        <div className="toolbar-divider" />

        <div className="action-group">
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={() => icsInputRef.current?.click()}
            title="匯入 Google Calendar / iCalendar (.ics)"
          >
            <CalendarArrowUp size={16} />
          </button>
          <input
            ref={icsInputRef}
            type="file"
            accept="text/calendar,.ics"
            style={{ display: 'none' }}
            onChange={handleIcsFileChange}
          />
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={onExportIcs}
            title="匯出 Google Calendar / iCalendar (.ics)"
          >
            <CalendarArrowDown size={16} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={onExport}
            title="匯出 JSON 完整備份"
          >
            <Download size={16} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={() => jsonInputRef.current?.click()}
            title="匯入 JSON 備份（也支援 .ics）"
          >
            <Upload size={16} />
          </button>
          <input
            ref={jsonInputRef}
            type="file"
            accept="application/json,.json,.ics,text/calendar"
            style={{ display: 'none' }}
            onChange={handleJsonFileChange}
          />
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={onResetDefaults}
            title="重設範例資料"
          >
            <RotateCcw size={15} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={onToggleTheme}
            title={theme === 'dark' ? '切換淺色模式' : '切換深色模式'}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </div>
    </header>
  );
};
