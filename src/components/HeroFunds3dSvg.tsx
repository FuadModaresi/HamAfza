import React, { useId } from 'react';
import type { Language } from '../shared/types';

interface HeroFunds3dSvgProps {
  lang: Language;
}

/**
 * Isometric 3D animated SVG depicting a rotating savings & credit fund (ROSCA):
 * orbiting member coin-tokens feeding a faceted central shared vault,
 * topped by a levitating payout prism and cryptographic fairness halo.
 */
export function HeroFunds3dSvg({ lang }: HeroFunds3dSvgProps) {
  const uid = useId().replace(/:/g, '');
  const bgGlowId = `funds-glow-${uid}`;
  const coinFaceId = `funds-coin-${uid}`;
  const accentGradId = `funds-accent-${uid}`;
  const vaultLeftId = `funds-vl-${uid}`;
  const vaultRightId = `funds-vr-${uid}`;
  const vaultTopId = `funds-vt-${uid}`;

  const label =
    lang === 'fa'
      ? 'تصویر سه‌بعدی تعاملی از صندوق مشترک، واریزهای دوره‌ای اعضا و قرعه‌کشی شفاف هم‌افزا'
      : '3D illustration of shared community fund contributions and transparent rotating draws';

  return (
    <div
      role="img"
      aria-label={label}
      className="hero-funds-3d-stage relative w-full h-full flex items-center justify-center overflow-hidden select-none bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--theme-primary)_14%,transparent)_0%,color-mix(in_srgb,var(--theme-surface-muted)_88%,transparent)_70%)]"
    >
      {/* Subtle architectural perspective grid */}
      <svg
        viewBox="0 0 480 300"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full opacity-35 pointer-events-none"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <radialGradient id={bgGlowId} cx="50%" cy="54%" r="48%">
            <stop offset="0%" stopColor="var(--theme-primary)" stopOpacity="0.34" />
            <stop offset="55%" stopColor="var(--theme-accent)" stopOpacity="0.12" />
            <stop offset="100%" stopColor="var(--theme-primary)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="480" height="300" fill={`url(#${bgGlowId})`} />
        {/* Isometric floor lines */}
        <g
          stroke="var(--theme-border-strong)"
          strokeWidth="0.75"
          strokeOpacity="0.5"
          fill="none"
        >
          <ellipse cx="240" cy="212" rx="176" ry="52" strokeDasharray="4 6" />
          <ellipse cx="240" cy="212" rx="126" ry="37" />
          <ellipse cx="240" cy="212" rx="74" ry="22" strokeOpacity="0.7" />
          <line x1="60" y1="212" x2="420" y2="212" strokeDasharray="3 7" />
          <line x1="240" y1="138" x2="240" y2="278" strokeDasharray="3 7" />
        </g>
      </svg>

      {/* Main 3D Isometric ROSCA Assembly */}
      <div className="hero-funds-3d-assembly relative w-[320px] sm:w-[370px] h-[235px] sm:h-[265px] flex items-center justify-center">
        {/* Orbiting 3D Fairness & Contribution Ring */}
        <svg
          viewBox="0 0 400 280"
          aria-hidden="true"
          className="hero-funds-3d-orbit-ring absolute inset-0 w-full h-full overflow-visible pointer-events-none"
        >
          <defs>
            <linearGradient id={accentGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--theme-primary)" />
              <stop offset="50%" stopColor="var(--theme-accent)" />
              <stop offset="100%" stopColor="var(--theme-primary-hover)" />
            </linearGradient>
          </defs>

          {/* Tilted elliptical contribution track */}
          <ellipse
            cx="200"
            cy="158"
            rx="144"
            ry="48"
            fill="none"
            stroke={`url(#${accentGradId})`}
            strokeWidth="2.2"
            strokeOpacity="0.68"
            strokeDasharray="18 8 4 8"
          />

          {/* Orbiting Member Token 1 (Front-Left) */}
          <g className="hero-funds-3d-token-a">
            <ellipse cx="82" cy="184" rx="15" ry="6.5" fill="var(--theme-primary)" fillOpacity="0.24" />
            <path
              d="M68,167 v9 a14,6 0 0,0 28,0 v-9 z"
              fill="color-mix(in srgb, var(--theme-primary) 72%, #0B1017)"
            />
            <ellipse
              cx="82"
              cy="167"
              rx="14"
              ry="6"
              fill="color-mix(in srgb, var(--theme-primary) 65%, #FFFFFF)"
              stroke="var(--theme-primary)"
              strokeWidth="1"
            />
            <circle cx="82" cy="167" r="2.2" fill="var(--theme-accent)" />
          </g>

          {/* Orbiting Member Token 2 (Front-Right) */}
          <g className="hero-funds-3d-token-b">
            <ellipse cx="318" cy="182" rx="15" ry="6.5" fill="var(--theme-accent)" fillOpacity="0.24" />
            <path
              d="M304,164 v9 a14,6 0 0,0 28,0 v-9 z"
              fill="color-mix(in srgb, var(--theme-accent) 68%, #0B1017)"
            />
            <ellipse
              cx="318"
              cy="164"
              rx="14"
              ry="6"
              fill="color-mix(in srgb, var(--theme-accent) 72%, #FFFFFF)"
              stroke="var(--theme-accent)"
              strokeWidth="1"
            />
            <circle cx="318" cy="164" r="2.2" fill="var(--theme-primary)" />
          </g>

          {/* Orbiting Member Token 3 (Back-Left) */}
          <g className="hero-funds-3d-token-c">
            <path
              d="M110,118 v7 a11,4.6 0 0,0 22,0 v-7 z"
              fill="color-mix(in srgb, var(--theme-primary) 64%, #0B1017)"
            />
            <ellipse
              cx="121"
              cy="118"
              rx="11"
              ry="4.6"
              fill="var(--theme-primary)"
              stroke="color-mix(in srgb, var(--theme-primary) 45%, #FFFFFF)"
              strokeWidth="0.9"
            />
          </g>

          {/* Orbiting Member Token 4 (Back-Right) */}
          <g className="hero-funds-3d-token-d">
            <path
              d="M270,120 v7 a11,4.6 0 0,0 22,0 v-7 z"
              fill="color-mix(in srgb, var(--theme-accent) 62%, #0B1017)"
            />
            <ellipse
              cx="281"
              cy="120"
              rx="11"
              ry="4.6"
              fill="var(--theme-accent)"
              stroke="color-mix(in srgb, var(--theme-accent) 48%, #FFFFFF)"
              strokeWidth="0.9"
            />
          </g>
        </svg>

        {/* Central 3D Isometric Fund Vault + Levitating Coin Stack & Fairness Core */}
        <svg
          viewBox="0 0 400 280"
          aria-hidden="true"
          className="hero-funds-3d-vault relative w-full h-full overflow-visible drop-shadow-[0_18px_28px_rgba(0,0,0,0.34)]"
        >
          <defs>
            <linearGradient id={vaultTopId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="color-mix(in srgb, var(--theme-primary) 42%, var(--theme-surface-card))" />
              <stop offset="100%" stopColor="color-mix(in srgb, var(--theme-accent) 26%, var(--theme-surface-card))" />
            </linearGradient>
            <linearGradient id={vaultLeftId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="color-mix(in srgb, var(--theme-primary) 26%, var(--theme-surface-card))" />
              <stop offset="100%" stopColor="color-mix(in srgb, var(--theme-primary) 12%, #090D14)" />
            </linearGradient>
            <linearGradient id={vaultRightId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="color-mix(in srgb, var(--theme-accent) 24%, var(--theme-surface-soft))" />
              <stop offset="100%" stopColor="color-mix(in srgb, var(--theme-accent) 8%, #070A10)" />
            </linearGradient>
            <linearGradient id={coinFaceId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="color-mix(in srgb, var(--theme-primary) 62%, #FFFFFF)" />
              <stop offset="60%" stopColor="var(--theme-primary)" />
              <stop offset="100%" stopColor="var(--theme-primary-hover)" />
            </linearGradient>
          </defs>

          {/* Soft Ground Contact Shadow */}
          <ellipse
            cx="200"
            cy="218"
            rx="72"
            ry="20"
            fill="var(--theme-primary)"
            fillOpacity="0.22"
            className="hero-funds-3d-shadow"
          />

          {/* Isometric 3D Fund Vault Base (Hex/Cube Chest) */}
          <g>
            {/* Left Face */}
            <polygon
              points="132,146 200,178 200,224 132,190"
              fill={`url(#${vaultLeftId})`}
              stroke="color-mix(in srgb, var(--theme-primary) 55%, var(--theme-border-strong))"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            {/* Right Face */}
            <polygon
              points="200,178 268,146 268,190 200,224"
              fill={`url(#${vaultRightId})`}
              stroke="color-mix(in srgb, var(--theme-accent) 48%, var(--theme-border-strong))"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            {/* Top Deck */}
            <polygon
              points="200,114 268,146 200,178 132,146"
              fill={`url(#${vaultTopId})`}
              stroke="color-mix(in srgb, var(--theme-primary) 68%, #FFFFFF)"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            {/* Recessed inner pot slot on top deck */}
            <polygon
              points="200,126 244,146 200,166 156,146"
              fill="color-mix(in srgb, var(--theme-primary) 18%, #090D14)"
              stroke="var(--theme-primary)"
              strokeOpacity="0.6"
              strokeWidth="1"
            />
            {/* Vault Lock Dial on Front Edge */}
            <circle
              cx="166"
              cy="185"
              r="9"
              fill="color-mix(in srgb, var(--theme-surface-card) 85%, var(--theme-primary))"
              stroke="var(--theme-primary)"
              strokeWidth="1.6"
            />
            <circle cx="166" cy="185" r="3" fill="var(--theme-accent)" />
            {/* Ledger / Cycle Progress Bars on Right Face */}
            <line
              x1="216"
              y1="186"
              x2="252"
              y2="169"
              stroke="var(--theme-accent)"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeOpacity="0.9"
            />
            <line
              x1="216"
              y1="196"
              x2="244"
              y2="183"
              stroke="var(--theme-primary)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeOpacity="0.75"
            />
            <line
              x1="216"
              y1="206"
              x2="236"
              y2="196.5"
              stroke="var(--theme-ink-muted)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeOpacity="0.45"
            />
          </g>

          {/* Levitating 3D Pooled Coin Stack & Winner Beacon */}
          <g className="hero-funds-3d-pot">
            {/* Coin 1 (Bottom) */}
            <path
              d="M174,126 v10 a26,10 0 0,0 52,0 v-10 z"
              fill="color-mix(in srgb, var(--theme-primary) 72%, #0B1017)"
            />
            <ellipse
              cx="200"
              cy="126"
              rx="26"
              ry="10"
              fill={`url(#${coinFaceId})`}
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="0.9"
            />

            {/* Coin 2 (Middle) */}
            <path
              d="M174,112 v10 a26,10 0 0,0 52,0 v-10 z"
              fill="color-mix(in srgb, var(--theme-accent) 72%, #0B1017)"
            />
            <ellipse
              cx="200"
              cy="112"
              rx="26"
              ry="10"
              fill="color-mix(in srgb, var(--theme-accent) 76%, #FFFFFF)"
              stroke="rgba(255,255,255,0.48)"
              strokeWidth="0.9"
            />

            {/* Coin 3 (Top) */}
            <path
              d="M174,98 v10 a26,10 0 0,0 52,0 v-10 z"
              fill="color-mix(in srgb, var(--theme-primary) 78%, #0B1017)"
            />
            <ellipse
              cx="200"
              cy="98"
              rx="26"
              ry="10"
              fill={`url(#${coinFaceId})`}
              stroke="rgba(255,255,255,0.58)"
              strokeWidth="1"
            />

            {/* Crowned 3D Draw Crystal Floating Above Pot */}
            <g className="hero-funds-3d-crystal">
              <polygon
                points="200,36 180,62 200,59"
                fill="color-mix(in srgb, var(--theme-primary) 55%, #FFFFFF)"
              />
              <polygon points="200,36 220,62 200,59" fill="var(--theme-primary)" />
              <polygon points="180,62 200,86 200,59" fill="var(--theme-accent)" />
              <polygon
                points="220,62 200,86 200,59"
                fill="color-mix(in srgb, var(--theme-primary) 62%, #0B1017)"
              />
              <polygon
                points="200,36 220,62 200,86 180,62"
                fill="none"
                stroke="rgba(255,255,255,0.55)"
                strokeWidth="0.9"
                strokeLinejoin="round"
              />
            </g>
          </g>

          {/* Subtle rising contribution energy sparks */}
          <circle cx="146" cy="112" r="2.2" fill="var(--theme-primary)" className="hero-funds-3d-spark-1" />
          <circle cx="256" cy="108" r="2" fill="var(--theme-accent)" className="hero-funds-3d-spark-2" />
          <circle cx="200" cy="24" r="2.5" fill="var(--theme-primary)" className="hero-funds-3d-spark-3" />
        </svg>
      </div>
    </div>
  );
}
