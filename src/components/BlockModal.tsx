import React, { useState } from 'react';
import {
  Bell,
  Briefcase,
  CheckSquare,
  Copy,
  Eye,
  Headphones,
  Home,
  MapPin,
  Palette,
  Plane,
  Plus,
  Repeat,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  Attendee,
  AttendeeResponseStatus,
  BusyStatus,
  EVENT_TYPE_META,
  EventType,
  EventVisibility,
  RecurrenceFreq,
  RecurrenceRule,
  ReminderItem,
  RGB,
  WorkBlock,
  WorkingLocationKind,
  WorkType,
} from '../types';
import { DISTINCT_PALETTE, getContrastTextColor, rgbaToCss, rgbToCss } from '../utils/colors';
import {
  diffDays,
  formatReminderLabel,
  formatTime,
  parseDateKey,
  parseTimeToMinutes,
  WEEKDAYS_ZH,
} from '../utils/dates';
import { formatRecurrenceSummary, getWeekdayOccurrenceInMonth } from '../utils/recurrence';

interface BlockModalProps {
  mode: 'create' | 'edit';
  initialBlock: Omit<WorkBlock, 'id'> & { id?: string };
  types: WorkType[];
  defaultReminderMinutes?: number | null;
  onSave: (block: Omit<WorkBlock, 'id'>) => void;
  onDelete?: () => void;
  onDuplicate?: () => void;
  onClose: () => void;
}

type RecurrencePreset =
  | 'none'
  | 'daily'
  | 'weekly'
  | 'weekdays'
  | 'monthly_day'
  | 'monthly_nth'
  | 'yearly'
  | 'custom';

function detectRecurrencePreset(rule?: RecurrenceRule, startDate?: string): RecurrencePreset {
  if (!rule) return 'none';
  if (rule.until || rule.count || (rule.interval && rule.interval > 1)) return 'custom';
  if (rule.freq === 'DAILY') return 'daily';
  if (rule.freq === 'YEARLY') return 'yearly';
  if (rule.freq === 'MONTHLY') {
    return rule.monthlyMode === 'nthWeekday' ? 'monthly_nth' : 'monthly_day';
  }
  if (rule.freq === 'WEEKLY') {
    const days = [...(rule.byDay ?? [])].sort((a, b) => a - b);
    if (
      days.length === 5 &&
      days[0] === 1 &&
      days[1] === 2 &&
      days[2] === 3 &&
      days[3] === 4 &&
      days[4] === 5
    ) {
      return 'weekdays';
    }
    const startDow = startDate ? parseDateKey(startDate).getDay() : 1;
    if (days.length === 0 || (days.length === 1 && days[0] === startDow)) {
      return 'weekly';
    }
    return 'custom';
  }
  return 'custom';
}

const REMINDER_MINUTE_OPTIONS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880];
const RSVP_CYCLE: AttendeeResponseStatus[] = ['needsAction', 'accepted', 'tentative', 'declined'];
const RSVP_LABEL_MAP: Record<AttendeeResponseStatus, string> = {
  needsAction: '未回覆',
  accepted: '已接受',
  tentative: '待定',
  declined: '已婉拒',
};

export const BlockModal: React.FC<BlockModalProps> = ({
  mode,
  initialBlock,
  types,
  defaultReminderMinutes = 10,
  onSave,
  onDelete,
  onDuplicate,
  onClose,
}) => {
  const [eventType, setEventType] = useState<EventType>(initialBlock.eventType ?? 'default');
  const [title, setTitle] = useState(initialBlock.title);
  const [typeId, setTypeId] = useState(initialBlock.typeId || types[0]?.id || '');
  const [startDate, setStartDate] = useState(initialBlock.startDate);
  const [endDate, setEndDate] = useState(initialBlock.endDate);
  const [allDay, setAllDay] = useState(initialBlock.allDay);
  const [startTime, setStartTime] = useState(
    formatTime(initialBlock.allDay ? 540 : initialBlock.startMin)
  );
  const [endTime, setEndTime] = useState(
    formatTime(initialBlock.allDay ? 720 : Math.min(1439, initialBlock.endMin))
  );
  const [endAtMidnight, setEndAtMidnight] = useState(
    initialBlock.endMin === 1440 && !initialBlock.allDay
  );
  const [completed, setCompleted] = useState(Boolean(initialBlock.completed));
  const [workingLocation, setWorkingLocation] = useState<WorkingLocationKind>(
    initialBlock.workingLocation ?? 'office'
  );
  const [location, setLocation] = useState(initialBlock.location ?? '');
  const [meetingUrl, setMeetingUrl] = useState(initialBlock.meetingUrl ?? '');
  const [notes, setNotes] = useState(initialBlock.notes ?? '');

  // Recurrence state
  const [recurPreset, setRecurPreset] = useState<RecurrencePreset>(() =>
    detectRecurrencePreset(initialBlock.recurrence, initialBlock.startDate)
  );
  const [customFreq, setCustomFreq] = useState<RecurrenceFreq>(
    initialBlock.recurrence?.freq ?? 'WEEKLY'
  );
  const [customInterval, setCustomInterval] = useState<number>(
    initialBlock.recurrence?.interval ?? 1
  );
  const [customByDay, setCustomByDay] = useState<number[]>(() => {
    if (initialBlock.recurrence?.byDay && initialBlock.recurrence.byDay.length > 0) {
      return initialBlock.recurrence.byDay;
    }
    return [parseDateKey(initialBlock.startDate).getDay()];
  });
  const [customMonthlyMode, setCustomMonthlyMode] = useState<'dayOfMonth' | 'nthWeekday'>(
    initialBlock.recurrence?.monthlyMode ?? 'dayOfMonth'
  );
  const [customEndType, setCustomEndType] = useState<'never' | 'until' | 'count'>(() => {
    if (initialBlock.recurrence?.until) return 'until';
    if (initialBlock.recurrence?.count) return 'count';
    return 'never';
  });
  const [customUntil, setCustomUntil] = useState<string>(initialBlock.recurrence?.until ?? '');
  const [customCount, setCustomCount] = useState<number>(initialBlock.recurrence?.count ?? 10);

  // Reminders state
  const [reminders, setReminders] = useState<ReminderItem[]>(() => {
    if (initialBlock.reminders) return initialBlock.reminders;
    if (mode === 'create' && defaultReminderMinutes !== null) {
      return [{ method: 'popup', minutes: defaultReminderMinutes }];
    }
    return [];
  });

  // Attendees state
  const [attendees, setAttendees] = useState<Attendee[]>(initialBlock.attendees ?? []);
  const [newAttendeeEmail, setNewAttendeeEmail] = useState('');
  const [newAttendeeName, setNewAttendeeName] = useState('');

  // Status, visibility, per-event color override
  const [busyStatus, setBusyStatus] = useState<BusyStatus>(initialBlock.busyStatus ?? 'busy');
  const [visibility, setVisibility] = useState<EventVisibility>(
    initialBlock.visibility ?? 'default'
  );
  const [colorOverride, setColorOverride] = useState<RGB | undefined>(initialBlock.colorOverride);

  const handleStartDateChange = (val: string) => {
    setStartDate(val);
    if (val > endDate) {
      setEndDate(val);
    }
  };

  const handleEndDateChange = (val: string) => {
    setEndDate(val < startDate ? startDate : val);
  };

  const applyQuickTime = (sMin: number, eMin: number) => {
    setAllDay(false);
    setStartTime(formatTime(sMin));
    if (eMin >= 1440) {
      setEndTime('23:59');
      setEndAtMidnight(true);
    } else {
      setEndTime(formatTime(eMin));
      setEndAtMidnight(false);
    }
  };

  const handleEventTypeSwitch = (next: EventType) => {
    setEventType(next);
    if (next === 'workingLocation') {
      setAllDay(true);
      setBusyStatus('free');
      if (!title.trim()) {
        setTitle(workingLocation === 'home' ? '居家遠端辦公' : '辦公室上班');
      }
    } else if (next === 'outOfOffice') {
      setBusyStatus('busy');
    }
  };

  const buildRecurrenceRule = (): RecurrenceRule | undefined => {
    const startDow = parseDateKey(startDate).getDay();
    if (recurPreset === 'none') return undefined;
    if (recurPreset === 'daily') return { freq: 'DAILY', interval: 1 };
    if (recurPreset === 'weekly') return { freq: 'WEEKLY', interval: 1, byDay: [startDow] };
    if (recurPreset === 'weekdays') {
      return { freq: 'WEEKLY', interval: 1, byDay: [1, 2, 3, 4, 5] };
    }
    if (recurPreset === 'monthly_day') {
      return { freq: 'MONTHLY', interval: 1, monthlyMode: 'dayOfMonth' };
    }
    if (recurPreset === 'monthly_nth') {
      return { freq: 'MONTHLY', interval: 1, monthlyMode: 'nthWeekday' };
    }
    if (recurPreset === 'yearly') return { freq: 'YEARLY', interval: 1 };

    // Custom
    const rule: RecurrenceRule = {
      freq: customFreq,
      interval: Math.max(1, Math.floor(customInterval || 1)),
    };
    if (customFreq === 'WEEKLY') {
      rule.byDay = customByDay.length > 0 ? [...customByDay].sort((a, b) => a - b) : [startDow];
    }
    if (customFreq === 'MONTHLY') {
      rule.monthlyMode = customMonthlyMode;
    }
    if (customEndType === 'until' && customUntil) {
      rule.until = customUntil;
    } else if (customEndType === 'count' && customCount > 0) {
      rule.count = Math.floor(customCount);
    }
    return rule;
  };

  const toggleCustomByDay = (dow: number) => {
    setCustomByDay((prev) =>
      prev.includes(dow)
        ? prev.length > 1
          ? prev.filter((d) => d !== dow)
          : prev
        : [...prev, dow].sort((a, b) => a - b)
    );
  };

  const addAttendee = () => {
    const email = newAttendeeEmail.trim();
    if (!email) return;
    if (attendees.some((a) => a.email.toLowerCase() === email.toLowerCase())) return;
    setAttendees((prev) => [
      ...prev,
      {
        email,
        displayName: newAttendeeName.trim() || undefined,
        responseStatus: 'needsAction',
      },
    ]);
    setNewAttendeeEmail('');
    setNewAttendeeName('');
  };

  const cycleAttendeeStatus = (idx: number) => {
    setAttendees((prev) =>
      prev.map((att, i) => {
        if (i !== idx) return att;
        const nextIdx = (RSVP_CYCLE.indexOf(att.responseStatus) + 1) % RSVP_CYCLE.length;
        return { ...att, responseStatus: RSVP_CYCLE[nextIdx] };
      })
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sMin = allDay ? 0 : parseTimeToMinutes(startTime);
    const rawEMin = allDay ? 1440 : endAtMidnight ? 1440 : parseTimeToMinutes(endTime);
    const eMin = allDay ? 1440 : Math.max(sMin + 5, Math.min(1440, rawEMin));

    const fallbackTitle =
      eventType === 'workingLocation'
        ? workingLocation === 'home'
          ? '居家遠端辦公'
          : workingLocation === 'office'
          ? '辦公室上班'
          : location.trim() || '工作地點'
        : eventType === 'outOfOffice'
        ? '外出 / 休假'
        : eventType === 'focusTime'
        ? '專注時間'
        : eventType === 'task'
        ? '未命名待辦事項'
        : '未命名工作區塊';

    onSave({
      title: title.trim() || fallbackTitle,
      typeId: typeId || types[0]?.id || '',
      startDate,
      endDate: endDate < startDate ? startDate : endDate,
      startMin: sMin,
      endMin: eMin,
      allDay,
      notes: notes.trim() || undefined,
      eventType,
      completed: eventType === 'task' ? completed : undefined,
      workingLocation: eventType === 'workingLocation' ? workingLocation : undefined,
      location: location.trim() || undefined,
      meetingUrl: meetingUrl.trim() || undefined,
      attendees: attendees.length > 0 ? attendees : undefined,
      reminders: reminders.length > 0 ? reminders : undefined,
      recurrence: buildRecurrenceRule(),
      exDates: initialBlock.exDates,
      busyStatus,
      visibility,
      colorOverride,
      timeZone: initialBlock.timeZone,
    });
  };

  const daySpan = Math.max(1, diffDays(startDate, endDate) + 1);
  const startDateObj = parseDateKey(startDate);
  const weekdayLabel = WEEKDAYS_ZH[startDateObj.getDay()];
  const nthInfo = getWeekdayOccurrenceInMonth(startDate);
  const nthLabel = nthInfo.nth >= 5 ? '最後一個' : `第 ${nthInfo.nth} 個`;
  const previewRule = buildRecurrenceRule();

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-card modal-card-lg"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <h3>{mode === 'create' ? '建立活動 / Work Block' : '編輯活動 / Work Block'}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body modal-scroll-body">
          {/* Google Calendar Event Type Tabs */}
          <div className="event-type-tabs" role="tablist">
            {EVENT_TYPE_META.map((meta) => (
              <button
                key={meta.id}
                type="button"
                className={`event-type-tab ${eventType === meta.id ? 'active' : ''}`}
                onClick={() => handleEventTypeSwitch(meta.id)}
                title={meta.description}
              >
                {meta.id === 'task' && <CheckSquare size={13} />}
                {meta.id === 'focusTime' && <Headphones size={13} />}
                {meta.id === 'outOfOffice' && <Plane size={13} />}
                {meta.id === 'workingLocation' && <Home size={13} />}
                <span>{meta.label}</span>
              </button>
            ))}
          </div>

          {/* Title */}
          <div className="form-group">
            <label htmlFor="block-title-input">標題</label>
            <input
              id="block-title-input"
              type="text"
              className="text-input title-input-lg"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                eventType === 'task'
                  ? '輸入待辦事項標題...'
                  : eventType === 'workingLocation'
                  ? '例如：辦公室 / 居家遠端'
                  : '新增標題...'
              }
              autoFocus
            />
          </div>

          {/* Task Completed Toggle or Working Location Kind */}
          {eventType === 'task' && (
            <div className="form-group">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={completed}
                  onChange={(e) => setCompleted(e.target.checked)}
                />
                <span>標記此待辦事項為已完成</span>
              </label>
            </div>
          )}

          {eventType === 'workingLocation' && (
            <div className="form-group">
              <label>工作地點類型</label>
              <div className="pill-group">
                {(
                  [
                    { id: 'office', label: '辦公室' },
                    { id: 'home', label: '居家遠端' },
                    { id: 'custom', label: '自訂地點' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`pill-btn ${workingLocation === opt.id ? 'active' : ''}`}
                    onClick={() => setWorkingLocation(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Date & Time */}
          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="blk-start-date">開始日期</label>
              <input
                id="blk-start-date"
                type="date"
                className="text-input"
                value={startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="blk-end-date">
                結束日期 <span className="label-badge">共 {daySpan} 天</span>
              </label>
              <input
                id="blk-end-date"
                type="date"
                className="text-input"
                value={endDate}
                min={startDate}
                onChange={(e) => handleEndDateChange(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <div className="allday-toggle-row">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => setAllDay(e.target.checked)}
                />
                <span>全天 / 粗粒度跨日區塊</span>
              </label>

              {!allDay && (
                <div className="quick-time-chips">
                  <button type="button" onClick={() => applyQuickTime(540, 720)}>
                    上午 9–12
                  </button>
                  <button type="button" onClick={() => applyQuickTime(840, 1080)}>
                    下午 14–18
                  </button>
                  <button type="button" onClick={() => applyQuickTime(1140, 1320)}>
                    晚上 19–22
                  </button>
                </div>
              )}
            </div>
          </div>

          {!allDay && (
            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="blk-start-time">開始時間</label>
                <input
                  id="blk-start-time"
                  type="time"
                  className="text-input"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="blk-end-time">結束時間</label>
                <input
                  id="blk-end-time"
                  type="time"
                  className="text-input"
                  value={endTime}
                  onChange={(e) => {
                    setEndTime(e.target.value);
                    setEndAtMidnight(false);
                  }}
                  required
                />
              </div>
            </div>
          )}

          {/* Recurrence (RFC 5545 RRULE) */}
          <div className="form-group">
            <label htmlFor="blk-recurrence" className="label-with-icon">
              <Repeat size={13} />
              <span>重複規則</span>
              {previewRule && (
                <span className="label-badge">{formatRecurrenceSummary(previewRule, startDate)}</span>
              )}
            </label>
            <select
              id="blk-recurrence"
              className="text-input"
              value={recurPreset}
              onChange={(e) => setRecurPreset(e.target.value as RecurrencePreset)}
            >
              <option value="none">不重複</option>
              <option value="daily">每天</option>
              <option value="weekly">每週（{weekdayLabel}）</option>
              <option value="weekdays">每個工作日（週一至週五）</option>
              <option value="monthly_day">每月（{startDateObj.getDate()} 日）</option>
              <option value="monthly_nth">每月（{nthLabel}{weekdayLabel}）</option>
              <option value="yearly">每年（{startDateObj.getMonth() + 1}月{startDateObj.getDate()}日）</option>
              <option value="custom">自訂重複規則...</option>
            </select>

            {recurPreset === 'custom' && (
              <div className="custom-recurrence-box">
                <div className="custom-rec-row">
                  <span>每</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    className="text-input input-xs-num"
                    value={customInterval}
                    onChange={(e) => setCustomInterval(Math.max(1, Number(e.target.value) || 1))}
                  />
                  <select
                    className="text-input input-auto"
                    value={customFreq}
                    onChange={(e) => setCustomFreq(e.target.value as RecurrenceFreq)}
                  >
                    <option value="DAILY">天</option>
                    <option value="WEEKLY">週</option>
                    <option value="MONTHLY">個月</option>
                    <option value="YEARLY">年</option>
                  </select>
                </div>

                {customFreq === 'WEEKLY' && (
                  <div className="weekday-toggle-row">
                    {[1, 2, 3, 4, 5, 6, 0].map((dow) => (
                      <button
                        key={dow}
                        type="button"
                        className={`weekday-chip ${customByDay.includes(dow) ? 'active' : ''}`}
                        onClick={() => toggleCustomByDay(dow)}
                      >
                        {WEEKDAYS_ZH[dow].replace('週', '')}
                      </button>
                    ))}
                  </div>
                )}

                {customFreq === 'MONTHLY' && (
                  <div className="pill-group">
                    <button
                      type="button"
                      className={`pill-btn ${customMonthlyMode === 'dayOfMonth' ? 'active' : ''}`}
                      onClick={() => setCustomMonthlyMode('dayOfMonth')}
                    >
                      每月 {startDateObj.getDate()} 日
                    </button>
                    <button
                      type="button"
                      className={`pill-btn ${customMonthlyMode === 'nthWeekday' ? 'active' : ''}`}
                      onClick={() => setCustomMonthlyMode('nthWeekday')}
                    >
                      每月{nthLabel}{weekdayLabel}
                    </button>
                  </div>
                )}

                <div className="custom-rec-end-row">
                  <span>結束條件：</span>
                  <select
                    className="text-input input-auto"
                    value={customEndType}
                    onChange={(e) =>
                      setCustomEndType(e.target.value as 'never' | 'until' | 'count')
                    }
                  >
                    <option value="never">永不結束</option>
                    <option value="until">指定日期</option>
                    <option value="count">重複次數</option>
                  </select>
                  {customEndType === 'until' && (
                    <input
                      type="date"
                      className="text-input input-auto"
                      value={customUntil}
                      min={startDate}
                      onChange={(e) => setCustomUntil(e.target.value)}
                    />
                  )}
                  {customEndType === 'count' && (
                    <div className="inline-count-wrap">
                      <input
                        type="number"
                        min={1}
                        max={999}
                        className="text-input input-xs-num"
                        value={customCount}
                        onChange={(e) => setCustomCount(Math.max(1, Number(e.target.value) || 1))}
                      />
                      <span>次</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Location & Meeting URL */}
          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="blk-location" className="label-with-icon">
                <MapPin size={13} />
                <span>地點</span>
              </label>
              <input
                id="blk-location"
                type="text"
                className="text-input"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="輸入地址或會議室..."
              />
            </div>

            <div className="form-group">
              <label htmlFor="blk-meet-url" className="label-with-icon">
                <Video size={13} />
                <span>視訊會議連結</span>
              </label>
              <input
                id="blk-meet-url"
                type="url"
                className="text-input"
                value={meetingUrl}
                onChange={(e) => setMeetingUrl(e.target.value)}
                placeholder="https://meet.google.com/..."
              />
            </div>
          </div>

          {/* Calendar / Type Classification */}
          <div className="form-group">
            <label>所屬日曆 / 分類 Type</label>
            <div className="type-pill-picker">
              {types.map((t) => {
                const selected = t.id === typeId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`type-choice-pill ${selected ? 'selected' : ''}`}
                    style={
                      selected
                        ? {
                            backgroundColor: rgbToCss(t.color),
                            borderColor: rgbToCss(t.color),
                            color: getContrastTextColor(t.color),
                          }
                        : {
                            backgroundColor: rgbaToCss(t.color, 0.12),
                            borderColor: rgbaToCss(t.color, 0.45),
                          }
                    }
                    onClick={() => setTypeId(t.id)}
                  >
                    <span
                      className="choice-dot"
                      style={{
                        backgroundColor: selected
                          ? getContrastTextColor(t.color)
                          : rgbToCss(t.color),
                      }}
                    />
                    <span>{t.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Per-Event Color Override */}
          <div className="form-group">
            <label className="label-with-icon">
              <Palette size={13} />
              <span>單獨指定活動顏色（選填，預設跟隨分類）</span>
            </label>
            <div className="event-color-swatches">
              <button
                type="button"
                className={`event-color-reset ${!colorOverride ? 'active' : ''}`}
                onClick={() => setColorOverride(undefined)}
                title="使用分類預設顏色"
              >
                預設
              </button>
              {DISTINCT_PALETTE.slice(0, 11).map((swatch) => {
                const active =
                  colorOverride &&
                  colorOverride.r === swatch.rgb.r &&
                  colorOverride.g === swatch.rgb.g &&
                  colorOverride.b === swatch.rgb.b;
                return (
                  <button
                    key={swatch.name}
                    type="button"
                    className={`event-color-dot ${active ? 'active' : ''}`}
                    style={{ backgroundColor: rgbToCss(swatch.rgb) }}
                    title={swatch.name}
                    onClick={() => setColorOverride({ ...swatch.rgb })}
                  />
                );
              })}
            </div>
          </div>

          {/* Reminders */}
          <div className="form-group">
            <div className="section-inline-head">
              <label className="label-with-icon">
                <Bell size={13} />
                <span>提醒通知</span>
              </label>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() =>
                  setReminders((prev) => [...prev, { method: 'popup', minutes: 10 }])
                }
              >
                <Plus size={12} />
                <span>新增提醒</span>
              </button>
            </div>

            {reminders.length === 0 ? (
              <div className="muted-inline-hint">尚未設定提醒</div>
            ) : (
              <div className="reminders-edit-list">
                {reminders.map((rem, idx) => (
                  <div key={idx} className="reminder-edit-row">
                    <select
                      className="text-input input-auto"
                      value={rem.method}
                      onChange={(e) =>
                        setReminders((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? { ...r, method: e.target.value as 'popup' | 'email' }
                              : r
                          )
                        )
                      }
                    >
                      <option value="popup">通知彈窗</option>
                      <option value="email">電子郵件 (ICS 標記)</option>
                    </select>
                    <select
                      className="text-input input-auto"
                      value={
                        REMINDER_MINUTE_OPTIONS.includes(rem.minutes) ? rem.minutes : 10
                      }
                      onChange={(e) =>
                        setReminders((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, minutes: Number(e.target.value) } : r
                          )
                        )
                      }
                    >
                      {REMINDER_MINUTE_OPTIONS.map((m) => (
                        <option key={m} value={m}>
                          {formatReminderLabel(m)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="icon-btn icon-btn-xs"
                      onClick={() =>
                        setReminders((prev) => prev.filter((_, i) => i !== idx))
                      }
                      title="移除提醒"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Attendees */}
          <div className="form-group">
            <label className="label-with-icon">
              <Users size={13} />
              <span>參與者（點擊狀態可切換回覆）</span>
            </label>
            <div className="attendee-add-row">
              <input
                type="text"
                className="text-input"
                value={newAttendeeName}
                onChange={(e) => setNewAttendeeName(e.target.value)}
                placeholder="姓名（選填）"
              />
              <input
                type="email"
                className="text-input"
                value={newAttendeeEmail}
                onChange={(e) => setNewAttendeeEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addAttendee();
                  }
                }}
                placeholder="輸入 Email 按新增..."
              />
              <button type="button" className="btn btn-ghost btn-sm" onClick={addAttendee}>
                新增
              </button>
            </div>
            {attendees.length > 0 && (
              <div className="attendee-edit-list">
                {attendees.map((att, idx) => (
                  <div key={`${att.email}-${idx}`} className="attendee-edit-chip">
                    <span className="attendee-chip-text">
                      {att.displayName ? `${att.displayName} (${att.email})` : att.email}
                    </span>
                    <button
                      type="button"
                      className={`rsvp-pill rsvp-${att.responseStatus === 'needsAction' ? 'pending' : att.responseStatus}`}
                      onClick={() => cycleAttendeeStatus(idx)}
                      title="點擊切換回覆狀態"
                    >
                      {RSVP_LABEL_MAP[att.responseStatus]}
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-xs"
                      onClick={() =>
                        setAttendees((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Busy/Free & Visibility */}
          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="blk-busy" className="label-with-icon">
                <Briefcase size={13} />
                <span>顯示狀態</span>
              </label>
              <select
                id="blk-busy"
                className="text-input"
                value={busyStatus}
                onChange={(e) => setBusyStatus(e.target.value as BusyStatus)}
              >
                <option value="busy">忙碌 (Busy)</option>
                <option value="free">有空 (Free)</option>
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="blk-visibility" className="label-with-icon">
                <Eye size={13} />
                <span>可見度</span>
              </label>
              <select
                id="blk-visibility"
                className="text-input"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as EventVisibility)}
              >
                <option value="default">預設可見度</option>
                <option value="public">公開 (Public)</option>
                <option value="private">私人 (Private)</option>
              </select>
            </div>
          </div>

          {/* Notes */}
          <div className="form-group">
            <label htmlFor="blk-notes">說明 / 備註</label>
            <textarea
              id="blk-notes"
              className="textarea-input"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="新增會議議程、目標或備忘細節..."
            />
          </div>

          <div className="modal-footer">
            <div className="modal-footer-left">
              {mode === 'edit' && onDelete && (
                <button type="button" className="btn btn-danger-ghost" onClick={onDelete}>
                  <Trash2 size={15} />
                  <span>刪除</span>
                </button>
              )}
              {mode === 'edit' && onDuplicate && (
                <button type="button" className="btn btn-ghost" onClick={onDuplicate}>
                  <Copy size={15} />
                  <span>複製</span>
                </button>
              )}
            </div>

            <div className="modal-footer-right">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                取消
              </button>
              <button type="submit" className="btn btn-primary">
                {mode === 'create' ? '建立活動' : '儲存變更'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
