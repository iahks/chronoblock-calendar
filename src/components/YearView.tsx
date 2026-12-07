import React, { useMemo, useRef, useState } from 'react';
import { Repeat } from 'lucide-react';
import { Granularity, WorkBlock, WorkType } from '../types';
import { getContrastTextColor, rgbaToCss, rgbToCss } from '../utils/colors';
import {
  addDays,
  diffDays,
  formatDateShort,
  getDaysInMonth,
  getTodayKey,
  layoutSpanningTracks,
  MONTHS_ZH,
  pad2,
  parseDateKey,
} from '../utils/dates';

interface YearViewProps {
  year: number;
  blocks: WorkBlock[];
  typesMap: Map<string, WorkType>;
  activeType: WorkType;
  selectedBlockId: string | null;
  onSelectBlock: (id: string | null) => void;
  onInspectBlock: (block: WorkBlock, pos: { x: number; y: number }) => void;
  onEditBlock: (block: WorkBlock) => void;
  onMoveOrResizeBlock: (
    block: WorkBlock,
    patch: Partial<Omit<WorkBlock, 'id'>>
  ) => void;
  onCreateBlock: (block: Omit<WorkBlock, 'id'>) => WorkBlock;
  onZoomToDate: (dateKey: string, targetGranularity: Granularity) => void;
}

interface YearDraft {
  mode: 'move' | 'resize' | 'create';
  blockId?: string;
  edge?: 'w' | 'e';
  startDate: string;
  endDate: string;
  moved: boolean;
}

const DAY_COLS = Array.from({ length: 31 }, (_, i) => i + 1);
const MONTH_INDICES = Array.from({ length: 12 }, (_, i) => i);

export const YearView: React.FC<YearViewProps> = ({
  year,
  blocks,
  typesMap,
  activeType,
  selectedBlockId,
  onSelectBlock,
  onInspectBlock,
  onEditBlock,
  onMoveOrResizeBlock,
  onCreateBlock,
  onZoomToDate,
}) => {
  const matrixRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<YearDraft | null>(null);
  const todayKey = getTodayKey();

  const renderedBlocks = useMemo(() => {
    if (!draft || !draft.moved) return blocks;
    if (draft.mode === 'create') {
      return [
        ...blocks,
        {
          id: '__draft__',
          title: `${activeType.name}計畫`,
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

  const monthLayouts = useMemo(
    () =>
      MONTH_INDICES.map((mIdx) => {
        const daysInMonth = getDaysInMonth(year, mIdx);
        const start = `${year}-${pad2(mIdx + 1)}-01`;
        const end = `${year}-${pad2(mIdx + 1)}-${pad2(daysInMonth)}`;
        return {
          mIdx,
          daysInMonth,
          start,
          end,
          layout: layoutSpanningTracks(renderedBlocks, start, end),
        };
      }),
    [year, renderedBlocks]
  );

  const clientToDateKey = (clientX: number, clientY: number): string => {
    const el = matrixRef.current;
    if (!el) return `${year}-01-01`;
    const rows = Array.from(el.querySelectorAll<HTMLElement>('.year-month-cells-area'));
    let chosenMonth = 0;
    let chosenRect = rows[0]?.getBoundingClientRect();

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect();
      if (clientY >= r.top && clientY <= r.bottom) {
        chosenMonth = i;
        chosenRect = r;
        break;
      }
      if (clientY > r.bottom) {
        chosenMonth = i;
        chosenRect = r;
      }
    }

    if (!chosenRect) return `${year}-01-01`;
    const maxDay = getDaysInMonth(year, chosenMonth);
    const colIdx = Math.floor(((clientX - chosenRect.left) / chosenRect.width) * 31);
    const day = Math.max(1, Math.min(maxDay, colIdx + 1));
    return `${year}-${pad2(chosenMonth + 1)}-${pad2(day)}`;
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

    let latest: YearDraft = {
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
      let s = origStart;
      let en = origEnd;
      if (mode === 'move') {
        const delta = diffDays(anchorDate, curDate);
        s = addDays(origStart, delta);
        en = addDays(origEnd, delta);
      } else if (edge === 'w') {
        s = curDate <= origEnd ? curDate : origEnd;
      } else if (edge === 'e') {
        en = curDate >= origStart ? curDate : origStart;
      }
      latest = { mode, blockId: block.id, edge, startDate: s, endDate: en, moved: true };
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

  const handleMatrixDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.year-bar, .year-month-label-btn')) return;
    if (!(e.target as HTMLElement).closest('.year-month-cells-area')) return;

    const anchorDate = clientToDateKey(e.clientX, e.clientY);
    const startX = e.clientX;
    const startY = e.clientY;
    onSelectBlock(null);

    let latest: YearDraft = {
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
          title: `${activeType.name}計畫`,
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
    <div className="year-view">
      {/* Header Row: Days 1..31 */}
      <div className="year-header-row">
        <div className="year-month-gutter-head">{year}年</div>
        <div className="year-day-numbers">
          {DAY_COLS.map((dayNum) => (
            <div key={dayNum} className="year-day-num-head">
              {dayNum}
            </div>
          ))}
        </div>
      </div>

      {/* 12 Month Rows */}
      <div ref={matrixRef} className="year-matrix-scroll" onPointerDown={handleMatrixDown}>
        {monthLayouts.map(({ mIdx, daysInMonth, layout }) => {
          const rowHeight = Math.max(54, layout.trackCount * 20 + 18);
          return (
            <div key={mIdx} className="year-month-row" style={{ minHeight: `${rowHeight}px` }}>
              <button
                type="button"
                className="year-month-label-btn"
                title={`點選進入 ${year}年${MONTHS_ZH[mIdx]} 月視圖`}
                onClick={() => onZoomToDate(`${year}-${pad2(mIdx + 1)}-01`, 'month')}
              >
                <span className="ym-name">{MONTHS_ZH[mIdx]}</span>
                <span className="ym-count">
                  {layout.items.length > 0 ? `${layout.items.length} 項` : ''}
                </span>
              </button>

              <div className="year-month-cells-area">
                {/* 31 Day Cells */}
                <div className="year-day-cells-bg">
                  {DAY_COLS.map((dayNum) => {
                    const isValid = dayNum <= daysInMonth;
                    if (!isValid) {
                      return <div key={dayNum} className="year-day-cell invalid" />;
                    }
                    const dateKey = `${year}-${pad2(mIdx + 1)}-${pad2(dayNum)}`;
                    const dow = parseDateKey(dateKey).getDay();
                    const isWeekend = dow === 0 || dow === 6;
                    const isToday = dateKey === todayKey;
                    return (
                      <div
                        key={dayNum}
                        className={`year-day-cell ${isWeekend ? 'weekend' : ''} ${
                          isToday ? 'today' : ''
                        }`}
                        onDoubleClick={() => onZoomToDate(dateKey, 'hour')}
                      />
                    );
                  })}
                </div>

                {/* Work Block Bars */}
                <div className="year-bars-layer">
                  {layout.items.map((item) => {
                    const block = item.block;
                    const type = typesMap.get(block.typeId) ?? activeType;
                    const color = block.colorOverride ?? type.color;
                    const isDraft = block.id === '__draft__';
                    const isActiveDrag = isDraft || (draft?.moved && draft.blockId === block.id);
                    const isSelected = block.id === selectedBlockId;

                    const leftPct = (item.startCol / 31) * 100;
                    const widthPct = ((item.endCol - item.startCol + 1) / 31) * 100;
                    const textColor = getContrastTextColor(color);

                    return (
                      <div
                        key={`${block.id}-${mIdx}`}
                        className={`year-bar ${isDraft ? 'is-draft' : ''} ${
                          isActiveDrag ? 'is-active-drag' : ''
                        } ${isSelected ? 'is-selected' : ''} ${
                          block.completed ? 'is-completed-block' : ''
                        } ${block.isHoliday ? 'is-holiday-bar' : ''}`}
                        style={{
                          left: `calc(${leftPct}% + 1px)`,
                          width: `calc(${widthPct}% - 2px)`,
                          top: `${item.track * 20 + 6}px`,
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
                            onPointerDown={(e) =>
                              startBlockInteraction(e, block, 'resize', 'w')
                            }
                          />
                        )}
                        <span className="year-bar-title">
                          {block.recurrence && <Repeat size={9} className="inline-ev-ico" />}
                          {block.title}
                        </span>
                        {!item.clippedRight && !isDraft && !block.isHoliday && (
                          <div
                            className="bar-handle bar-handle-e"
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
            </div>
          );
        })}
      </div>
    </div>
  );
};
