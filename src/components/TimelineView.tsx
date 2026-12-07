import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Headphones,
  Home,
  MapPin,
  Plane,
  Repeat,
} from 'lucide-react';
import { Granularity, ResizeEdge, WorkBlock, WorkType } from '../types';
import { getContrastTextColor, rgbaToCss, rgbToCss } from '../utils/colors';
import {
  addDays,
  blockOverlapsDateRange,
  diffDays,
  formatDateShort,
  formatTimeDisplay,
  getPeriodForMinute,
  getPeriodSpanLabel,
  getTodayKey,
  parseDateKey,
  PERIOD_BOUNDARIES,
  PERIOD_SLOTS,
  snapMinutes,
  snapToNearestPeriodBoundary,
  WEEKDAYS_ZH,
} from '../utils/dates';
import {
  formatHourInSecondaryTimeZone,
  getShortTimeZoneLabel,
} from '../utils/timezones';

interface TimelineViewProps {
  granularity: 'period' | 'hour' | 'minute';
  days: string[];
  minuteSnap: 1 | 5 | 15;
  blocks: WorkBlock[];
  typesMap: Map<string, WorkType>;
  activeType: WorkType;
  selectedBlockId: string | null;
  timeFormat: '24h' | '12h';
  primaryTimeZone: string;
  secondaryTimeZone: string | null;
  secondaryTimeZoneLabel?: string;
  onSelectBlock: (id: string | null) => void;
  onInspectBlock: (block: WorkBlock, pos: { x: number; y: number }) => void;
  onEditBlock: (block: WorkBlock) => void;
  onMoveOrResizeBlock: (
    block: WorkBlock,
    patch: Partial<Omit<WorkBlock, 'id'>>
  ) => void;
  onCreateBlock: (block: Omit<WorkBlock, 'id'>) => WorkBlock;
  onToggleTaskCompleted: (block: WorkBlock) => void;
  onZoomToDate?: (dateKey: string, targetGranularity: Granularity) => void;
}

interface TimedDraft {
  mode: 'move' | 'resize' | 'create';
  blockId?: string;
  edge?: ResizeEdge;
  startDate: string;
  endDate: string;
  startMin: number;
  endMin: number;
  moved: boolean;
}

interface AllDayDraft {
  mode: 'move' | 'resize' | 'create';
  blockId?: string;
  edge?: 'w' | 'e';
  startDate: string;
  endDate: string;
  moved: boolean;
}

interface OverlapSlot {
  colIndex: number;
  colCount: number;
}

interface VisibleSpanItem {
  block: WorkBlock;
  track: number;
  startCol: number;
  endCol: number;
  clippedLeft: boolean;
  clippedRight: boolean;
}

function getVisibleColSpan(
  block: WorkBlock,
  days: string[]
): { startCol: number; endCol: number; clippedLeft: boolean; clippedRight: boolean } | null {
  let startCol = -1;
  let endCol = -1;
  for (let i = 0; i < days.length; i++) {
    if (days[i] >= block.startDate && days[i] <= block.endDate) {
      if (startCol === -1) startCol = i;
      endCol = i;
    }
  }
  if (startCol === -1) return null;
  return {
    startCol,
    endCol,
    clippedLeft: block.startDate < days[0],
    clippedRight: block.endDate > days[days.length - 1],
  };
}

function layoutAllDayForDays(
  blocks: WorkBlock[],
  days: string[]
): { items: VisibleSpanItem[]; trackCount: number } {
  const mapped: Omit<VisibleSpanItem, 'track'>[] = [];
  for (const block of blocks) {
    const span = getVisibleColSpan(block, days);
    if (!span) continue;
    mapped.push({ block, ...span });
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
  const items: VisibleSpanItem[] = [];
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

function computeSingleDayOverlaps(
  blocks: WorkBlock[],
  daySet: Set<string>
): Map<string, OverlapSlot> {
  const result = new Map<string, OverlapSlot>();
  const byDay = new Map<string, WorkBlock[]>();
  for (const b of blocks) {
    if (b.startDate === b.endDate && daySet.has(b.startDate)) {
      const list = byDay.get(b.startDate) ?? [];
      list.push(b);
      byDay.set(b.startDate, list);
    }
  }

  for (const dayBlocks of byDay.values()) {
    const sorted = [...dayBlocks].sort((a, b) =>
      a.startMin !== b.startMin ? a.startMin - b.startMin : b.endMin - a.endMin
    );
    let cluster: WorkBlock[] = [];
    let clusterEnd = -1;

    const flushCluster = (items: WorkBlock[]) => {
      if (items.length <= 1) {
        for (const it of items) result.set(it.id, { colIndex: 0, colCount: 1 });
        return;
      }
      const colEnds: number[] = [];
      const assigned = new Map<string, number>();
      for (const it of items) {
        let col = colEnds.findIndex((end) => end <= it.startMin);
        if (col === -1) {
          col = colEnds.length;
          colEnds.push(it.endMin);
        } else {
          colEnds[col] = it.endMin;
        }
        assigned.set(it.id, col);
      }
      const total = colEnds.length;
      for (const it of items) {
        result.set(it.id, { colIndex: assigned.get(it.id) ?? 0, colCount: total });
      }
    };

    for (const b of sorted) {
      if (cluster.length === 0 || b.startMin < clusterEnd) {
        cluster.push(b);
        clusterEnd = Math.max(clusterEnd, b.endMin);
      } else {
        flushCluster(cluster);
        cluster = [b];
        clusterEnd = b.endMin;
      }
    }
    flushCluster(cluster);
  }

  return result;
}

export const TimelineView: React.FC<TimelineViewProps> = ({
  granularity,
  days,
  minuteSnap,
  blocks,
  typesMap,
  activeType,
  selectedBlockId,
  timeFormat,
  primaryTimeZone,
  secondaryTimeZone,
  secondaryTimeZoneLabel,
  onSelectBlock,
  onInspectBlock,
  onEditBlock,
  onMoveOrResizeBlock,
  onCreateBlock,
  onToggleTaskCompleted,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const allDayRef = useRef<HTMLDivElement>(null);
  const [timedDraft, setTimedDraft] = useState<TimedDraft | null>(null);
  const [allDayDraft, setAllDayDraft] = useState<AllDayDraft | null>(null);
  const [nowMinutes, setNowMinutes] = useState(() => {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  });

  const todayKey = getTodayKey();
  const rangeStart = days[0];
  const rangeEnd = days[days.length - 1];
  const dayCount = days.length;
  const daySet = useMemo(() => new Set(days), [days]);

  const showDualTz = Boolean(secondaryTimeZone && granularity !== 'period');

  // Vertical scale depending on granularity
  const pxPerMin = granularity === 'period' ? 0.5 : granularity === 'hour' ? 1.0 : 3.0;
  const totalHeight = 1440 * pxPerMin;
  const snapStep = granularity === 'minute' ? minuteSnap : granularity === 'hour' ? 30 : 60;
  const minDuration =
    granularity === 'minute' ? Math.max(5, minuteSnap) : granularity === 'hour' ? 30 : 120;

  useEffect(() => {
    const timer = window.setInterval(() => {
      const n = new Date();
      setNowMinutes(n.getHours() * 60 + n.getMinutes());
    }, 60000);
    return () => window.clearInterval(timer);
  }, []);

  // Scroll to ~07:30 on granularity change
  useEffect(() => {
    if (!scrollRef.current) return;
    if (granularity === 'period') {
      scrollRef.current.scrollTop = 0;
    } else {
      scrollRef.current.scrollTop = Math.max(0, 7.5 * 60 * pxPerMin - 24);
    }
  }, [granularity, pxPerMin]);

  const allDayBlocks = useMemo(
    () => blocks.filter((b) => b.allDay && blockOverlapsDateRange(b, rangeStart, rangeEnd)),
    [blocks, rangeStart, rangeEnd]
  );

  const timedBlocks = useMemo(
    () => blocks.filter((b) => !b.allDay && blockOverlapsDateRange(b, rangeStart, rangeEnd)),
    [blocks, rangeStart, rangeEnd]
  );

  const renderedAllDay = useMemo(() => {
    if (!allDayDraft || !allDayDraft.moved) return allDayBlocks;
    if (allDayDraft.mode === 'create') {
      return [
        ...allDayBlocks,
        {
          id: '__draft__',
          title: `${activeType.name}（全天）`,
          typeId: activeType.id,
          startDate: allDayDraft.startDate,
          endDate: allDayDraft.endDate,
          startMin: 0,
          endMin: 1440,
          allDay: true,
        },
      ];
    }
    return allDayBlocks.map((b) =>
      b.id === allDayDraft.blockId
        ? { ...b, startDate: allDayDraft.startDate, endDate: allDayDraft.endDate }
        : b
    );
  }, [allDayBlocks, allDayDraft, activeType]);

  const allDayLayout = useMemo(
    () => layoutAllDayForDays(renderedAllDay, days),
    [renderedAllDay, days]
  );

  const renderedTimed = useMemo(() => {
    if (!timedDraft || !timedDraft.moved) return timedBlocks;
    if (timedDraft.mode === 'create') {
      return [
        ...timedBlocks,
        {
          id: '__draft__',
          title: `${activeType.name}工作區塊`,
          typeId: activeType.id,
          startDate: timedDraft.startDate,
          endDate: timedDraft.endDate,
          startMin: timedDraft.startMin,
          endMin: timedDraft.endMin,
          allDay: false,
        },
      ];
    }
    return timedBlocks.map((b) =>
      b.id === timedDraft.blockId
        ? {
            ...b,
            startDate: timedDraft.startDate,
            endDate: timedDraft.endDate,
            startMin: timedDraft.startMin,
            endMin: timedDraft.endMin,
          }
        : b
    );
  }, [timedBlocks, timedDraft, activeType]);

  const singleDayOverlaps = useMemo(
    () => computeSingleDayOverlaps(renderedTimed, daySet),
    [renderedTimed, daySet]
  );

  const snapTime = (rawMin: number, mode: 'nearest' | 'start' | 'end' = 'nearest'): number => {
    const clamped = Math.max(0, Math.min(1440, rawMin));
    if (granularity === 'period') {
      if (mode === 'start') {
        return getPeriodForMinute(Math.min(1439, clamped)).startMin;
      }
      if (mode === 'end') {
        return getPeriodForMinute(Math.max(0, clamped - 1)).endMin;
      }
      return snapToNearestPeriodBoundary(clamped);
    }
    return snapMinutes(clamped, snapStep);
  };

  // --- Timed Block Move / 8-Way Resize ---
  const startTimedInteraction = (
    e: React.PointerEvent,
    block: WorkBlock,
    mode: 'move' | 'resize',
    edge?: ResizeEdge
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

    const gridEl = gridRef.current;
    if (!gridEl) return;

    const rect = gridEl.getBoundingClientRect();
    const colWidth = rect.width / dayCount;
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = {
      startDate: block.startDate,
      endDate: block.endDate,
      startMin: block.startMin,
      endMin: block.endMin,
    };
    const origDuration = orig.endMin - orig.startMin;

    onSelectBlock(block.id);

    let latestDraft: TimedDraft = {
      mode,
      blockId: block.id,
      edge,
      ...orig,
      moved: false,
    };

    const handleMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const moved = latestDraft.moved || Math.hypot(dx, dy) > 4;
      if (!moved) return;

      const deltaDays = Math.round(dx / colWidth);
      const deltaMinRaw = dy / pxPerMin;

      let nextStartDate = orig.startDate;
      let nextEndDate = orig.endDate;
      let nextStartMin = orig.startMin;
      let nextEndMin = orig.endMin;

      if (mode === 'move') {
        nextStartDate = addDays(orig.startDate, deltaDays);
        nextEndDate = addDays(orig.endDate, deltaDays);

        if (granularity === 'period') {
          const targetStart = snapToNearestPeriodBoundary(orig.startMin + deltaMinRaw);
          const origPeriodIdxStart = PERIOD_BOUNDARIES.indexOf(
            snapToNearestPeriodBoundary(orig.startMin)
          );
          const targetIdx = PERIOD_BOUNDARIES.indexOf(targetStart);
          if (origPeriodIdxStart >= 0 && targetIdx >= 0) {
            const origPeriodIdxEnd = PERIOD_BOUNDARIES.indexOf(
              snapToNearestPeriodBoundary(orig.endMin)
            );
            const spanPeriods = Math.max(1, origPeriodIdxEnd - origPeriodIdxStart);
            const clampedStartIdx = Math.max(
              0,
              Math.min(PERIOD_BOUNDARIES.length - 1 - spanPeriods, targetIdx)
            );
            nextStartMin = PERIOD_BOUNDARIES[clampedStartIdx];
            nextEndMin = PERIOD_BOUNDARIES[clampedStartIdx + spanPeriods];
          } else {
            const snapped = snapMinutes(orig.startMin + deltaMinRaw, 60);
            nextStartMin = Math.max(0, Math.min(1440 - origDuration, snapped));
            nextEndMin = nextStartMin + origDuration;
          }
        } else {
          const snappedDelta = Math.round(deltaMinRaw / snapStep) * snapStep;
          nextStartMin = Math.max(
            0,
            Math.min(1440 - origDuration, orig.startMin + snappedDelta)
          );
          nextEndMin = nextStartMin + origDuration;
        }
      } else if (edge) {
        const hasN = edge.includes('n');
        const hasS = edge.includes('s');
        const hasW = edge.includes('w');
        const hasE = edge.includes('e');

        if (hasN) {
          const candidate = snapTime(orig.startMin + deltaMinRaw, 'nearest');
          if (granularity === 'period') {
            const maxBoundary =
              PERIOD_BOUNDARIES.filter((b) => b < orig.endMin).pop() ?? 0;
            nextStartMin = Math.max(0, Math.min(maxBoundary, candidate));
          } else {
            nextStartMin = Math.max(0, Math.min(orig.endMin - minDuration, candidate));
          }
        }
        if (hasS) {
          const candidate = snapTime(orig.endMin + deltaMinRaw, 'nearest');
          if (granularity === 'period') {
            const minBoundary =
              PERIOD_BOUNDARIES.find((b) => b > orig.startMin) ?? 1440;
            nextEndMin = Math.min(1440, Math.max(minBoundary, candidate));
          } else {
            nextEndMin = Math.min(1440, Math.max(orig.startMin + minDuration, candidate));
          }
        }
        if (hasW) {
          const candidate = addDays(orig.startDate, deltaDays);
          nextStartDate = candidate <= orig.endDate ? candidate : orig.endDate;
        }
        if (hasE) {
          const candidate = addDays(orig.endDate, deltaDays);
          nextEndDate = candidate >= orig.startDate ? candidate : orig.startDate;
        }
      }

      latestDraft = {
        mode,
        blockId: block.id,
        edge,
        startDate: nextStartDate,
        endDate: nextEndDate,
        startMin: nextStartMin,
        endMin: nextEndMin,
        moved: true,
      };
      setTimedDraft(latestDraft);
    };

    const handleUp = (upEv: PointerEvent) => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setTimedDraft(null);
      if (latestDraft.moved) {
        onMoveOrResizeBlock(block, {
          startDate: latestDraft.startDate,
          endDate: latestDraft.endDate,
          startMin: latestDraft.startMin,
          endMin: latestDraft.endMin,
        });
      } else {
        onInspectBlock(block, { x: upEv.clientX, y: upEv.clientY });
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  // --- Drag-to-Create on Empty 2D Grid ---
  const handleGridPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.timeline-block')) return;
    const gridEl = gridRef.current;
    if (!gridEl) return;

    const rect = gridEl.getBoundingClientRect();
    const colWidth = rect.width / dayCount;
    const anchorCol = Math.max(
      0,
      Math.min(dayCount - 1, Math.floor((e.clientX - rect.left) / colWidth))
    );
    const anchorMinRaw = Math.max(0, Math.min(1439, (e.clientY - rect.top) / pxPerMin));
    const anchorDate = days[anchorCol];
    const anchorStartMin =
      granularity === 'period'
        ? getPeriodForMinute(anchorMinRaw).startMin
        : Math.floor(anchorMinRaw / snapStep) * snapStep;
    const anchorEndMin =
      granularity === 'period'
        ? getPeriodForMinute(anchorMinRaw).endMin
        : Math.min(1440, anchorStartMin + Math.max(snapStep, granularity === 'hour' ? 60 : 30));

    const startX = e.clientX;
    const startY = e.clientY;
    onSelectBlock(null);

    let latestDraft: TimedDraft = {
      mode: 'create',
      startDate: anchorDate,
      endDate: anchorDate,
      startMin: anchorStartMin,
      endMin: anchorEndMin,
      moved: false,
    };

    const handleMove = (ev: PointerEvent) => {
      const moved = latestDraft.moved || Math.hypot(ev.clientX - startX, ev.clientY - startY) > 6;
      if (!moved) return;

      const curCol = Math.max(
        0,
        Math.min(dayCount - 1, Math.floor((ev.clientX - rect.left) / colWidth))
      );
      const curMinRaw = Math.max(0, Math.min(1440, (ev.clientY - rect.top) / pxPerMin));

      const minCol = Math.min(anchorCol, curCol);
      const maxCol = Math.max(anchorCol, curCol);

      let sMin: number;
      let eMin: number;
      if (granularity === 'period') {
        const curPeriod = getPeriodForMinute(Math.min(1439, curMinRaw));
        const anchorPeriod = getPeriodForMinute(anchorMinRaw);
        sMin = Math.min(anchorPeriod.startMin, curPeriod.startMin);
        eMin = Math.max(anchorPeriod.endMin, curPeriod.endMin);
      } else {
        const curSnapped = snapMinutes(curMinRaw, snapStep);
        if (curSnapped >= anchorStartMin) {
          sMin = anchorStartMin;
          eMin = Math.max(anchorStartMin + minDuration, curSnapped);
        } else {
          sMin = curSnapped;
          eMin = Math.max(curSnapped + minDuration, anchorStartMin + snapStep);
        }
        eMin = Math.min(1440, eMin);
      }

      latestDraft = {
        mode: 'create',
        startDate: days[minCol],
        endDate: days[maxCol],
        startMin: sMin,
        endMin: eMin,
        moved: true,
      };
      setTimedDraft(latestDraft);
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setTimedDraft(null);
      if (latestDraft.moved) {
        const created = onCreateBlock({
          title: `${activeType.name}區塊`,
          typeId: activeType.id,
          startDate: latestDraft.startDate,
          endDate: latestDraft.endDate,
          startMin: latestDraft.startMin,
          endMin: latestDraft.endMin,
          allDay: false,
        });
        onSelectBlock(created.id);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  // --- All-Day Bar Move / Horizontal Resize ---
  const startAllDayInteraction = (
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

    const container = allDayRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    const colWidth = rect.width / dayCount;
    const startX = e.clientX;
    const origStart = block.startDate;
    const origEnd = block.endDate;
    onSelectBlock(block.id);

    let latest: AllDayDraft = {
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
      setAllDayDraft(latest);
    };

    const handleUp = (upEv: PointerEvent) => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setAllDayDraft(null);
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

  const handleAllDayEmptyDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.allday-bar')) return;
    const container = allDayRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    const colWidth = rect.width / dayCount;
    const anchorCol = Math.max(
      0,
      Math.min(dayCount - 1, Math.floor((e.clientX - rect.left) / colWidth))
    );
    const startX = e.clientX;
    let latest: AllDayDraft = {
      mode: 'create',
      startDate: days[anchorCol],
      endDate: days[anchorCol],
      moved: false,
    };

    const handleMove = (ev: PointerEvent) => {
      const moved = latest.moved || Math.abs(ev.clientX - startX) > 6;
      if (!moved) return;
      const curCol = Math.max(
        0,
        Math.min(dayCount - 1, Math.floor((ev.clientX - rect.left) / colWidth))
      );
      latest = {
        mode: 'create',
        startDate: days[Math.min(anchorCol, curCol)],
        endDate: days[Math.max(anchorCol, curCol)],
        moved: true,
      };
      setAllDayDraft(latest);
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setAllDayDraft(null);
      if (latest.moved) {
        const created = onCreateBlock({
          title: `${activeType.name}（全天）`,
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

  const allDayHeight = Math.max(36, allDayLayout.trackCount * 28 + 10);
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const primaryShort = getShortTimeZoneLabel(primaryTimeZone);
  const secondaryShort = secondaryTimeZone
    ? getShortTimeZoneLabel(secondaryTimeZone, secondaryTimeZoneLabel)
    : '';

  return (
    <div className={`timeline-view gran-${granularity} ${showDualTz ? 'has-dual-tz' : ''}`}>
      {/* Sticky Day Column Headers */}
      <div className="timeline-header">
        <div className={`timeline-gutter-header ${showDualTz ? 'dual-tz-header' : ''}`}>
          {showDualTz ? (
            <>
              <span className="tz-col-label" title={secondaryTimeZone ?? ''}>
                {secondaryShort}
              </span>
              <span className="tz-col-label primary" title={primaryTimeZone}>
                {primaryShort}
              </span>
            </>
          ) : granularity === 'period' ? (
            '時段'
          ) : granularity === 'hour' ? (
            '小時'
          ) : (
            '分鐘'
          )}
        </div>
        <div
          className="timeline-day-headers"
          style={{ gridTemplateColumns: `repeat(${dayCount}, minmax(0, 1fr))` }}
        >
          {days.map((dayKey) => {
            const d = parseDateKey(dayKey);
            const isToday = dayKey === todayKey;
            const isWeekend = d.getDay() === 0 || d.getDay() === 6;
            return (
              <div
                key={dayKey}
                className={`timeline-day-head ${isToday ? 'today' : ''} ${
                  isWeekend ? 'weekend' : ''
                }`}
              >
                <span className="day-head-weekday">{WEEKDAYS_ZH[d.getDay()]}</span>
                <span className="day-head-num">
                  {d.getMonth() + 1}/{d.getDate()}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* All-Day / Multi-day Coarse Strip */}
      <div className="timeline-allday-row">
        <div className={`timeline-gutter-allday ${showDualTz ? 'dual-tz-gutter' : ''}`}>全天</div>
        <div
          ref={allDayRef}
          className="timeline-allday-canvas"
          style={{ height: `${allDayHeight}px` }}
          onPointerDown={handleAllDayEmptyDown}
        >
          <div
            className="timeline-allday-bg"
            style={{ gridTemplateColumns: `repeat(${dayCount}, minmax(0, 1fr))` }}
          >
            {days.map((d) => (
              <div key={d} className={`allday-col-cell ${d === todayKey ? 'today' : ''}`} />
            ))}
          </div>

          {allDayLayout.items.map((item) => {
            const blk = item.block;
            const type = typesMap.get(blk.typeId) ?? activeType;
            const color = blk.colorOverride ?? type.color;
            const isDraft = blk.id === '__draft__';
            const isSelected = blk.id === selectedBlockId;
            const leftPct = (item.startCol / dayCount) * 100;
            const widthPct = ((item.endCol - item.startCol + 1) / dayCount) * 100;
            const textColor = getContrastTextColor(color);

            return (
              <div
                key={blk.id}
                className={`allday-bar ${isDraft ? 'is-draft' : ''} ${
                  isSelected ? 'is-selected' : ''
                } ${blk.completed ? 'is-completed-block' : ''} ${
                  blk.eventType === 'outOfOffice' ? 'is-ooo-block' : ''
                } ${blk.isHoliday ? 'is-holiday-bar' : ''}`}
                style={{
                  left: `calc(${leftPct}% + 3px)`,
                  width: `calc(${widthPct}% - 6px)`,
                  top: `${item.track * 28 + 5}px`,
                  backgroundColor: rgbaToCss(color, blk.isHoliday ? 0.82 : 0.9),
                  borderColor: rgbToCss(color),
                  color: textColor,
                }}
                onPointerDown={(e) => !isDraft && startAllDayInteraction(e, blk, 'move')}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!isDraft && !blk.isHoliday) onEditBlock(blk);
                }}
              >
                {!item.clippedLeft && !isDraft && !blk.isHoliday && (
                  <div
                    className="bar-handle bar-handle-w"
                    onPointerDown={(e) => startAllDayInteraction(e, blk, 'resize', 'w')}
                  />
                )}
                <span className="allday-bar-title">
                  {blk.eventType === 'task' && (
                    <button
                      type="button"
                      className="inline-task-btn on-colored-bar"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleTaskCompleted(blk);
                      }}
                    >
                      {blk.completed ? <CheckCircle2 size={12} /> : <Circle size={12} />}
                    </button>
                  )}
                  {blk.eventType === 'workingLocation' && <Home size={11} className="inline-ev-ico" />}
                  {blk.eventType === 'outOfOffice' && <Plane size={11} className="inline-ev-ico" />}
                  {blk.recurrence && <Repeat size={10} className="inline-ev-ico" />}
                  <span className={blk.completed ? 'is-completed-text' : ''}>{blk.title}</span>
                </span>
                {!item.clippedRight && !isDraft && !blk.isHoliday && (
                  <div
                    className="bar-handle bar-handle-e"
                    onPointerDown={(e) => startAllDayInteraction(e, blk, 'resize', 'e')}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Scrollable 2D Time Grid */}
      <div className="timeline-scroll" ref={scrollRef}>
        <div className="timeline-body" style={{ height: `${totalHeight}px` }}>
          {/* Left Time Axis Gutter (single or dual timezone) */}
          <div
            className={`timeline-gutter ${showDualTz ? 'dual-tz-gutter' : ''}`}
            style={{ height: `${totalHeight}px` }}
          >
            {granularity === 'period'
              ? PERIOD_SLOTS.map((slot) => (
                  <div
                    key={slot.id}
                    className="gutter-period-band"
                    style={{
                      top: `${slot.startMin * pxPerMin}px`,
                      height: `${(slot.endMin - slot.startMin) * pxPerMin}px`,
                    }}
                  >
                    <span className="period-band-name">{slot.label}</span>
                    <span className="period-band-range">
                      {formatTimeDisplay(slot.startMin, timeFormat)}–
                      {formatTimeDisplay(slot.endMin, timeFormat)}
                    </span>
                  </div>
                ))
              : hours.map((h) => (
                  <div
                    key={h}
                    className={`gutter-hour-cell ${showDualTz ? 'dual-tz-cell' : ''}`}
                    style={{
                      top: `${h * 60 * pxPerMin}px`,
                      height: `${60 * pxPerMin}px`,
                    }}
                  >
                    {showDualTz && secondaryTimeZone ? (
                      <div className="dual-tz-hour-labels">
                        <span className="gutter-hour-label secondary-tz-label">
                          {formatHourInSecondaryTimeZone(
                            days[0],
                            h,
                            primaryTimeZone,
                            secondaryTimeZone,
                            timeFormat
                          )}
                        </span>
                        <span className="gutter-hour-label">
                          {formatTimeDisplay(h * 60, timeFormat)}
                        </span>
                      </div>
                    ) : (
                      <span className="gutter-hour-label">
                        {formatTimeDisplay(h * 60, timeFormat)}
                      </span>
                    )}
                    {granularity === 'minute' && (
                      <>
                        <span className="gutter-sub-label" style={{ top: '25%' }}>
                          :15
                        </span>
                        <span className="gutter-sub-label" style={{ top: '50%' }}>
                          :30
                        </span>
                        <span className="gutter-sub-label" style={{ top: '75%' }}>
                          :45
                        </span>
                      </>
                    )}
                  </div>
                ))}
          </div>

          {/* 2D Interactive Canvas */}
          <div
            ref={gridRef}
            className="timeline-canvas"
            style={{ height: `${totalHeight}px` }}
            onPointerDown={handleGridPointerDown}
          >
            {/* Vertical Day Columns */}
            <div
              className="timeline-cols-bg"
              style={{ gridTemplateColumns: `repeat(${dayCount}, minmax(0, 1fr))` }}
            >
              {days.map((dayKey) => {
                const dow = parseDateKey(dayKey).getDay();
                const isWeekend = dow === 0 || dow === 6;
                return (
                  <div
                    key={dayKey}
                    className={`timeline-col-bg ${dayKey === todayKey ? 'today' : ''} ${
                      isWeekend ? 'weekend' : ''
                    }`}
                  />
                );
              })}
            </div>

            {/* Horizontal Time Lines */}
            <div className="timeline-rows-bg">
              {granularity === 'period'
                ? PERIOD_SLOTS.map((slot, idx) => (
                    <div
                      key={slot.id}
                      className={`timeline-period-row period-idx-${idx}`}
                      style={{
                        top: `${slot.startMin * pxPerMin}px`,
                        height: `${(slot.endMin - slot.startMin) * pxPerMin}px`,
                      }}
                    />
                  ))
                : hours.map((h) => (
                    <div
                      key={h}
                      className="timeline-hour-row"
                      style={{
                        top: `${h * 60 * pxPerMin}px`,
                        height: `${60 * pxPerMin}px`,
                      }}
                    >
                      <div className="timeline-half-line" />
                      {granularity === 'minute' && (
                        <>
                          <div className="timeline-quarter-line q1" />
                          <div className="timeline-quarter-line q3" />
                        </>
                      )}
                    </div>
                  ))}
            </div>

            {/* Current Time Indicator */}
            {days.includes(todayKey) && (
              <div
                className="now-indicator"
                style={{
                  top: `${nowMinutes * pxPerMin}px`,
                  left: `${(days.indexOf(todayKey) / dayCount) * 100}%`,
                  width: `${(1 / dayCount) * 100}%`,
                }}
              >
                <span className="now-dot" />
              </div>
            )}

            {/* 2D Resizable Work Blocks */}
            {renderedTimed.map((block) => {
              const span = getVisibleColSpan(block, days);
              if (!span) return null;

              const type = typesMap.get(block.typeId) ?? activeType;
              const color = block.colorOverride ?? type.color;
              const isDraft = block.id === '__draft__';
              const isBeingModified =
                isDraft || (timedDraft?.moved && timedDraft.blockId === block.id);
              const isSelected = block.id === selectedBlockId;

              const colSpan = span.endCol - span.startCol + 1;
              let leftPct = (span.startCol / dayCount) * 100;
              let widthPct = (colSpan / dayCount) * 100;

              if (block.startDate === block.endDate) {
                const slot = singleDayOverlaps.get(block.id);
                if (slot && slot.colCount > 1) {
                  const subWidth = widthPct / slot.colCount;
                  leftPct = leftPct + slot.colIndex * subWidth;
                  widthPct = subWidth;
                }
              }

              const topPx = block.startMin * pxPerMin;
              const heightPx = Math.max(22, (block.endMin - block.startMin) * pxPerMin);
              const textColor = getContrastTextColor(color);
              const isCompact = heightPx < 44;
              const isMultiDay = block.startDate !== block.endDate;

              const timeLabel =
                granularity === 'period'
                  ? `${getPeriodSpanLabel(block.startMin, block.endMin)} (${formatTimeDisplay(
                      block.startMin,
                      timeFormat
                    )}–${formatTimeDisplay(block.endMin, timeFormat)})`
                  : `${formatTimeDisplay(block.startMin, timeFormat)}–${formatTimeDisplay(
                      block.endMin,
                      timeFormat
                    )}`;

              const hudLabel = isMultiDay
                ? `${formatDateShort(block.startDate)}–${formatDateShort(
                    block.endDate
                  )} · ${formatTimeDisplay(block.startMin, timeFormat)}–${formatTimeDisplay(
                    block.endMin,
                    timeFormat
                  )}`
                : `${formatDateShort(block.startDate)} · ${formatTimeDisplay(
                    block.startMin,
                    timeFormat
                  )}–${formatTimeDisplay(block.endMin, timeFormat)}`;

              return (
                <div
                  key={block.id}
                  className={`timeline-block ${isDraft ? 'is-draft' : ''} ${
                    isBeingModified ? 'is-active-drag' : ''
                  } ${isSelected ? 'is-selected' : ''} ${
                    isMultiDay ? 'is-multiday-window' : ''
                  } ${isCompact ? 'is-compact' : ''} ${
                    block.completed ? 'is-completed-block' : ''
                  } ${block.eventType === 'outOfOffice' ? 'is-ooo-block' : ''} ${
                    block.eventType === 'focusTime' ? 'is-focus-block' : ''
                  }`}
                  style={{
                    left: `calc(${leftPct}% + 3px)`,
                    width: `calc(${widthPct}% - 6px)`,
                    top: `${topPx + 1}px`,
                    height: `${Math.max(20, heightPx - 2)}px`,
                    backgroundColor: rgbaToCss(color, isBeingModified ? 0.95 : 0.87),
                    borderColor: rgbToCss(color),
                    color: textColor,
                  }}
                  onPointerDown={(e) => !isDraft && startTimedInteraction(e, block, 'move')}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (!isDraft && !block.isHoliday) onEditBlock(block);
                  }}
                >
                  {isBeingModified && <div className="block-drag-hud">{hudLabel}</div>}

                  {/* Block Content */}
                  <div className="block-content">
                    <div className="block-header-line">
                      <span className="block-title-inline">
                        {block.eventType === 'task' && (
                          <button
                            type="button"
                            className="inline-task-btn on-colored-bar"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleTaskCompleted(block);
                            }}
                            title={block.completed ? '標記未完成' : '標記已完成'}
                          >
                            {block.completed ? (
                              <CheckCircle2 size={13} />
                            ) : (
                              <Circle size={13} />
                            )}
                          </button>
                        )}
                        {block.eventType === 'focusTime' && (
                          <Headphones size={12} className="inline-ev-ico" />
                        )}
                        {block.eventType === 'outOfOffice' && (
                          <Plane size={12} className="inline-ev-ico" />
                        )}
                        {block.recurrence && <Repeat size={11} className="inline-ev-ico" />}
                        <span className={`block-title ${block.completed ? 'is-completed-text' : ''}`}>
                          {block.title}
                        </span>
                      </span>
                      {!isCompact && <span className="block-type-pill">{type.name}</span>}
                    </div>
                    {!isCompact && (
                      <div className="block-time-line">
                        <span>{timeLabel}</span>
                        {isMultiDay && (
                          <span className="block-span-badge">
                            跨 {diffDays(block.startDate, block.endDate) + 1} 天
                          </span>
                        )}
                      </div>
                    )}
                    {!isCompact && heightPx >= 64 && block.location && (
                      <div className="block-loc-preview">
                        <MapPin size={10} />
                        <span>{block.location}</span>
                      </div>
                    )}
                    {!isCompact && heightPx >= 86 && block.notes && (
                      <div className="block-notes-preview">{block.notes}</div>
                    )}
                  </div>

                  {/* 8-Way Window Resize Handles */}
                  {!isDraft && !block.isHoliday && (
                    <>
                      <div
                        className="resize-handle handle-n"
                        title="上下拉長/縮短開始時間"
                        onPointerDown={(e) =>
                          startTimedInteraction(e, block, 'resize', 'n')
                        }
                      />
                      <div
                        className="resize-handle handle-s"
                        title="上下拉長/縮短結束時間"
                        onPointerDown={(e) =>
                          startTimedInteraction(e, block, 'resize', 's')
                        }
                      />
                      {!span.clippedLeft && (
                        <div
                          className="resize-handle handle-w"
                          title="向左拉寬覆蓋前幾天"
                          onPointerDown={(e) =>
                            startTimedInteraction(e, block, 'resize', 'w')
                          }
                        />
                      )}
                      {!span.clippedRight && (
                        <div
                          className="resize-handle handle-e"
                          title="向右拉寬覆蓋後幾天"
                          onPointerDown={(e) =>
                            startTimedInteraction(e, block, 'resize', 'e')
                          }
                        />
                      )}
                      {!span.clippedLeft && (
                        <div
                          className="resize-handle handle-nw"
                          onPointerDown={(e) =>
                            startTimedInteraction(e, block, 'resize', 'nw')
                          }
                        />
                      )}
                      {!span.clippedRight && (
                        <div
                          className="resize-handle handle-ne"
                          onPointerDown={(e) =>
                            startTimedInteraction(e, block, 'resize', 'ne')
                          }
                        />
                      )}
                      {!span.clippedLeft && (
                        <div
                          className="resize-handle handle-sw"
                          onPointerDown={(e) =>
                            startTimedInteraction(e, block, 'resize', 'sw')
                          }
                        />
                      )}
                      {!span.clippedRight && (
                        <div
                          className="resize-handle handle-se"
                          onPointerDown={(e) =>
                            startTimedInteraction(e, block, 'resize', 'se')
                          }
                        />
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
