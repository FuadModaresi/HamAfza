import type { ThemePresetId } from './types';

export interface ThemePresetDefinition {
  id: ThemePresetId;
  nameFa: string;
  nameEn: string;
  primaryHex: string;
  accentHex: string;
  bgHex: string;
  surfaceAltHex: string;
}

export const DEFAULT_THEME_ID: ThemePresetId = 'forest';

export const THEME_PRESETS: readonly ThemePresetDefinition[] = [
  {
    id: 'forest',
    nameFa: 'جنگل',
    nameEn: 'Forest',
    primaryHex: '#0B6E4F',
    accentHex: '#B47B2B',
    bgHex: '#F8F7F4',
    surfaceAltHex: '#F1EFE9',
  },
  {
    id: 'sunset',
    nameFa: 'غروب',
    nameEn: 'Sunset',
    primaryHex: '#B83B28',
    accentHex: '#D97706',
    bgHex: '#FDF8F5',
    surfaceAltHex: '#F7ECE6',
  },
  {
    id: 'loyalty',
    nameFa: 'وفاداری',
    nameEn: 'Loyalty',
    primaryHex: '#1E40AF',
    accentHex: '#0D9488',
    bgHex: '#F5F7FC',
    surfaceAltHex: '#EBF0FA',
  },
  {
    id: 'golden_age',
    nameFa: 'عصر طلایی',
    nameEn: 'Golden Age',
    primaryHex: '#8A5A10',
    accentHex: '#0F766E',
    bgHex: '#FBF9F2',
    surfaceAltHex: '#F3EEDF',
  },
  {
    id: 'sunrise',
    nameFa: 'طلوع',
    nameEn: 'Sunrise',
    primaryHex: '#A23B6C',
    accentHex: '#D97706',
    bgHex: '#FDF7F9',
    surfaceAltHex: '#F6EAEF',
  },
] as const;

const VALID_THEME_IDS = new Set<string>(THEME_PRESETS.map((t) => t.id));

export function isValidThemePreset(value: unknown): value is ThemePresetId {
  return typeof value === 'string' && VALID_THEME_IDS.has(value);
}

export function resolveThemePreset(value: unknown): ThemePresetId {
  return isValidThemePreset(value) ? value : DEFAULT_THEME_ID;
}

export function getThemeDefinition(id: ThemePresetId): ThemePresetDefinition {
  return THEME_PRESETS.find((t) => t.id === id) ?? THEME_PRESETS[0];
}
