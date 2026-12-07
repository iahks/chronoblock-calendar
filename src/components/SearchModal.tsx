import React, { useMemo, useState } from 'react';
import { Calendar, Search, X } from 'lucide-react';
import { WorkBlock, WorkType } from '../types';
import { rgbToCss } from '../utils/colors';
import { formatBlockRange } from '../utils/dates';

interface SearchModalProps {
  blocks: WorkBlock[];
  typesMap: Map<string, WorkType>;
  onSelectResult: (block: WorkBlock) => void;
  onClose: () => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  blocks,
  typesMap,
  onSelectResult,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = blocks.filter((b) => {
      if (!q) return true;
      const typeName = typesMap.get(b.typeId)?.name.toLowerCase() ?? '';
      return (
        b.title.toLowerCase().includes(q) ||
        (b.notes?.toLowerCase().includes(q) ?? false) ||
        typeName.includes(q) ||
        b.startDate.includes(q)
      );
    });
    return list.sort((a, b) =>
      a.startDate !== b.startDate
        ? a.startDate.localeCompare(b.startDate)
        : a.startMin - b.startMin
    );
  }, [blocks, typesMap, query]);

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-card search-modal-card"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="search-input-bar">
          <Search size={17} className="search-icon" />
          <input
            type="text"
            className="search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋 Work Block 標題、分類名稱、日期或備註..."
            autoFocus
          />
          <button type="button" className="icon-btn icon-btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="search-results">
          {results.length === 0 ? (
            <div className="empty-hint">找不到符合「{query}」的工作區塊</div>
          ) : (
            results.slice(0, 40).map((b) => {
              const type = typesMap.get(b.typeId);
              return (
                <button
                  key={b.id}
                  type="button"
                  className="search-result-item"
                  onClick={() => onSelectResult(b)}
                >
                  <span
                    className="type-color-dot"
                    style={{
                      backgroundColor: type ? rgbToCss(type.color) : '#64748B',
                    }}
                  />
                  <div className="search-result-main">
                    <div className="search-result-title">{b.title}</div>
                    <div className="search-result-meta">
                      <Calendar size={12} />
                      <span>{formatBlockRange(b)}</span>
                      {type && <span className="search-result-type">· {type.name}</span>}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
