import React from 'react';
import { Check } from 'lucide-react';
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
        <span className="font-medium text-[#555E59]">{t.themes.title}</span>
        <span className="font-semibold text-[var(--theme-primary)]">{currentLabel}</span>
      </div>

      <div
        role="radiogroup"
        aria-label={t.themes.title}
        className="grid grid-cols-5 gap-1.5"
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
                compact ? 'min-h-[44px]' : 'min-h-[40px]'
              } ${
                selected
                  ? 'border-[var(--theme-primary)] bg-[var(--theme-surface-alt)] ring-1 ring-[var(--theme-primary)]'
                  : 'border-[var(--theme-border)] bg-[var(--theme-surface-soft)] hover:border-[var(--theme-border-strong)]'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className="w-6 h-6 shrink-0"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" fill={preset.primaryHex} />
                <path
                  d="M 12 2 A 10 10 0 0 1 22 12 L 12 12 Z"
                  fill={preset.accentHex}
                />
                <circle
                  cx="12"
                  cy="12"
                  r="10"
                  fill="none"
                  stroke="rgba(23,27,25,0.12)"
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
