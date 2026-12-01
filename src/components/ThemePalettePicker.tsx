import React from 'react';
import { Check, Moon } from 'lucide-react';
import { getCopy } from '../shared/i18n';
import { THEME_PRESETS, getThemeDefinition } from '../shared/themes';
import type { Language, ThemePresetId } from '../shared/types';

interface ThemePalettePickerProps {
  lang: Language;
  activeTheme: ThemePresetId;
  onSelectTheme: (theme: ThemePresetId) => void;
  compact?: boolean;
}

export function ThemePalettePicker({
  lang,
  activeTheme,
  onSelectTheme,
  compact = false,
}: ThemePalettePickerProps) {
  const t = getCopy(lang);
  const current = getThemeDefinition(activeTheme);
  const currentLabel = lang === 'fa' ? current.nameFa : current.nameEn;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[var(--theme-ink-muted)]">{t.themes.title}</span>
        <span className="font-semibold text-[var(--theme-primary)] inline-flex items-center gap-1">
          {current.isDark && <Moon className="w-3 h-3" aria-hidden="true" />}
          <span>{currentLabel}</span>
        </span>
      </div>

      <div
        role="radiogroup"
        aria-label={t.themes.title}
        className="grid grid-cols-6 gap-1.5"
      >
        {THEME_PRESETS.map((preset) => {
          const selected = preset.id === activeTheme;
          const label = lang === 'fa' ? preset.nameFa : preset.nameEn;
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={label}
              title={label}
              onClick={() => onSelectTheme(preset.id)}
              className={`relative flex items-center justify-center rounded-xl border transition-all focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--theme-primary)] ${
                compact ? 'min-h-[42px]' : 'min-h-[38px]'
              } ${
                selected
                  ? 'border-[var(--theme-primary)] bg-[var(--theme-surface-alt)] ring-1 ring-[var(--theme-primary)]'
                  : 'border-[var(--theme-border)] bg-[var(--theme-surface-soft)] hover:border-[var(--theme-border-strong)]'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5 shrink-0"
                aria-hidden="true"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="10"
                  fill={preset.isDark ? preset.bgHex : preset.primaryHex}
                />
                <path
                  d="M 12 2 A 10 10 0 0 1 22 12 L 12 12 Z"
                  fill={preset.isDark ? preset.primaryHex : preset.accentHex}
                />
                {preset.isDark && (
                  <path
                    d="M 12 12 L 22 12 A 10 10 0 0 1 12 22 Z"
                    fill={preset.accentHex}
                  />
                )}
                <circle
                  cx="12"
                  cy="12"
                  r="10"
                  fill="none"
                  stroke={preset.isDark ? 'rgba(241,245,249,0.28)' : 'rgba(15,31,26,0.14)'}
                  strokeWidth="1"
                />
              </svg>
              {selected && (
                <span className="sr-only">
                  <Check className="w-3 h-3" aria-hidden="true" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
