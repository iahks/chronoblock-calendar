import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Circle, Repeat } from 'lucide-react';
import { Granularity, WorkBlock, WorkType } from '../types';
import { getContrastTextColor, rgbaToCss, rgbToCss } from '../utils/colors';
import {
  addDays,
  diffDays,
  formatDateShort,
  formatTimeDisplay,
  getTodayKey,
  layoutSpanningTracks,
  parseDateKey,
  WEEKDAYS_ZH,
} from '../utils/dates';

interface DayCoarseViewProps {
  days: string[]; // 14-day window
  blocks: WorkBlock[];
  typesMap: Map<string, WorkType>;
  activeType: WorkType;
  selectedBlockId: string | null;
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

interface DayDraft {
  mode: 'move' | 'resize' | 'create';
  blockId?: string;
  edge?: 'w' | 'e';
  startDate: string;
  endDate: string;
  moved: boolean;
}

export const DayCoarseView: React.FC<DayCoarseViewProps> = ({
  days,
  blocks,
  typesMap,
  activeType,
  selectedBlockId,
  timeFormat,
  onSelectBlock,
  onInspectBlock,
  onEditBlock,
  onMoveOrResizeBlock,
  onCreateBlock,
  onToggleTaskCompleted,
  onZoomToDate,
}) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<DayDraft | null>(null);
  const todayKey = getTodayKey();
  const rangeStart = days[0];
  const rangeEnd = days[days.length - 1];
  const colCount = days.length;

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

  const layout = useMemo(
    () => layoutSpanningTracks(renderedBlocks, rangeStart, rangeEnd),
    [renderedBlocks, rangeStart, rangeEnd]
  );

  const clientXToCol = (clientX: number): number => {
    const el = canvasRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.max(
      0,
      Math.min(colCount - 1, Math.floor(((clientX - rect.left) / rect.width) * colCount))
    );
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

    const el = canvasRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const colWidth = rect.width / colCount;
    const startX = e.clientX;
    const origStart = block.startDate;
    const origEnd = block.endDate;
    onSelectBlock(block.id);

    let latest: DayDraft = {
      mode,
      blockId: block.id,
      edge,
      startDate: origStart,
      endDate: origEnd,
      moved: false,
    };

    const handleMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const moved = latest.moved || Math.abs(dx) > 4;
      if (!moved) return;
      const deltaDays = Math.round(dx / colWidth);
      let s = origStart;
      let en = origEnd;
      if (mode === 'move') {
        s = addDays(origStart, deltaDays);
        en = addDays(origEnd, deltaDays);
      } else if (edge === 'w') {
        const cand = addDays(origStart, deltaDays);
        s = cand <= origEnd ? cand : origEnd;
      } else if (edge === 'e') {
        const cand = addDays(origEnd, deltaDays);
        en = cand >= origStart ? cand : origStart;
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

  const handleCanvasDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.day-coarse-bar')) return;

    const anchorCol = clientXToCol(e.clientX);
    const startX = e.clientX;
    onSelectBlock(null);

    let latest: DayDraft = {
      mode: 'create',
      startDate: days[anchorCol],
      endDate: days[anchorCol],
      moved: false,
    };

    const handleMove = (ev: PointerEvent) => {
      const moved = latest.moved || Math.abs(ev.clientX - startX) > 6;
      if (!moved) return;
      const curCol = clientXToCol(ev.clientX);
      latest = {
        mode: 'create',
        startDate: days[Math.min(anchorCol, curCol)],
        endDate: days[Math.max(anchorCol, curCol)],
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

  const trackHeight = 56;
  const minCanvasHeight = Math.max(460, layout.trackCount * trackHeight + 80);

  return (
    <div className="day-coarse-view">
      {/* 14-day Header */}
      <div
        className="day-coarse-header"
        style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
      >
        {days.map((dayKey) => {
          const d = parseDateKey(dayKey);
          const isToday = dayKey === todayKey;
          const isWeekend = d.getDay() === 0 || d.getDay() === 6;
          return (
            <button
              key={dayKey}
              type="button"
              className={`day-coarse-head-cell ${isToday ? 'today' : ''} ${
                isWeekend ? 'weekend' : ''
              }`}
              title="點擊切換至此日的時段檢視"
              onClick={() => onZoomToDate(dayKey, 'period')}
            >
              <span className="dc-weekday">{WEEKDAYS_ZH[d.getDay()]}</span>
              <span className="dc-date">
                {d.getMonth() + 1}/{d.getDate()}
              </span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Multi-day Tracks Canvas */}
      <div className="day-coarse-scroll">
        <div
          ref={canvasRef}
          className="day-coarse-canvas"
          style={{ minHeight: `${minCanvasHeight}px` }}
          onPointerDown={handleCanvasDown}
        >
          {/* Background Columns */}
          <div
            className="day-coarse-cols-bg"
            style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
          >
            {days.map((dayKey) => {
              const dow = parseDateKey(dayKey).getDay();
              const isWeekend = dow === 0 || dow === 6;
              return (
                <div
                  key={dayKey}
                  className={`day-coarse-col-bg ${dayKey === todayKey ? 'today' : ''} ${
                    isWeekend ? 'weekend' : ''
                  }`}
                />
              );
            })}
          </div>

          {/* Spanning Work Block Cards */}
          {layout.items.map((item) => {
            const block = item.block;
            const type = typesMap.get(block.typeId) ?? activeType;
            const color = block.colorOverride ?? type.color;
            const isDraft = block.id === '__draft__';
            const isActiveDrag = isDraft || (draft?.moved && draft.blockId === block.id);
            const isSelected = block.id === selectedBlockId;

            const leftPct = (item.startCol / colCount) * 100;
            const widthPct = ((item.endCol - item.startCol + 1) / colCount) * 100;
            const textColor = getContrastTextColor(color);
            const spanDays = diffDays(block.startDate, block.endDate) + 1;

            return (
              <div
                key={block.id}
                className={`day-coarse-bar ${isDraft ? 'is-draft' : ''} ${
                  isActiveDrag ? 'is-active-drag' : ''
                } ${isSelected ? 'is-selected' : ''} ${
                  block.completed ? 'is-completed-block' : ''
                } ${block.isHoliday ? 'is-holiday-bar' : ''}`}
                style={{
                  left: `calc(${leftPct}% + 4px)`,
                  width: `calc(${widthPct}% - 8px)`,
                  top: `${item.track * trackHeight + 12}px`,
                  height: `${trackHeight - 10}px`,
                  backgroundColor: rgbaToCss(color, isActiveDrag ? 0.96 : 0.88),
                  borderColor: rgbToCss(color),
                  color: textColor,
                }}
                onPointerDown={(e) => !isDraft && startBlockInteraction(e, block, 'move')}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!isDraft && !block.isHoliday) onEditBlock(block);
                }}
              >
                {isActiveDrag && (
                  <div className="block-drag-hud">
                    {formatDateShort(block.startDate)} – {formatDateShort(block.endDate)} ({spanDays}天)
                  </div>
                )}

                {!item.clippedLeft && !isDraft && !block.isHoliday && (
                  <div
                    className="bar-handle bar-handle-w"
                    title="向左拉寬覆蓋前幾天"
                    onPointerDown={(e) => startBlockInteraction(e, block, 'resize', 'w')}
                  />
                )}

                <div className="dc-bar-content">
                  <div className="dc-bar-top">
                    <span className="dc-bar-title-wrap">
                      {block.eventType === 'task' && (
                        <button
                          type="button"
                          className="inline-task-btn on-colored-bar"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleTaskCompleted(block);
                          }}
                        >
                          {block.completed ? <CheckCircle2 size={12} /> : <Circle size={12} />}
                        </button>
                      )}
                      {block.recurrence && <Repeat size={11} className="inline-ev-ico" />}
                      <span className={`dc-bar-title ${block.completed ? 'is-completed-text' : ''}`}>
                        {block.title}
                      </span>
                    </span>
                    <span className="dc-bar-pill">
                      {block.isHoliday ? '假日' : type.name}
                    </span>
                  </div>
                  <div className="dc-bar-meta">
                    <span>
                      {block.allDay
                        ? '全天'
                        : `${formatTimeDisplay(block.startMin, timeFormat)}–${formatTimeDisplay(
                            block.endMin,
                            timeFormat
                          )}`}
                    </span>
                    <span>· {spanDays} 天</span>
                  </div>
                </div>

                {!item.clippedRight && !isDraft && !block.isHoliday && (
                  <div
                    className="bar-handle bar-handle-e"
                    title="向右拉寬覆蓋後幾天"
                    onPointerDown={(e) => startBlockInteraction(e, block, 'resize', 'e')}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
