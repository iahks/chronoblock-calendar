import React, { useMemo, useRef, useState } from 'react';
import { Granularity, WorkBlock, WorkType } from '../types';
import { getContrastTextColor, rgbaToCss, rgbToCss } from '../utils/colors';
import {
  addDays,
  diffDays,
  formatDateShort,
  formatTime,
  getMonthGridDays,
  getTodayKey,
  layoutSpanningTracks,
  parseDateKey,
  WEEKDAYS_ZH,
} from '../utils/dates';

interface MonthViewProps {
  year: number;
  monthIndex: number; // 0..11
  blocks: WorkBlock[];
  typesMap: Map<string, WorkType>;
  activeType: WorkType;
  selectedBlockId: string | null;
  onSelectBlock: (id: string | null) => void;
  onEditBlock: (block: WorkBlock) => void;
  onUpdateBlock: (id: string, patch: Partial<Omit<WorkBlock, 'id'>>) => void;
  onCreateBlock: (block: Omit<WorkBlock, 'id'>) => WorkBlock;
  onZoomToDate: (dateKey: string, targetGranularity: Granularity) => void;
}

interface MonthDraft {
  mode: 'move' | 'resize' | 'create';
  blockId?: string;
  edge?: 'w' | 'e';
  startDate: string;
  endDate: string;
  moved: boolean;
}

export const MonthView: React.FC<MonthViewProps> = ({
  year,
  monthIndex,
  blocks,
  typesMap,
  activeType,
  selectedBlockId,
  onSelectBlock,
  onEditBlock,
  onUpdateBlock,
  onCreateBlock,
  onZoomToDate,
}) => {
  const gridRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<MonthDraft | null>(null);
  const todayKey = getTodayKey();

  const allDays = useMemo(() => getMonthGridDays(year, monthIndex, true), [year, monthIndex]);
  const weeks = useMemo(() => {
    const rows: string[][] = [];
    for (let i = 0; i < 6; i++) {
      rows.push(allDays.slice(i * 7, i * 7 + 7));
    }
    return rows;
  }, [allDays]);

  const renderedBlocks = useMemo(() => {
    if (!draft || !draft.moved) return blocks;
    if (draft.mode === 'create') {
      return [
        ...blocks,
        {
          id: '__draft__',
          title: `${activeType.name}區塊`,
          typeId: activeType.id,
          startDate: draft.startDate,
          endDate: draft.endDate,
          startMin: 0,
          endMin: 1440,
          allDay: true,
        },
      ];
    }
    return blocks.map((b) =>
      b.id === draft.blockId
        ? { ...b, startDate: draft.startDate, endDate: draft.endDate }
        : b
    );
  }, [blocks, draft, activeType]);

  const weekLayouts = useMemo(
    () => weeks.map((w) => layoutSpanningTracks(renderedBlocks, w[0], w[6])),
    [weeks, renderedBlocks]
  );

  const clientToDateKey = (clientX: number, clientY: number): string => {
    const el = gridRef.current;
    if (!el) return allDays[0];
    const rect = el.getBoundingClientRect();
    const col = Math.max(0, Math.min(6, Math.floor(((clientX - rect.left) / rect.width) * 7)));
    const row = Math.max(0, Math.min(5, Math.floor(((clientY - rect.top) / rect.height) * 6)));
    return allDays[row * 7 + col];
  };

  const startBlockInteraction = (
    e: React.PointerEvent,
    block: WorkBlock,
    mode: 'move' | 'resize',
    edge?: 'w' | 'e'
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();

    const anchorDate = clientToDateKey(e.clientX, e.clientY);
    const startX = e.clientX;
    const startY = e.clientY;
    const origStart = block.startDate;
    const origEnd = block.endDate;
    onSelectBlock(block.id);

    let latest: MonthDraft = {
      mode,
      blockId: block.id,
      edge,
      startDate: origStart,
      endDate: origEnd,
      moved: false,
    };

    const handleMove = (ev: PointerEvent) => {
      const moved = latest.moved || Math.hypot(ev.clientX - startX, ev.clientY - startY) > 5;
      if (!moved) return;

      const curDate = clientToDateKey(ev.clientX, ev.clientY);
      let nextStart = origStart;
      let nextEnd = origEnd;

      if (mode === 'move') {
        const delta = diffDays(anchorDate, curDate);
        nextStart = addDays(origStart, delta);
        nextEnd = addDays(origEnd, delta);
      } else if (edge === 'w') {
        nextStart = curDate <= origEnd ? curDate : origEnd;
      } else if (edge === 'e') {
        nextEnd = curDate >= origStart ? curDate : origStart;
      }

      latest = {
        mode,
        blockId: block.id,
        edge,
        startDate: nextStart,
        endDate: nextEnd,
        moved: true,
      };
      setDraft(latest);
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setDraft(null);
      if (latest.moved) {
        onUpdateBlock(block.id, {
          startDate: latest.startDate,
          endDate: latest.endDate,
        });
      } else {
        onEditBlock(block);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleGridPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.month-bar, .month-day-num-btn')) return;

    const anchorDate = clientToDateKey(e.clientX, e.clientY);
    const startX = e.clientX;
    const startY = e.clientY;
    onSelectBlock(null);

    let latest: MonthDraft = {
      mode: 'create',
      startDate: anchorDate,
      endDate: anchorDate,
      moved: false,
    };

    const handleMove = (ev: PointerEvent) => {
      const moved = latest.moved || Math.hypot(ev.clientX - startX, ev.clientY - startY) > 6;
      if (!moved) return;
      const curDate = clientToDateKey(ev.clientX, ev.clientY);
      latest = {
        mode: 'create',
        startDate: anchorDate <= curDate ? anchorDate : curDate,
        endDate: anchorDate <= curDate ? curDate : anchorDate,
        moved: true,
      };
      setDraft(latest);
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setDraft(null);
      if (latest.moved) {
        const created = onCreateBlock({
          title: `${activeType.name}區塊`,
          typeId: activeType.id,
          startDate: latest.startDate,
          endDate: latest.endDate,
          startMin: 0,
          endMin: 1440,
          allDay: true,
        });
        onSelectBlock(created.id);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  return (
    <div className="month-view">
      {/* Weekday Header */}
      <div className="month-weekdays">
        {[1, 2, 3, 4, 5, 6, 0].map((dow) => (
          <div
            key={dow}
            className={`month-weekday-cell ${dow === 0 || dow === 6 ? 'weekend' : ''}`}
          >
            {WEEKDAYS_ZH[dow]}
          </div>
        ))}
      </div>

      {/* 6-Week Grid */}
      <div
        ref={gridRef}
        className="month-weeks-container"
        onPointerDown={handleGridPointerDown}
      >
        {weeks.map((weekDays, wIdx) => {
          const layout = weekLayouts[wIdx];
          return (
            <div key={weekDays[0]} className="month-week-row">
              {/* Day background cells */}
              <div className="month-week-cells">
                {weekDays.map((dayKey) => {
                  const d = parseDateKey(dayKey);
                  const inMonth = d.getMonth() === monthIndex;
                  const isToday = dayKey === todayKey;
                  const isWeekend = d.getDay() === 0 || d.getDay() === 6;
                  return (
                    <div
                      key={dayKey}
                      className={`month-day-cell ${inMonth ? '' : 'outside'} ${
                        isToday ? 'today' : ''
                      } ${isWeekend ? 'weekend' : ''}`}
                    >
                      <button
                        type="button"
                        className="month-day-num-btn"
                        title="點選進入該日小時視圖"
                        onClick={() => onZoomToDate(dayKey, 'hour')}
                      >
                        {d.getDate() === 1 ? `${d.getMonth() + 1}月1日` : d.getDate()}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Spanning Bars Layer */}
              <div className="month-week-bars">
                {layout.items.map((item) => {
                  const block = item.block;
                  const type = typesMap.get(block.typeId) ?? activeType;
                  const isDraft = block.id === '__draft__';
                  const isActiveDrag =
                    isDraft || (draft?.moved && draft.blockId === block.id);
                  const isSelected = block.id === selectedBlockId;

                  const leftPct = (item.startCol / 7) * 100;
                  const widthPct = ((item.endCol - item.startCol + 1) / 7) * 100;
                  const textColor = getContrastTextColor(type.color);
                  const timePrefix = block.allDay ? '' : `${formatTime(block.startMin)} `;

                  return (
                    <div
                      key={`${block.id}-${wIdx}`}
                      className={`month-bar ${isDraft ? 'is-draft' : ''} ${
                        isActiveDrag ? 'is-active-drag' : ''
                      } ${isSelected ? 'is-selected' : ''} ${
                        item.clippedLeft ? 'clipped-left' : ''
                      } ${item.clippedRight ? 'clipped-right' : ''}`}
                      style={{
                        left: `calc(${leftPct}% + ${item.clippedLeft ? 0 : 3}px)`,
                        width: `calc(${widthPct}% - ${
                          (item.clippedLeft ? 0 : 3) + (item.clippedRight ? 0 : 3)
                        }px)`,
                        top: `${item.track * 24 + 2}px`,
                        backgroundColor: rgbaToCss(type.color, isActiveDrag ? 0.96 : 0.88),
                        borderColor: rgbToCss(type.color),
                        color: textColor,
                      }}
                      title={`${block.title} (${formatDateShort(block.startDate)}–${formatDateShort(
                        block.endDate
                      )})`}
                      onPointerDown={(e) =>
                        !isDraft && startBlockInteraction(e, block, 'move')
                      }
                    >
                      {!item.clippedLeft && !isDraft && (
                        <div
                          className="bar-handle bar-handle-w"
                          title="向左拉寬調整起始日"
                          onPointerDown={(e) =>
                            startBlockInteraction(e, block, 'resize', 'w')
                          }
                        />
                      )}
                      <span className="month-bar-label">
                        {timePrefix && <span className="month-bar-time">{timePrefix}</span>}
                        {block.title}
                      </span>
                      {!item.clippedRight && !isDraft && (
                        <div
                          className="bar-handle bar-handle-e"
                          title="向右拉寬調整結束日"
                          onPointerDown={(e) =>
                            startBlockInteraction(e, block, 'resize', 'e')
                          }
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
