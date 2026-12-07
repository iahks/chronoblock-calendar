import React, { useMemo } from 'react';
import {
  CheckCircle2,
  Circle,
  ExternalLink,
  Headphones,
  Home,
  MapPin,
  Plane,
  Repeat,
  Users,
  Video,
} from 'lucide-react';
import { Granularity, WorkBlock, WorkType } from '../types';
import { rgbToCss } from '../utils/colors';
import {
  addDays,
  diffDays,
  formatDateShort,
  formatTimeDisplay,
  getTodayKey,
  parseDateKey,
  WEEKDAYS_ZH,
} from '../utils/dates';

interface AgendaViewProps {
  rangeStart: string;
  rangeEnd: string;
  blocks: WorkBlock[];
  typesMap: Map<string, WorkType>;
  activeType: WorkType;
  selectedBlockId: string | null;
  timeFormat: '24h' | '12h';
  onSelectBlock: (id: string | null) => void;
  onInspectBlock: (block: WorkBlock, pos: { x: number; y: number }) => void;
  onToggleTaskCompleted: (block: WorkBlock) => void;
  onZoomToDate: (dateKey: string, targetGranularity: Granularity) => void;
}

interface AgendaDayGroup {
  dateKey: string;
  items: WorkBlock[];
}

export const AgendaView: React.FC<AgendaViewProps> = ({
  rangeStart,
  rangeEnd,
  blocks,
  typesMap,
  activeType,
  selectedBlockId,
  timeFormat,
  onSelectBlock,
  onInspectBlock,
  onToggleTaskCompleted,
  onZoomToDate,
}) => {
  const todayKey = getTodayKey();

  const dayGroups = useMemo<AgendaDayGroup[]>(() => {
    const byDate = new Map<string, WorkBlock[]>();
    const totalDays = Math.min(90, Math.max(1, diffDays(rangeStart, rangeEnd) + 1));

    for (const blk of blocks) {
      // Attach multi-day block to each covered day within [rangeStart, rangeEnd] (capped cleanly)
      const effStart = blk.startDate < rangeStart ? rangeStart : blk.startDate;
      const effEnd = blk.endDate > rangeEnd ? rangeEnd : blk.endDate;
      const span = Math.min(totalDays, Math.max(1, diffDays(effStart, effEnd) + 1));
      for (let i = 0; i < span; i++) {
        const dKey = addDays(effStart, i);
        const list = byDate.get(dKey) ?? [];
        list.push(blk);
        byDate.set(dKey, list);
      }
    }

    const sortedDates = Array.from(byDate.keys()).sort();
    return sortedDates.map((dateKey) => {
      const items = (byDate.get(dateKey) ?? []).sort((a, b) => {
        if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
        return a.startMin - b.startMin;
      });
      return { dateKey, items };
    });
  }, [blocks, rangeStart, rangeEnd]);

  if (dayGroups.length === 0) {
    return (
      <div className="agenda-view">
        <div className="agenda-empty">
          <p>
            {formatDateShort(rangeStart)} – {formatDateShort(rangeEnd)} 期間內尚無任何活動。
          </p>
          <span>可按 C 或點擊左側「新增活動」建立排程，或匯入 Google Calendar 的 .ics 檔案。</span>
        </div>
      </div>
    );
  }

  return (
    <div className="agenda-view">
      <div className="agenda-list">
        {dayGroups.map(({ dateKey, items }) => {
          const d = parseDateKey(dateKey);
          const isToday = dateKey === todayKey;
          const isWeekend = d.getDay() === 0 || d.getDay() === 6;

          return (
            <div
              key={dateKey}
              className={`agenda-day-row ${isToday ? 'is-today' : ''} ${
                isWeekend ? 'is-weekend' : ''
              }`}
            >
              <button
                type="button"
                className="agenda-date-col"
                title="跳轉至此日小時視圖"
                onClick={() => onZoomToDate(dateKey, 'hour')}
              >
                <span className={`agenda-date-num ${isToday ? 'today-circle' : ''}`}>
                  {d.getDate()}
                </span>
                <div className="agenda-date-meta">
                  <span className="agenda-month-year">
                    {d.getMonth() + 1}月
                  </span>
                  <span className="agenda-weekday">{WEEKDAYS_ZH[d.getDay()]}</span>
                </div>
              </button>

              <div className="agenda-items-col">
                {items.map((blk) => {
                  const type = typesMap.get(blk.typeId) ?? activeType;
                  const color = blk.colorOverride ?? type.color;
                  const isSelected = blk.id === selectedBlockId;
                  const isTask = blk.eventType === 'task';
                  const spanDays = Math.max(1, diffDays(blk.startDate, blk.endDate) + 1);

                  return (
                    <div
                      key={`${dateKey}-${blk.id}`}
                      className={`agenda-event-row ${isSelected ? 'is-selected' : ''} ${
                        blk.completed ? 'is-completed' : ''
                      } ${blk.isHoliday ? 'is-holiday' : ''}`}
                      onClick={(e) => {
                        onSelectBlock(blk.id);
                        onInspectBlock(blk, { x: e.clientX, y: e.clientY });
                      }}
                    >
                      <span
                        className="agenda-color-dot"
                        style={{ backgroundColor: rgbToCss(color) }}
                      />

                      <div className="agenda-time-col">
                        {blk.allDay
                          ? '全天'
                          : `${formatTimeDisplay(blk.startMin, timeFormat)} – ${formatTimeDisplay(
                              blk.endMin,
                              timeFormat
                            )}`}
                      </div>

                      <div className="agenda-main-col">
                        <div className="agenda-title-line">
                          {isTask && (
                            <button
                              type="button"
                              className="inline-task-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleTaskCompleted(blk);
                              }}
                              title={blk.completed ? '標記為未完成' : '標記為已完成'}
                            >
                              {blk.completed ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                            </button>
                          )}
                          {blk.eventType === 'focusTime' && (
                            <Headphones size={13} className="agenda-type-icon" />
                          )}
                          {blk.eventType === 'outOfOffice' && (
                            <Plane size={13} className="agenda-type-icon" />
                          )}
                          {blk.eventType === 'workingLocation' && (
                            <Home size={13} className="agenda-type-icon" />
                          )}
                          <span className="agenda-event-title">{blk.title}</span>
                          {blk.recurrence && (
                            <span title="重複活動" className="agenda-badge-icon">
                              <Repeat size={12} />
                            </span>
                          )}
                          {spanDays > 1 && (
                            <span className="agenda-mini-chip">跨 {spanDays} 天</span>
                          )}
                          <span className="agenda-type-tag">
                            {blk.isHoliday ? '台灣國定假日' : type.name}
                          </span>
                        </div>

                        {(blk.location ||
                          blk.meetingUrl ||
                          (blk.attendees && blk.attendees.length > 0) ||
                          blk.notes) && (
                          <div className="agenda-sub-line">
                            {blk.location && (
                              <span className="agenda-sub-item">
                                <MapPin size={12} />
                                {blk.location}
                              </span>
                            )}
                            {blk.meetingUrl && (
                              <a
                                href={
                                  /^https?:\/\//i.test(blk.meetingUrl)
                                    ? blk.meetingUrl
                                    : `https://${blk.meetingUrl}`
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="agenda-meet-link"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <Video size={12} />
                                <span>加入會議</span>
                                <ExternalLink size={10} />
                              </a>
                            )}
                            {blk.attendees && blk.attendees.length > 0 && (
                              <span className="agenda-sub-item">
                                <Users size={12} />
                                {blk.attendees.length} 人
                              </span>
                            )}
                            {blk.notes && (
                              <span className="agenda-notes-snippet">{blk.notes}</span>
                            )}
                          </div>
                        )}
                      </div>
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
