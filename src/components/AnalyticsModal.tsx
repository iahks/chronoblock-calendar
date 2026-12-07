import React, { useMemo, useState } from 'react';
import { BarChart3, Clock, Layers, X } from 'lucide-react';
import { WorkBlock, WorkType } from '../types';
import { rgbToCss } from '../utils/colors';
import { blockOverlapsDateRange, diffDays, maxDateKey, minDateKey } from '../utils/dates';

interface AnalyticsModalProps {
  rangeLabel: string;
  rangeStart: string;
  rangeEnd: string;
  blocks: WorkBlock[];
  types: WorkType[];
  onClose: () => void;
}

export const AnalyticsModal: React.FC<AnalyticsModalProps> = ({
  rangeLabel,
  rangeStart,
  rangeEnd,
  blocks,
  types,
  onClose,
}) => {
  const [scope, setScope] = useState<'view' | 'all'>('view');

  const stats = useMemo(() => {
    const typeStats = new Map<
      string,
      { type: WorkType; hours: number; blocks: number; daysCovered: number }
    >();
    for (const t of types) {
      typeStats.set(t.id, { type: t, hours: 0, blocks: 0, daysCovered: 0 });
    }

    let totalHours = 0;
    let totalBlocks = 0;

    for (const b of blocks) {
      if (scope === 'view' && !blockOverlapsDateRange(b, rangeStart, rangeEnd)) continue;

      const effStart = scope === 'view' ? maxDateKey(b.startDate, rangeStart) : b.startDate;
      const effEnd = scope === 'view' ? minDateKey(b.endDate, rangeEnd) : b.endDate;
      const daysCount = Math.max(1, diffDays(effStart, effEnd) + 1);
      // Treat allDay block as 8 work-hours per day for meaningful workload analytics
      const perDayHours = b.allDay ? 8 : (b.endMin - b.startMin) / 60;
      const hours = daysCount * perDayHours;

      totalHours += hours;
      totalBlocks += 1;

      const entry = typeStats.get(b.typeId);
      if (entry) {
        entry.hours += hours;
        entry.blocks += 1;
        entry.daysCovered += daysCount;
      }
    }

    const rows = Array.from(typeStats.values()).sort((a, b) => b.hours - a.hours);
    return { rows, totalHours, totalBlocks };
  }, [blocks, types, scope, rangeStart, rangeEnd]);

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
            <BarChart3 size={18} />
            <h3>工時與分類統計分析</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="analytics-scope-row">
            <div className="pill-group">
              <button
                type="button"
                className={`pill-btn ${scope === 'view' ? 'active' : ''}`}
                onClick={() => setScope('view')}
              >
                目前視圖 ({rangeLabel})
              </button>
              <button
                type="button"
                className={`pill-btn ${scope === 'all' ? 'active' : ''}`}
                onClick={() => setScope('all')}
              >
                全部排程
              </button>
            </div>
          </div>

          {/* Summary KPI cards */}
          <div className="analytics-kpis">
            <div className="kpi-card">
              <div className="kpi-icon">
                <Clock size={16} />
              </div>
              <div>
                <div className="kpi-value">{stats.totalHours.toFixed(1)} 小時</div>
                <div className="kpi-label">總計時數（全天以 8h 計）</div>
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-icon">
                <Layers size={16} />
              </div>
              <div>
                <div className="kpi-value">{stats.totalBlocks} 個</div>
                <div className="kpi-label">Work Blocks 數量</div>
              </div>
            </div>
          </div>

          {/* Stacked Proportion Bar */}
          {stats.totalHours > 0 ? (
            <div className="analytics-stacked-bar">
              {stats.rows
                .filter((r) => r.hours > 0)
                .map((r) => {
                  const pct = (r.hours / stats.totalHours) * 100;
                  return (
                    <div
                      key={r.type.id}
                      className="stacked-segment"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: rgbToCss(r.type.color),
                      }}
                      title={`${r.type.name}: ${r.hours.toFixed(1)} 小時 (${pct.toFixed(1)}%)`}
                    />
                  );
                })}
            </div>
          ) : (
            <div className="empty-hint">此區間尚無任何 Work Block。</div>
          )}

          {/* Per-Type Breakdown */}
          <div className="analytics-list">
            {stats.rows.map((r) => {
              const pct = stats.totalHours > 0 ? (r.hours / stats.totalHours) * 100 : 0;
              return (
                <div key={r.type.id} className="analytics-row">
                  <div className="analytics-row-top">
                    <div className="analytics-type-info">
                      <span
                        className="type-color-dot"
                        style={{ backgroundColor: rgbToCss(r.type.color) }}
                      />
                      <span className="analytics-type-name">{r.type.name}</span>
                      <span className="analytics-block-count">{r.blocks} 個區塊</span>
                    </div>
                    <div className="analytics-nums">
                      <strong>{r.hours.toFixed(1)} h</strong>
                      <span>({pct.toFixed(0)}%)</span>
                    </div>
                  </div>
                  <div className="analytics-bar-track">
                    <div
                      className="analytics-bar-fill"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: rgbToCss(r.type.color),
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
