import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Layers,
  Plus,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { getCopy } from '../shared/i18n';
import {
  formatDisplayDateTime,
  formatNumber,
  MAX_FUND_LIMIT_REQUEST,
  MAX_LIMIT_REQUEST_REASON_LEN,
  validateFundLimitRequestInput,
} from '../shared/roscaRules';
import type { Language, UserFundQuota } from '../shared/types';

interface FundLimitRequestModalProps {
  lang: Language;
  open: boolean;
  quota: UserFundQuota | null;
  triggeredByLimitReached: boolean;
  onClose: () => void;
  onQuotaUpdated: (nextQuota: UserFundQuota) => void;
  onProceedCreateFund: () => void;
}

export function FundLimitRequestModal({
  lang,
  open,
  quota,
  triggeredByLimitReached,
  onClose,
  onQuotaUpdated,
  onProceedCreateFund,
}: FundLimitRequestModalProps) {
  const t = getCopy(lang);
  const fl = t.fundLimit;

  const currentMax = quota?.maxFunds ?? 1;
  const [requestedLimit, setRequestedLimit] = useState<string>(() =>
    String(Math.min(MAX_FUND_LIMIT_REQUEST, currentMax + 2))
  );
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setJustSubmitted(false);
    setRequestedLimit(String(Math.min(MAX_FUND_LIMIT_REQUEST, (quota?.maxFunds ?? 1) + 2)));
  }, [open, quota?.maxFunds]);

  if (!open) return null;

  const latest = quota?.latestRequest ?? null;
  const isPending = latest?.status === 'pending';
  const isApprovedAndCanCreate =
    latest?.status === 'approved' && Boolean(quota?.canCreateMore) && !isPending;
  const isRejected = latest?.status === 'rejected' && !isPending;

  const activeFunds = quota?.activeAdminFunds ?? 0;
  const usagePct =
    quota && quota.maxFunds > 0
      ? Math.min(100, Math.round((activeFunds / quota.maxFunds) * 100))
      : 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validation = validateFundLimitRequestInput({
      requestedLimit: Number(requestedLimit),
      reason,
      currentLimit: currentMax,
    });

    if (!validation.ok) {
      if (validation.errorCode === 'REASON_TOO_SHORT' || validation.errorCode === 'REASON_TOO_LONG') {
        setError(fl.validationReason);
      } else {
        setError(fl.validationLimit);
      }
      return;
    }

    setBusy(true);
    try {
      const res = await api.submitFundLimitRequest({
        requestedLimit: validation.requestedLimit,
        reason: validation.reason,
      });
      onQuotaUpdated(res.quota);
      setReason('');
      setJustSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="fund-limit-request-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg glass-modal rounded-t-3xl sm:rounded-2xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="sm:hidden w-10 h-1.5 bg-[var(--theme-border-strong)] rounded-full mx-auto -mt-2 mb-1" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--theme-primary)]/12 text-[var(--theme-primary)] flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="fund-limit-request-title"
                className="text-base sm:text-lg font-bold text-[var(--theme-ink)]"
              >
                {fl.panelTitle}
              </h2>
              <p className="text-xs text-[var(--theme-ink-muted)] mt-0.5 leading-relaxed">
                {fl.panelSubtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.actions.close}
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--theme-ink-muted)] hover:bg-[var(--theme-surface-alt)] shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Current Quota Summary */}
        {quota && (
          <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-surface-soft)] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[var(--theme-ink-secondary)]">
                {fl.currentUsageLabel}
              </span>
              <span className="font-bold text-[var(--theme-ink)] tabular-nums">
                {quota.isUnlimited
                  ? fl.unlimitedBadge
                  : `${formatNumber(activeFunds, lang)} ${fl.usageOf} ${formatNumber(quota.maxFunds, lang)} ${fl.fundsUnit} · ${
                      quota.maxFunds > 1 ? fl.approvedPlanBadge : fl.freePlanBadge
                    }`}
              </span>
            </div>
            {!quota.isUnlimited && (
              <div className="h-1.5 w-full rounded-full bg-[var(--theme-surface-muted)] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    quota.canCreateMore ? 'bg-[var(--theme-primary)]' : 'bg-[var(--theme-accent-strong)]'
                  }`}
                  style={{ width: `${usagePct}%` }}
                />
              </div>
            )}
          </div>
        )}

        {/* Limit Reached Context Banner */}
        {triggeredByLimitReached && !quota?.canCreateMore && !isPending && (
          <div className="rounded-xl border border-[var(--theme-accent)]/40 bg-[var(--theme-accent)]/10 px-3.5 py-3 flex items-start gap-2.5 text-xs text-[var(--theme-ink)]">
            <AlertCircle
              className="w-4 h-4 text-[var(--theme-accent-strong)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="leading-relaxed">{fl.limitReachedBanner}</span>
          </div>
        )}

        {/* Just Submitted Confirmation */}
        {justSubmitted && (
          <div
            role="status"
            className="rounded-xl border border-[var(--theme-primary)]/35 bg-[var(--theme-primary)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--theme-primary)]"
          >
            {fl.submitSuccessNotice}
          </div>
        )}

        {/* Waiting for Super Admin Approval State */}
        {isPending && latest && (
          <div className="rounded-2xl border border-[var(--theme-accent)]/45 bg-[var(--theme-surface-card)] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--theme-accent)]/14 text-[var(--theme-accent-strong)] flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[var(--theme-ink)]">{fl.pendingTitle}</h3>
                <p className="text-xs text-[var(--theme-ink-muted)] leading-relaxed">
                  {fl.pendingDesc}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[var(--theme-surface-soft)] border border-[var(--theme-border)] p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--theme-ink-muted)]">{fl.pendingRequestedLabel}</span>
                <span className="font-bold text-[var(--theme-ink)] tabular-nums">
                  {formatNumber(latest.requestedLimit, lang)} {fl.fundsUnit}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--theme-ink-muted)]">{fl.pendingSubmittedAt}</span>
                <span className="font-medium text-[var(--theme-ink-secondary)] tabular-nums">
                  {formatDisplayDateTime(latest.createdAt, lang)}
                </span>
              </div>
              <div className="pt-1.5 border-t border-[var(--theme-surface-muted)]">
                <p className="text-[11px] text-[var(--theme-ink-muted)] mb-1">{fl.pendingYourReason}</p>
                <p className="text-xs text-[var(--theme-ink)] leading-relaxed">{latest.reason}</p>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-5 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)]"
              >
                {t.actions.close}
              </button>
            </div>
          </div>
        )}

        {/* Approved Banner */}
        {isApprovedAndCanCreate && (
          <div className="rounded-2xl border border-[var(--theme-primary)]/35 bg-[var(--theme-primary)]/8 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-[var(--theme-primary)] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 flex-1 min-w-0">
                <h3 className="text-sm font-bold text-[var(--theme-ink)]">{fl.approvedBannerTitle}</h3>
                <p className="text-xs text-[var(--theme-ink-muted)] leading-relaxed">
                  {fl.approvedBannerDesc}
                </p>
                {latest?.reviewNote && (
                  <p className="text-xs text-[var(--theme-ink-secondary)] pt-1">
                    {fl.rejectedNoteLabel}: {latest.reviewNote}
                  </p>
                )}
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onProceedCreateFund();
                }}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] whitespace-nowrap"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>{t.actions.createFund}</span>
              </button>
            </div>
          </div>
        )}

        {/* Rejected Feedback Banner */}
        {isRejected && latest && (
          <div className="rounded-xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] p-3.5 space-y-1 text-xs text-[var(--theme-danger-text)]">
            <div className="flex items-center gap-2 font-bold">
              <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{fl.rejectedBannerTitle}</span>
            </div>
            {latest.reviewNote && (
              <p className="leading-relaxed">
                {fl.rejectedNoteLabel}: {latest.reviewNote}
              </p>
            )}
          </div>
        )}

        {/* Request Form (shown whenever user is not currently pending and not unlimited) */}
        {!isPending && !quota?.isUnlimited && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="requested-fund-limit"
                className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5"
              >
                {fl.requestedLimitLabel}
              </label>
              <input
                id="requested-fund-limit"
                type="number"
                required
                min={currentMax + 1}
                max={MAX_FUND_LIMIT_REQUEST}
                dir="ltr"
                value={requestedLimit}
                onChange={(e) => setRequestedLimit(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] font-mono-tabular text-left focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
              />
            </div>

            <div>
              <label
                htmlFor="limit-request-reason"
                className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5"
              >
                {fl.reasonLabel}
              </label>
              <textarea
                id="limit-request-reason"
                required
                rows={3}
                maxLength={MAX_LIMIT_REQUEST_REASON_LEN}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={fl.reasonPlaceholder}
                className="w-full p-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)] resize-y"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-[var(--theme-danger-bg)] border border-[var(--theme-danger-border)] px-3.5 py-2.5 text-xs text-[var(--theme-danger-text)]"
              >
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="min-h-[42px] px-4 rounded-xl border border-[var(--theme-border-strong)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]"
              >
                {t.actions.cancel}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-5 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{busy ? fl.submittingBtn : fl.submitRequestBtn}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
