import type { ThemePresetId } from './types';

export interface ThemePresetDefinition {
  id: ThemePresetId;
  nameFa: string;
  nameEn: string;
  isDark: boolean;
  primaryHex: string;
  primaryHoverHex: string;
  onPrimaryHex: string;
  accentHex: string;
  accentStrongHex: string;
  bgHex: string;
  surfaceCardHex: string;
  surfaceSoftHex: string;
  surfaceAltHex: string;
  surfaceMutedHex: string;
  borderHex: string;
  borderStrongHex: string;
  inkHex: string;
  inkSecondaryHex: string;
  inkMutedHex: string;
  inkSubtleHex: string;
}

export const DEFAULT_THEME_ID: ThemePresetId = 'obsidian';

export const THEME_PRESETS: readonly ThemePresetDefinition[] = [
  {
    id: 'obsidian',
    nameFa: 'شبِ ابریشم',
    nameEn: 'Midnight Obsidian',
    isDark: true,
    primaryHex: '#E5B84B',
    primaryHoverHex: '#D4A536',
    onPrimaryHex: '#0B1017',
    accentHex: '#2DD4BF',
    accentStrongHex: '#5EEAD4',
    bgHex: '#0B1017',
    surfaceCardHex: '#182232',
    surfaceSoftHex: '#131B26',
    surfaceAltHex: '#1A2433',
    surfaceMutedHex: '#232F42',
    borderHex: '#283548',
    borderStrongHex: '#3B4C66',
    inkHex: '#F1F5F9',
    inkSecondaryHex: '#CBD5E1',
    inkMutedHex: '#94A3B8',
    inkSubtleHex: '#7E90A8',
  },
  {
    id: 'forest',
    nameFa: 'کاخ زمرد',
    nameEn: 'Emerald Vault',
    isDark: false,
    primaryHex: '#046C4E',
    primaryHoverHex: '#03543D',
    onPrimaryHex: '#FFFFFF',
    accentHex: '#B8860B',
    accentStrongHex: '#8F6500',
    bgHex: '#F3F6F4',
    surfaceCardHex: '#FFFFFF',
    surfaceSoftHex: '#F9FBFA',
    surfaceAltHex: '#E9F0EC',
    surfaceMutedHex: '#DFE9E3',
    borderHex: '#D5E0D9',
    borderStrongHex: '#BCCCC2',
    inkHex: '#0F1F1A',
    inkSecondaryHex: '#2D4039',
    inkMutedHex: '#4F635B',
    inkSubtleHex: '#64776F',
  },
  {
    id: 'loyalty',
    nameFa: 'لاجورد اصفهان',
    nameEn: 'Royal Lapis',
    isDark: false,
    primaryHex: '#1D3A8A',
    primaryHoverHex: '#162C6B',
    onPrimaryHex: '#FFFFFF',
    accentHex: '#0891B2',
    accentStrongHex: '#0E7490',
    bgHex: '#F3F6FB',
    surfaceCardHex: '#FFFFFF',
    surfaceSoftHex: '#F8FAFD',
    surfaceAltHex: '#E7EEF8',
    surfaceMutedHex: '#DCE6F4',
    borderHex: '#D0DCF0',
    borderStrongHex: '#B5C7E4',
    inkHex: '#0F172A',
    inkSecondaryHex: '#28354E',
    inkMutedHex: '#475569',
    inkSubtleHex: '#64748B',
  },
  {
    id: 'sunset',
    nameFa: 'انار و زعفران',
    nameEn: 'Saffron & Pomegranate',
    isDark: false,
    primaryHex: '#B9382C',
    primaryHoverHex: '#952B21',
    onPrimaryHex: '#FFFFFF',
    accentHex: '#D97706',
    accentStrongHex: '#9A4D04',
    bgHex: '#FBF6F3',
    surfaceCardHex: '#FFFFFF',
    surfaceSoftHex: '#FEFAF7',
    surfaceAltHex: '#F5E9E2',
    surfaceMutedHex: '#EEDBD1',
    borderHex: '#E6CFC4',
    borderStrongHex: '#D6B6A7',
    inkHex: '#211512',
    inkSecondaryHex: '#432D27',
    inkMutedHex: '#664D45',
    inkSubtleHex: '#7D645B',
  },
  {
    id: 'golden_age',
    nameFa: 'عصر طلایی',
    nameEn: 'Warm Travertine',
    isDark: false,
    primaryHex: '#8A5A10',
    primaryHoverHex: '#6D450A',
    onPrimaryHex: '#FFFFFF',
    accentHex: '#0F766E',
    accentStrongHex: '#115E59',
    bgHex: '#FAF7F0',
    surfaceCardHex: '#FFFFFF',
    surfaceSoftHex: '#FDFBF7',
    surfaceAltHex: '#F1EBDD',
    surfaceMutedHex: '#E8DFCB',
    borderHex: '#DDD2B8',
    borderStrongHex: '#C9BA96',
    inkHex: '#1E1A12',
    inkSecondaryHex: '#3E3626',
    inkMutedHex: '#5F5540',
    inkSubtleHex: '#756B54',
  },
  {
    id: 'sunrise',
    nameFa: 'شفق رزگلد',
    nameEn: 'Rose Mulberry',
    isDark: false,
    primaryHex: '#8E2A5B',
    primaryHoverHex: '#711F47',
    onPrimaryHex: '#FFFFFF',
    accentHex: '#C87D32',
    accentStrongHex: '#945414',
    bgHex: '#FBF5F8',
    surfaceCardHex: '#FFFFFF',
    surfaceSoftHex: '#FEF9FB',
    surfaceAltHex: '#F4E7EE',
    surfaceMutedHex: '#ECD9E3',
    borderHex: '#E3C9D7',
    borderStrongHex: '#D1ADC0',
    inkHex: '#1F1319',
    inkSecondaryHex: '#422B37',
    inkMutedHex: '#644A58',
    inkSubtleHex: '#7A606E',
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
