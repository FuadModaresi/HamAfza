import React, { useCallback, useEffect, useState } from 'react';
import {
  ArchiveRestore,
  CheckCircle2,
  KeyRound,
  Layers,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { getCopy } from '../shared/i18n';
import {
  filterSuperAdminFunds,
  formatCurrency,
  formatDisplayDateTime,
  formatNumber,
  matchesFundDeleteConfirmation,
} from '../shared/roscaRules';
import type {
  AdminAuditLog,
  AdminFundOverview,
  FundLimitRequestRecord,
  FundLimitRequestStatus,
  FundRemovalMode,
  Language,
  SuperAdminFundFilter,
  SuperAdminStatus,
} from '../shared/types';
import { BrandLogo } from './BrandLogo';
import { PasswordInput } from './PasswordInput';

interface SuperAdminConsoleProps {
  lang: Language;
  open: boolean;
  onClose: () => void;
  onFundsChanged?: () => Promise<void> | void;
}

export function SuperAdminConsole({
  lang,
  open,
  onClose,
  onFundsChanged,
}: SuperAdminConsoleProps) {
  const t = getCopy(lang);
  const sa = t.superAdmin;

  const [status, setStatus] = useState<SuperAdminStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');

  const [funds, setFunds] = useState<AdminFundOverview[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [limitRequests, setLimitRequests] = useState<FundLimitRequestRecord[]>([]);
  const [consoleTab, setConsoleTab] = useState<'funds' | 'requests'>('funds');
  const [reqFilter, setReqFilter] = useState<'all' | FundLimitRequestStatus>('all');
  const [reqApprovedLimits, setReqApprovedLimits] = useState<Record<string, string>>({});
  const [reqNotes, setReqNotes] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<SuperAdminFundFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [pendingTarget, setPendingTarget] = useState<AdminFundOverview | null>(null);
  const [removalMode, setRemovalMode] = useState<FundRemovalMode>('soft');
  const [confirmName, setConfirmName] = useState('');
  const [reason, setReason] = useState('');

  const applyConsolePayload = useCallback(
    (data: {
      funds: AdminFundOverview[];
      auditLogs: AdminAuditLog[];
      limitRequests?: FundLimitRequestRecord[];
    }) => {
      setFunds(data.funds);
      setAuditLogs(data.auditLogs);
      const nextRequests = data.limitRequests ?? [];
      setLimitRequests(nextRequests);
      setReqApprovedLimits((prev) => {
        const next = { ...prev };
        for (const r of nextRequests) {
          if (!next[r.id]) {
            next[r.id] = String(r.requestedLimit);
          }
        }
        return next;
      });
    },
    []
  );

  const loadStatusAndData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const nextStatus = await api.getSuperAdminStatus();
      setStatus(nextStatus);
      if (nextStatus.isSuperAdmin) {
        const data = await api.listSuperAdminFunds();
        applyConsolePayload(data);
      } else {
        setFunds([]);
        setAuditLogs([]);
        setLimitRequests([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setLoading(false);
    }
  }, [applyConsolePayload, t.errors.generic]);

  useEffect(() => {
    if (!open) return;
    setPasscode('');
    setConfirmPasscode('');
    setPendingTarget(null);
    setConfirmName('');
    setReason('');
    void loadStatusAndData();
  }, [open, loadStatusAndData]);

  if (!open) return null;

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (passcode.trim().length < 8) {
      setError(sa.passcodeTooShort);
      return;
    }
    if (passcode !== confirmPasscode) {
      setError(sa.passcodeMismatch);
      return;
    }

    setBusy(true);
    try {
      const res = await api.claimSuperAdmin(passcode.trim());
      setStatus(res.status);
      setPasscode('');
      setConfirmPasscode('');
      const data = await api.listSuperAdminFunds();
      applyConsolePayload(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.loginSuperAdmin(passcode);
      setStatus(res.status);
      setPasscode('');
      const data = await api.listSuperAdminFunds();
      applyConsolePayload(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  const handleLock = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.lockSuperAdmin();
      setStatus(res.status);
      setFunds([]);
      setAuditLogs([]);
      setLimitRequests([]);
      setPendingTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  const handleDecideLimitRequest = async (
    request: FundLimitRequestRecord,
    decision: 'approve' | 'reject'
  ) => {
    setError(null);
    setBusy(true);
    try {
      const rawLimit = reqApprovedLimits[request.id] ?? String(request.requestedLimit);
      const parsedLimit = Number(rawLimit);
      const res = await api.decideSuperAdminLimitRequest(request.id, {
        decision,
        approvedLimit: decision === 'approve' ? parsedLimit : undefined,
        reviewNote: reqNotes[request.id] ?? '',
      });
      setLimitRequests(res.requests);
      setAuditLogs(res.auditLogs);
      await onFundsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  const openRemovalConfirm = (fund: AdminFundOverview, defaultMode: FundRemovalMode) => {
    setPendingTarget(fund);
    setRemovalMode(fund.deletedAt ? 'hard' : defaultMode);
    setConfirmName('');
    setReason('');
    setError(null);
  };

  const handleExecuteRemoval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingTarget) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.removeFundAsSuperAdmin(pendingTarget.id, {
        mode: removalMode,
        confirmName,
        reason,
      });
      setFunds(res.funds);
      setAuditLogs(res.auditLogs);
      setPendingTarget(null);
      setConfirmName('');
      setReason('');
      await onFundsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (fund: AdminFundOverview) => {
    setError(null);
    setBusy(true);
    try {
      const res = await api.restoreFundAsSuperAdmin(fund.id);
      setFunds(res.funds);
      setAuditLogs(res.auditLogs);
      await onFundsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  const visibleFunds = filterSuperAdminFunds(funds, filter, searchQuery);
  const totalCount = funds.length;
  const archivedCount = funds.length > 0 ? funds.filter((f) => f.deletedAt !== null).length : 0;
  const activeCount = totalCount - archivedCount;
  const pendingRequestsCount = limitRequests.filter((r) => r.status === 'pending').length;
  const visibleRequests = limitRequests.filter((r) =>
    reqFilter === 'all' ? true : r.status === reqFilter
  );
  const nameMatches = pendingTarget
    ? matchesFundDeleteConfirmation(confirmName, pendingTarget.name)
    : false;

  const formatAuditAction = (action: AdminAuditLog['action']) => {
    if (action === 'soft_delete') return sa.auditActionSoftDelete;
    if (action === 'restore') return sa.auditActionRestore;
    if (action === 'hard_delete') return sa.auditActionHardDelete;
    if (action === 'approve_limit_request') return sa.auditActionApproveLimit;
    if (action === 'reject_limit_request') return sa.auditActionRejectLimit;
    return sa.auditActionClaim;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="super-admin-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-5xl glass-modal rounded-t-3xl sm:rounded-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="glass-header border-b px-5 sm:px-6 py-4 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <BrandLogo lang={lang} size="sm" />
              <span aria-hidden="true" className="text-[var(--theme-border-strong)]">
                ·
              </span>
              <div className="inline-flex items-center gap-1.5 min-w-0">
                <ShieldCheck className="w-4 h-4 text-[var(--theme-primary)] shrink-0" aria-hidden="true" />
                <h2 id="super-admin-title" className="text-sm sm:text-base font-bold text-[var(--theme-ink)] truncate">
                  {sa.title}
                </h2>
              </div>
            </div>
            <p className="text-xs text-[var(--theme-ink-muted)] truncate">{sa.subtitle}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {status?.isSuperAdmin && (
              <button
                type="button"
                disabled={busy}
                onClick={handleLock}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                <span>{sa.lockSession}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t.actions.close}
              className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[var(--theme-ink-muted)] hover:bg-[var(--theme-surface-alt)]"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] px-4 py-3 text-xs font-medium text-[var(--theme-danger-text)]"
            >
              {error}
            </div>
          )}

          {loading || !status ? (
            <div className="bg-[var(--theme-surface-card)] border border-[var(--theme-border)] rounded-2xl p-8 text-center text-sm text-[var(--theme-ink-muted)]">
              {t.auth.loading}
            </div>
          ) : !status.isSuperAdmin && !status.configuredViaEnv && !status.claimed ? (
            /* First-Run Atomic Passcode Claim */
            <form
              onSubmit={handleClaim}
              className="max-w-lg mx-auto bg-[var(--theme-surface-card)] border border-[var(--theme-border)] rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--theme-accent)]/12 text-[var(--theme-accent-strong)] flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-[var(--theme-ink)]">{sa.claimTitle}</h3>
                  <p className="text-xs text-[var(--theme-ink-muted)] leading-relaxed">{sa.claimDesc}</p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="sa-claim-passcode"
                  className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5"
                >
                  {sa.passcodeLabel}
                </label>
                <PasswordInput
                  id="sa-claim-passcode"
                  lang={lang}
                  required
                  minLength={8}
                  resetTrigger={open}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                />
              </div>

              <div>
                <label
                  htmlFor="sa-claim-confirm"
                  className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5"
                >
                  {sa.confirmPasscodeLabel}
                </label>
                <PasswordInput
                  id="sa-claim-confirm"
                  lang={lang}
                  required
                  minLength={8}
                  resetTrigger={open}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] px-4 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-sm font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60"
              >
                {sa.claimBtn}
              </button>
            </form>
          ) : !status.isSuperAdmin ? (
            /* Unlock Form */
            <form
              onSubmit={handleUnlock}
              className="max-w-md mx-auto bg-[var(--theme-surface-card)] border border-[var(--theme-border)] rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--theme-primary)]/10 text-[var(--theme-primary)] flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-[var(--theme-ink)]">{sa.unlockTitle}</h3>
                  <p className="text-xs text-[var(--theme-ink-muted)] leading-relaxed">
                    {status.configuredViaEnv ? sa.unlockDescEnv : sa.unlockDescClaimed}
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="sa-login-passcode"
                  className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5"
                >
                  {sa.passcodeLabel}
                </label>
                <PasswordInput
                  id="sa-login-passcode"
                  lang={lang}
                  required
                  resetTrigger={open}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] px-4 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-sm font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60"
              >
                {sa.unlockBtn}
              </button>
            </form>
          ) : (
            /* Unlocked Super Admin Console */
            <>
              {/* Metrics Row */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-[var(--theme-surface-card)] border border-[var(--theme-border)] rounded-2xl p-4">
                  <p className="text-xs text-[var(--theme-ink-muted)]">{sa.statTotal}</p>
                  <p className="text-2xl font-bold text-[var(--theme-ink)] mt-1 tabular-nums">
                    {formatNumber(totalCount, lang)}
                  </p>
                </div>
                <div className="bg-[var(--theme-surface-card)] border border-[var(--theme-border)] rounded-2xl p-4">
                  <p className="text-xs text-[var(--theme-ink-muted)]">{sa.statActive}</p>
                  <p className="text-2xl font-bold text-[var(--theme-primary)] mt-1 tabular-nums">
                    {formatNumber(activeCount, lang)}
                  </p>
                </div>
                <div className="bg-[var(--theme-surface-card)] border border-[var(--theme-border)] rounded-2xl p-4">
                  <p className="text-xs text-[var(--theme-ink-muted)]">{sa.statArchived}</p>
                  <p className="text-2xl font-bold text-[var(--theme-accent-strong)] mt-1 tabular-nums">
                    {formatNumber(archivedCount, lang)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConsoleTab('requests')}
                  className="text-start bg-[var(--theme-surface-card)] border border-[var(--theme-border)] hover:border-[var(--theme-primary)]/45 rounded-2xl p-4 transition-colors"
                >
                  <p className="text-xs text-[var(--theme-ink-muted)]">{sa.statPendingRequests}</p>
                  <p className="text-2xl font-bold text-[var(--theme-primary)] mt-1 tabular-nums">
                    {formatNumber(pendingRequestsCount, lang)}
                  </p>
                </button>
              </div>

              {/* Primary Console Section Tabs */}
              <div
                role="tablist"
                aria-label={sa.title}
                className="inline-flex p-1 bg-[var(--theme-surface-muted)] rounded-xl"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={consoleTab === 'funds'}
                  onClick={() => setConsoleTab('funds')}
                  className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    consoleTab === 'funds'
                      ? 'bg-[var(--theme-surface-card)] text-[var(--theme-ink)] shadow-xs'
                      : 'text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)]'
                  }`}
                >
                  {sa.tabFunds}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={consoleTab === 'requests'}
                  onClick={() => setConsoleTab('requests')}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    consoleTab === 'requests'
                      ? 'bg-[var(--theme-surface-card)] text-[var(--theme-ink)] shadow-xs'
                      : 'text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                  <span>{sa.tabRequests}</span>
                  {pendingRequestsCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-md bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-[11px] font-bold tabular-nums">
                      {formatNumber(pendingRequestsCount, lang)}
                    </span>
                  )}
                </button>
              </div>

              {/* Confirmation Panel when removing/purging */}
              {pendingTarget && (
                <form
                  onSubmit={handleExecuteRemoval}
                  className="bg-[var(--theme-surface-card)] border-2 border-[var(--theme-danger-border)] rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[var(--theme-danger-bg)] text-[var(--theme-danger-text)] flex items-center justify-center shrink-0">
                        <ShieldAlert className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-[var(--theme-ink)]">{sa.confirmModalTitle}</h3>
                        <p className="text-xs text-[var(--theme-ink-muted)] mt-0.5">
                          {sa.confirmTargetLabel}{' '}
                          <span className="font-bold text-[var(--theme-ink)]">{pendingTarget.name}</span>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingTarget(null)}
                      className="text-xs font-semibold text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)] min-h-[36px] px-2"
                    >
                      {t.actions.cancel}
                    </button>
                  </div>

                  {!pendingTarget.deletedAt && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[var(--theme-ink-secondary)]">{sa.modeLabel}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setRemovalMode('soft')}
                          className={`text-start p-3.5 rounded-xl border transition-colors ${
                            removalMode === 'soft'
                              ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)]/10'
                              : 'border-[var(--theme-border)] bg-[var(--theme-surface-soft)] hover:bg-[var(--theme-surface-alt)]'
                          }`}
                        >
                          <p className="text-xs font-bold text-[var(--theme-ink)]">{sa.modeSoftTitle}</p>
                          <p className="text-[11px] text-[var(--theme-ink-muted)] mt-1 leading-relaxed">
                            {sa.modeSoftDesc}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => setRemovalMode('hard')}
                          className={`text-start p-3.5 rounded-xl border transition-colors ${
                            removalMode === 'hard'
                              ? 'border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)]'
                              : 'border-[var(--theme-border)] bg-[var(--theme-surface-soft)] hover:bg-[var(--theme-surface-alt)]'
                          }`}
                        >
                          <p className="text-xs font-bold text-[var(--theme-danger-text)]">{sa.modeHardTitle}</p>
                          <p className="text-[11px] text-[var(--theme-ink-muted)] mt-1 leading-relaxed">
                            {sa.modeHardDesc}
                          </p>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="sa-confirm-name"
                        className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5"
                      >
                        {sa.typeExactNameLabel}{' '}
                        <span className="font-bold text-[var(--theme-ink)]">{pendingTarget.name}</span>
                      </label>
                      <input
                        id="sa-confirm-name"
                        type="text"
                        required
                        value={confirmName}
                        onChange={(e) => setConfirmName(e.target.value)}
                        placeholder={pendingTarget.name}
                        className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-danger-solid)] focus:bg-[var(--theme-surface-card)]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sa-removal-reason"
                        className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5"
                      >
                        {sa.reasonLabel}
                      </label>
                      <input
                        id="sa-removal-reason"
                        type="text"
                        maxLength={300}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder={sa.reasonPlaceholder}
                        className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setPendingTarget(null)}
                      className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-border-strong)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]"
                    >
                      {t.actions.cancel}
                    </button>
                    <button
                      type="submit"
                      disabled={busy || !nameMatches}
                      className={`min-h-[44px] px-5 rounded-xl text-xs font-semibold disabled:opacity-45 ${
                        removalMode === 'hard'
                          ? 'bg-[var(--theme-danger-solid)] text-white hover:bg-[var(--theme-danger-solid-hover)]'
                          : 'bg-[var(--theme-primary)] text-[var(--theme-on-primary)] hover:bg-[var(--theme-primary-hover)]'
                      }`}
                    >
                      {removalMode === 'hard' ? sa.confirmHardAction : sa.confirmSoftAction}
                    </button>
                  </div>
                </form>
              )}

              {consoleTab === 'requests' ? (
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div
                      role="tablist"
                      aria-label={sa.tabRequests}
                      className="inline-flex p-1 bg-[var(--theme-surface-muted)] rounded-xl"
                    >
                      {(
                        [
                          ['all', sa.reqFilterAll],
                          ['pending', sa.reqFilterPending],
                          ['approved', sa.reqFilterApproved],
                          ['rejected', sa.reqFilterRejected],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          role="tab"
                          aria-selected={reqFilter === key}
                          onClick={() => setReqFilter(key)}
                          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                            reqFilter === key
                              ? 'bg-[var(--theme-surface-card)] text-[var(--theme-ink)] shadow-xs'
                              : 'text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {visibleRequests.length === 0 ? (
                    <div className="bg-[var(--theme-surface-card)] border border-[var(--theme-border)] rounded-2xl p-8 text-center text-sm text-[var(--theme-ink-muted)]">
                      {sa.reqEmpty}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {visibleRequests.map((reqItem) => {
                        const isPending = reqItem.status === 'pending';
                        const isApproved = reqItem.status === 'approved';
                        return (
                          <article
                            key={reqItem.id}
                            className="bg-[var(--theme-surface-card)] border border-[var(--theme-border)] rounded-2xl p-4 sm:p-5 space-y-3.5"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-sm font-bold text-[var(--theme-ink)]">
                                    {reqItem.userName}
                                  </h3>
                                  <span
                                    className="text-xs text-[var(--theme-ink-muted)] font-mono-tabular"
                                    dir="ltr"
                                  >
                                    {reqItem.userEmail}
                                  </span>
                                </div>
                                <p className="text-xs text-[var(--theme-ink-secondary)] tabular-nums">
                                  {sa.reqColRequested}:{' '}
                                  <strong className="text-[var(--theme-ink)]">
                                    {formatNumber(reqItem.requestedLimit, lang)}
                                  </strong>{' '}
                                  ({formatNumber(reqItem.currentActiveFunds, lang)} /{' '}
                                  {formatNumber(reqItem.currentMaxFunds, lang)}) ·{' '}
                                  {formatDisplayDateTime(reqItem.createdAt, lang)}
                                </p>
                              </div>

                              <span
                                className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap self-start ${
                                  isPending
                                    ? 'bg-[var(--theme-accent)]/14 text-[var(--theme-accent-strong)]'
                                    : isApproved
                                      ? 'bg-[var(--theme-primary)]/12 text-[var(--theme-primary)]'
                                      : 'bg-[var(--theme-danger-bg)] text-[var(--theme-danger-text)]'
                                }`}
                              >
                                {isPending
                                  ? sa.reqStatusPending
                                  : isApproved
                                    ? sa.reqStatusApproved
                                    : sa.reqStatusRejected}
                              </span>
                            </div>

                            <div className="rounded-xl bg-[var(--theme-surface-soft)] border border-[var(--theme-border)] px-3.5 py-2.5 text-xs text-[var(--theme-ink)] leading-relaxed">
                              {reqItem.reason}
                            </div>

                            {isPending ? (
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1 items-end">
                                <div className="sm:col-span-3">
                                  <label
                                    htmlFor={`req-limit-${reqItem.id}`}
                                    className="block text-[11px] font-medium text-[var(--theme-ink-muted)] mb-1"
                                  >
                                    {sa.reqApprovedLimitLabel}
                                  </label>
                                  <input
                                    id={`req-limit-${reqItem.id}`}
                                    type="number"
                                    min={2}
                                    max={100}
                                    dir="ltr"
                                    value={
                                      reqApprovedLimits[reqItem.id] ??
                                      String(reqItem.requestedLimit)
                                    }
                                    onChange={(e) =>
                                      setReqApprovedLimits((prev) => ({
                                        ...prev,
                                        [reqItem.id]: e.target.value,
                                      }))
                                    }
                                    className="w-full h-10 px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] font-mono-tabular text-left focus:outline-none focus:border-[var(--theme-primary)]"
                                  />
                                </div>

                                <div className="sm:col-span-5">
                                  <label
                                    htmlFor={`req-note-${reqItem.id}`}
                                    className="block text-[11px] font-medium text-[var(--theme-ink-muted)] mb-1"
                                  >
                                    {sa.reqNotePlaceholder}
                                  </label>
                                  <input
                                    id={`req-note-${reqItem.id}`}
                                    type="text"
                                    maxLength={300}
                                    value={reqNotes[reqItem.id] ?? ''}
                                    onChange={(e) =>
                                      setReqNotes((prev) => ({
                                        ...prev,
                                        [reqItem.id]: e.target.value,
                                      }))
                                    }
                                    placeholder={sa.reqNotePlaceholder}
                                    className="w-full h-10 px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-xs text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-primary)]"
                                  />
                                </div>

                                <div className="sm:col-span-4 flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleDecideLimitRequest(reqItem, 'reject')}
                                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] text-xs font-semibold text-[var(--theme-danger-text)] hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>{sa.reqRejectBtn}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleDecideLimitRequest(reqItem, 'approve')}
                                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>{sa.reqApproveBtn}</span>
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--theme-ink-muted)] pt-1 border-t border-[var(--theme-surface-muted)]">
                                <span>
                                  {isApproved && reqItem.approvedLimit !== null
                                    ? `${sa.reqApprovedLimitLabel}: ${formatNumber(reqItem.approvedLimit, lang)}`
                                    : sa.reqStatusRejected}
                                  {reqItem.reviewNote ? ` · ${reqItem.reviewNote}` : ''}
                                </span>
                                {reqItem.reviewedAt && (
                                  <span className="tabular-nums">
                                    {formatDisplayDateTime(reqItem.reviewedAt, lang)}
                                  </span>
                                )}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              ) : (
                <>
                  {/* Search & Filter */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1">
                      <Search
                        className="w-4 h-4 text-[var(--theme-ink-subtle)] absolute top-1/2 -translate-y-1/2 start-3.5"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={sa.searchPlaceholder}
                        aria-label={sa.searchPlaceholder}
                        className="w-full h-11 ps-10 pe-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-sm text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-primary)]"
                      />
                    </div>

                    <div
                      role="tablist"
                      aria-label={sa.colState}
                      className="inline-flex p-1 bg-[var(--theme-surface-muted)] rounded-xl shrink-0"
                    >
                      {(
                        [
                          ['all', sa.filterAll],
                          ['active', sa.filterActive],
                          ['archived', sa.filterArchived],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          role="tab"
                          aria-selected={filter === key}
                          onClick={() => setFilter(key)}
                          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                            filter === key
                              ? 'bg-[var(--theme-surface-card)] text-[var(--theme-ink)] shadow-xs'
                              : 'text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Funds Directory */}
                  {visibleFunds.length === 0 ? (
                    <div className="bg-[var(--theme-surface-card)] border border-[var(--theme-border)] rounded-2xl p-8 text-center text-sm text-[var(--theme-ink-muted)]">
                      {sa.noFundsMatch}
                    </div>
                  ) : (
                    <>
                      {/* Desktop Table */}
                      <div className="hidden lg:block bg-[var(--theme-surface-card)] border border-[var(--theme-border)] rounded-2xl overflow-hidden">
                        <table className="w-full text-sm">
                          <thead className="bg-[var(--theme-surface-soft)] border-b border-[var(--theme-border)] text-xs font-semibold text-[var(--theme-ink-muted)]">
                            <tr>
                              <th className="text-start py-3.5 px-4">{sa.colFund}</th>
                              <th className="text-start py-3.5 px-4">{sa.colAdmin}</th>
                              <th className="text-start py-3.5 px-4">{sa.colMembers}</th>
                              <th className="text-start py-3.5 px-4">{sa.colDraws}</th>
                              <th className="text-start py-3.5 px-4">{sa.colState}</th>
                              <th className="text-end py-3.5 px-4">{sa.colActions}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--theme-surface-muted)]">
                            {visibleFunds.map((f) => {
                              const isArchived = f.deletedAt !== null;
                              return (
                                <tr key={f.id} className="hover:bg-[var(--theme-surface-soft)]">
                                  <td className="py-3.5 px-4">
                                    <p className="font-semibold text-[var(--theme-ink)]">{f.name}</p>
                                    <p className="text-xs font-mono-tabular text-[var(--theme-ink-muted)] mt-0.5">
                                      <span dir="ltr">{f.inviteCode}</span>
                                    </p>
                                  </td>
                                  <td className="py-3.5 px-4">
                                    <p className="text-xs font-medium text-[var(--theme-ink)]">{f.adminName}</p>
                                    <p className="text-[11px] text-[var(--theme-ink-muted)]">
                                      <span dir="ltr">{f.adminEmail}</span>
                                    </p>
                                  </td>
                                  <td className="py-3.5 px-4 tabular-nums">
                                    <p className="text-xs font-semibold text-[var(--theme-ink)]">
                                      {formatNumber(f.memberCount, lang)}/{formatNumber(f.maxMembers, lang)}
                                    </p>
                                    <p className="text-[11px] text-[var(--theme-ink-muted)]">
                                      {formatCurrency(f.contributionAmount, lang)}
                                    </p>
                                  </td>
                                  <td className="py-3.5 px-4 tabular-nums text-xs text-[var(--theme-ink-secondary)]">
                                    {formatNumber(f.drawCount, lang)}
                                  </td>
                                  <td className="py-3.5 px-4">
                                    <span
                                      className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap ${
                                        isArchived
                                          ? 'bg-[var(--theme-accent)]/14 text-[var(--theme-accent-strong)]'
                                          : 'bg-[var(--theme-primary)]/12 text-[var(--theme-primary)]'
                                      }`}
                                    >
                                      {isArchived ? sa.stateArchived : sa.stateActive}
                                    </span>
                                  </td>
                                  <td className="py-3.5 px-4 text-end">
                                    <div className="inline-flex items-center gap-2">
                                      {isArchived ? (
                                        <>
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => handleRestore(f)}
                                            className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg border border-[var(--theme-primary)]/35 bg-[var(--theme-primary)]/10 text-xs font-semibold text-[var(--theme-primary)] hover:bg-[var(--theme-primary)]/15 whitespace-nowrap"
                                          >
                                            <ArchiveRestore className="w-3.5 h-3.5" aria-hidden="true" />
                                            <span>{sa.restoreBtn}</span>
                                          </button>
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => openRemovalConfirm(f, 'hard')}
                                            className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] text-xs font-semibold text-[var(--theme-danger-text)] hover:opacity-90 whitespace-nowrap"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                            <span>{sa.purgeBtn}</span>
                                          </button>
                                        </>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => openRemovalConfirm(f, 'soft')}
                                          className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] text-xs font-semibold text-[var(--theme-danger-text)] hover:opacity-90 whitespace-nowrap"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                          <span>{sa.removeBtn}</span>
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Card List */}
                      <div className="lg:hidden space-y-3">
                        {visibleFunds.map((f) => {
                          const isArchived = f.deletedAt !== null;
                          return (
                            <article
                              key={f.id}
                              className="bg-[var(--theme-surface-card)] border border-[var(--theme-border)] rounded-2xl p-4 space-y-3"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <h3 className="text-sm font-bold text-[var(--theme-ink)] truncate">{f.name}</h3>
                                  <p className="text-xs text-[var(--theme-ink-muted)] mt-0.5">
                                    {f.adminName} · <span className="font-mono-tabular" dir="ltr">{f.inviteCode}</span>
                                  </p>
                                </div>
                                <span
                                  className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                                    isArchived
                                      ? 'bg-[var(--theme-accent)]/14 text-[var(--theme-accent-strong)]'
                                      : 'bg-[var(--theme-primary)]/12 text-[var(--theme-primary)]'
                                  }`}
                                >
                                  {isArchived ? sa.stateArchived : sa.stateActive}
                                </span>
                              </div>

                              <div className="flex items-center justify-between text-xs text-[var(--theme-ink-secondary)] tabular-nums pt-1 border-t border-[var(--theme-surface-muted)]">
                                <span>{formatCurrency(f.contributionAmount, lang)}</span>
                                <span>
                                  {formatNumber(f.memberCount, lang)}/{formatNumber(f.maxMembers, lang)} ·{' '}
                                  {formatNumber(f.drawCount, lang)} {sa.colDraws}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                {isArchived ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleRestore(f)}
                                      className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-[var(--theme-primary)]/35 bg-[var(--theme-primary)]/10 text-xs font-semibold text-[var(--theme-primary)]"
                                    >
                                      <ArchiveRestore className="w-4 h-4" aria-hidden="true" />
                                      <span>{sa.restoreBtn}</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => openRemovalConfirm(f, 'hard')}
                                      className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] text-xs font-semibold text-[var(--theme-danger-text)]"
                                    >
                                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                                      <span>{sa.purgeBtn}</span>
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => openRemovalConfirm(f, 'soft')}
                                    className="w-full inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] text-xs font-semibold text-[var(--theme-danger-text)]"
                                  >
                                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                                    <span>{sa.removeBtn}</span>
                                  </button>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </>
                  )}
                </>
              )}

              {/* Audit Logs */}
              <section className="bg-[var(--theme-surface-card)] border border-[var(--theme-border)] rounded-2xl p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-bold text-[var(--theme-ink)]">{sa.auditTitle}</h3>
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-[var(--theme-ink-muted)]">{sa.auditEmpty}</p>
                ) : (
                  <div className="divide-y divide-[var(--theme-surface-muted)]">
                    {auditLogs.slice(0, 12).map((log) => (
                      <div
                        key={log.id}
                        className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[var(--theme-ink)]">
                            {formatAuditAction(log.action)}
                          </span>{' '}
                          <span className="text-[var(--theme-ink-secondary)]">— {log.targetFundName}</span>
                          {log.reason && (
                            <span className="text-[var(--theme-ink-muted)]"> ({log.reason})</span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--theme-ink-subtle)] tabular-nums shrink-0">
                          {formatDisplayDateTime(log.createdAt, lang)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
