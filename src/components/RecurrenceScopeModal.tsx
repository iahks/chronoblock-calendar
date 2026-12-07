import React, { useState } from 'react';
import { Repeat, X } from 'lucide-react';
import { RecurrenceEditScope } from '../types';

interface RecurrenceScopeModalProps {
  action: 'edit' | 'delete';
  blockTitle: string;
  onConfirm: (scope: RecurrenceEditScope) => void;
  onClose: () => void;
}

export const RecurrenceScopeModal: React.FC<RecurrenceScopeModalProps> = ({
  action,
  blockTitle,
  onConfirm,
  onClose,
}) => {
  const [scope, setScope] = useState<RecurrenceEditScope>('this');

  const isDelete = action === 'delete';

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-card modal-card-sm"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <div className="modal-header-title">
            <Repeat size={17} />
            <h3>{isDelete ? '刪除重複活動' : '編輯重複活動'}</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <p className="scope-subtitle">
            「<strong>{blockTitle}</strong>」為重複活動，請選擇套用範圍：
          </p>

          <div className="scope-radio-list">
            <label className={`scope-radio-item ${scope === 'this' ? 'selected' : ''}`}>
              <input
                type="radio"
                name="recurrence-scope"
                checked={scope === 'this'}
                onChange={() => setScope('this')}
              />
              <div>
                <div className="scope-radio-title">僅此活動</div>
                <div className="scope-radio-desc">
                  {isDelete ? '只移除這一次的排程，不影響其他日期' : '只變更這一次的內容，其他重複場次維持原樣'}
                </div>
              </div>
            </label>

            <label className={`scope-radio-item ${scope === 'following' ? 'selected' : ''}`}>
              <input
                type="radio"
                name="recurrence-scope"
                checked={scope === 'following'}
                onChange={() => setScope('following')}
              />
              <div>
                <div className="scope-radio-title">此活動及之後的活動</div>
                <div className="scope-radio-desc">
                  保留過去的場次，從這次起套用變更或刪除
                </div>
              </div>
            </label>

            <label className={`scope-radio-item ${scope === 'all' ? 'selected' : ''}`}>
              <input
                type="radio"
                name="recurrence-scope"
                checked={scope === 'all'}
                onChange={() => setScope('all')}
              />
              <div>
                <div className="scope-radio-title">所有活動</div>
                <div className="scope-radio-desc">
                  套用到整個重複系列的所有日期
                </div>
              </div>
            </label>
          </div>

          <div className="modal-footer">
            <div className="modal-footer-left" />
            <div className="modal-footer-right">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                取消
              </button>
              <button
                type="button"
                className={`btn ${isDelete ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => onConfirm(scope)}
              >
                {isDelete ? '確認刪除' : '確認套用'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
