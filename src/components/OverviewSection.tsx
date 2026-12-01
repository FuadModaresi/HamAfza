import React from 'react';
import { Award, Check, CheckCircle2, Clock, Disc3, Ticket, Trash2, UserPlus, Users } from 'lucide-react';
import { getCopy } from '../shared/i18n';
import {
  getLocalDayKey,
  getLuckySpinStorageKey,
  getTodaySpin,
  parseSpinHistory,
} from '../shared/luckySpinRules';
import {
  canAdminDeleteFund,
  computeFundProgress,
  formatCurrency,
  formatDisplayDate,
  formatDisplayDateTime,
  formatNumber,
  getEligibleCandidates,
} from '../shared/roscaRules';
import type { FundDetail, Language, UserProfile } from '../shared/types';
import type { ActiveTab } from './TopBar';
import { UserAvatar } from './UserAvatar';

interface OverviewSectionProps {
  lang: Language;
  user: UserProfile;
  fund: FundDetail;
  activeFundsCount: number;
  busyAction: boolean;
  onConfirmMyPayment: () => Promise<void>;
  onNavigateTab: (tab: ActiveTab) => void;
  onOpenJoinModal: () => void;
  onRequestDeleteFund?: () => void;
}

export function OverviewSection({
  lang,
  user,
  fund,
  activeFundsCount,
  busyAction,
  onConfirmMyPayment,
  onNavigateTab,
  onOpenJoinModal,
  onRequestDeleteFund,
}: OverviewSectionProps) {
  const t = getCopy(lang);

  const progress = computeFundProgress(fund.contributionAmount, fund.members);
  const eligible = getEligibleCandidates(fund.members, fund.draws, fund.currentCycle);
  const myMember = fund.members.find((m) => m.userId === user.id);

  const totalPeriods = Math.max(2, fund.maxMembers);
  const currentCycleDraws = fund.draws.filter((d) => d.cycleNumber === fund.currentCycle);
  const drawByPeriod = new Map(currentCycleDraws.map((d) => [d.periodNumber, d]));
  const periodSteps = Array.from({ length: totalPeriods }, (_, idx) => idx + 1);

  let todaySpin = null;
  try {
    const history = parseSpinHistory(
      window.localStorage.getItem(getLuckySpinStorageKey(user.id))
    );
    todaySpin = getTodaySpin(history, getLocalDayKey());
  } catch {
    todaySpin = null;
  }

  return (
    <div className="space-y-6">
      {/* Fund Header Summary + Cycle Lifecycle Stepper */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--theme-ink-muted)]">
              <span>{fund.period === 'monthly' ? t.dashboard.monthly : t.dashboard.weekly}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {t.dashboard.cycleLabel} {formatNumber(fund.currentCycle, lang)} /{' '}
                {t.dashboard.periodLabel} {formatNumber(fund.currentPeriod, lang)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {formatNumber(fund.memberCount, lang)} / {formatNumber(fund.maxMembers, lang)}{' '}
                {t.dashboard.membersRatio}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t.dashboard.startDate}: {formatDisplayDate(fund.startDate, lang)}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[var(--theme-ink)] [text-wrap:balance]">
              {fund.name}
            </h1>
            {fund.description && (
              <p className="text-sm text-[var(--theme-ink-muted)] max-w-2xl leading-relaxed">
                {fund.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {fund.myRole === 'admin' ? (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateTab('payments')}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4 text-[var(--theme-primary)]" aria-hidden="true" />
                  <span>{t.dashboard.manageMembersBtn}</span>
                </button>
                {onRequestDeleteFund && canAdminDeleteFund(fund, user.id, fund.myRole) && (
                  <button
                    type="button"
                    onClick={onRequestDeleteFund}
                    disabled={busyAction}
                    className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] text-xs font-semibold text-[var(--theme-danger-text)] hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>{t.actions.deleteFund}</span>
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenJoinModal}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors whitespace-nowrap"
              >
                <Ticket className="w-4 h-4 text-[var(--theme-primary)]" aria-hidden="true" />
                <span>{t.actions.joinFund}</span>
              </button>
            )}
          </div>
        </div>

        {/* Cycle Lifecycle Stepper */}
        <div className="pt-4 border-t border-[var(--theme-surface-muted)] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--theme-ink-secondary)]">
              {t.dashboard.stepperTitle} ({t.dashboard.cycleLabel} {formatNumber(fund.currentCycle, lang)})
            </span>
            <div className="flex items-center gap-3 text-[11px] text-[var(--theme-ink-muted)]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[var(--theme-primary)]" aria-hidden="true" />
                <span>{t.dashboard.stepperCompleted}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full border-2 border-[var(--theme-primary)] bg-[var(--theme-surface-card)]"
                  aria-hidden="true"
                />
                <span>{t.dashboard.stepperCurrent}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[var(--theme-border-strong)]" aria-hidden="true" />
                <span>{t.dashboard.stepperUpcoming}</span>
              </span>
            </div>
          </div>

          <div
            role="list"
            aria-label={t.dashboard.stepperTitle}
            className="flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            {periodSteps.map((stepNum) => {
              const draw = drawByPeriod.get(stepNum);
              const isCompleted = Boolean(draw) || stepNum < fund.currentPeriod;
              const isCurrent = !isCompleted && stepNum === fund.currentPeriod;
              const titleText = draw
                ? `${t.dashboard.periodLabel} ${formatNumber(stepNum, lang)} — ${draw.winnerName}`
                : `${t.dashboard.periodLabel} ${formatNumber(stepNum, lang)}`;

              return (
                <div
                  key={stepNum}
                  role="listitem"
                  title={titleText}
                  className="flex items-center gap-1.5 flex-1 min-w-[34px]"
                >
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold tabular-nums shrink-0 transition-colors ${
                      isCompleted
                        ? 'bg-[var(--theme-primary)] text-[var(--theme-on-primary)]'
                        : isCurrent
                          ? 'bg-[var(--theme-surface-card)] text-[var(--theme-primary)] border-2 border-[var(--theme-primary)] shadow-xs'
                          : 'bg-[var(--theme-surface-muted)] text-[var(--theme-ink-subtle)] border border-[var(--theme-border)]'
                    }`}
                  >
                    {isCompleted ? (
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      formatNumber(stepNum, lang)
                    )}
                  </div>
                  {stepNum < totalPeriods && (
                    <div
                      aria-hidden="true"
                      className={`h-0.5 flex-1 min-w-[8px] rounded-full ${
                        isCompleted ? 'bg-[var(--theme-primary)]/65' : 'bg-[var(--theme-surface-muted)]'
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip */}
      <section aria-label={lang === 'fa' ? 'شاخص‌های صندوق' : 'Fund KPIs'} className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="glass-panel rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[var(--theme-ink-muted)]">{t.dashboard.totalPot}</p>
          <p className="mt-1.5 text-lg sm:text-xl font-bold tracking-tight text-[var(--theme-ink)] tabular-nums">
            {formatCurrency(progress.expectedPotAmount, lang)}
          </p>
          <p className="mt-1 text-xs text-[var(--theme-ink-subtle)] tabular-nums">
            {formatCurrency(fund.contributionAmount, lang)} / {t.members.roleMember}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[var(--theme-ink-muted)]">{t.dashboard.collectedPot}</p>
          <p className="mt-1.5 text-lg sm:text-xl font-bold tracking-tight text-[var(--theme-primary)] tabular-nums">
            {formatCurrency(progress.collectedAmount, lang)}
          </p>
          <p className="mt-1 text-xs text-[var(--theme-ink-subtle)] tabular-nums">
            {formatNumber(progress.verifiedCount, lang)} / {formatNumber(progress.totalMembers, lang)}{' '}
            {t.members.paymentVerified}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[var(--theme-ink-muted)]">{t.dashboard.nextDrawPool}</p>
          <p className="mt-1.5 text-lg sm:text-xl font-bold tracking-tight text-[var(--theme-ink)] tabular-nums">
            {formatNumber(eligible.length, lang)} {t.dashboard.membersRatio}
          </p>
          <p className="mt-1 text-xs text-[var(--theme-ink-subtle)] tabular-nums">
            {t.dashboard.cycleLabel} {formatNumber(fund.currentCycle, lang)}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[var(--theme-ink-muted)]">{t.dashboard.activeFundsCount}</p>
          <p className="mt-1.5 text-lg sm:text-xl font-bold tracking-tight text-[var(--theme-ink)] tabular-nums">
            {formatNumber(activeFundsCount, lang)}
          </p>
          <p className="mt-1 text-xs text-[var(--theme-ink-subtle)] truncate">
            {t.dashboard.adminLabel}: {fund.adminName}
          </p>
        </div>
      </section>

      {/* Progress & Personal Action Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        <section className="lg:col-span-7 glass-panel rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-[var(--theme-ink)]">
              {t.dashboard.potProgressTitle}
            </h2>
            <span className="text-sm font-bold text-[var(--theme-primary)] tabular-nums">
              {formatNumber(progress.progressPercent, lang)}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={progress.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t.dashboard.potProgressTitle}
            className="w-full h-3 bg-[var(--theme-surface-muted)] rounded-full overflow-hidden"
          >
            <div
              className="h-full bg-[var(--theme-primary)] rounded-full transition-all duration-300"
              style={{ width: `${progress.progressPercent}%` }}
            />
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1 text-xs">
            <div className="p-3 rounded-xl bg-[var(--theme-surface-soft)] border border-[var(--theme-border)]/70">
              <p className="text-[var(--theme-ink-muted)]">{t.members.paymentVerified}</p>
              <p className="mt-1 text-base font-bold text-[var(--theme-primary)] tabular-nums">
                {formatNumber(progress.verifiedCount, lang)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--theme-surface-soft)] border border-[var(--theme-border)]/70">
              <p className="text-[var(--theme-ink-muted)]">{t.members.paymentReported}</p>
              <p className="mt-1 text-base font-bold text-[var(--theme-accent-strong)] tabular-nums">
                {formatNumber(progress.reportedCount, lang)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--theme-surface-soft)] border border-[var(--theme-border)]/70">
              <p className="text-[var(--theme-ink-muted)]">{t.members.paymentUnpaid}</p>
              <p className="mt-1 text-base font-bold text-[var(--theme-danger-text)] tabular-nums">
                {formatNumber(progress.pendingCount, lang)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigateTab('payments')}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors whitespace-nowrap"
            >
              {t.nav.payments}
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('lottery')}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] transition-colors whitespace-nowrap"
            >
              {t.nav.lottery}
            </button>
          </div>
        </section>

        {/* Personal Contribution Card */}
        <section className="lg:col-span-5 glass-panel rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-[var(--theme-ink)]">
              {t.dashboard.yourStatusTitle}
            </h2>
            <p className="text-xl font-bold tracking-tight text-[var(--theme-ink)] tabular-nums">
              {formatCurrency(fund.contributionAmount, lang)}
            </p>

            {myMember?.hasWonCurrentCycle && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--theme-accent-strong)]">
                <Award className="w-4 h-4 text-[var(--theme-accent)] shrink-0" aria-hidden="true" />
                <span>{t.dashboard.wonCycleMsg}</span>
              </p>
            )}

            {myMember?.contributionStatus === 'admin_verified' ? (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[var(--theme-primary)]/10 text-xs text-[var(--theme-primary)] leading-relaxed">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{t.dashboard.alreadyPaidMsg}</span>
              </div>
            ) : myMember?.contributionStatus === 'member_confirmed' ? (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[var(--theme-accent)]/12 text-xs text-[var(--theme-accent-strong)] leading-relaxed">
                <Clock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{t.dashboard.reportedMsg}</span>
              </div>
            ) : (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] text-xs text-[var(--theme-danger-text)] leading-relaxed">
                <Users className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{t.dashboard.pendingMsg}</span>
              </div>
            )}
          </div>

          {myMember && myMember.contributionStatus === 'pending' && (
            <button
              type="button"
              disabled={busyAction}
              onClick={onConfirmMyPayment}
              className="w-full min-h-[46px] px-4 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-sm font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60 transition-colors"
            >
              {t.actions.confirmPayment}
            </button>
          )}
        </section>
      </div>

      {/* Daily Lucky Spin Card */}
      <section className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[var(--theme-primary)]/12 text-[var(--theme-primary)] flex items-center justify-center shrink-0">
            <Disc3 className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-sm sm:text-base font-semibold text-[var(--theme-ink)]">
              {t.spin.overviewBannerTitle}
            </h2>
            <p className="text-xs text-[var(--theme-ink-muted)] leading-relaxed">
              {todaySpin ? (
                <span>
                  {t.spin.overviewBannerDone}{' '}
                  <strong className="font-semibold text-[var(--theme-ink)]">
                    {todaySpin.winnerName}
                  </strong>{' '}
                  · {t.spin.funOnlyDisclaimer}
                </span>
              ) : (
                t.spin.overviewBannerReady
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('spin')}
          className="shrink-0 inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors whitespace-nowrap"
        >
          <Disc3 className="w-4 h-4 text-[var(--theme-primary)]" aria-hidden="true" />
          <span>{t.spin.overviewBannerBtn}</span>
        </button>
      </section>

      {/* Recent Draw Winners */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 className="text-base font-semibold text-[var(--theme-ink)]">
            {t.dashboard.recentDrawsTitle}
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('lottery')}
            className="text-xs font-semibold text-[var(--theme-primary)] hover:underline whitespace-nowrap"
          >
            {t.lottery.historyTitle}
          </button>
        </div>

        {fund.draws.length === 0 ? (
          <p className="text-sm text-[var(--theme-ink-muted)] py-4">{t.dashboard.noDrawsYet}</p>
        ) : (
          <div className="divide-y divide-[var(--theme-surface-muted)]">
            {fund.draws.slice(0, 4).map((draw) => (
              <div
                key={draw.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar
                    name={draw.winnerName}
                    avatarUrl={draw.winnerAvatarUrl}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--theme-ink)] truncate inline-flex items-center gap-1.5">
                      <span>{draw.winnerName}</span>
                      <Award className="w-3.5 h-3.5 text-[var(--theme-accent)] shrink-0" aria-hidden="true" />
                    </p>
                    <p className="text-xs text-[var(--theme-ink-muted)] tabular-nums">
                      {t.dashboard.cycleLabel} {formatNumber(draw.cycleNumber, lang)} ·{' '}
                      {t.dashboard.periodLabel} {formatNumber(draw.periodNumber, lang)} ·{' '}
                      {formatDisplayDateTime(draw.drawnAt, lang)}
                    </p>
                  </div>
                </div>
                <div className="text-start sm:text-end shrink-0">
                  <p className="text-sm font-bold text-[var(--theme-primary)] tabular-nums">
                    {formatCurrency(draw.potAmount, lang)}
                  </p>
                  <p className="text-[11px] text-[var(--theme-ink-subtle)] font-mono-tabular">
                    {draw.proofHash.slice(0, 12)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
