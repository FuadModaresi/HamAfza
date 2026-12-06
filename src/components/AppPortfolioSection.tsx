import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Shield,
  Users,
} from 'lucide-react';
import { getPortfolioCopy, simulateSampleCycle } from '../shared/portfolioData';
import { formatCurrency, formatNumber } from '../shared/roscaRules';
import type { AppRole, Language } from '../shared/types';

interface AppPortfolioSectionProps {
  lang: Language;
  variant: 'landing' | 'workspace';
  activeRole?: AppRole;
  onPrimaryAction?: () => void;
  onSecondaryAction?: () => void;
}

export function AppPortfolioSection({
  lang,
  variant,
  activeRole = 'admin',
  onPrimaryAction,
  onSecondaryAction,
}: AppPortfolioSectionProps) {
  const p = getPortfolioCopy(lang);
  const [simRound, setSimRound] = useState<number>(1);
  const [guideRole, setGuideRole] = useState<AppRole>(activeRole);
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);
  const [openFaqId, setOpenFaqId] = useState<string | null>(p.faqs[0]?.id ?? null);

  const simState = useMemo(() => simulateSampleCycle(simRound, lang), [simRound, lang]);
  const roleSteps = p.stepsByRole[guideRole];
  const currentStep = roleSteps[activeStepIdx] ?? roleSteps[0];
  const ArrowIcon = lang === 'fa' ? ArrowLeft : ArrowRight;

  const handleRoleSwitch = (nextRole: AppRole) => {
    setGuideRole(nextRole);
    setActiveStepIdx(0);
  };

  const scrollToSteps = () => {
    const el = document.getElementById('hamafza-step-guide');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const primaryCtaLabel =
    variant === 'landing'
      ? p.footerCtaAuth
      : activeRole === 'admin'
        ? p.footerCtaAdmin
        : p.footerCtaMember;

  return (
    <div id="hamafza-portfolio" className="space-y-10 sm:space-y-12">
      {/* 1. Editorial Intro + Value Proposition */}
      <section className="glass-panel rounded-3xl p-6 sm:p-8 lg:p-10 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <p className="text-xs font-semibold text-[var(--theme-primary)] tracking-tight">
              {p.badgeText}
            </p>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold leading-snug text-[var(--theme-ink)] [text-wrap:balance]">
              {p.heroTitle}
            </h2>
            <p className="text-sm sm:text-base text-[var(--theme-ink-muted)] leading-relaxed max-w-2xl">
              {p.heroLead}
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={scrollToSteps}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-sm font-semibold hover:bg-[var(--theme-primary-hover)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-primary)]"
              >
                <span>{p.heroPrimaryCta}</span>
                <ArrowDown className="w-4 h-4" aria-hidden="true" />
              </button>

              {onPrimaryAction && (
                <button
                  type="button"
                  onClick={onPrimaryAction}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--theme-primary)]"
                >
                  <span>{variant === 'landing' ? p.heroSecondaryCta : primaryCtaLabel}</span>
                  <ArrowIcon className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Architectural Lifecycle Diagram SVG */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-surface-muted)] p-5 sm:p-6">
              <svg
                viewBox="0 0 420 260"
                className="w-full h-auto"
                role="img"
                aria-label={
                  lang === 'fa'
                    ? 'نمودار چرخه هم‌افزا: تعریف صندوق، دعوت اختصاصی، تأیید واریز و قرعه‌کشی شفاف'
                    : 'Ham Afza lifecycle diagram: fund setup, invite tokens, payment verification, and fair draw'
                }
              >
                <defs>
                  <linearGradient id="pfAccentGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="var(--theme-primary)" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="var(--theme-accent)" stopOpacity="0.16" />
                  </linearGradient>
                </defs>

                {/* Connecting hairline loop */}
                <rect
                  x="36"
                  y="34"
                  width="348"
                  height="192"
                  rx="24"
                  fill="none"
                  stroke="var(--theme-border-strong)"
                  strokeWidth="1.5"
                  strokeDasharray="5 5"
                />

                {/* Central Pot Core */}
                <circle cx="210" cy="130" r="46" fill="url(#pfAccentGrad)" stroke="var(--theme-primary)" strokeWidth="1.5" />
                <text
                  x="210"
                  y="125"
                  textAnchor="middle"
                  fill="var(--theme-ink)"
                  fontSize="13"
                  fontWeight="700"
                >
                  {lang === 'fa' ? 'صندوق' : 'ROSCA'}
                </text>
                <text
                  x="210"
                  y="144"
                  textAnchor="middle"
                  fill="var(--theme-primary)"
                  fontSize="11"
                  fontWeight="600"
                >
                  SHA-256
                </text>

                {/* 4 Corner Lifecycle Nodes */}
                {[
                  {
                    x: 24,
                    y: 22,
                    num: lang === 'fa' ? '۰۱' : '01',
                    label: lang === 'fa' ? 'تعریف صندوق' : 'Create Fund',
                  },
                  {
                    x: 264,
                    y: 22,
                    num: lang === 'fa' ? '۰۲' : '02',
                    label: lang === 'fa' ? 'دعوت یکتا' : 'Invite Seats',
                  },
                  {
                    x: 264,
                    y: 190,
                    num: lang === 'fa' ? '۰۳' : '03',
                    label: lang === 'fa' ? 'تأیید واریز' : 'Verify Pot',
                  },
                  {
                    x: 24,
                    y: 190,
                    num: lang === 'fa' ? '۰۴' : '04',
                    label: lang === 'fa' ? 'قرعه‌کشی' : 'Fair Draw',
                  },
                ].map((node) => (
                  <g key={node.num} transform={`translate(${node.x}, ${node.y})`}>
                    <rect
                      width="132"
                      height="48"
                      rx="12"
                      fill="var(--theme-surface-card)"
                      stroke="var(--theme-border-strong)"
                      strokeWidth="1.2"
                    />
                    <text
                      x={lang === 'fa' ? 114 : 18}
                      y="29"
                      textAnchor={lang === 'fa' ? 'end' : 'start'}
                      fill="var(--theme-primary)"
                      fontSize="12"
                      fontWeight="700"
                    >
                      {node.num}
                    </text>
                    <text
                      x={lang === 'fa' ? 54 : 80}
                      y="29"
                      textAnchor="middle"
                      fill="var(--theme-ink)"
                      fontSize="12"
                      fontWeight="600"
                    >
                      {node.label}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Interactive Showcase Bento + Live Cycle Simulator */}
      <section className="space-y-6">
        <div className="space-y-1.5 px-1">
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--theme-ink)] [text-wrap:balance]">
            {p.showcaseTitle}
          </h2>
          <p className="text-sm text-[var(--theme-ink-muted)] max-w-2xl leading-relaxed">
            {p.showcaseSubtitle}
          </p>
        </div>

        {/* Interactive ROSCA Cycle Simulator */}
        <div className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-[var(--theme-ink)]">{p.simulatorTitle}</h3>
              <p className="text-xs sm:text-sm text-[var(--theme-ink-muted)]">{p.simulatorDesc}</p>
            </div>

            <div
              role="tablist"
              aria-label={p.simulatorRoundLabel}
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--theme-surface-alt)] self-start shrink-0"
            >
              {[1, 2, 3, 4].map((roundNum) => {
                const active = simRound === roundNum;
                return (
                  <button
                    key={roundNum}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSimRound(roundNum)}
                    className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                      active
                        ? 'bg-[var(--theme-primary)] text-[var(--theme-on-primary)]'
                        : 'text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)]'
                    }`}
                  >
                    {p.simulatorRoundLabel} {formatNumber(roundNum, lang)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Simulator KPI Strip */}
            <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3">
              <div className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-surface-soft)] p-4">
                <p className="text-xs text-[var(--theme-ink-muted)]">{p.simulatorPotLabel}</p>
                <p className="text-lg font-bold text-[var(--theme-ink)] mt-1 tabular-nums">
                  {formatCurrency(simState.totalPot, lang)}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-surface-soft)] p-4">
                <p className="text-xs text-[var(--theme-ink-muted)]">{p.simulatorWinnerLabel}</p>
                <p className="text-base font-bold text-[var(--theme-primary)] mt-1">
                  {simState.currentWinner}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-surface-soft)] p-4">
                <p className="text-xs text-[var(--theme-ink-muted)]">{p.simulatorEligibleLabel}</p>
                <p className="text-lg font-bold text-[var(--theme-ink)] mt-1 tabular-nums">
                  {formatNumber(simState.eligibleCount, lang)} / {formatNumber(simState.totalMembers, lang)}
                </p>
              </div>
            </div>

            {/* Simulator Member Roster Table */}
            <div className="lg:col-span-7 divide-y divide-[var(--theme-border)] rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-surface-soft)] overflow-hidden">
              {simState.members.map((member) => {
                const isCurrentWinner = member.wonInRound === simState.round;
                return (
                  <div
                    key={member.name}
                    className={`px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                      isCurrentWinner ? 'bg-[var(--theme-primary)]/10' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--theme-ink)] truncate">
                        {member.name}
                      </p>
                      <p className="text-xs text-[var(--theme-ink-muted)] tabular-nums">
                        {formatCurrency(simState.contributionPerMember, lang)} · {p.simulatorPaidTag}
                      </p>
                    </div>
                    <div className="text-xs font-semibold shrink-0 tabular-nums">
                      {member.wonInRound !== null ? (
                        <span
                          className={
                            isCurrentWinner
                              ? 'text-[var(--theme-primary)]'
                              : 'text-[var(--theme-ink-muted)]'
                          }
                        >
                          {p.simulatorWonTag} {formatNumber(member.wonInRound, lang)}
                        </span>
                      ) : (
                        <span className="text-[var(--theme-ink-secondary)]">
                          {lang === 'fa' ? 'در صف قرعه‌کشی' : 'Eligible'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Asymmetric Bento Highlights */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          {p.highlights.map((item, idx) => {
            const colSpan =
              idx === 0 || idx === 3 ? 'md:col-span-7' : 'md:col-span-5';
            return (
              <article
                key={item.id}
                className={`${colSpan} glass-panel rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-5`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-3 text-xs text-[var(--theme-ink-muted)]">
                    <span className="font-semibold text-[var(--theme-primary)]">{item.eyebrow}</span>
                    <span className="tabular-nums">
                      {item.metricValue} · {item.metricLabel}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[var(--theme-ink)] [text-wrap:balance]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[var(--theme-ink-muted)] leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 3. Interactive Step-by-Step How-To Guide */}
      <section id="hamafza-step-guide" className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 pb-5 border-b border-[var(--theme-border)]">
          <div className="space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-bold text-[var(--theme-ink)] [text-wrap:balance]">
              {p.guideTitle}
            </h2>
            <p className="text-sm text-[var(--theme-ink-muted)]">{p.guideSubtitle}</p>
          </div>

          <div
            role="tablist"
            aria-label={p.guideTitle}
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--theme-surface-alt)] self-start shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={guideRole === 'admin'}
              onClick={() => handleRoleSwitch('admin')}
              className={`inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                guideRole === 'admin'
                  ? 'bg-[var(--theme-surface-card)] text-[var(--theme-primary)] shadow-xs'
                  : 'text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)]'
              }`}
            >
              <Shield className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{p.roleTabs.admin}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={guideRole === 'member'}
              onClick={() => handleRoleSwitch('member')}
              className={`inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                guideRole === 'member'
                  ? 'bg-[var(--theme-surface-card)] text-[var(--theme-primary)] shadow-xs'
                  : 'text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)]'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{p.roleTabs.member}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Step Selector List */}
          <div className="lg:col-span-5 space-y-2.5">
            {roleSteps.map((step, idx) => {
              const active = idx === activeStepIdx;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setActiveStepIdx(idx)}
                  aria-current={active ? 'step' : undefined}
                  className={`w-full text-start p-4 rounded-2xl border transition-colors flex items-start gap-3.5 focus-visible:outline-2 focus-visible:outline-[var(--theme-primary)] ${
                    active
                      ? 'bg-[var(--theme-primary)]/10 border-[var(--theme-primary)]/45 text-[var(--theme-ink)]'
                      : 'bg-[var(--theme-surface-soft)] border-[var(--theme-border)] text-[var(--theme-ink-secondary)] hover:border-[var(--theme-border-strong)]'
                  }`}
                >
                  <span
                    className={`text-sm font-bold tabular-nums pt-0.5 shrink-0 ${
                      active ? 'text-[var(--theme-primary)]' : 'text-[var(--theme-ink-muted)]'
                    }`}
                  >
                    {step.numberLabel}.
                  </span>
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-bold text-[var(--theme-ink)]">{step.title}</p>
                    <p className="text-xs text-[var(--theme-ink-muted)] line-clamp-2 leading-relaxed">
                      {step.summary}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Step Deep-Dive + Structured Preview */}
          <div className="lg:col-span-7 rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-surface-soft)] p-5 sm:p-6 space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--theme-primary)] tabular-nums">
                {lang === 'fa'
                  ? `گام ${currentStep.numberLabel} · ${guideRole === 'admin' ? p.roleTabs.admin : p.roleTabs.member}`
                  : `Step ${currentStep.numberLabel} · ${guideRole === 'admin' ? p.roleTabs.admin : p.roleTabs.member}`}
              </p>
              <h3 className="text-lg sm:text-xl font-bold text-[var(--theme-ink)]">
                {currentStep.title}
              </h3>
              <p className="text-sm text-[var(--theme-ink-muted)] leading-relaxed">
                {currentStep.summary}
              </p>
            </div>

            <ul className="space-y-2.5">
              {currentStep.bullets.map((bullet) => (
                <li
                  key={bullet}
                  className="flex items-start gap-2.5 text-sm text-[var(--theme-ink-secondary)] leading-relaxed"
                >
                  <Check
                    className="w-4 h-4 text-[var(--theme-primary)] shrink-0 mt-1"
                    aria-hidden="true"
                  />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>

            <div className="pt-4 border-t border-[var(--theme-border)] space-y-3">
              <p className="text-xs font-semibold text-[var(--theme-ink-muted)]">
                {currentStep.screenPreviewTitle}
              </p>
              <div className="divide-y divide-[var(--theme-border)] rounded-xl border border-[var(--theme-border)] bg-[var(--theme-surface-card)] overflow-hidden">
                {currentStep.screenPreviewLines.map((row) => (
                  <div
                    key={row.label}
                    className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs sm:text-sm"
                  >
                    <span className="text-[var(--theme-ink-muted)]">{row.label}</span>
                    <span className="font-semibold text-[var(--theme-ink)] tabular-nums">
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-[var(--theme-ink-muted)] leading-relaxed">
                {currentStep.tip}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. FAQ Accordion + Action Footer */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 glass-panel rounded-3xl p-6 sm:p-8 space-y-5">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-[var(--theme-ink)]">{p.faqTitle}</h2>
            <p className="text-xs sm:text-sm text-[var(--theme-ink-muted)]">{p.faqSubtitle}</p>
          </div>

          <div className="divide-y divide-[var(--theme-border)]">
            {p.faqs.map((faq) => {
              const isOpen = openFaqId === faq.id;
              return (
                <div key={faq.id} className="py-3.5 first:pt-1 last:pb-1">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                    className="w-full min-h-[44px] flex items-center justify-between gap-4 text-start text-sm font-semibold text-[var(--theme-ink)] hover:text-[var(--theme-primary)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--theme-primary)]"
                  >
                    <span>{faq.question}</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 text-[var(--theme-ink-muted)] transition-transform ${
                        isOpen ? 'rotate-180 text-[var(--theme-primary)]' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <p className="pt-2 pb-1 text-xs sm:text-sm text-[var(--theme-ink-muted)] leading-relaxed">
                      {faq.answer}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 glass-panel rounded-3xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-2.5">
            <h2 className="text-xl font-bold text-[var(--theme-ink)] [text-wrap:balance]">
              {p.footerCtaTitle}
            </h2>
            <p className="text-sm text-[var(--theme-ink-muted)] leading-relaxed">
              {p.footerCtaSubtitle}
            </p>
          </div>

          <div className="flex flex-col gap-3">
            {onPrimaryAction && (
              <button
                type="button"
                onClick={onPrimaryAction}
                className="w-full min-h-[48px] px-5 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-sm font-semibold hover:bg-[var(--theme-primary-hover)] transition-colors flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-primary)]"
              >
                <span>{primaryCtaLabel}</span>
                <ArrowIcon className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {onSecondaryAction && (
              <button
                type="button"
                onClick={onSecondaryAction}
                className="w-full min-h-[44px] px-5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors"
              >
                {lang === 'fa' ? 'بازگشت به داشبورد صندوق' : 'Back to Fund Overview'}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
