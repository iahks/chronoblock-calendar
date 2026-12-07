import React, { useState } from 'react';
import { Bell, Globe, Keyboard, Settings, X } from 'lucide-react';
import { CalendarSettings } from '../types';
import { COMMON_TIMEZONES, formatUtcOffset } from '../utils/timezones';

interface SettingsModalProps {
  settings: CalendarSettings;
  onUpdateSettings: (patch: Partial<CalendarSettings>) => void;
  onClose: () => void;
}

const REMINDER_PRESETS: { label: string; value: number | null }[] = [
  { label: '無預設提醒', value: null },
  { label: '活動開始時 (0 分)', value: 0 },
  { label: '5 分鐘前', value: 5 },
  { label: '10 分鐘前', value: 10 },
  { label: '15 分鐘前', value: 15 },
  { label: '30 分鐘前', value: 30 },
  { label: '1 小時前', value: 60 },
  { label: '1 天前', value: 1440 },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdateSettings,
  onClose,
}) => {
  const [notifPerm, setNotifPerm] = useState<string>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission;
    }
    return 'unsupported';
  });

  const handleToggleNotifications = async (checked: boolean) => {
    if (!checked) {
      onUpdateSettings({ notificationsEnabled: false });
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onUpdateSettings({ notificationsEnabled: true });
      return;
    }
    if (Notification.permission === 'granted') {
      onUpdateSettings({ notificationsEnabled: true });
      return;
    }
    try {
      const res = await Notification.requestPermission();
      setNotifPerm(res);
      onUpdateSettings({ notificationsEnabled: res === 'granted' });
    } catch {
      onUpdateSettings({ notificationsEnabled: false });
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-card settings-modal-card"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <div className="modal-header-title">
            <Settings size={18} />
            <h3>行事曆設定（Google Calendar 相容）</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body settings-body">
          {/* View & Display Preferences */}
          <section className="settings-section">
            <h4 className="settings-section-title">檢視選項</h4>

            <div className="settings-row">
              <div>
                <div className="settings-label">每週起始日</div>
                <div className="settings-desc">套用至月視圖、週視圖與側邊迷你月曆</div>
              </div>
              <div className="pill-group">
                <button
                  type="button"
                  className={`pill-btn ${settings.weekStartsOn === 1 ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ weekStartsOn: 1 })}
                >
                  週一
                </button>
                <button
                  type="button"
                  className={`pill-btn ${settings.weekStartsOn === 0 ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ weekStartsOn: 0 })}
                >
                  週日
                </button>
              </div>
            </div>

            <div className="settings-row">
              <div>
                <div className="settings-label">時間格式</div>
                <div className="settings-desc">選擇 24 小時制或 AM/PM 12 小時制</div>
              </div>
              <div className="pill-group">
                <button
                  type="button"
                  className={`pill-btn ${settings.timeFormat === '24h' ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ timeFormat: '24h' })}
                >
                  24 小時
                </button>
                <button
                  type="button"
                  className={`pill-btn ${settings.timeFormat === '12h' ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ timeFormat: '12h' })}
                >
                  12 小時
                </button>
              </div>
            </div>

            <div className="settings-row">
              <div>
                <div className="settings-label">顯示週末</div>
                <div className="settings-desc">關閉時月視圖與 7 天時間軸僅顯示週一至週五工作日</div>
              </div>
              <label className="switch-toggle">
                <input
                  type="checkbox"
                  checked={settings.showWeekends}
                  onChange={(e) => onUpdateSettings({ showWeekends: e.target.checked })}
                />
                <span className="switch-slider" />
              </label>
            </div>

            <div className="settings-row">
              <div>
                <div className="settings-label">顯示台灣國定假日</div>
                <div className="settings-desc">包含元旦、春節、清明、端午、中秋、國慶等內建假日</div>
              </div>
              <label className="switch-toggle">
                <input
                  type="checkbox"
                  checked={settings.showHolidays}
                  onChange={(e) => onUpdateSettings({ showHolidays: e.target.checked })}
                />
                <span className="switch-slider" />
              </label>
            </div>
          </section>

          {/* Time Zone Settings */}
          <section className="settings-section">
            <h4 className="settings-section-title">
              <Globe size={14} />
              <span>時區與雙時區時間軸</span>
            </h4>

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="pref-primary-tz">主要時區</label>
                <select
                  id="pref-primary-tz"
                  className="text-input"
                  value={settings.primaryTimeZone}
                  onChange={(e) => onUpdateSettings({ primaryTimeZone: e.target.value })}
                >
                  {!COMMON_TIMEZONES.some((t) => t.id === settings.primaryTimeZone) && (
                    <option value={settings.primaryTimeZone}>
                      {settings.primaryTimeZone} ({formatUtcOffset(settings.primaryTimeZone)})
                    </option>
                  )}
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz.id} value={tz.id}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="pref-secondary-tz">第二時區（左側對照欄）</label>
                <select
                  id="pref-secondary-tz"
                  className="text-input"
                  value={settings.secondaryTimeZone ?? ''}
                  onChange={(e) =>
                    onUpdateSettings({
                      secondaryTimeZone: e.target.value ? e.target.value : null,
                    })
                  }
                >
                  <option value="">不顯示第二時區</option>
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz.id} value={tz.id}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {settings.secondaryTimeZone && (
              <div className="form-group">
                <label htmlFor="pref-secondary-label">第二時區簡稱標籤（選填）</label>
                <input
                  id="pref-secondary-label"
                  type="text"
                  className="text-input"
                  value={settings.secondaryTimeZoneLabel ?? ''}
                  onChange={(e) =>
                    onUpdateSettings({ secondaryTimeZoneLabel: e.target.value })
                  }
                  placeholder="例如：美西 / 總部 / UTC"
                />
              </div>
            )}
          </section>

          {/* Reminders & Notifications */}
          <section className="settings-section">
            <h4 className="settings-section-title">
              <Bell size={14} />
              <span>提醒與通知</span>
            </h4>

            <div className="settings-row">
              <div>
                <div className="settings-label">瀏覽器桌面通知</div>
                <div className="settings-desc">
                  網頁開啟時於提醒時間推送系統通知（目前權限：
                  {notifPerm === 'granted'
                    ? '已允許'
                    : notifPerm === 'denied'
                    ? '已被封鎖'
                    : notifPerm === 'unsupported'
                    ? '此瀏覽器不支援'
                    : '尚未授權'}
                  ）
                </div>
              </div>
              <label className="switch-toggle">
                <input
                  type="checkbox"
                  checked={settings.notificationsEnabled}
                  onChange={(e) => handleToggleNotifications(e.target.checked)}
                />
                <span className="switch-slider" />
              </label>
            </div>

            <div className="form-group">
              <label htmlFor="pref-default-rem">新建立活動的預設提醒</label>
              <select
                id="pref-default-rem"
                className="text-input"
                value={
                  settings.defaultReminderMinutes === null
                    ? 'none'
                    : String(settings.defaultReminderMinutes)
                }
                onChange={(e) =>
                  onUpdateSettings({
                    defaultReminderMinutes:
                      e.target.value === 'none' ? null : Number(e.target.value),
                  })
                }
              >
                {REMINDER_PRESETS.map((p) => (
                  <option key={String(p.value)} value={p.value === null ? 'none' : String(p.value)}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* Keyboard Shortcuts Reference */}
          <section className="settings-section">
            <h4 className="settings-section-title">
              <Keyboard size={14} />
              <span>Google Calendar + ChronoBlock 快捷鍵</span>
            </h4>
            <div className="shortcuts-grid">
              <div><kbd>1</kbd>–<kbd>7</kbd> 切換年/月/日/時段/時/分/時間表</div>
              <div><kbd>D</kbd> / <kbd>W</kbd> / <kbd>X</kbd> 日 / 週 / 4 天視圖</div>
              <div><kbd>M</kbd> / <kbd>Y</kbd> / <kbd>A</kbd> 月 / 年 / 時間表視圖</div>
              <div><kbd>T</kbd> 回到今天</div>
              <div><kbd>J</kbd> / <kbd>K</kbd> 下一區間 / 上一區間</div>
              <div><kbd>C</kbd> 快速建立新活動</div>
              <div><kbd>/</kbd> 或 <kbd>Ctrl+K</kbd> 快速搜尋</div>
              <div><kbd>Ctrl+Z</kbd> / <kbd>Ctrl+Y</kbd> 復原 / 重做</div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
