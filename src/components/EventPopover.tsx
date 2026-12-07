import React, { useEffect, useRef } from 'react';
import {
  AlignLeft,
  Bell,
  Briefcase,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Headphones,
  Home,
  MapPin,
  Pencil,
  Plane,
  Repeat,
  Tag,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { EVENT_TYPE_META, WorkBlock, WorkType } from '../types';
import { rgbToCss } from '../utils/colors';
import {
  diffDays,
  formatDateFull,
  formatReminderLabel,
  formatTimeDisplay,
} from '../utils/dates';
import { formatRecurrenceSummary } from '../utils/recurrence';

interface EventPopoverProps {
  block: WorkBlock;
  type: WorkType;
  anchorPos: { x: number; y: number };
  timeFormat: '24h' | '12h';
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onToggleTaskCompleted: () => void;
  onClose: () => void;
}

const RSVP_LABELS: Record<string, { label: string; cls: string }> = {
  accepted: { label: '已接受', cls: 'rsvp-accepted' },
  tentative: { label: '待定', cls: 'rsvp-tentative' },
  declined: { label: '已婉拒', cls: 'rsvp-declined' },
  needsAction: { label: '未回覆', cls: 'rsvp-pending' },
};

export const EventPopover: React.FC<EventPopoverProps> = ({
  block,
  type,
  anchorPos,
  timeFormat,
  onEdit,
  onDuplicate,
  onDelete,
  onToggleTaskCompleted,
  onClose,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [onClose]);

  const cardWidth = 340;
  const cardEstHeight = 360;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  let left = anchorPos.x + 14;
  if (left + cardWidth > vw - 16) {
    left = Math.max(16, anchorPos.x - cardWidth - 14);
  }
  let top = anchorPos.y - 24;
  if (top + cardEstHeight > vh - 16) {
    top = Math.max(16, vh - cardEstHeight - 16);
  }
  top = Math.max(16, top);

  const color = block.colorOverride ?? type.color;
  const eventType = block.eventType ?? 'default';
  const typeMeta = EVENT_TYPE_META.find((m) => m.id === eventType);
  const multiDay = block.startDate !== block.endDate;
  const spanDays = Math.max(1, diffDays(block.startDate, block.endDate) + 1);

  const mapsUrl = block.location
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(block.location)}`
    : '';

  return (
    <div
      ref={cardRef}
      className="event-popover"
      style={{ left: `${left}px`, top: `${top}px` }}
      role="dialog"
      aria-label="活動預覽"
    >
      {/* Top Action Bar */}
      <div className="popover-toolbar">
        {!block.isHoliday ? (
          <>
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={onEdit}
              title="編輯完整細節"
            >
              <Pencil size={15} />
            </button>
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={onDuplicate}
              title="複製活動"
            >
              <Copy size={15} />
            </button>
            <button
              type="button"
              className="icon-btn icon-btn-sm popover-delete-btn"
              onClick={onDelete}
              title="移至垃圾桶"
            >
              <Trash2 size={15} />
            </button>
          </>
        ) : (
          <span className="popover-readonly-tag">內建假日曆</span>
        )}
        <button
          type="button"
          className="icon-btn icon-btn-sm"
          onClick={onClose}
          title="關閉 (Esc)"
        >
          <X size={16} />
        </button>
      </div>

      {/* Main Content */}
      <div className="popover-body">
        <div className="popover-title-row">
          <span
            className="popover-color-swatch"
            style={{ backgroundColor: rgbToCss(color) }}
          />
          <div className="popover-title-wrap">
            <h4 className={block.completed ? 'is-completed-text' : ''}>{block.title}</h4>
            <div className="popover-subtitle">
              {multiDay
                ? `${formatDateFull(block.startDate)} – ${formatDateFull(block.endDate)}（共 ${spanDays} 天）`
                : formatDateFull(block.startDate)}
            </div>
            <div className="popover-time-sub">
              {block.allDay
                ? '全天'
                : `${formatTimeDisplay(block.startMin, timeFormat)} – ${formatTimeDisplay(
                    block.endMin,
                    timeFormat
                  )}`}
            </div>
          </div>
        </div>

        {/* Event type & quick task checkbox */}
        {eventType !== 'default' && (
          <div className="popover-row">
            {eventType === 'task' && (
              <>
                <button
                  type="button"
                  className="popover-task-toggle"
                  onClick={onToggleTaskCompleted}
                >
                  {block.completed ? <CheckCircle2 size={16} /> : <Circle size={16} />}
                  <span>{block.completed ? '已完成待辦（點擊取消）' : '標記待辦為已完成'}</span>
                </button>
              </>
            )}
            {eventType === 'focusTime' && (
              <>
                <Headphones size={15} className="popover-row-icon" />
                <span>{typeMeta?.label} · 深度專注時段</span>
              </>
            )}
            {eventType === 'outOfOffice' && (
              <>
                <Plane size={15} className="popover-row-icon" />
                <span>{typeMeta?.label} · 外出／休假狀態</span>
              </>
            )}
            {eventType === 'workingLocation' && (
              <>
                <Home size={15} className="popover-row-icon" />
                <span>
                  工作地點：
                  {block.workingLocation === 'home'
                    ? '居家遠端'
                    : block.workingLocation === 'office'
                    ? '辦公室'
                    : block.location || '自訂地點'}
                </span>
              </>
            )}
          </div>
        )}

        {/* Recurrence */}
        {block.recurrence && (
          <div className="popover-row">
            <Repeat size={15} className="popover-row-icon" />
            <span>{formatRecurrenceSummary(block.recurrence, block.startDate)}</span>
          </div>
        )}

        {/* Meeting Link */}
        {block.meetingUrl && (
          <div className="popover-row">
            <Video size={15} className="popover-row-icon" />
            <a
              href={
                /^https?:\/\//i.test(block.meetingUrl)
                  ? block.meetingUrl
                  : `https://${block.meetingUrl}`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="popover-meet-btn"
            >
              <span>加入視訊會議</span>
              <ExternalLink size={12} />
            </a>
          </div>
        )}

        {/* Location */}
        {block.location && (
          <div className="popover-row">
            <MapPin size={15} className="popover-row-icon" />
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="popover-link"
              title="在 Google Maps 開啟"
            >
              {block.location}
            </a>
          </div>
        )}

        {/* Attendees */}
        {block.attendees && block.attendees.length > 0 && (
          <div className="popover-row popover-row-top">
            <Users size={15} className="popover-row-icon" />
            <div className="popover-attendees">
              <div className="popover-attendee-count">
                {block.attendees.length} 位參與者
              </div>
              {block.attendees.map((att, i) => {
                const rsvp = RSVP_LABELS[att.responseStatus] ?? RSVP_LABELS.needsAction;
                return (
                  <div key={`${att.email}-${i}`} className="popover-attendee-line">
                    <span className="popover-attendee-name">
                      {att.displayName || att.email}
                    </span>
                    <span className={`rsvp-pill ${rsvp.cls}`}>{rsvp.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Reminders */}
        {block.reminders && block.reminders.length > 0 && (
          <div className="popover-row">
            <Bell size={15} className="popover-row-icon" />
            <span>
              {block.reminders
                .map(
                  (r) =>
                    `${formatReminderLabel(r.minutes)}${r.method === 'email' ? ' (Email)' : ''}`
                )
                .join('、')}
            </span>
          </div>
        )}

        {/* Notes */}
        {block.notes && (
          <div className="popover-row popover-row-top">
            <AlignLeft size={15} className="popover-row-icon" />
            <div className="popover-notes">{block.notes}</div>
          </div>
        )}

        {/* Footer metadata */}
        <div className="popover-meta-footer">
          <span className="popover-meta-chip">
            <Tag size={12} />
            {block.isHoliday ? '台灣國定假日' : type.name}
          </span>
          <span className="popover-meta-chip">
            <Briefcase size={12} />
            {block.busyStatus === 'free' ? '有空' : '忙碌'}
          </span>
          {block.visibility && block.visibility !== 'default' && (
            <span className="popover-meta-chip">
              <Eye size={12} />
              {block.visibility === 'private' ? '私人' : '公開'}
            </span>
          )}
          {block.timeZone && (
            <span className="popover-meta-chip">
              <Clock size={12} />
              {block.timeZone}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
