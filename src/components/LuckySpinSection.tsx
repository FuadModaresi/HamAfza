import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  CalendarCheck2,
  Disc3,
  History,
  Info,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getCopy } from '../shared/i18n';
import {
  canSpinToday,
  computeNextWheelRotation,
  formatShortParticipantLabel,
  getLocalDayKey,
  getLuckySpinStorageKey,
  getTodaySpin,
  parseSpinHistory,
  pickRandomParticipantIndex,
  recordSpinEntry,
  serializeSpinHistory,
  type SpinHistoryEntry,
  type SpinWheelParticipant,
} from '../shared/luckySpinRules';
import { getAvatarPreset, getUserInitials, isValidAvatarValue } from '../shared/profileUtils';
import { formatDisplayDate, formatDisplayDateTime, formatNumber } from '../shared/roscaRules';
import { getThemeDefinition } from '../shared/themes';
import type { FundDetail, Language, ThemePresetId, UserProfile } from '../shared/types';
import { ConfettiBurst } from './ConfettiBurst';
import { UserAvatar } from './UserAvatar';

interface LuckySpinSectionProps {
  lang: Language;
  theme: ThemePresetId;
  user: UserProfile;
  fund: FundDetail;
}

const CX = 200;
const CY = 200;
const WHEEL_RADIUS = 178;

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function buildWedgePath(startDeg: number, endDeg: number, radius: number): string {
  const start = polarToCartesian(CX, CY, radius, startDeg);
  const end = polarToCartesian(CX, CY, radius, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${CX} ${CY} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

function playCelebrationChime(enabled: boolean) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.085);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.075, now + idx * 0.085 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.36);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 1200);
  } catch {
    // Ignore browser audio restrictions gracefully
  }
}

export function LuckySpinSection({ lang, theme, user, fund }: LuckySpinSectionProps) {
  const t = getCopy(lang);
  const prefersReducedMotion = useReducedMotion();
  const themeDef = getThemeDefinition(theme);

  const storageKey = getLuckySpinStorageKey(user.id);
  const [history, setHistory] = useState<SpinHistoryEntry[]>(() => {
    try {
      return parseSpinHistory(window.localStorage.getItem(storageKey));
    } catch {
      return [];
    }
  });
  const [rotation, setRotation] = useState<number>(0);
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [pendingRevealEntry, setPendingRevealEntry] = useState<SpinHistoryEntry | null>(null);
  const [confettiKey, setConfettiKey] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const spinTokenRef = useRef<number>(0);

  useEffect(() => {
    try {
      setHistory(parseSpinHistory(window.localStorage.getItem(storageKey)));
    } catch {
      setHistory([]);
    }
    setIsSpinning(false);
    setPendingRevealEntry(null);
  }, [storageKey]);

  const participants: SpinWheelParticipant[] = useMemo(() => {
    if (fund.members.length > 0) {
      return fund.members.map((m) => ({
        userId: m.userId,
        name: m.name,
        avatarUrl: m.avatarUrl,
      }));
    }
    return [
      {
        userId: user.id,
        name: user.name,
        avatarUrl: user.avatarUrl,
      },
    ];
  }, [fund.members, user.id, user.name, user.avatarUrl]);

  const todayKey = getLocalDayKey();
  const todaySpin = getTodaySpin(history, todayKey);
  const visibleTodayResult = isSpinning ? null : todaySpin;
  const spinAvailable = !isSpinning && canSpinToday(history, todayKey);

  const sliceFills = useMemo(() => {
    if (themeDef.isDark) {
      return [
        `color-mix(in srgb, ${themeDef.primaryHex} 14%, ${themeDef.surfaceAltHex})`,
        themeDef.surfaceAltHex,
        `color-mix(in srgb, ${themeDef.accentHex} 20%, ${themeDef.surfaceCardHex})`,
        `color-mix(in srgb, ${themeDef.primaryHex} 8%, ${themeDef.surfaceSoftHex})`,
      ];
    }
    return [
      themeDef.surfaceCardHex,
      themeDef.surfaceAltHex,
      `color-mix(in srgb, ${themeDef.primaryHex} 14%, ${themeDef.surfaceCardHex})`,
      `color-mix(in srgb, ${themeDef.accentHex} 16%, ${themeDef.surfaceCardHex})`,
    ];
  }, [
    themeDef.isDark,
    themeDef.surfaceCardHex,
    themeDef.surfaceSoftHex,
    themeDef.surfaceAltHex,
    themeDef.primaryHex,
    themeDef.accentHex,
  ]);

  const confettiColors = useMemo(
    () => [
      themeDef.primaryHex,
      themeDef.accentHex,
      '#F59E0B',
      '#10B981',
      '#E11D48',
      '#2563EB',
    ],
    [themeDef.primaryHex, themeDef.accentHex]
  );

  const finalizeSpin = (entry: SpinHistoryEntry, token: number) => {
    if (spinTokenRef.current !== token) return;
    setIsSpinning(false);
    setPendingRevealEntry(null);
    setConfettiKey((prev) => prev + 1);
    playCelebrationChime(soundEnabled);
    // Keep winner announced cleanly via history/todaySpin state
    void entry;
  };

  const handleSpin = () => {
    if (!spinAvailable || participants.length === 0) return;

    const winnerIndex = pickRandomParticipantIndex(participants.length);
    const winner = participants[winnerIndex];
    const jitter = (Math.random() - 0.5) * 0.44;
    const nextRotation = computeNextWheelRotation({
      currentRotation: rotation,
      winnerIndex,
      totalSlices: participants.length,
      fullTurns: prefersReducedMotion ? 1 : 5,
      jitterRatio: jitter,
    });

    const entry: SpinHistoryEntry = {
      id: `spin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      dayKey: todayKey,
      spunAt: new Date().toISOString(),
      fundId: fund.id,
      fundName: fund.name,
      winnerUserId: winner.userId,
      winnerName: winner.name,
      winnerAvatarUrl: winner.avatarUrl,
      participantsCount: participants.length,
    };

    const nextHistory = recordSpinEntry(history, entry);
    setHistory(nextHistory);
    try {
      window.localStorage.setItem(storageKey, serializeSpinHistory(nextHistory));
    } catch {
      // Ignore storage quota errors cleanly
    }

    const token = spinTokenRef.current + 1;
    spinTokenRef.current = token;
    setPendingRevealEntry(entry);
    setIsSpinning(true);
    setRotation(nextRotation);
  };

  const sliceAngle = 360 / participants.length;
  const maxLabelChars = participants.length > 9 ? 9 : participants.length > 5 ? 11 : 14;
  const rimDotAngles = useMemo(() => Array.from({ length: 16 }, (_, i) => i * 22.5), []);

  return (
    <div className="space-y-6" data-testid="lucky-spin-section">
      <ConfettiBurst burstKey={confettiKey} colors={confettiColors} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Wheel Stage */}
        <section className="lg:col-span-7 glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--theme-primary)] font-medium">
                <Disc3 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{fund.name}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {t.spin.participantsLabel}: {formatNumber(participants.length, lang)}
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-[var(--theme-ink)] [text-wrap:balance]">
                {t.spin.title}
              </h1>
              <p className="text-sm text-[var(--theme-ink-muted)] leading-relaxed">{t.spin.subtitle}</p>
            </div>

            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              aria-label={soundEnabled ? t.spin.soundOn : t.spin.soundOff}
              title={soundEnabled ? t.spin.soundOn : t.spin.soundOff}
              className="shrink-0 min-w-[42px] min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-[var(--theme-ink-secondary)] hover:text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] inline-flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-primary)]"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[var(--theme-primary)]" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4 text-[var(--theme-ink-subtle)]" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Fun-only notice */}
          <div className="flex items-start gap-2.5 rounded-xl bg-[var(--theme-accent)]/12 border border-[var(--theme-accent)]/30 px-3.5 py-2.5 text-xs text-[var(--theme-accent-strong)] leading-relaxed">
            <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{t.spin.funOnlyDisclaimer}</span>
          </div>

          {/* Wheel Canvas + Pointer */}
          <div className="relative flex flex-col items-center justify-center pt-3 pb-2">
            {/* Fixed 12-o'clock Pointer */}
            <div
              aria-hidden="true"
              className="relative z-20 -mb-5 flex flex-col items-center drop-shadow-sm"
            >
              <svg width="34" height="36" viewBox="0 0 34 36" fill="none">
                <path
                  d="M17 34L4.5 11.5C2.8 8.3 5.1 4 8.8 4H25.2C28.9 4 31.2 8.3 29.5 11.5L17 34Z"
                  fill={themeDef.primaryHex}
                  stroke={themeDef.isDark ? themeDef.bgHex : '#FFFFFF'}
                  strokeWidth="2.5"
                />
                <circle cx="17" cy="12" r="3.5" fill={themeDef.accentHex} />
              </svg>
            </div>

            {/* Outer Frosted Frame */}
            <div className="relative w-full max-w-[330px] sm:max-w-[390px] aspect-square rounded-full p-2.5 glass-panel-soft shadow-[0_18px_48px_-18px_rgba(23,27,25,0.22)]">
              <motion.div
                data-testid="lucky-spin-wheel"
                data-spinning={isSpinning ? 'true' : 'false'}
                className="w-full h-full will-change-transform"
                initial={false}
                animate={{ rotate: rotation }}
                transition={{
                  duration: prefersReducedMotion ? 0.01 : 4.2,
                  ease: [0.12, 0.88, 0.22, 1],
                }}
                onAnimationComplete={() => {
                  if (isSpinning && pendingRevealEntry) {
                    finalizeSpin(pendingRevealEntry, spinTokenRef.current);
                  }
                }}
              >
                <svg
                  viewBox="0 0 400 400"
                  className="w-full h-full overflow-visible select-none"
                  role="img"
                  aria-label={t.spin.title}
                >
                  <defs>
                    {participants.map((p, idx) => (
                      <clipPath key={`clip-${p.userId}-${idx}`} id={`spin-avatar-clip-${idx}`}>
                        <circle cx="0" cy="0" r={participants.length >= 10 ? 11 : 13} />
                      </clipPath>
                    ))}
                  </defs>

                  {/* Outer Bezel */}
                  <circle
                    cx={CX}
                    cy={CY}
                    r={194}
                    fill={themeDef.primaryHex}
                    stroke={themeDef.isDark ? 'rgba(241,245,249,0.35)' : 'rgba(255,255,255,0.85)'}
                    strokeWidth="2"
                  />
                  {rimDotAngles.map((deg) => {
                    const pos = polarToCartesian(CX, CY, 186, deg);
                    return (
                      <circle
                        key={deg}
                        cx={pos.x}
                        cy={pos.y}
                        r="3"
                        fill={themeDef.isDark ? themeDef.bgHex : 'rgba(255, 255, 255, 0.86)'}
                      />
                    );
                  })}

                  {/* Wheel Slices */}
                  {participants.length === 1 ? (
                    <g>
                      <circle
                        cx={CX}
                        cy={CY}
                        r={WHEEL_RADIUS}
                        fill={sliceFills[0]}
                        stroke={themeDef.borderStrongHex}
                        strokeWidth="1.5"
                      />
                      <g transform={`translate(${CX}, ${CY - 92})`}>
                        <WheelAvatarNode
                          participant={participants[0]}
                          clipId="spin-avatar-clip-0"
                          primaryHex={themeDef.primaryHex}
                          accentHex={themeDef.accentHex}
                          surfaceCardHex={themeDef.surfaceCardHex}
                        />
                        <text
                          x="0"
                          y="34"
                          textAnchor="middle"
                          fill={themeDef.inkHex}
                          fontSize="15"
                          fontWeight="700"
                        >
                          {formatShortParticipantLabel(participants[0].name, 18)}
                        </text>
                      </g>
                    </g>
                  ) : (
                    participants.map((participant, idx) => {
                      const startDeg = idx * sliceAngle;
                      const endDeg = (idx + 1) * sliceAngle;
                      const midDeg = startDeg + sliceAngle * 0.5;
                      const fill = sliceFills[idx % sliceFills.length];
                      const avatarRadius = participants.length >= 10 ? 154 : 151;
                      const avatarPos = polarToCartesian(CX, CY, avatarRadius, midDeg);
                      const textRadius = participants.length >= 10 ? 90 : 88;
                      const textPos = polarToCartesian(CX, CY, textRadius, midDeg);
                      const flipText = midDeg > 180;
                      const textRotation = flipText ? midDeg + 90 : midDeg - 90;
                      const avatarRotation = midDeg > 90 && midDeg < 270 ? midDeg + 180 : midDeg;
                      const labelFontSize =
                        participants.length >= 12 ? 10 : participants.length >= 8 ? 11 : 12.5;

                      return (
                        <g key={`${participant.userId}-${idx}`}>
                          <path
                            d={buildWedgePath(startDeg, endDeg, WHEEL_RADIUS)}
                            fill={fill}
                            stroke={themeDef.isDark ? 'rgba(241, 245, 249, 0.14)' : 'rgba(15, 31, 26, 0.12)'}
                            strokeWidth="1.25"
                          />

                          {/* Member Avatar near outer arc */}
                          <g transform={`translate(${avatarPos.x}, ${avatarPos.y}) rotate(${avatarRotation})`}>
                            <WheelAvatarNode
                              participant={participant}
                              clipId={`spin-avatar-clip-${idx}`}
                              primaryHex={themeDef.primaryHex}
                              accentHex={themeDef.accentHex}
                              surfaceCardHex={themeDef.surfaceCardHex}
                              compact={participants.length >= 10}
                            />
                          </g>

                          {/* Member Name along spoke */}
                          <text
                            x={textPos.x}
                            y={textPos.y}
                            fill={themeDef.inkHex}
                            fontSize={labelFontSize}
                            fontWeight="600"
                            textAnchor="middle"
                            dominantBaseline="central"
                            transform={`rotate(${textRotation} ${textPos.x} ${textPos.y})`}
                          >
                            {formatShortParticipantLabel(participant.name, maxLabelChars)}
                          </text>
                        </g>
                      );
                    })
                  )}

                  {/* Center Hub */}
                  <circle
                    cx={CX}
                    cy={CY}
                    r="34"
                    fill={themeDef.surfaceCardHex}
                    stroke={themeDef.primaryHex}
                    strokeWidth="4"
                  />
                  <circle
                    cx={CX}
                    cy={CY}
                    r="16"
                    fill={themeDef.accentHex}
                    opacity="0.22"
                  />
                  <circle cx={CX} cy={CY} r="7" fill={themeDef.primaryHex} />
                </svg>
              </motion.div>
            </div>

            {participants.length === 1 && (
              <p className="mt-3 text-xs text-[var(--theme-ink-muted)] text-center max-w-sm">
                {t.spin.singleMemberHint}
              </p>
            )}
          </div>

          {/* Primary Spin CTA */}
          <div className="flex flex-col items-center gap-2 pt-1">
            <button
              type="button"
              data-testid="lucky-spin-trigger"
              disabled={!spinAvailable}
              onClick={handleSpin}
              className="w-full sm:w-auto min-w-[240px] min-h-[48px] px-6 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[var(--theme-primary-hover)] disabled:opacity-55 disabled:cursor-not-allowed transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-primary)]"
            >
              <RotateCw
                className={`w-4 h-4 shrink-0 ${isSpinning ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {isSpinning
                  ? t.spin.spinningButton
                  : spinAvailable
                    ? t.spin.spinButton
                    : t.spin.usedTodayButton}
              </span>
            </button>
          </div>
        </section>

        {/* Right Side Panel: Today's Result & Short History */}
        <div className="lg:col-span-5 space-y-5">
          {/* Today's Result Card */}
          <section
            data-testid="lucky-spin-today-card"
            aria-live="polite"
            className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--theme-ink)]">{t.spin.todayResultTitle}</h2>
              <CalendarCheck2 className="w-4 h-4 text-[var(--theme-primary)] shrink-0" aria-hidden="true" />
            </div>

            {isSpinning ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-sm font-semibold text-[var(--theme-primary)]">
                  {t.spin.spinningButton}
                </p>
                <p className="text-xs text-[var(--theme-ink-muted)]">{fund.name}</p>
              </div>
            ) : visibleTodayResult ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3.5 p-4 rounded-xl bg-[var(--theme-primary)]/10 border border-[var(--theme-primary)]/25">
                  <UserAvatar
                    name={visibleTodayResult.winnerName}
                    avatarUrl={visibleTodayResult.winnerAvatarUrl}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-medium text-[var(--theme-primary)]">
                      {t.spin.winnerCaption}
                    </p>
                    <p
                      data-testid="lucky-spin-today-winner"
                      className="text-lg font-bold text-[var(--theme-ink)] truncate"
                    >
                      {visibleTodayResult.winnerName}
                    </p>
                    <p className="text-xs text-[var(--theme-ink-muted)] tabular-nums">
                      {visibleTodayResult.fundName} ·{' '}
                      {formatDisplayDateTime(visibleTodayResult.spunAt, lang)}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-[var(--theme-ink-muted)] leading-relaxed">
                  {t.spin.comeBackTomorrow}
                </p>
              </div>
            ) : (
              <div className="rounded-xl glass-panel-soft p-4 space-y-1.5">
                <p className="text-sm font-semibold text-[var(--theme-ink)]">{t.spin.todayReadyTitle}</p>
                <p className="text-xs text-[var(--theme-ink-muted)] leading-relaxed">{t.spin.todayReadyDesc}</p>
              </div>
            )}
          </section>

          {/* Short History Card */}
          <section
            data-testid="lucky-spin-history-card"
            className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--theme-ink)]">{t.spin.historyTitle}</h2>
              <History className="w-4 h-4 text-[var(--theme-accent)] shrink-0" aria-hidden="true" />
            </div>

            {history.length === 0 ? (
              <p className="text-sm text-[var(--theme-ink-muted)] py-2 leading-relaxed">{t.spin.emptyHistory}</p>
            ) : (
              <ul className="divide-y divide-[var(--theme-surface-muted)]">
                {history.slice(0, 7).map((entry) => (
                  <li
                    key={entry.id}
                    className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar
                        name={entry.winnerName}
                        avatarUrl={entry.winnerAvatarUrl}
                        size="xs"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--theme-ink)] truncate">
                          {entry.winnerName}
                        </p>
                        <p className="text-xs text-[var(--theme-ink-muted)] truncate">{entry.fundName}</p>
                      </div>
                    </div>
                    <span className="text-xs text-[var(--theme-ink-subtle)] tabular-nums whitespace-nowrap shrink-0">
                      {formatDisplayDate(entry.spunAt, lang)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

interface WheelAvatarNodeProps {
  participant: SpinWheelParticipant;
  clipId: string;
  primaryHex: string;
  accentHex: string;
  surfaceCardHex: string;
  compact?: boolean;
}

function WheelAvatarNode({
  participant,
  clipId,
  primaryHex,
  accentHex,
  surfaceCardHex,
  compact = false,
}: WheelAvatarNodeProps) {
  const radius = compact ? 11 : 13;
  const preset = getAvatarPreset(participant.avatarUrl);
  const isDataImage =
    !preset &&
    participant.avatarUrl.startsWith('data:image/') &&
    isValidAvatarValue(participant.avatarUrl);

  if (isDataImage) {
    return (
      <g>
        <circle cx="0" cy="0" r={radius + 1.5} fill={surfaceCardHex} stroke={primaryHex} strokeWidth="1.5" />
        <image
          href={participant.avatarUrl}
          x={-radius}
          y={-radius}
          width={radius * 2}
          height={radius * 2}
          clipPath={`url(#${clipId})`}
          preserveAspectRatio="xMidYMid slice"
        />
      </g>
    );
  }

  const circleBg = preset ? preset.bgHex : surfaceCardHex;
  const circleStroke = preset ? preset.fgHex : accentHex;
  const textColor = preset ? preset.fgHex : primaryHex;

  return (
    <g>
      <circle cx="0" cy="0" r={radius} fill={circleBg} stroke={circleStroke} strokeWidth="1.8" />
      <text
        x="0"
        y="0.5"
        textAnchor="middle"
        dominantBaseline="central"
        fill={textColor}
        fontSize={compact ? 10 : 11.5}
        fontWeight="700"
      >
        {getUserInitials(participant.name)}
      </text>
    </g>
  );
}
