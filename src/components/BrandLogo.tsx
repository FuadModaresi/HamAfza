import React, { useId } from 'react';
import { getCopy } from '../shared/i18n';
import type { Language } from '../shared/types';

interface BrandLogoProps {
  lang: Language;
  size?: 'sm' | 'md';
  animated3d?: boolean;
  className?: string;
}

function Logo3dSvgEmblem() {
  const uid = useId().replace(/:/g, '');
  const ringGradId = `logo3d-ring-${uid}`;
  const accentGradId = `logo3d-accent-${uid}`;

  return (
    <span
      aria-hidden="true"
      className="logo-3d-stage relative inline-flex items-center justify-center w-8 h-8 shrink-0"
    >
      <span className="logo-3d-shadow absolute -bottom-0.5 inset-x-1.5 h-1 rounded-full pointer-events-none" />
      <span className="logo-3d-assembly relative inline-flex items-center justify-center w-8 h-8">
        {/* Outer 3D Orbiting Gimbal Ring */}
        <svg
          viewBox="0 0 40 40"
          className="logo-3d-ring-outer absolute inset-0 w-full h-full overflow-visible"
        >
          <defs>
            <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--theme-primary)" />
              <stop offset="50%" stopColor="color-mix(in srgb, var(--theme-primary) 55%, #FFFFFF)" />
              <stop offset="100%" stopColor="var(--theme-primary-hover)" />
            </linearGradient>
          </defs>
          <circle
            cx="20"
            cy="20"
            r="17"
            fill="none"
            stroke={`url(#${ringGradId})`}
            strokeWidth="2.8"
            strokeDasharray="44 12"
            strokeLinecap="round"
          />
          <circle
            cx="20"
            cy="3"
            r="1.7"
            fill="var(--theme-accent)"
          />
        </svg>

        {/* Inner Orthogonal 3D Gimbal Ring */}
        <svg
          viewBox="0 0 40 40"
          className="logo-3d-ring-inner absolute inset-0 w-full h-full overflow-visible"
        >
          <defs>
            <linearGradient id={accentGradId} x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--theme-accent)" />
              <stop offset="100%" stopColor="var(--theme-accent-strong)" />
            </linearGradient>
          </defs>
          <circle
            cx="20"
            cy="20"
            r="13.5"
            fill="none"
            stroke={`url(#${accentGradId})`}
            strokeWidth="2.4"
            strokeDasharray="32 10"
            strokeLinecap="round"
          />
        </svg>

        {/* Central 3D Faceted Octahedron Gem */}
        <svg
          viewBox="0 0 40 40"
          className="logo-3d-core relative w-6 h-6 overflow-visible drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]"
        >
          {/* Top-Left bright lit facet */}
          <polygon
            points="20,4 8,20 20,19"
            fill="color-mix(in srgb, var(--theme-primary) 52%, #FFFFFF)"
          />
          {/* Top-Right warm primary facet */}
          <polygon
            points="20,4 32,20 20,19"
            fill="var(--theme-primary)"
          />
          {/* Bottom-Left accent facet */}
          <polygon
            points="8,20 20,36 20,19"
            fill="var(--theme-accent)"
          />
          {/* Bottom-Right deep shaded facet */}
          <polygon
            points="32,20 20,36 20,19"
            fill="color-mix(in srgb, var(--theme-primary) 62%, #0B1017)"
          />
          {/* Specular facet edges */}
          <polyline
            points="20,4 20,36"
            fill="none"
            stroke="rgba(255,255,255,0.48)"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          <polyline
            points="8,20 20,19 32,20"
            fill="none"
            stroke="rgba(255,255,255,0.36)"
            strokeWidth="0.8"
            strokeLinecap="round"
          />
          <polygon
            points="20,4 32,20 20,36 8,20"
            fill="none"
            stroke="color-mix(in srgb, var(--theme-primary) 70%, #FFFFFF)"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </span>
  );
}

export function BrandLogo({ lang, size = 'md', animated3d = false, className = '' }: BrandLogoProps) {
  const t = getCopy(lang);
  const isSm = size === 'sm';

  const fontClass =
    lang === 'fa'
      ? isSm
        ? "font-['Lalezar','Vazirmatn',sans-serif] text-[22px] leading-none font-normal tracking-normal"
        : "font-['Lalezar','Vazirmatn',sans-serif] text-[27px] leading-none font-normal tracking-normal"
      : isSm
        ? "font-['Fraunces',Georgia,serif] text-lg leading-none font-bold tracking-[-0.02em]"
        : "font-['Fraunces',Georgia,serif] text-2xl leading-none font-bold tracking-[-0.02em]";

  const imgClass = isSm ? 'w-6 h-6 rounded-md shrink-0' : 'w-7 h-7 rounded-lg shrink-0';

  return (
    <span
      className={`inline-flex items-center ${isSm ? 'gap-2' : 'gap-2.5'} text-[var(--theme-primary)] whitespace-nowrap shrink-0 select-none ${fontClass} ${className}`}
    >
      {animated3d ? (
        <Logo3dSvgEmblem />
      ) : (
        <img
          src="/favicon.svg"
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className={imgClass}
        />
      )}
      <span>{t.brand}</span>
    </span>
  );
}
