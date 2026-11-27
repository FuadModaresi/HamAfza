import React, { useEffect, useState } from 'react';
import { getAvatarPreset, getUserInitials, isValidAvatarValue } from '../shared/profileUtils';

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface UserAvatarProps {
  name: string;
  avatarUrl?: string;
  size?: AvatarSize;
  className?: string;
}

const SIZE_CLASSES: Record<AvatarSize, { box: string; text: string }> = {
  xs: { box: 'w-7 h-7', text: 'text-[11px]' },
  sm: { box: 'w-9 h-9', text: 'text-xs' },
  md: { box: 'w-11 h-11', text: 'text-sm' },
  lg: { box: 'w-14 h-14', text: 'text-base' },
  xl: { box: 'w-20 h-20', text: 'text-xl' },
};

export function UserAvatar({ name, avatarUrl = '', size = 'md', className = '' }: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const dims = SIZE_CLASSES[size];
  const preset = getAvatarPreset(avatarUrl);
  const isDataImage =
    !preset &&
    avatarUrl.startsWith('data:image/') &&
    isValidAvatarValue(avatarUrl) &&
    !imgFailed;

  if (isDataImage) {
    return (
      <span
        className={`relative inline-flex items-center justify-center rounded-full overflow-hidden border border-[var(--theme-border)] bg-[var(--theme-surface-soft)] shrink-0 ${dims.box} ${className}`}
      >
        <img
          src={avatarUrl}
          alt={name}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </span>
    );
  }

  if (preset) {
    return (
      <span
        aria-hidden="true"
        className={`relative inline-flex items-center justify-center rounded-full overflow-hidden border border-[var(--theme-border)] shrink-0 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 48 48" className="w-full h-full">
          <rect width="48" height="48" fill={preset.bgHex} />
          {preset.id === 'preset:arc' && (
            <>
              <path d="M10 38 A14 14 0 0 1 38 38" fill="none" stroke={preset.fgHex} strokeWidth="4.5" strokeLinecap="round" />
              <circle cx="24" cy="18" r="5.5" fill={preset.accentHex} />
            </>
          )}
          {preset.id === 'preset:star' && (
            <>
              <path
                d="M24 9 L28.2 19.8 L39 24 L28.2 28.2 L24 39 L19.8 28.2 L9 24 L19.8 19.8 Z"
                fill={preset.fgHex}
              />
              <circle cx="24" cy="24" r="4" fill={preset.accentHex} />
            </>
          )}
          {preset.id === 'preset:sun' && (
            <>
              <circle cx="24" cy="22" r="9" fill={preset.fgHex} />
              <path d="M8 34 Q24 28 40 34 L40 48 L8 48 Z" fill={preset.accentHex} opacity="0.88" />
            </>
          )}
          {preset.id === 'preset:dome' && (
            <>
              <path d="M12 38 L12 24 C12 15 24 10 24 10 C24 10 36 15 36 24 L36 38 Z" fill={preset.fgHex} />
              <circle cx="24" cy="25" r="4.5" fill={preset.accentHex} />
            </>
          )}
          {preset.id === 'preset:petal' && (
            <>
              <circle cx="24" cy="17" r="7" fill={preset.fgHex} opacity="0.9" />
              <circle cx="17" cy="28" r="7" fill={preset.accentHex} opacity="0.85" />
              <circle cx="31" cy="28" r="7" fill={preset.fgHex} opacity="0.72" />
            </>
          )}
          {preset.id === 'preset:leaf' && (
            <>
              <path d="M14 34 C14 18 28 11 36 12 C37 22 30 34 14 34 Z" fill={preset.fgHex} />
              <path d="M13 35 L29 19" stroke={preset.accentHex} strokeWidth="2.8" strokeLinecap="round" />
            </>
          )}
        </svg>
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-full bg-[var(--theme-primary)]/12 border border-[var(--theme-primary)]/25 text-[var(--theme-primary)] font-bold shrink-0 select-none ${dims.box} ${dims.text} ${className}`}
    >
      {getUserInitials(name)}
    </span>
  );
}
