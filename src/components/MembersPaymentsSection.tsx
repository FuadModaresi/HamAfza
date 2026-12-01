import React, { useMemo, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Link2,
  RefreshCw,
  ShieldAlert,
  Ticket,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { getCopy } from '../shared/i18n';
import { countOpenMemberSlots, formatNumber } from '../shared/roscaRules';
import type {
  FundDetail,
  FundMemberDetail,
  Language,
  MemberDisplayStatus,
  MemberInviteRecord,
  UserProfile,
} from '../shared/types';
import { UserAvatar } from './UserAvatar';

interface MembersPaymentsSectionProps {
  lang: Language;
  user: UserProfile;
  fund: FundDetail;
  busyAction: boolean;
  onConfirmMyPayment: () => Promise<void>;
  onVerifyMemberPayment: (memberUserId: string) => Promise<void>;
  onVerifyAllPending: () => Promise<void>;
  onCreateInvite: (payload: {
    targetName: string;
    targetEmail: string;
    targetPhone: string;
  }) => Promise<MemberInviteRecord>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onAddMember: (payload: {
    name: string;
    email: string;
    phone: string;
  }) => Promise<{
    mode: 'added_directly' | 'invite_created';
    inviteCode?: string;
    invite?: MemberInviteRecord;
  }>;
  onRemoveMember: (memberUserId: string) => Promise<void>;
  onReplaceMember: (
    memberUserId: string,
    payload: {
      newName: string;
      newEmail: string;
      newPhone: string;
      transferCurrentPayment: boolean;
    }
  ) => Promise<{
    mode: 'replaced_directly' | 'replaced_with_invite';
    inviteCode?: string;
    invite?: MemberInviteRecord;
  }>;
}

type FilterMode = 'all' | MemberDisplayStatus;

export function MembersPaymentsSection({
  lang,
  user,
  fund,
  busyAction,
  onConfirmMyPayment,
  onVerifyMemberPayment,
  onVerifyAllPending,
  onCreateInvite,
  onRevokeInvite,
  onAddMember,
  onRemoveMember,
  onReplaceMember,
}: MembersPaymentsSectionProps) {
  const t = getCopy(lang);
  const mCopy = t.members;

  const [filter, setFilter] = useState<FilterMode>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Admin: Issue Unique Invite form
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invPhone, setInvPhone] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  // Admin: Add Member modal
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addPhone, setAddPhone] = useState('');
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Admin: Action feedback banner (for direct add / generated unique invite link)
  const [actionBanner, setActionBanner] = useState<{
    message: string;
    inviteCode?: string;
  } | null>(null);

  // Admin: Replace Member modal
  const [replaceTarget, setReplaceTarget] = useState<FundMemberDetail | null>(null);
  const [replaceName, setReplaceName] = useState('');
  const [replaceEmail, setReplaceEmail] = useState('');
  const [replacePhone, setReplacePhone] = useState('');
  const [transferPayment, setTransferPayment] = useState(false);
  const [replaceBusy, setReplaceBusy] = useState(false);
  const [replaceError, setReplaceError] = useState<string | null>(null);

  // Admin: Remove Member confirm modal
  const [removeTarget, setRemoveTarget] = useState<FundMemberDetail | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const filteredMembers = useMemo(() => {
    if (filter === 'all') return fund.members;
    return fund.members.filter((m) => m.displayStatus === filter);
  }, [filter, fund.members]);

  const unverifiedCount = fund.members.filter(
    (m) => m.contributionStatus !== 'admin_verified'
  ).length;

  const pendingInvites = useMemo(
    () => fund.invites.filter((i) => i.status === 'pending'),
    [fund.invites]
  );

  const openSlots = countOpenMemberSlots(
    fund.maxMembers,
    fund.memberCount,
    pendingInvites.length
  );

  const buildInviteLink = (code: string) =>
    `${window.location.origin}/?invite=${encodeURIComponent(code)}`;

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const handleIssueInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    setInviteBusy(true);
    try {
      const created = await onCreateInvite({
        targetName: invName,
        targetEmail: invEmail,
        targetPhone: invPhone,
      });
      setInvName('');
      setInvEmail('');
      setInvPhone('');
      setInviteOpen(false);
      setActionBanner({
        message: `${mCopy.issueInviteBtn}: ${created.inviteCode}`,
        inviteCode: created.inviteCode,
      });
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setInviteBusy(false);
    }
  };

  const handleAddMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    setAddBusy(true);
    try {
      const res = await onAddMember({
        name: addName,
        email: addEmail,
        phone: addPhone,
      });
      setAddName('');
      setAddEmail('');
      setAddPhone('');
      setAddOpen(false);
      if (res.mode === 'added_directly') {
        setActionBanner({
          message: mCopy.addedDirectNotice,
          inviteCode: res.inviteCode,
        });
      } else {
        setActionBanner({
          message: mCopy.inviteCreatedNotice,
          inviteCode: res.invite?.inviteCode,
        });
      }
    } catch (err) {
      setAddError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setAddBusy(false);
    }
  };

  const handleReplaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replaceTarget) return;
    setReplaceError(null);
    setReplaceBusy(true);
    try {
      const res = await onReplaceMember(replaceTarget.userId, {
        newName: replaceName,
        newEmail: replaceEmail,
        newPhone: replacePhone,
        transferCurrentPayment: transferPayment,
      });
      setReplaceTarget(null);
      setReplaceName('');
      setReplaceEmail('');
      setReplacePhone('');
      setTransferPayment(false);
      if (res.mode === 'replaced_directly') {
        setActionBanner({
          message: mCopy.addedDirectNotice,
          inviteCode: res.inviteCode,
        });
      } else {
        setActionBanner({
          message: mCopy.inviteCreatedNotice,
          inviteCode: res.invite?.inviteCode,
        });
      }
    } catch (err) {
      setReplaceError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setReplaceBusy(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!removeTarget) return;
    setRemoveError(null);
    setRemoveBusy(true);
    try {
      await onRemoveMember(removeTarget.userId);
      setRemoveTarget(null);
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setRemoveBusy(false);
    }
  };

  const renderCycleStatus = (status: MemberDisplayStatus, wonInPeriod: number | null) => {
    if (status === 'winner') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--theme-accent-strong)]">
          <Award className="w-3.5 h-3.5 text-[var(--theme-accent)]" aria-hidden="true" />
          <span>
            {mCopy.statusWinner}
            {wonInPeriod ? ` (${t.dashboard.periodLabel} ${formatNumber(wonInPeriod, lang)})` : ''}
          </span>
        </span>
      );
    }
    if (status === 'active') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--theme-primary)]">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{mCopy.statusActive}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--theme-danger-text)]">
        <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{mCopy.statusPending}</span>
      </span>
    );
  };

  const renderPaymentLabel = (contrib: FundMemberDetail['contributionStatus']) => {
    if (contrib === 'admin_verified') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--theme-primary)]">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{mCopy.paymentVerified}</span>
        </span>
      );
    }
    if (contrib === 'member_confirmed') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--theme-accent-strong)]">
          <Clock className="w-3.5 h-3.5 text-[var(--theme-accent)]" aria-hidden="true" />
          <span>{mCopy.paymentReported}</span>
        </span>
      );
    }
    return <span className="text-xs text-[var(--theme-ink-subtle)]">{mCopy.paymentUnpaid}</span>;
  };

  const isAdmin = fund.myRole === 'admin';

  return (
    <div className="space-y-5">
      {/* Admin Member & Unique Invite Management Panel */}
      {isAdmin && (
        <section className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-[var(--theme-ink)]">{mCopy.inviteBoxTitle}</h2>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-lg bg-[var(--theme-surface-soft)] border border-[var(--theme-border)] text-[var(--theme-primary)] tabular-nums">
                  {mCopy.remainingSlots}: {formatNumber(openSlots, lang)}
                </span>
              </div>
              <p className="text-xs text-[var(--theme-ink-muted)] leading-relaxed">{mCopy.inviteBoxDesc}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={openSlots <= 0}
                onClick={() => {
                  setInviteError(null);
                  setInviteOpen((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Ticket className="w-4 h-4 text-[var(--theme-primary)]" aria-hidden="true" />
                <span>{mCopy.issueInviteBtn}</span>
              </button>
              <button
                type="button"
                disabled={fund.memberCount >= fund.maxMembers}
                onClick={() => {
                  setAddError(null);
                  setAddOpen(true);
                }}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>{mCopy.addMemberBtn}</span>
              </button>
            </div>
          </div>

          {actionBanner && (
            <div
              role="status"
              className="rounded-xl border border-[var(--theme-primary)]/30 bg-[var(--theme-primary)]/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
            >
              <p className="text-xs font-medium text-[var(--theme-ink)]">{actionBanner.message}</p>
              {actionBanner.inviteCode && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="px-2.5 py-1 rounded-lg bg-[var(--theme-surface-card)] border border-[var(--theme-border)] text-xs font-bold font-mono-tabular text-[var(--theme-ink)]">
                    {actionBanner.inviteCode}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyValue(`banner-code-${actionBanner.inviteCode}`, actionBanner.inviteCode!)
                    }
                    className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg bg-[var(--theme-surface-card)] border border-[var(--theme-border-strong)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]"
                  >
                    {copiedKey === `banner-code-${actionBanner.inviteCode}` ? (
                      <Check className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {copiedKey === `banner-code-${actionBanner.inviteCode}`
                        ? t.actions.copied
                        : t.actions.copyInvite}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copyValue(
                        `banner-link-${actionBanner.inviteCode}`,
                        buildInviteLink(actionBanner.inviteCode!)
                      )
                    }
                    className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg bg-[var(--theme-surface-card)] border border-[var(--theme-border-strong)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]"
                  >
                    {copiedKey === `banner-link-${actionBanner.inviteCode}` ? (
                      <Check className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                    )}
                    <span>
                      {copiedKey === `banner-link-${actionBanner.inviteCode}`
                        ? t.actions.copied
                        : t.actions.copyLink}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Inline Issue Unique Invite Form */}
          {inviteOpen && (
            <form
              onSubmit={handleIssueInvite}
              className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-surface-soft)] p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="inv-name" className="block text-[11px] font-medium text-[var(--theme-ink-secondary)] mb-1">
                    {mCopy.inviteNameLabel}
                  </label>
                  <input
                    id="inv-name"
                    type="text"
                    value={invName}
                    onChange={(e) => setInvName(e.target.value)}
                    placeholder={mCopy.inviteNamePlaceholder}
                    className="w-full h-10 px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-xs text-[var(--theme-ink)]"
                  />
                </div>
                <div>
                  <label htmlFor="inv-email" className="block text-[11px] font-medium text-[var(--theme-ink-secondary)] mb-1">
                    {mCopy.inviteEmailLabel}
                  </label>
                  <input
                    id="inv-email"
                    type="email"
                    dir="ltr"
                    value={invEmail}
                    onChange={(e) => setInvEmail(e.target.value)}
                    placeholder={mCopy.inviteEmailPlaceholder}
                    className="w-full h-10 px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-xs text-[var(--theme-ink)] text-left"
                  />
                </div>
                <div>
                  <label htmlFor="inv-phone" className="block text-[11px] font-medium text-[var(--theme-ink-secondary)] mb-1">
                    {mCopy.invitePhoneLabel}
                  </label>
                  <input
                    id="inv-phone"
                    type="tel"
                    dir="ltr"
                    value={invPhone}
                    onChange={(e) => setInvPhone(e.target.value)}
                    placeholder="09120000000"
                    className="w-full h-10 px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-xs text-[var(--theme-ink)] font-mono-tabular text-left"
                  />
                </div>
              </div>

              {inviteError && (
                <p role="alert" className="text-xs font-medium text-[var(--theme-danger-text)]">
                  {inviteError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setInviteOpen(false)}
                  className="min-h-[38px] px-3 rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-xs font-medium text-[var(--theme-ink)]"
                >
                  {t.actions.cancel}
                </button>
                <button
                  type="submit"
                  disabled={inviteBusy}
                  className="min-h-[38px] px-4 rounded-lg bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60"
                >
                  {mCopy.issueInviteBtn}
                </button>
              </div>
            </form>
          )}

          {/* Issued Unique Invitations List */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--theme-ink-muted)]">{mCopy.pendingInvitesTitle}</h3>
            {fund.invites.length === 0 ? (
              <p className="text-xs text-[var(--theme-ink-subtle)]">{mCopy.noInvitesYet}</p>
            ) : (
              <div className="divide-y divide-[var(--theme-surface-muted)] border border-[var(--theme-border)] rounded-xl overflow-hidden">
                {fund.invites.map((inv) => {
                  const statusLabel =
                    inv.status === 'pending'
                      ? mCopy.inviteStatusPending
                      : inv.status === 'accepted'
                        ? mCopy.inviteStatusAccepted
                        : mCopy.inviteStatusRevoked;

                  return (
                    <div
                      key={inv.id}
                      className="p-3 bg-[var(--theme-surface-soft)]/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold font-mono-tabular text-[var(--theme-ink)] bg-[var(--theme-surface-card)] border border-[var(--theme-border)] px-2 py-0.5 rounded-md">
                            {inv.inviteCode}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                              inv.status === 'pending'
                                ? 'bg-[var(--theme-accent)]/12 text-[var(--theme-accent-strong)]'
                                : inv.status === 'accepted'
                                  ? 'bg-[var(--theme-primary)]/12 text-[var(--theme-primary)]'
                                  : 'bg-[var(--theme-surface-muted)] text-[var(--theme-ink-muted)]'
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--theme-ink-muted)] truncate">
                          {inv.targetName || inv.acceptedByName || mCopy.openInviteLabel}
                          {inv.targetEmail ? ` · ${mCopy.forEmailLabel} ${inv.targetEmail}` : ''}
                        </p>
                      </div>

                      {inv.status === 'pending' && (
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => copyValue(`code-${inv.id}`, inv.inviteCode)}
                            className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-xs font-medium text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]"
                          >
                            {copiedKey === `code-${inv.id}` ? (
                              <Check className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-[var(--theme-ink-muted)]" aria-hidden="true" />
                            )}
                            <span>{copiedKey === `code-${inv.id}` ? t.actions.copied : t.actions.copyInvite}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => copyValue(`link-${inv.id}`, buildInviteLink(inv.inviteCode))}
                            className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-xs font-medium text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]"
                          >
                            {copiedKey === `link-${inv.id}` ? (
                              <Check className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                            ) : (
                              <Link2 className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                            )}
                            <span>{copiedKey === `link-${inv.id}` ? t.actions.copied : t.actions.copyLink}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => onRevokeInvite(inv.id)}
                            aria-label={`${mCopy.revokeInviteBtn} ${inv.inviteCode}`}
                            className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] text-xs font-medium text-[var(--theme-danger-text)] hover:opacity-90"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{mCopy.revokeInviteBtn}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Members & Payments Ledger */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-[var(--theme-ink)]">{mCopy.title}</h1>
            <p className="text-xs text-[var(--theme-ink-muted)] tabular-nums">
              {t.dashboard.cycleLabel} {formatNumber(fund.currentCycle, lang)} ·{' '}
              {t.dashboard.periodLabel} {formatNumber(fund.currentPeriod, lang)} ·{' '}
              {formatNumber(fund.memberCount, lang)} / {formatNumber(fund.maxMembers, lang)}{' '}
              {t.dashboard.membersRatio}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--theme-surface-alt)] rounded-xl">
              {(
                [
                  { id: 'all', label: mCopy.filterAll },
                  { id: 'active', label: mCopy.filterActive },
                  { id: 'pending_payment', label: mCopy.filterPending },
                  { id: 'winner', label: mCopy.filterWinner },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-[var(--theme-surface-card)] text-[var(--theme-ink)] shadow-xs'
                      : 'text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {isAdmin && unverifiedCount > 0 && (
              <button
                type="button"
                disabled={busyAction}
                onClick={onVerifyAllPending}
                className="min-h-[44px] px-3.5 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {t.actions.verifyAllPending}
              </button>
            )}
          </div>
        </div>

        {filteredMembers.length === 0 ? (
          <p className="text-sm text-[var(--theme-ink-muted)] py-6 text-center">{mCopy.emptyFilter}</p>
        ) : (
          <>
            {/* Mobile Tap List */}
            <div className="md:hidden divide-y divide-[var(--theme-surface-muted)]">
              {filteredMembers.map((member) => {
                const isMe = member.userId === user.id;
                const canManageMember = isAdmin && member.role !== 'admin';
                return (
                  <div key={member.userId} className="py-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <UserAvatar name={member.name} avatarUrl={member.avatarUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--theme-ink)]">
                            {member.name}
                            {isMe ? (lang === 'fa' ? ' (شما)' : ' (You)') : ''}
                          </p>
                          <p className="text-xs text-[var(--theme-ink-muted)] mt-0.5">
                            {member.role === 'admin' ? mCopy.roleAdmin : mCopy.roleMember}
                            {member.phone ? ` · ${member.phone}` : ''}
                          </p>
                          {member.inviteCode && (isAdmin || isMe) && (
                            <p className="text-[11px] font-mono-tabular text-[var(--theme-primary)] mt-1">
                              {mCopy.personalCodeLabel} {member.inviteCode}
                            </p>
                          )}
                          {member.bio && (
                            <p className="text-xs text-[var(--theme-ink-secondary)] mt-1 leading-relaxed">{member.bio}</p>
                          )}
                        </div>
                      </div>
                      {renderCycleStatus(member.displayStatus, member.wonInPeriod)}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {renderPaymentLabel(member.contributionStatus)}

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isMe && member.contributionStatus === 'pending' && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={onConfirmMyPayment}
                            className="min-h-[40px] px-3 rounded-xl border border-[var(--theme-primary)] text-xs font-semibold text-[var(--theme-primary)] hover:bg-[var(--theme-primary)]/10 transition-colors whitespace-nowrap"
                          >
                            {t.actions.confirmPayment}
                          </button>
                        )}
                        {isAdmin && member.contributionStatus !== 'admin_verified' && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => onVerifyMemberPayment(member.userId)}
                            className="min-h-[40px] px-3 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] transition-colors whitespace-nowrap"
                          >
                            {t.actions.markReceived}
                          </button>
                        )}
                        {canManageMember && (
                          <>
                            <button
                              type="button"
                              aria-label={`${mCopy.replaceMemberBtn} ${member.name}`}
                              onClick={() => {
                                setReplaceError(null);
                                setReplaceTarget(member);
                              }}
                              className="inline-flex items-center gap-1 min-h-[40px] px-2.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-xs font-medium text-[var(--theme-ink)]"
                            >
                              <RefreshCw className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                              <span>{mCopy.replaceMemberBtn}</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`${mCopy.removeMemberBtn} ${member.name}`}
                              onClick={() => {
                                setRemoveError(null);
                                setRemoveTarget(member);
                              }}
                              className="inline-flex items-center gap-1 min-h-[40px] px-2.5 rounded-xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] text-xs font-medium text-[var(--theme-danger-text)]"
                            >
                              <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{mCopy.removeMemberBtn}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Data Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-start border-collapse">
                <thead>
                  <tr className="border-b border-[var(--theme-border)] text-xs font-semibold text-[var(--theme-ink-muted)]">
                    <th className="py-3 px-3 text-start">{mCopy.colMember}</th>
                    <th className="py-3 px-3 text-start">{mCopy.colRole}</th>
                    <th className="py-3 px-3 text-start">{mCopy.colCycleStatus}</th>
                    <th className="py-3 px-3 text-start">{mCopy.colPayment}</th>
                    <th className="py-3 px-3 text-end">{mCopy.colAction}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--theme-surface-muted)] text-sm">
                  {filteredMembers.map((member) => {
                    const isMe = member.userId === user.id;
                    const canManageMember = isAdmin && member.role !== 'admin';
                    return (
                      <tr key={member.userId} className="hover:bg-[var(--theme-surface-soft)] transition-colors">
                        <td className="py-3.5 px-3">
                          <div className="flex items-start gap-3">
                            <UserAvatar name={member.name} avatarUrl={member.avatarUrl} size="sm" />
                            <div className="min-w-0">
                              <div className="font-semibold text-[var(--theme-ink)]">
                                {member.name}
                                {isMe && (
                                  <span className="text-xs font-normal text-[var(--theme-primary)]">
                                    {lang === 'fa' ? ' (شما)' : ' (You)'}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-[var(--theme-ink-subtle)] tabular-nums">
                                {member.email}
                                {member.phone ? ` · ${member.phone}` : ''}
                              </div>
                              {member.inviteCode && (isAdmin || isMe) && (
                                <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-mono-tabular text-[var(--theme-primary)] bg-[var(--theme-surface-soft)] border border-[var(--theme-border)] rounded-md px-2 py-0.5">
                                  <span>
                                    {mCopy.personalCodeLabel} {member.inviteCode}
                                  </span>
                                </div>
                              )}
                              {member.bio && (
                                <p className="text-xs text-[var(--theme-ink-secondary)] mt-1 max-w-md leading-relaxed">
                                  {member.bio}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-xs font-medium text-[var(--theme-ink-secondary)]">
                          {member.role === 'admin' ? mCopy.roleAdmin : mCopy.roleMember}
                        </td>
                        <td className="py-3.5 px-3">
                          {renderCycleStatus(member.displayStatus, member.wonInPeriod)}
                        </td>
                        <td className="py-3.5 px-3">
                          {renderPaymentLabel(member.contributionStatus)}
                        </td>
                        <td className="py-3.5 px-3 text-end">
                          <div className="inline-flex flex-wrap items-center justify-end gap-2">
                            {isMe && member.contributionStatus === 'pending' && (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={onConfirmMyPayment}
                                className="min-h-[38px] px-3 rounded-lg border border-[var(--theme-primary)] text-xs font-semibold text-[var(--theme-primary)] hover:bg-[var(--theme-primary)]/10 transition-colors whitespace-nowrap"
                              >
                                {t.actions.confirmPayment}
                              </button>
                            )}
                            {isAdmin &&
                              member.contributionStatus !== 'admin_verified' && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => onVerifyMemberPayment(member.userId)}
                                  className="min-h-[38px] px-3 rounded-lg bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] transition-colors whitespace-nowrap"
                                >
                                  {t.actions.markReceived}
                                </button>
                              )}
                            {canManageMember && (
                              <>
                                <button
                                  type="button"
                                  aria-label={`${mCopy.replaceMemberBtn} ${member.name}`}
                                  onClick={() => {
                                    setReplaceError(null);
                                    setReplaceTarget(member);
                                  }}
                                  className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-xs font-medium text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] whitespace-nowrap"
                                >
                                  <RefreshCw className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                                  <span>{mCopy.replaceMemberBtn}</span>
                                </button>
                                <button
                                  type="button"
                                  aria-label={`${mCopy.removeMemberBtn} ${member.name}`}
                                  onClick={() => {
                                    setRemoveError(null);
                                    setRemoveTarget(member);
                                  }}
                                  className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-lg border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] text-xs font-medium text-[var(--theme-danger-text)] hover:opacity-90 whitespace-nowrap"
                                >
                                  <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{mCopy.removeMemberBtn}</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Add Member Modal */}
      {addOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-member-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md glass-modal rounded-t-3xl sm:rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 id="add-member-title" className="text-lg font-bold text-[var(--theme-ink)]">
                {mCopy.addModalTitle}
              </h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                aria-label={t.actions.close}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--theme-ink-muted)] hover:bg-[var(--theme-surface-alt)]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-[var(--theme-ink-muted)] leading-relaxed">{mCopy.addModalDesc}</p>
            <form onSubmit={handleAddMemberSubmit} className="space-y-3.5">
              <div>
                <label htmlFor="add-member-email" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1">
                  {mCopy.memberEmailRequired}
                </label>
                <input
                  id="add-member-email"
                  type="email"
                  required
                  dir="ltr"
                  value={addEmail}
                  onChange={(e) => setAddEmail(e.target.value)}
                  placeholder="member@example.com"
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] text-left focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
                />
              </div>
              <div>
                <label htmlFor="add-member-name" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1">
                  {mCopy.memberNameOptional}
                </label>
                <input
                  id="add-member-name"
                  type="text"
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
                />
              </div>
              <div>
                <label htmlFor="add-member-phone" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1">
                  {mCopy.memberPhoneOptional}
                </label>
                <input
                  id="add-member-phone"
                  type="tel"
                  dir="ltr"
                  value={addPhone}
                  onChange={(e) => setAddPhone(e.target.value)}
                  placeholder="09120000000"
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] font-mono-tabular text-left focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
                />
              </div>
              {addError && (
                <div role="alert" className="rounded-xl bg-[var(--theme-danger-bg)] border border-[var(--theme-danger-border)] px-3 py-2 text-xs text-[var(--theme-danger-text)]">
                  {addError}
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-[var(--theme-border-strong)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]"
                >
                  {t.actions.cancel}
                </button>
                <button
                  type="submit"
                  disabled={addBusy}
                  className="min-h-[42px] px-5 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60"
                >
                  {mCopy.addMemberBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Replace Member Modal */}
      {replaceTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="replace-member-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md glass-modal rounded-t-3xl sm:rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 id="replace-member-title" className="text-lg font-bold text-[var(--theme-ink)]">
                {mCopy.replaceModalTitle}
              </h2>
              <button
                type="button"
                onClick={() => setReplaceTarget(null)}
                aria-label={t.actions.close}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--theme-ink-muted)] hover:bg-[var(--theme-surface-alt)]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-[var(--theme-ink-muted)] leading-relaxed">
              {mCopy.replaceModalDesc}{' '}
              <strong className="text-[var(--theme-ink)]">{replaceTarget.name}</strong> ({replaceTarget.email})
            </p>
            <form onSubmit={handleReplaceSubmit} className="space-y-3.5">
              <div>
                <label htmlFor="rep-email" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1">
                  {mCopy.replaceEmailLabel}
                </label>
                <input
                  id="rep-email"
                  type="email"
                  required
                  dir="ltr"
                  value={replaceEmail}
                  onChange={(e) => setReplaceEmail(e.target.value)}
                  placeholder="replacement@example.com"
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] text-left focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
                />
              </div>
              <div>
                <label htmlFor="rep-name" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1">
                  {mCopy.replaceNameLabel}
                </label>
                <input
                  id="rep-name"
                  type="text"
                  value={replaceName}
                  onChange={(e) => setReplaceName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
                />
              </div>
              <div>
                <label htmlFor="rep-phone" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1">
                  {mCopy.replacePhoneLabel}
                </label>
                <input
                  id="rep-phone"
                  type="tel"
                  dir="ltr"
                  value={replacePhone}
                  onChange={(e) => setReplacePhone(e.target.value)}
                  placeholder="09120000000"
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] font-mono-tabular text-left focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
                />
              </div>
              {replaceTarget.contributionStatus === 'admin_verified' && (
                <label className="flex items-start gap-2.5 text-xs text-[var(--theme-ink-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={transferPayment}
                    onChange={(e) => setTransferPayment(e.target.checked)}
                    className="mt-0.5 rounded border-[var(--theme-border-strong)]"
                  />
                  <span>{mCopy.transferPaymentLabel}</span>
                </label>
              )}
              {replaceError && (
                <div role="alert" className="rounded-xl bg-[var(--theme-danger-bg)] border border-[var(--theme-danger-border)] px-3 py-2 text-xs text-[var(--theme-danger-text)]">
                  {replaceError}
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setReplaceTarget(null)}
                  className="min-h-[42px] px-4 rounded-xl border border-[var(--theme-border-strong)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]"
                >
                  {t.actions.cancel}
                </button>
                <button
                  type="submit"
                  disabled={replaceBusy}
                  className="min-h-[42px] px-5 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60"
                >
                  {mCopy.confirmReplaceBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Remove Member Confirmation Modal */}
      {removeTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="remove-member-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md glass-modal rounded-t-3xl sm:rounded-2xl p-6 space-y-4">
            <h2 id="remove-member-title" className="text-lg font-bold text-[var(--theme-ink)]">
              {mCopy.removeConfirmTitle}
            </h2>
            <p className="text-sm text-[var(--theme-ink-muted)] leading-relaxed">
              {mCopy.removeConfirmDesc}{' '}
              <strong className="text-[var(--theme-ink)]">{removeTarget.name}</strong> ({removeTarget.email})
            </p>
            {removeError && (
              <div role="alert" className="rounded-xl bg-[var(--theme-danger-bg)] border border-[var(--theme-danger-border)] px-3 py-2 text-xs text-[var(--theme-danger-text)]">
                {removeError}
              </div>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                className="min-h-[42px] px-4 rounded-xl border border-[var(--theme-border-strong)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]"
              >
                {t.actions.cancel}
              </button>
              <button
                type="button"
                disabled={removeBusy}
                onClick={handleConfirmRemove}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--theme-danger-solid)] text-white text-xs font-semibold hover:bg-[var(--theme-danger-solid-hover)] disabled:opacity-60"
              >
                {mCopy.confirmRemoveBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
