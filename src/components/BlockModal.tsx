import React, { useState } from 'react';
import { Copy, Trash2, X } from 'lucide-react';
import { WorkBlock, WorkType } from '../types';
import { getContrastTextColor, rgbaToCss, rgbToCss } from '../utils/colors';
import { diffDays, formatTime, parseTimeToMinutes } from '../utils/dates';

interface BlockModalProps {
  mode: 'create' | 'edit';
  initialBlock: Omit<WorkBlock, 'id'> & { id?: string };
  types: WorkType[];
  onSave: (block: Omit<WorkBlock, 'id'>) => void;
  onDelete?: () => void;
  onDuplicate?: () => void;
  onClose: () => void;
}

export const BlockModal: React.FC<BlockModalProps> = ({
  mode,
  initialBlock,
  types,
  onSave,
  onDelete,
  onDuplicate,
  onClose,
}) => {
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
  const [endAtMidnight, setEndAtMidnight] = useState(initialBlock.endMin === 1440 && !initialBlock.allDay);
  const [notes, setNotes] = useState(initialBlock.notes ?? '');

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sMin = allDay ? 0 : parseTimeToMinutes(startTime);
    const rawEMin = allDay ? 1440 : endAtMidnight ? 1440 : parseTimeToMinutes(endTime);
    const eMin = allDay ? 1440 : Math.max(sMin + 5, Math.min(1440, rawEMin));

    onSave({
      title: title.trim() || '未命名工作區塊',
      typeId: typeId || types[0]?.id || '',
      startDate,
      endDate: endDate < startDate ? startDate : endDate,
      startMin: sMin,
      endMin: eMin,
      allDay,
      notes: notes.trim() || undefined,
    });
  };

  const daySpan = Math.max(1, diffDays(startDate, endDate) + 1);

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-card"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <h3>{mode === 'create' ? '建立 Work Block' : '編輯 Work Block'}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <div className="form-group">
            <label htmlFor="block-title-input">標題</label>
            <input
              id="block-title-input"
              type="text"
              className="text-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="輸入工作區塊名稱..."
              autoFocus
            />
          </div>

          <div className="form-group">
            <label>分類 Type</label>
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

          <div className="form-group">
            <label htmlFor="blk-notes">備註 / 細節（選填）</label>
            <textarea
              id="blk-notes"
              className="textarea-input"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="記錄目標、待辦事項或會議重點..."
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
                {mode === 'create' ? '建立區塊' : '儲存變更'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
