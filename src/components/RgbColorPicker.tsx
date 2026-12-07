import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { RGB } from '../types';
import {
  clampByte,
  DISTINCT_PALETTE,
  getContrastTextColor,
  hexToRgb,
  rgbaToCss,
  rgbToCss,
  rgbToHex,
} from '../utils/colors';

interface RgbColorPickerProps {
  value: RGB;
  onChange: (color: RGB) => void;
  previewLabel?: string;
}

export const RgbColorPicker: React.FC<RgbColorPickerProps> = ({
  value,
  onChange,
  previewLabel = '範例 Work Block',
}) => {
  const [hexInput, setHexInput] = useState(rgbToHex(value));

  useEffect(() => {
    setHexInput(rgbToHex(value));
  }, [value.r, value.g, value.b]);

  const hex = rgbToHex(value);
  const textColor = getContrastTextColor(value);

  const handleChannel = (channel: keyof RGB, raw: string) => {
    const num = clampByte(Number(raw));
    onChange({ ...value, [channel]: num });
  };

  const handleHexChange = (str: string) => {
    setHexInput(str);
    const parsed = hexToRgb(str);
    if (parsed) {
      onChange(parsed);
    }
  };

  return (
    <div className="rgb-picker">
      {/* Live Block Preview */}
      <div
        className="rgb-preview-block"
        style={{
          backgroundColor: rgbaToCss(value, 0.9),
          borderColor: rgbToCss(value),
          color: textColor,
        }}
      >
        <div className="rgb-preview-title">{previewLabel || '範例 Work Block'}</div>
        <div className="rgb-preview-meta">
          RGB({value.r}, {value.g}, {value.b}) · {hex}
        </div>
      </div>

      {/* Distinct Ordered Presets */}
      <div className="rgb-section-label">預設高辨識度色盤（按順序自動分配）</div>
      <div className="rgb-swatches">
        {DISTINCT_PALETTE.map((preset) => {
          const isSelected =
            preset.rgb.r === value.r &&
            preset.rgb.g === value.g &&
            preset.rgb.b === value.b;
          return (
            <button
              key={preset.name}
              type="button"
              className={`rgb-swatch ${isSelected ? 'selected' : ''}`}
              style={{ backgroundColor: rgbToCss(preset.rgb) }}
              title={`${preset.name} (${rgbToHex(preset.rgb)})`}
              onClick={() => onChange({ ...preset.rgb })}
            >
              {isSelected && (
                <Check size={13} color={getContrastTextColor(preset.rgb)} strokeWidth={3} />
              )}
            </button>
          );
        })}
      </div>

      {/* Custom RGB Sliders */}
      <div className="rgb-section-label">自訂 RGB 色彩</div>
      <div className="rgb-sliders">
        {(
          [
            { key: 'r', label: 'R', minBg: `rgb(0,${value.g},${value.b})`, maxBg: `rgb(255,${value.g},${value.b})` },
            { key: 'g', label: 'G', minBg: `rgb(${value.r},0,${value.b})`, maxBg: `rgb(${value.r},255,${value.b})` },
            { key: 'b', label: 'B', minBg: `rgb(${value.r},${value.g},0)`, maxBg: `rgb(${value.r},${value.g},255)` },
          ] as const
        ).map((ch) => (
          <div className="rgb-slider-row" key={ch.key}>
            <span className={`rgb-channel-badge channel-${ch.key}`}>{ch.label}</span>
            <input
              type="range"
              min={0}
              max={255}
              value={value[ch.key]}
              onChange={(e) => handleChannel(ch.key, e.target.value)}
              className="rgb-range"
              style={{
                background: `linear-gradient(to right, ${ch.minBg}, ${ch.maxBg})`,
              }}
            />
            <input
              type="number"
              min={0}
              max={255}
              value={value[ch.key]}
              onChange={(e) => handleChannel(ch.key, e.target.value)}
              className="rgb-num-input"
            />
          </div>
        ))}
      </div>

      {/* Hex + Native Color Wheel */}
      <div className="rgb-hex-row">
        <label className="rgb-hex-label">
          <span>HEX</span>
          <input
            type="text"
            value={hexInput}
            onChange={(e) => handleHexChange(e.target.value)}
            maxLength={7}
            className="rgb-hex-input"
            placeholder="#2563EB"
          />
        </label>
        <label className="rgb-native-picker-btn" title="開啟系統色盤">
          <span>系統色盤</span>
          <input
            type="color"
            value={hex}
            onChange={(e) => {
              const parsed = hexToRgb(e.target.value);
              if (parsed) onChange(parsed);
            }}
          />
        </label>
      </div>
    </div>
  );
};
