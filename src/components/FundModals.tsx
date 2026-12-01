import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { getCopy } from '../shared/i18n';
import {
  caretIndexAfterFormatting,
  formatTomanInput,
  matchesFundDeleteConfirmation,
  parseTomanInput,
} from '../shared/roscaRules';
import type { FundPeriod, Language } from '../shared/types';

interface CreateFundModalProps {
  lang: Language;
  open: boolean;
  onClose: () => void;
  onCreate: (payload: {
    name: string;
    description: string;
    contributionAmount: number;
    period: FundPeriod;
    startDate: string;
    maxMembers: number;
  }) => Promise<void>;
}

export function CreateFundModal({ lang, open, onClose, onCreate }: CreateFundModalProps) {
  const t = getCopy(lang);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState(() => formatTomanInput('3000000'));
  const [period, setPeriod] = useState<FundPeriod>('monthly');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [maxMembers, setMaxMembers] = useState('6');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const raw = inputEl.value;
    const caretPos = inputEl.selectionStart ?? raw.length;
    const formatted = formatTomanInput(raw);
    const nextCaret = caretIndexAfterFormatting(raw.slice(0, caretPos), formatted);
    setAmount(formatted);
    window.requestAnimationFrame(() => {
      if (document.activeElement === inputEl) {
        inputEl.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const numAmount = Number(parseTomanInput(amount));
    const numMembers = Number(maxMembers);

    if (!name.trim() || !Number.isFinite(numAmount) || numAmount < 10000 || numMembers < 2) {
      setError(t.errors.requiredFields);
      return;
    }

    setBusy(true);
    try {
      await onCreate({
        name: name.trim(),
        description: description.trim(),
        contributionAmount: numAmount,
        period,
        startDate,
        maxMembers: numMembers,
      });
      setName('');
      setDescription('');
      onClose();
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
      aria-labelledby="create-fund-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg glass-modal rounded-t-3xl sm:rounded-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="sm:hidden w-10 h-1.5 bg-[var(--theme-border-strong)] rounded-full mx-auto -mt-2 mb-1" />
        <div className="flex items-center justify-between gap-4">
          <h2 id="create-fund-title" className="text-lg font-bold text-[var(--theme-ink)]">
            {t.modals.createTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.actions.close}
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[var(--theme-ink-muted)] hover:bg-[var(--theme-surface-alt)]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="fund-name" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
              {t.modals.fundName}
            </label>
            <input
              id="fund-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.modals.fundNamePlaceholder}
              className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
            />
          </div>

          <div>
            <label htmlFor="fund-desc" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
              {t.modals.fundDesc}
            </label>
            <input
              id="fund-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.modals.fundDescPlaceholder}
              className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="fund-amount" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
                {t.modals.amount}
              </label>
              <input
                id="fund-amount"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                required
                dir="ltr"
                placeholder="3,000,000"
                value={amount}
                onChange={handleAmountChange}
                className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] font-mono-tabular text-left focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
              />
            </div>

            <div>
              <label htmlFor="fund-period" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
                {t.modals.period}
              </label>
              <select
                id="fund-period"
                value={period}
                onChange={(e) => setPeriod(e.target.value as FundPeriod)}
                className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
              >
                <option value="monthly">{t.dashboard.monthly}</option>
                <option value="weekly">{t.dashboard.weekly}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="fund-start" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
                {t.modals.startDate}
              </label>
              <input
                id="fund-start"
                type="date"
                required
                dir="ltr"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] font-mono-tabular text-left focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
              />
            </div>

            <div>
              <label htmlFor="fund-max" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
                {t.modals.maxMembers}
              </label>
              <input
                id="fund-max"
                type="number"
                required
                min={2}
                max={50}
                dir="ltr"
                value={maxMembers}
                onChange={(e) => setMaxMembers(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] font-mono-tabular text-left focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
              />
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-xl bg-[var(--theme-danger-bg)] border border-[var(--theme-danger-border)] px-3.5 py-2.5 text-xs text-[var(--theme-danger-text)]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-border-strong)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]"
            >
              {t.actions.cancel}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-5 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60"
            >
              {t.actions.createFund}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface JoinFundModalProps {
  lang: Language;
  open: boolean;
  initialCode?: string;
  onClose: () => void;
  onJoin: (inviteCode: string) => Promise<void>;
}

export function JoinFundModal({
  lang,
  open,
  initialCode = '',
  onClose,
  onJoin,
}: JoinFundModalProps) {
  const t = getCopy(lang);
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (initialCode) setCode(initialCode);
  }, [initialCode]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!code.trim()) {
      setError(t.errors.requiredFields);
      return;
    }
    setBusy(true);
    try {
      await onJoin(code.trim());
      setCode('');
      onClose();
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
      aria-labelledby="join-fund-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md glass-modal rounded-t-3xl sm:rounded-2xl p-6 space-y-5">
        <div className="sm:hidden w-10 h-1.5 bg-[var(--theme-border-strong)] rounded-full mx-auto -mt-2 mb-1" />
        <div className="flex items-center justify-between gap-4">
          <h2 id="join-fund-title" className="text-lg font-bold text-[var(--theme-ink)]">
            {t.modals.joinTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.actions.close}
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[var(--theme-ink-muted)] hover:bg-[var(--theme-surface-alt)]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="invite-code" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
              {t.modals.inviteCodeInput}
            </label>
            <input
              id="invite-code"
              type="text"
              required
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t.modals.inviteCodePlaceholder}
              className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] font-mono-tabular text-left focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-xl bg-[var(--theme-danger-bg)] border border-[var(--theme-danger-border)] px-3.5 py-2.5 text-xs text-[var(--theme-danger-text)]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-border-strong)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]"
            >
              {t.actions.cancel}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-5 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60"
            >
              {t.actions.joinFund}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DeleteFundModalProps {
  lang: Language;
  fund: { id: string; name: string } | null;
  onClose: () => void;
  onConfirmDelete: (fundId: string, confirmName: string) => Promise<void>;
}

export function DeleteFundModal({
  lang,
  fund,
  onClose,
  onConfirmDelete,
}: DeleteFundModalProps) {
  const t = getCopy(lang);
  const copy = t.deleteFundModal;
  const [confirmName, setConfirmName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmName('');
    setError(null);
    setBusy(false);
  }, [fund?.id]);

  if (!fund) return null;

  const isMatched = matchesFundDeleteConfirmation(confirmName, fund.name);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMatched) return;
    setError(null);
    setBusy(true);
    try {
      await onConfirmDelete(fund.id, confirmName);
      onClose();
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
      aria-labelledby="delete-fund-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md glass-modal rounded-t-3xl sm:rounded-2xl p-6 space-y-4">
        <div className="sm:hidden w-10 h-1.5 bg-[var(--theme-border-strong)] rounded-full mx-auto -mt-2 mb-1" />
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[var(--theme-danger-bg)] border border-[var(--theme-danger-border)] text-[var(--theme-danger-text)] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </span>
            <h2 id="delete-fund-title" className="text-base sm:text-lg font-bold text-[var(--theme-ink)]">
              {copy.title}
            </h2>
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

        <p className="text-xs sm:text-sm text-[var(--theme-ink-muted)] leading-relaxed">
          {copy.desc}
        </p>

        <div className="rounded-xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--theme-danger-text)]">
          {fund.name}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="delete-fund-confirm-input"
              className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5"
            >
              {copy.confirmLabel}
            </label>
            <input
              id="delete-fund-confirm-input"
              type="text"
              required
              autoComplete="off"
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              placeholder={copy.confirmPlaceholder}
              className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-danger-solid)] focus:bg-[var(--theme-surface-card)]"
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

          <div className="flex items-center justify-end gap-2.5">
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
              disabled={busy || !isMatched}
              className="min-h-[42px] px-5 rounded-xl bg-[var(--theme-danger-solid)] text-white text-xs font-semibold hover:bg-[var(--theme-danger-solid-hover)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              {busy ? t.actions.deleting : copy.confirmBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
