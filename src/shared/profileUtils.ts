export interface AvatarPreset {
  id: string;
  nameFa: string;
  nameEn: string;
  bgHex: string;
  fgHex: string;
  accentHex: string;
}

export const AVATAR_PRESETS: readonly AvatarPreset[] = [
  {
    id: 'preset:arc',
    nameFa: 'طاق فیروزه‌ای',
    nameEn: 'Emerald Arch',
    bgHex: '#E6F4EF',
    fgHex: '#0B6E4F',
    accentHex: '#B47B2B',
  },
  {
    id: 'preset:star',
    nameFa: 'ستاره زرین',
    nameEn: 'Golden Star',
    bgHex: '#FBF3E2',
    fgHex: '#8A5A10',
    accentHex: '#0B6E4F',
  },
  {
    id: 'preset:sun',
    nameFa: 'خورشید غروب',
    nameEn: 'Sunset Horizon',
    bgHex: '#FCECE8',
    fgHex: '#B83B28',
    accentHex: '#D97706',
  },
  {
    id: 'preset:dome',
    nameFa: 'گنبد لاجوردی',
    nameEn: 'Cobalt Dome',
    bgHex: '#E9EFFC',
    fgHex: '#1E40AF',
    accentHex: '#0D9488',
  },
  {
    id: 'preset:petal',
    nameFa: 'گلبرگ سپیده',
    nameEn: 'Sunrise Petal',
    bgHex: '#FAEAF1',
    fgHex: '#A23B6C',
    accentHex: '#D97706',
  },
  {
    id: 'preset:leaf',
    nameFa: 'برگ زیتون',
    nameEn: 'Olive Leaf',
    bgHex: '#EDF5ED',
    fgHex: '#2E6B3E',
    accentHex: '#B47B2B',
  },
] as const;

export const MAX_PROFILE_NAME_LENGTH = 80;
export const MAX_PROFILE_PHONE_LENGTH = 30;
export const MAX_PROFILE_BIO_LENGTH = 240;
export const MAX_AVATAR_DATA_URI_LENGTH = 180_000;

const RASTER_DATA_URI_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const PRESET_IDS = new Set(AVATAR_PRESETS.map((p) => p.id));

export function getAvatarPreset(value: string): AvatarPreset | null {
  return AVATAR_PRESETS.find((p) => p.id === value) ?? null;
}

export function isValidAvatarValue(value: string): boolean {
  if (value === '') return true;
  if (PRESET_IDS.has(value)) return true;
  if (value.length > MAX_AVATAR_DATA_URI_LENGTH) return false;
  return RASTER_DATA_URI_RE.test(value);
}

export type ProfileValidationError =
  | 'NAME_REQUIRED'
  | 'NAME_TOO_LONG'
  | 'PHONE_TOO_LONG'
  | 'BIO_TOO_LONG'
  | 'INVALID_AVATAR';

export function validateAndNormalizeProfileInput(input: {
  name: unknown;
  phone?: unknown;
  bio?: unknown;
  avatarUrl?: unknown;
}):
  | {
      ok: true;
      data: { name: string; phone: string; bio: string; avatarUrl: string };
    }
  | { ok: false; errorCode: ProfileValidationError } {
  const stripControls = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

  const rawName = typeof input.name === 'string' ? stripControls(input.name).trim().replace(/\s+/g, ' ') : '';
  if (rawName.length < 2) {
    return { ok: false, errorCode: 'NAME_REQUIRED' };
  }
  if (rawName.length > MAX_PROFILE_NAME_LENGTH) {
    return { ok: false, errorCode: 'NAME_TOO_LONG' };
  }

  const rawPhone = typeof input.phone === 'string' ? stripControls(input.phone).trim() : '';
  if (rawPhone.length > MAX_PROFILE_PHONE_LENGTH) {
    return { ok: false, errorCode: 'PHONE_TOO_LONG' };
  }

  const rawBio = typeof input.bio === 'string' ? stripControls(input.bio).trim() : '';
  if (rawBio.length > MAX_PROFILE_BIO_LENGTH) {
    return { ok: false, errorCode: 'BIO_TOO_LONG' };
  }

  const rawAvatar = typeof input.avatarUrl === 'string' ? input.avatarUrl.trim() : '';
  if (!isValidAvatarValue(rawAvatar)) {
    return { ok: false, errorCode: 'INVALID_AVATAR' };
  }

  return {
    ok: true,
    data: {
      name: rawName,
      phone: rawPhone,
      bio: rawBio,
      avatarUrl: rawAvatar,
    },
  };
}

export function getUserInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return '؟';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 1).toUpperCase();
  }
  const first = parts[0].slice(0, 1).toUpperCase();
  const last = parts[parts.length - 1].slice(0, 1).toUpperCase();
  return `${first}${last}`;
}
