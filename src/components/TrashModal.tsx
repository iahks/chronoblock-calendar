import React from 'react';
import { RotateCcw, Trash2, X } from 'lucide-react';
import { WorkBlock, WorkType } from '../types';
import { rgbToCss } from '../utils/colors';
import { formatBlockRange } from '../utils/dates';

interface TrashModalProps {
  trashedBlocks: WorkBlock[];
  typesMap: Map<string, WorkType>;
  onRestore: (id: string) => void;
  onPermanentDelete: (id: string) => void;
  onEmptyTrash: () => void;
  onClose: () => void;
}

export const TrashModal: React.FC<TrashModalProps> = ({
  trashedBlocks,
  typesMap,
  onRestore,
  onPermanentDelete,
  onEmptyTrash,
  onClose,
}) => {
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-card"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <div className="modal-header-title">
            <Trash2 size={18} />
            <h3>垃圾桶（已刪除的活動）</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="trash-info-bar">
            <span>共 {trashedBlocks.length} 筆已刪除活動，可隨時還原至行事曆。</span>
            {trashedBlocks.length > 0 && (
              <button
                type="button"
                className="btn btn-danger-ghost btn-xs"
                onClick={() => {
                  if (window.confirm('確定要清空垃圾桶嗎？清空後將無法從垃圾桶還原。')) {
                    onEmptyTrash();
                  }
                }}
              >
                清空垃圾桶
              </button>
            )}
          </div>

          {trashedBlocks.length === 0 ? (
            <div className="empty-hint">垃圾桶目前是空的。</div>
          ) : (
            <div className="trash-list">
              {trashedBlocks.map((b) => {
                const type = typesMap.get(b.typeId);
                const color = b.colorOverride ?? type?.color ?? { r: 100, g: 116, b: 139 };
                const deletedStr = b.deletedAt
                  ? new Date(b.deletedAt).toLocaleString('zh-TW', {
                      month: 'numeric',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '';
                return (
                  <div key={b.id} className="trash-item">
                    <span
                      className="type-color-dot"
                      style={{ backgroundColor: rgbToCss(color) }}
                    />
                    <div className="trash-item-main">
                      <div className="trash-item-title">{b.title}</div>
                      <div className="trash-item-meta">
                        <span>{formatBlockRange(b)}</span>
                        {type && <span>· {type.name}</span>}
                        {deletedStr && <span>· 刪除於 {deletedStr}</span>}
                      </div>
                    </div>
                    <div className="trash-item-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => onRestore(b.id)}
                        title="還原至行事曆"
                      >
                        <RotateCcw size={13} />
                        <span>還原</span>
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-xs popover-delete-btn"
                        onClick={() => onPermanentDelete(b.id)}
                        title="永久刪除"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
