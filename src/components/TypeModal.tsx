import React, { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { RGB, WorkType } from '../types';
import { RgbColorPicker } from './RgbColorPicker';

interface TypeModalProps {
  mode: 'create' | 'edit';
  initialName: string;
  initialColor: RGB;
  canDelete?: boolean;
  blockCount?: number;
  otherTypes?: WorkType[];
  onSave: (name: string, color: RGB) => void;
  onDelete?: (reassignTypeId?: string) => void;
  onClose: () => void;
}

export const TypeModal: React.FC<TypeModalProps> = ({
  mode,
  initialName,
  initialColor,
  canDelete = false,
  blockCount = 0,
  otherTypes = [],
  onSave,
  onDelete,
  onClose,
}) => {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState<RGB>(initialColor);
  const [reassignId, setReassignId] = useState(otherTypes[0]?.id ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave(trimmed, color);
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-card modal-card-sm"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <h3>{mode === 'create' ? '新增分類 Type' : '編輯分類 Type'}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <div className="form-group">
            <label htmlFor="type-name-input">分類名稱</label>
            <input
              id="type-name-input"
              type="text"
              className="text-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：專案開發、客戶會議、自我進修..."
              autoFocus
              required
            />
          </div>

          <div className="form-group">
            <RgbColorPicker
              value={color}
              onChange={setColor}
              previewLabel={name.trim() || '新分類 Work Block'}
            />
          </div>

          {confirmDelete && canDelete && onDelete && (
            <div className="danger-box">
              <p>
                確定刪除此分類？
                {blockCount > 0
                  ? `底下有 ${blockCount} 個 Work Block 將移轉至：`
                  : '底下目前沒有 Work Block。'}
              </p>
              {blockCount > 0 && otherTypes.length > 0 && (
                <select
                  className="select-input"
                  value={reassignId}
                  onChange={(e) => setReassignId(e.target.value)}
                >
                  {otherTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}
              <div className="danger-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  取消刪除
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => onDelete(reassignId)}
                >
                  確認刪除
                </button>
              </div>
            </div>
          )}

          <div className="modal-footer">
            {mode === 'edit' && canDelete && !confirmDelete ? (
              <button
                type="button"
                className="btn btn-danger-ghost"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={15} />
                <span>刪除</span>
              </button>
            ) : (
              <span />
            )}
            <div className="modal-footer-right">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                取消
              </button>
              <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
                {mode === 'create' ? '建立 Type' : '儲存變更'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
