import React, { useState } from 'react';
import { Award, CheckCircle2, ChevronDown, ChevronUp, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { getCopy } from '../shared/i18n';
import {
  buildLotteryCommitmentPayload,
  computeFundProgress,
  formatCurrency,
  formatDisplayDateTime,
  formatNumber,
  getEligibleCandidates,
} from '../shared/roscaRules';
import type { DrawRecord, FundDetail, Language } from '../shared/types';
import type { ActiveTab } from './TopBar';
import { UserAvatar } from './UserAvatar';

interface LotterySectionProps {
  lang: Language;
  fund: FundDetail;
  busyAction: boolean;
  lastDrawResult: DrawRecord | null;
  onRunDraw: () => Promise<void>;
  onNavigateTab: (tab: ActiveTab) => void;
}

interface ProofVerificationState {
  status: 'verifying' | 'matched' | 'mismatch';
  computedHash: string;
  payload: string;
}

async function computeSha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await window.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function LotterySection({
  lang,
  fund,
  busyAction,
  lastDrawResult,
  onRunDraw,
  onNavigateTab,
}: LotterySectionProps) {
  const t = getCopy(lang);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [expandedDrawId, setExpandedDrawId] = useState<string | null>(null);
  const [proofChecks, setProofChecks] = useState<Record<string, ProofVerificationState>>({});

  const eligible = getEligibleCandidates(fund.members, fund.draws, fund.currentCycle);
  const progress = computeFundProgress(fund.contributionAmount, fund.members);
  const canDraw = fund.myRole === 'admin' && progress.allVerified && eligible.length > 0;

  const handleConfirmDraw = async () => {
    await onRunDraw();
    setConfirmOpen(false);
  };

  const handleToggleProof = async (draw: DrawRecord) => {
    if (expandedDrawId === draw.id) {
      setExpandedDrawId(null);
      return;
    }

    setExpandedDrawId(draw.id);
    const payload = buildLotteryCommitmentPayload({
      fundId: draw.fundId,
      cycleNumber: draw.cycleNumber,
      periodNumber: draw.periodNumber,
      eligibleUserIds: draw.eligibleUserIds,
      winnerUserId: draw.winnerUserId,
      nonceHex: draw.nonceHex,
      drawnAt: draw.drawnAt,
    });

    setProofChecks((prev) => ({
      ...prev,
      [draw.id]: { status: 'verifying', computedHash: '', payload },
    }));

    try {
      const computedHash = await computeSha256Hex(payload);
      const matched = computedHash.toLowerCase() === draw.proofHash.toLowerCase();
      setProofChecks((prev) => ({
        ...prev,
        [draw.id]: {
          status: matched ? 'matched' : 'mismatch',
          computedHash,
          payload,
        },
      }));
    } catch {
      setProofChecks((prev) => ({
        ...prev,
        [draw.id]: {
          status: 'mismatch',
          computedHash: '',
          payload,
        },
      }));
    }
  };

  return (
    <div className="space-y-6">
      {/* Winner Announcement Banner (after a draw in this session) */}
      {lastDrawResult && lastDrawResult.fundId === fund.id && (
        <section
          role="status"
          aria-live="polite"
          className="bg-[var(--theme-primary)] text-[var(--theme-on-primary)] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div className="space-y-1">
            <p className="text-xs font-medium opacity-80">{t.lottery.winnerAnnounced}</p>
            <h2 className="text-xl sm:text-2xl font-bold">{lastDrawResult.winnerName}</h2>
            <p className="text-xs opacity-85 tabular-nums">
              {t.dashboard.cycleLabel} {formatNumber(lastDrawResult.cycleNumber, lang)} ·{' '}
              {t.dashboard.periodLabel} {formatNumber(lastDrawResult.periodNumber, lang)} ·{' '}
              {formatCurrency(lastDrawResult.potAmount, lang)}
            </p>
          </div>
          <div className="text-xs bg-black/15 rounded-xl px-3.5 py-2.5 font-mono-tabular">
            <p className="opacity-75">{t.lottery.colProof}</p>
            <p dir="ltr" className="mt-0.5 text-start">
              {lastDrawResult.proofHash.slice(0, 24)}...
            </p>
          </div>
        </section>
      )}

      {/* Draw Theater Split */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4">
            <div className="aspect-square w-full max-w-[260px] mx-auto rounded-2xl overflow-hidden border border-[var(--theme-border)] bg-[var(--theme-bg)]">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/lottery_drum_emblem_1795692137074.jpg"
                  alt={lang === 'fa' ? 'گوی قرعه‌کشی شفاف هم‌افزا' : 'Ham Afza fair lottery sphere'}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[var(--theme-primary)]/10 to-[var(--theme-accent)]/15 p-6">
                  <Award className="w-10 h-10 text-[var(--theme-primary)]" aria-hidden="true" />
                  <span className="text-sm font-semibold text-[var(--theme-ink)]">{t.nav.lottery}</span>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-8 space-y-5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--theme-primary)] font-medium">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>
                  {t.dashboard.cycleLabel} {formatNumber(fund.currentCycle, lang)} ·{' '}
                  {t.dashboard.periodLabel} {formatNumber(fund.currentPeriod, lang)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatCurrency(progress.expectedPotAmount, lang)}</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-[var(--theme-ink)]">{t.lottery.title}</h1>
              <p className="text-sm text-[var(--theme-ink-muted)] leading-relaxed">{t.lottery.subtitle}</p>
            </div>

            {/* Eligible Pool */}
            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold text-[var(--theme-ink-secondary)]">
                {t.lottery.eligibleListTitle} ({formatNumber(eligible.length, lang)})
              </h2>
              {eligible.length === 0 ? (
                <p className="text-sm text-[var(--theme-ink-muted)]">{t.lottery.noEligibleLeft}</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {eligible.map((candidate, idx) => (
                    <div
                      key={candidate.userId}
                      className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--theme-surface-soft)] border border-[var(--theme-border)] text-sm"
                    >
                      <span className="font-medium text-[var(--theme-ink)]">{candidate.name}</span>
                      <span className="text-xs text-[var(--theme-ink-subtle)] tabular-nums">
                        #{formatNumber(idx + 1, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Settlement Readiness & Draw Trigger */}
            <div className="pt-2 border-t border-[var(--theme-surface-muted)] space-y-3">
              {progress.allVerified ? (
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--theme-primary)]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t.lottery.readyToDraw}</span>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-3.5 rounded-xl bg-[var(--theme-accent)]/12 border border-[var(--theme-accent)]/35 text-xs text-[var(--theme-accent-strong)]">
                  <span>
                    {t.lottery.notReadyWarning} ({formatNumber(progress.verifiedCount, lang)} /{' '}
                    {formatNumber(progress.totalMembers, lang)}) — {t.lottery.allowIncompleteHint}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('payments')}
                    className="font-semibold text-[var(--theme-primary)] hover:underline whitespace-nowrap shrink-0 text-start"
                  >
                    {t.nav.payments}
                  </button>
                </div>
              )}

              {fund.myRole === 'admin' ? (
                !confirmOpen ? (
                  <button
                    type="button"
                    disabled={!canDraw || busyAction}
                    onClick={() => setConfirmOpen(true)}
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-sm font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    <Award className="w-4 h-4" aria-hidden="true" />
                    <span>{t.actions.runDraw}</span>
                  </button>
                ) : (
                  <div className="p-4 rounded-xl bg-[var(--theme-surface-soft)] border border-[var(--theme-border-strong)] space-y-3">
                    <div>
                      <p className="text-sm font-semibold text-[var(--theme-ink)]">
                        {t.lottery.confirmDrawTitle} {formatNumber(fund.currentPeriod, lang)}
                      </p>
                      <p className="text-xs text-[var(--theme-ink-muted)] mt-0.5">{t.lottery.confirmDrawDesc}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={handleConfirmDraw}
                        className="min-h-[44px] px-5 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60 transition-colors"
                      >
                        {t.lottery.confirmDrawBtn}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => setConfirmOpen(false)}
                        className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors"
                      >
                        {t.actions.cancel}
                      </button>
                    </div>
                  </div>
                )
              ) : (
                <div className="inline-flex items-center gap-2 text-xs text-[var(--theme-ink-muted)]">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {lang === 'fa'
                      ? 'اجرای قرعه‌کشی توسط مدیر صندوق انجام و بلافاصله برای همه ثبت می‌شود.'
                      : 'The fund admin triggers the draw; results appear here immediately for all members.'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Permanent Draw History + In-Browser SHA-256 Proof Verifier */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-[var(--theme-ink)]">{t.lottery.historyTitle}</h2>

        {fund.draws.length === 0 ? (
          <p className="text-sm text-[var(--theme-ink-muted)] py-4">{t.dashboard.noDrawsYet}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-[var(--theme-border)] text-xs font-semibold text-[var(--theme-ink-muted)]">
                  <th className="py-3 px-3 text-start">{t.lottery.colPeriod}</th>
                  <th className="py-3 px-3 text-start">{t.lottery.colWinner}</th>
                  <th className="py-3 px-3 text-start">{t.lottery.colPot}</th>
                  <th className="py-3 px-3 text-start">{t.lottery.colTime}</th>
                  <th className="py-3 px-3 text-end">{t.lottery.colProof}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--theme-surface-muted)] text-sm">
                {fund.draws.map((draw) => {
                  const isExpanded = expandedDrawId === draw.id;
                  const check = proofChecks[draw.id];

                  return (
                    <React.Fragment key={draw.id}>
                      <tr className="hover:bg-[var(--theme-surface-soft)] transition-colors">
                        <td className="py-3.5 px-3 text-xs font-medium text-[var(--theme-ink-secondary)] tabular-nums">
                          {t.dashboard.cycleLabel} {formatNumber(draw.cycleNumber, lang)} ·{' '}
                          {t.dashboard.periodLabel} {formatNumber(draw.periodNumber, lang)}
                        </td>
                        <td className="py-3.5 px-3 font-semibold text-[var(--theme-ink)]">
                          <span className="inline-flex items-center gap-2">
                            <UserAvatar
                              name={draw.winnerName}
                              avatarUrl={draw.winnerAvatarUrl}
                              size="xs"
                            />
                            <span>{draw.winnerName}</span>
                            <Award className="w-3.5 h-3.5 text-[var(--theme-accent)] shrink-0" aria-hidden="true" />
                          </span>
                        </td>
                        <td className="py-3.5 px-3 font-semibold text-[var(--theme-primary)] tabular-nums">
                          {formatCurrency(draw.potAmount, lang)}
                        </td>
                        <td className="py-3.5 px-3 text-xs text-[var(--theme-ink-muted)] tabular-nums">
                          {formatDisplayDateTime(draw.drawnAt, lang)}
                        </td>
                        <td className="py-3.5 px-3 text-end">
                          <div className="inline-flex items-center justify-end gap-2">
                            <code className="text-xs font-mono-tabular text-[var(--theme-ink-secondary)] bg-[var(--theme-surface-soft)] px-2 py-1 rounded-md border border-[var(--theme-border)]">
                              {draw.proofHash.slice(0, 12)}
                            </code>
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() => handleToggleProof(draw)}
                              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-xs font-semibold text-[var(--theme-primary)] hover:bg-[var(--theme-surface-alt)] transition-colors whitespace-nowrap"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{isExpanded ? t.lottery.hideProofBtn : t.lottery.verifyProofBtn}</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && check && (
                        <tr className="bg-[var(--theme-surface-soft)]/80">
                          <td colSpan={5} className="max-w-0 px-3 sm:px-4 py-4">
                            <div className="min-w-0 max-w-full rounded-xl border border-[var(--theme-border)] bg-[var(--theme-surface-card)] p-4 space-y-3 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                {check.status === 'matched' ? (
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--theme-primary)]">
                                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    <span>{t.lottery.proofVerifiedBadge}</span>
                                  </span>
                                ) : check.status === 'mismatch' ? (
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--theme-danger-text)]">
                                    <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    <span>{t.lottery.proofMismatchBadge}</span>
                                  </span>
                                ) : (
                                  <span className="text-[var(--theme-ink-muted)]">{t.lottery.verifyingProof}</span>
                                )}

                                <span className="text-[11px] font-mono-tabular text-[var(--theme-ink-subtle)] break-all" dir="ltr">
                                  {t.lottery.proofNonceLabel}: {draw.nonceHex}
                                </span>
                              </div>

                              <div className="space-y-1 min-w-0">
                                <p className="text-[11px] font-medium text-[var(--theme-ink-muted)]">
                                  {t.lottery.proofPayloadLabel}
                                </p>
                                <pre
                                  dir="ltr"
                                  className="p-2.5 rounded-lg bg-[var(--theme-surface-soft)] border border-[var(--theme-border)] text-[11px] font-mono-tabular text-[var(--theme-ink-secondary)] whitespace-pre-wrap break-all text-left"
                                >
                                  {check.payload}
                                </pre>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 font-mono-tabular text-[11px]" dir="ltr">
                                <div className="p-2.5 rounded-lg bg-[var(--theme-surface-soft)] border border-[var(--theme-border)] text-left break-all">
                                  <span className="block text-[var(--theme-ink-muted)] font-sans mb-0.5">
                                    Recorded SHA-256
                                  </span>
                                  <span className="text-[var(--theme-ink)]">{draw.proofHash}</span>
                                </div>
                                <div className="p-2.5 rounded-lg bg-[var(--theme-surface-soft)] border border-[var(--theme-border)] text-left break-all">
                                  <span className="block text-[var(--theme-ink-muted)] font-sans mb-0.5">
                                    Browser SHA-256
                                  </span>
                                  <span className="text-[var(--theme-primary)]">
                                    {check.computedHash || '...'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
