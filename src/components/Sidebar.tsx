import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Sparkles,
} from 'lucide-react';
import { WorkBlock, WorkType } from '../types';
import { rgbToCss, rgbToHex } from '../utils/colors';
import {
  getMonthGridDays,
  getTodayKey,
  parseDateKey,
  WEEKDAYS_ZH,
} from '../utils/dates';

interface SidebarProps {
  types: WorkType[];
  blocks: WorkBlock[];
  activeTypeId: string;
  anchorDate: string;
  onSelectActiveType: (typeId: string) => void;
  onToggleTypeVisibility: (typeId: string) => void;
  onOpenCreateType: () => void;
  onOpenEditType: (type: WorkType) => void;
  onOpenCreateBlock: () => void;
  onSelectDate: (dateKey: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  types,
  blocks,
  activeTypeId,
  anchorDate,
  onSelectActiveType,
  onToggleTypeVisibility,
  onOpenCreateType,
  onOpenEditType,
  onOpenCreateBlock,
  onSelectDate,
}) => {
  const anchor = parseDateKey(anchorDate);
  const [miniYear, setMiniYear] = useState(anchor.getFullYear());
  const [miniMonth, setMiniMonth] = useState(anchor.getMonth());
  const todayKey = getTodayKey();

  const miniDays = useMemo(() => getMonthGridDays(miniYear, miniMonth, true), [miniYear, miniMonth]);

  const blockCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of blocks) {
      map.set(b.typeId, (map.get(b.typeId) ?? 0) + 1);
    }
    return map;
  }, [blocks]);

  const datesWithBlocks = useMemo(() => {
    const visibleIds = new Set(types.filter((t) => t.visible).map((t) => t.id));
    const set = new Set<string>();
    for (const d of miniDays) {
      for (const b of blocks) {
        if (visibleIds.has(b.typeId) && b.startDate <= d && b.endDate >= d) {
          set.add(d);
          break;
        }
      }
    }
    return set;
  }, [miniDays, blocks, types]);

  const shiftMiniMonth = (delta: number) => {
    const next = new Date(miniYear, miniMonth + delta, 1);
    setMiniYear(next.getFullYear());
    setMiniMonth(next.getMonth());
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <button
          type="button"
          className="btn btn-primary btn-block create-block-btn"
          onClick={onOpenCreateBlock}
        >
          <Plus size={17} strokeWidth={2.5} />
          <span>新增 Work Block</span>
        </button>
      </div>

      {/* Mini Month Calendar */}
      <div className="sidebar-section mini-cal">
        <div className="mini-cal-header">
          <span className="mini-cal-title">
            {miniYear}年 {miniMonth + 1}月
          </span>
          <div className="mini-cal-nav">
            <button
              type="button"
              className="icon-btn icon-btn-xs"
              onClick={() => shiftMiniMonth(-1)}
              aria-label="上個月"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              className="icon-btn icon-btn-xs"
              onClick={() => shiftMiniMonth(1)}
              aria-label="下個月"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
        <div className="mini-cal-weekdays">
          {[1, 2, 3, 4, 5, 6, 0].map((dow) => (
            <span key={dow}>{WEEKDAYS_ZH[dow].replace('週', '')}</span>
          ))}
        </div>
        <div className="mini-cal-grid">
          {miniDays.map((dayKey) => {
            const d = parseDateKey(dayKey);
            const inMonth = d.getMonth() === miniMonth;
            const isToday = dayKey === todayKey;
            const isSelected = dayKey === anchorDate;
            const hasBlocks = datesWithBlocks.has(dayKey);
            return (
              <button
                key={dayKey}
                type="button"
                className={`mini-cal-day ${inMonth ? '' : 'outside'} ${
                  isToday ? 'today' : ''
                } ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectDate(dayKey)}
              >
                <span>{d.getDate()}</span>
                {hasBlocks && <span className="mini-cal-dot" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Work Types Manager */}
      <div className="sidebar-section types-section">
        <div className="section-header">
          <span className="section-title">分類 Types</span>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={onOpenCreateType}
            title="新增自訂分類（自動配置易分辨顏色或自訂 RGB）"
          >
            <Plus size={14} />
            <span>新增</span>
          </button>
        </div>
        <p className="section-subhint">點選分類作為拖曳建立時的預設顏色</p>

        <div className="type-list">
          {types.map((t) => {
            const isActive = t.id === activeTypeId;
            const count = blockCounts.get(t.id) ?? 0;
            return (
              <div
                key={t.id}
                className={`type-item ${isActive ? 'active' : ''} ${
                  !t.visible ? 'dimmed' : ''
                }`}
                onClick={() => onSelectActiveType(t.id)}
              >
                <button
                  type="button"
                  className="type-vis-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleTypeVisibility(t.id);
                  }}
                  title={t.visible ? '隱藏此分類' : '顯示此分類'}
                >
                  {t.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>
                <span
                  className="type-color-dot"
                  style={{ backgroundColor: rgbToCss(t.color) }}
                  title={`RGB(${t.color.r}, ${t.color.g}, ${t.color.b}) ${rgbToHex(t.color)}`}
                />
                <span className="type-name" title={t.name}>
                  {t.name}
                </span>
                <span className="type-count">{count}</span>
                <button
                  type="button"
                  className="type-edit-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenEditType(t);
                  }}
                  title="編輯名稱與 RGB 顏色"
                >
                  <Pencil size={13} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick Gesture Guide */}
      <div className="sidebar-guide">
        <div className="guide-title">
          <Sparkles size={13} />
          <span>快捷操作提示</span>
        </div>
        <ul>
          <li><strong>空白處拖曳</strong>：直接畫出 Work Block</li>
          <li><strong>拖曳區塊中央</strong>：自由移動時段/日期</li>
          <li><strong>拖曳四邊或四角</strong>：像視窗般拉長/拉寬</li>
          <li><strong>點擊區塊</strong>：編輯細節、筆記或刪除</li>
          <li><strong>Ctrl+Z / Ctrl+Y</strong>：復原 / 重做</li>
        </ul>
      </div>
    </aside>
  );
};
