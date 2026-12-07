import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Circle, Repeat } from 'lucide-react';
import { Granularity, WorkBlock, WorkType } from '../types';
import { getContrastTextColor, rgbaToCss, rgbToCss } from '../utils/colors';
import {
  addDays,
  diffDays,
  formatDateShort,
  formatTimeDisplay,
  getMonthGridDays,
  getOrderedWeekdays,
  getTodayKey,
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
  weekStartsOn: 0 | 1;
  showWeekends: boolean;
  timeFormat: '24h' | '12h';
  onSelectBlock: (id: string | null) => void;
  onInspectBlock: (block: WorkBlock, pos: { x: number; y: number }) => void;
  onEditBlock: (block: WorkBlock) => void;
  onMoveOrResizeBlock: (
    block: WorkBlock,
    patch: Partial<Omit<WorkBlock, 'id'>>
  ) => void;
  onCreateBlock: (block: Omit<WorkBlock, 'id'>) => WorkBlock;
  onToggleTaskCompleted: (block: WorkBlock) => void;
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

interface WeekTrackItem {
  block: WorkBlock;
  track: number;
  startCol: number;
  endCol: number;
  clippedLeft: boolean;
  clippedRight: boolean;
}

function layoutWeekBlocks(
  blocks: WorkBlock[],
  weekDays: string[]
): { items: WeekTrackItem[]; trackCount: number } {
  const mapped: Omit<WeekTrackItem, 'track'>[] = [];
  for (const block of blocks) {
    let startCol = -1;
    let endCol = -1;
    for (let i = 0; i < weekDays.length; i++) {
      if (weekDays[i] >= block.startDate && weekDays[i] <= block.endDate) {
        if (startCol === -1) startCol = i;
        endCol = i;
      }
    }
    if (startCol === -1) continue;
    mapped.push({
      block,
      startCol,
      endCol,
      clippedLeft: block.startDate < weekDays[0],
      clippedRight: block.endDate > weekDays[weekDays.length - 1],
    });
  }
  mapped.sort((a, b) => {
    if (a.startCol !== b.startCol) return a.startCol - b.startCol;
    const spanA = a.endCol - a.startCol;
    const spanB = b.endCol - b.startCol;
    if (spanA !== spanB) return spanB - spanA;
    if (a.block.isHoliday !== b.block.isHoliday) return a.block.isHoliday ? -1 : 1;
    return a.block.startMin - b.block.startMin;
  });

  const trackEnds: number[] = [];
  const items: WeekTrackItem[] = [];
  for (const item of mapped) {
    let assigned = -1;
    for (let t = 0; t < trackEnds.length; t++) {
      if (trackEnds[t] < item.startCol) {
        assigned = t;
        trackEnds[t] = item.endCol;
        break;
      }
    }
    if (assigned === -1) {
      assigned = trackEnds.length;
      trackEnds.push(item.endCol);
    }
    items.push({ ...item, track: assigned });
  }
  return { items, trackCount: trackEnds.length };
}

export const MonthView: React.FC<MonthViewProps> = ({
  year,
  monthIndex,
  blocks,
  typesMap,
  activeType,
  selectedBlockId,
  weekStartsOn,
  showWeekends,
  timeFormat,
  onSelectBlock,
  onInspectBlock,
  onEditBlock,
  onMoveOrResizeBlock,
  onCreateBlock,
  onToggleTaskCompleted,
  onZoomToDate,
}) => {
  const gridRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<MonthDraft | null>(null);
  const todayKey = getTodayKey();

  const orderedWeekdays = useMemo(
    () => getOrderedWeekdays(weekStartsOn, showWeekends),
    [weekStartsOn, showWeekends]
  );
  const colCount = orderedWeekdays.length;

  const allDaysRaw = useMemo(
    () => getMonthGridDays(year, monthIndex, weekStartsOn === 1),
    [year, monthIndex, weekStartsOn]
  );

  const weeks = useMemo(() => {
    const rows: string[][] = [];
    for (let i = 0; i < 6; i++) {
      const fullWeek = allDaysRaw.slice(i * 7, i * 7 + 7);
      const filtered = showWeekends
        ? fullWeek
        : fullWeek.filter((dk) => {
            const dow = parseDateKey(dk).getDay();
            return dow !== 0 && dow !== 6;
          });
      rows.push(filtered);
    }
    return rows;
  }, [allDaysRaw, showWeekends]);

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
    () => weeks.map((w) => layoutWeekBlocks(renderedBlocks, w)),
    [weeks, renderedBlocks]
  );

  const clientToDateKey = (clientX: number, clientY: number): string => {
    const el = gridRef.current;
    if (!el) return weeks[0]?.[0] ?? allDaysRaw[0];
    const rect = el.getBoundingClientRect();
    const col = Math.max(
      0,
      Math.min(colCount - 1, Math.floor(((clientX - rect.left) / rect.width) * colCount))
    );
    const row = Math.max(0, Math.min(5, Math.floor(((clientY - rect.top) / rect.height) * 6)));
    return weeks[row]?.[col] ?? allDaysRaw[0];
  };

  const startBlockInteraction = (
    e: React.PointerEvent,
    block: WorkBlock,
    mode: 'move' | 'resize',
    edge?: 'w' | 'e'
  ) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.inline-task-btn')) return;
    e.stopPropagation();
    e.preventDefault();

    if (block.isHoliday) {
      onSelectBlock(block.id);
      onInspectBlock(block, { x: e.clientX, y: e.clientY });
      return;
    }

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

    const handleUp = (upEv: PointerEvent) => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setDraft(null);
      if (latest.moved) {
        onMoveOrResizeBlock(block, {
          startDate: latest.startDate,
          endDate: latest.endDate,
        });
      } else {
        onInspectBlock(block, { x: upEv.clientX, y: upEv.clientY });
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
      <div
        className="month-weekdays"
        style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
      >
        {orderedWeekdays.map((dow) => (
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
              <div
                className="month-week-cells"
                style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
              >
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
                  const color = block.colorOverride ?? type.color;
                  const isDraft = block.id === '__draft__';
                  const isActiveDrag =
                    isDraft || (draft?.moved && draft.blockId === block.id);
                  const isSelected = block.id === selectedBlockId;

                  const leftPct = (item.startCol / colCount) * 100;
                  const widthPct = ((item.endCol - item.startCol + 1) / colCount) * 100;
                  const textColor = getContrastTextColor(color);
                  const timePrefix = block.allDay
                    ? ''
                    : `${formatTimeDisplay(block.startMin, timeFormat)} `;

                  return (
                    <div
                      key={`${block.id}-${wIdx}`}
                      className={`month-bar ${isDraft ? 'is-draft' : ''} ${
                        isActiveDrag ? 'is-active-drag' : ''
                      } ${isSelected ? 'is-selected' : ''} ${
                        item.clippedLeft ? 'clipped-left' : ''
                      } ${item.clippedRight ? 'clipped-right' : ''} ${
                        block.completed ? 'is-completed-block' : ''
                      } ${block.eventType === 'outOfOffice' ? 'is-ooo-block' : ''} ${
                        block.isHoliday ? 'is-holiday-bar' : ''
                      }`}
                      style={{
                        left: `calc(${leftPct}% + ${item.clippedLeft ? 0 : 3}px)`,
                        width: `calc(${widthPct}% - ${
                          (item.clippedLeft ? 0 : 3) + (item.clippedRight ? 0 : 3)
                        }px)`,
                        top: `${item.track * 24 + 2}px`,
                        backgroundColor: rgbaToCss(color, isActiveDrag ? 0.96 : 0.88),
                        borderColor: rgbToCss(color),
                        color: textColor,
                      }}
                      title={`${block.title} (${formatDateShort(block.startDate)}–${formatDateShort(
                        block.endDate
                      )})`}
                      onPointerDown={(e) =>
                        !isDraft && startBlockInteraction(e, block, 'move')
                      }
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (!isDraft && !block.isHoliday) onEditBlock(block);
                      }}
                    >
                      {!item.clippedLeft && !isDraft && !block.isHoliday && (
                        <div
                          className="bar-handle bar-handle-w"
                          title="向左拉寬調整起始日"
                          onPointerDown={(e) =>
                            startBlockInteraction(e, block, 'resize', 'w')
                          }
                        />
                      )}
                      <span className="month-bar-label">
                        {block.eventType === 'task' && (
                          <button
                            type="button"
                            className="inline-task-btn on-colored-bar"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleTaskCompleted(block);
                            }}
                          >
                            {block.completed ? (
                              <CheckCircle2 size={11} />
                            ) : (
                              <Circle size={11} />
                            )}
                          </button>
                        )}
                        {block.recurrence && <Repeat size={10} className="inline-ev-ico" />}
                        {timePrefix && <span className="month-bar-time">{timePrefix}</span>}
                        <span className={block.completed ? 'is-completed-text' : ''}>
                          {block.title}
                        </span>
                      </span>
                      {!item.clippedRight && !isDraft && !block.isHoliday && (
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
