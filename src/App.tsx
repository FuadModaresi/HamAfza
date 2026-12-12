import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  Clock,
  Globe,
  Layers,
  LogOut,
  Pencil,
  Plus,
  Shield,
  ShieldCheck,
  Ticket,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { api, ApiError } from './lib/api';
import { connectRealtimeClient } from './lib/realtime';
import { getCopy } from './shared/i18n';
import {
  findDrawForRealtimeNotification,
  type RealtimeEventMessage,
} from './shared/realtimeEvents';
import {
  canAdminDeleteFund,
  formatCurrency,
  formatNumber,
  isSuperAdminEmail,
  normalizeInviteCode,
} from './shared/roscaRules';
import { DEFAULT_THEME_ID, getThemeDefinition, resolveThemePreset } from './shared/themes';
import type {
  AppRole,
  DrawRecord,
  FundDetail,
  FundPeriod,
  FundSummary,
  Language,
  ThemePresetId,
  UserFundQuota,
  UserProfile,
} from './shared/types';
import { AuthView } from './components/AuthView';
import { RoleSelectView } from './components/RoleSelectView';
import { TopBar, type ActiveTab } from './components/TopBar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OverviewSection } from './components/OverviewSection';
import { MembersPaymentsSection } from './components/MembersPaymentsSection';
import { LotterySection } from './components/LotterySection';
import { LuckySpinSection } from './components/LuckySpinSection';
import { AppPortfolioSection } from './components/AppPortfolioSection';
// Assistant section is temporarily hidden from the UI (component and backend /api/ai/chat remain preserved for future re-enable).
// import { AiAssistantSection } from './components/AiAssistantSection';
import { CreateFundModal, DeleteFundModal, JoinFundModal } from './components/FundModals';
import { FundLimitRequestModal } from './components/FundLimitRequestModal';
import { ProfileModal } from './components/ProfileModal';
import { SuperAdminConsole } from './components/SuperAdminConsole';
import { ThemePalettePicker } from './components/ThemePalettePicker';
import { UserAvatar } from './components/UserAvatar';
import { BrandLogo } from './components/BrandLogo';

function getInitialTheme(): ThemePresetId {
  try {
    return resolveThemePreset(window.localStorage.getItem('hamafza_theme'));
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export default function App() {
  const [lang, setLang] = useState<Language>('fa');
  const [theme, setTheme] = useState<ThemePresetId>(getInitialTheme);
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [funds, setFunds] = useState<FundSummary[]>([]);
  const [selectedFundId, setSelectedFundId] = useState<string | null>(null);
  const [selectedFund, setSelectedFund] = useState<FundDetail | null>(null);
  const [loadingFund, setLoadingFund] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [superAdminOpen, setSuperAdminOpen] = useState(false);
  const [limitModalOpen, setLimitModalOpen] = useState(false);
  const [limitModalTriggeredByCreate, setLimitModalTriggeredByCreate] = useState(false);
  const [fundQuota, setFundQuota] = useState<UserFundQuota | null>(null);
  const [deleteFundTarget, setDeleteFundTarget] = useState<{ id: string; name: string } | null>(null);
  const [pendingInviteCode, setPendingInviteCode] = useState('');
  const [lastDrawResult, setLastDrawResult] = useState<DrawRecord | null>(null);
  const [liveNotice, setLiveNotice] = useState<{
    id: string;
    text: string;
    isDraw?: boolean;
  } | null>(null);

  const userRef = useRef(user);
  const selectedFundIdRef = useRef(selectedFundId);
  const selectedFundRef = useRef(selectedFund);
  const langRef = useRef(lang);
  const liveNoticeTimerRef = useRef<number | null>(null);

  userRef.current = user;
  selectedFundIdRef.current = selectedFundId;
  selectedFundRef.current = selectedFund;
  langRef.current = lang;

  const canAccessSuperAdmin = isSuperAdminEmail(user?.email);

  const t = getCopy(lang);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('hamafza_theme', theme);
    } catch {
      // Ignore storage failures
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', getThemeDefinition(theme).primaryHex);
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
    document.title =
      lang === 'fa'
        ? 'هم‌افزا | مدیریت شفاف صندوق قرعه‌کشی'
        : 'Ham Afza | Transparent ROSCA Platform';
  }, [lang]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const invite = params.get('invite');
    if (invite) {
      setPendingInviteCode(normalizeInviteCode(invite));
    }
  }, []);

  const refreshFundQuota = useCallback(async () => {
    try {
      const res = await api.getFundQuota();
      setFundQuota(res.quota);
    } catch {
      // Ignore transient quota refresh failures
    }
  }, []);

  const refreshFunds = useCallback(
    async (preferredFundId?: string | null) => {
      const res = await api.listFunds();
      setFunds(res.funds);
      const nextId =
        preferredFundId && res.funds.some((f) => f.id === preferredFundId)
          ? preferredFundId
          : res.funds[0]?.id ?? null;
      setSelectedFundId(nextId);

      if (nextId) {
        setLoadingFund(true);
        try {
          const detail = await api.getFund(nextId);
          setSelectedFund(detail.fund);
        } finally {
          setLoadingFund(false);
        }
      } else {
        setSelectedFund(null);
      }

      if (userRef.current?.activeRole === 'admin') {
        await refreshFundQuota();
      }
    },
    [refreshFundQuota]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await api.getMe();
        if (!active) return;
        setUser(me.user);
        if (me.user) {
          setTheme(resolveThemePreset(me.user.theme));
          if (me.user.activeRole) {
            userRef.current = me.user;
            await refreshFunds();
          }
        }
      } catch {
        // Unauthenticated
      } finally {
        if (active) setAuthChecked(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshFunds]);

  useEffect(() => {
    if (user && user.activeRole === 'member' && pendingInviteCode) {
      setJoinOpen(true);
    }
  }, [user, pendingInviteCode]);

  const showLiveNotice = useCallback((event: RealtimeEventMessage) => {
    const activeUser = userRef.current;
    if (!activeUser || event.actorUserId === activeUser.id) return;

    const currentCopy = getCopy(langRef.current).liveUpdates;
    let text: string = currentCopy.fundsChanged;
    if (event.type === 'fund:deleted') {
      text = currentCopy.fundDeleted;
    } else if (event.kind === 'draw') {
      text = currentCopy.draw;
    } else if (event.kind === 'verify') {
      text = currentCopy.verify;
    } else if (event.kind === 'contribution') {
      text = currentCopy.contribution;
    } else if (event.kind === 'member') {
      text = currentCopy.member;
    } else if (event.kind === 'invite') {
      text = currentCopy.invite;
    } else if (event.kind === 'profile') {
      text = currentCopy.profile;
    } else if (event.kind === 'quota_updated') {
      text = currentCopy.quotaUpdated;
    }

    if (liveNoticeTimerRef.current !== null) {
      window.clearTimeout(liveNoticeTimerRef.current);
    }
    setLiveNotice({
      id: event.eventId,
      text,
      isDraw: event.kind === 'draw',
    });
    liveNoticeTimerRef.current = window.setTimeout(() => {
      setLiveNotice(null);
      liveNoticeTimerRef.current = null;
    }, 5500);
  }, []);

  const syncFromRealtime = useCallback(
    async (event?: RealtimeEventMessage) => {
      const activeUser = userRef.current;
      if (!activeUser?.activeRole) return;
      try {
        if (activeUser.activeRole === 'admin' && (!event || event.kind === 'quota_updated' || event.fundId === '*')) {
          await refreshFundQuota();
        }
        if (event?.kind === 'quota_updated') {
          return;
        }

        const listRes = await api.listFunds();
        setFunds(listRes.funds);

        const currentSelectedId = selectedFundIdRef.current;
        const stillExists = currentSelectedId
          ? listRes.funds.some((f) => f.id === currentSelectedId)
          : false;
        const targetFundId = stillExists ? currentSelectedId : listRes.funds[0]?.id ?? null;

        if (targetFundId !== currentSelectedId) {
          setSelectedFundId(targetFundId);
        }

        if (!targetFundId) {
          setSelectedFund(null);
          setLastDrawResult(null);
          return;
        }

        const shouldReloadDetail =
          !event || event.fundId === targetFundId || event.fundId === '*' || !stillExists;

        if (shouldReloadDetail) {
          const prevDraws =
            selectedFundRef.current?.id === targetFundId ? selectedFundRef.current.draws : [];
          const detailRes = await api.getFund(targetFundId);
          setSelectedFund(detailRes.fund);

          if (event?.kind === 'draw' && event.fundId === targetFundId) {
            const newDraw = findDrawForRealtimeNotification(
              prevDraws,
              detailRes.fund.draws,
              event.drawId
            );
            if (newDraw) {
              setLastDrawResult(newDraw);
            }
          }
        }
      } catch {
        // Ignore transient sync errors
      }
    },
    [refreshFundQuota]
  );

  useEffect(() => {
    if (!user?.id || !user.activeRole) return;
    const disconnect = connectRealtimeClient({
      onEvent: (event) => {
        showLiveNotice(event);
        void syncFromRealtime(event);
      },
      onSyncNeeded: () => {
        void syncFromRealtime();
      },
    });
    return () => {
      disconnect();
      if (liveNoticeTimerRef.current !== null) {
        window.clearTimeout(liveNoticeTimerRef.current);
        liveNoticeTimerRef.current = null;
      }
    };
  }, [user?.id, user?.activeRole, showLiveNotice, syncFromRealtime]);

  const handleSelectFund = async (fundId: string) => {
    if (fundId === selectedFundId && selectedFund) return;
    setSelectedFundId(fundId);
    setActionError(null);
    setLoadingFund(true);
    try {
      const res = await api.getFund(fundId);
      setSelectedFund(res.fund);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setLoadingFund(false);
    }
  };

  const handleAuthenticated = async (authedUser: UserProfile) => {
    userRef.current = authedUser;
    setUser(authedUser);
    setTheme(resolveThemePreset(authedUser.theme));
    setFunds([]);
    setSelectedFundId(null);
    setSelectedFund(null);
    setFundQuota(null);
    setLastDrawResult(null);
    setActiveTab('overview');
    if (authedUser.activeRole) {
      await refreshFunds();
    }
  };

  const handleSelectRole = async (role: AppRole) => {
    setBusyAction(true);
    setActionError(null);
    try {
      const res = await api.selectRole(role);
      userRef.current = res.user;
      setUser(res.user);
      setFunds([]);
      setSelectedFundId(null);
      setSelectedFund(null);
      setFundQuota(null);
      setLastDrawResult(null);
      setActiveTab('overview');
      await refreshFunds();
    } catch (err) {
      const message = err instanceof Error ? err.message : t.errors.generic;
      setActionError(message);
      throw err;
    } finally {
      setBusyAction(false);
    }
  };

  const handleSelectTheme = async (nextTheme: ThemePresetId) => {
    const previousTheme = theme;
    setTheme(nextTheme);
    setUser((prev) => (prev ? { ...prev, theme: nextTheme } : prev));
    try {
      const res = await api.updateTheme(nextTheme);
      setUser(res.user);
    } catch (err) {
      setTheme(previousTheme);
      setUser((prev) => (prev ? { ...prev, theme: previousTheme } : prev));
      setActionError(err instanceof Error ? err.message : t.errors.generic);
    }
  };

  const handleSaveProfile = async (payload: {
    name: string;
    phone: string;
    bio: string;
    avatarUrl: string;
  }) => {
    const res = await api.updateProfile(payload);
    setUser(res.user);
    if (res.user.activeRole) {
      await refreshFunds(selectedFundId);
    }
  };

  const handleLogout = async () => {
    await api.logout().catch(() => undefined);
    setUser(null);
    setFunds([]);
    setSelectedFundId(null);
    setSelectedFund(null);
    setFundQuota(null);
    setLastDrawResult(null);
    setCreateOpen(false);
    setJoinOpen(false);
    setLimitModalOpen(false);
    setDeleteFundTarget(null);
    setSuperAdminOpen(false);
  };

  const handleOpenCreateOrLimit = () => {
    if (fundQuota && !fundQuota.canCreateMore) {
      setLimitModalTriggeredByCreate(true);
      setLimitModalOpen(true);
      return;
    }
    setCreateOpen(true);
  };

  const handleOpenLimitPanel = () => {
    setLimitModalTriggeredByCreate(false);
    setLimitModalOpen(true);
  };

  const handleCreateFund = async (payload: {
    name: string;
    description: string;
    contributionAmount: number;
    period: FundPeriod;
    startDate: string;
    maxMembers: number;
  }) => {
    try {
      const res = await api.createFund(payload);
      setSelectedFund(res.fund);
      setSelectedFundId(res.fund.id);
      if (res.quota) {
        setFundQuota(res.quota);
      } else {
        await refreshFundQuota();
      }
      const listRes = await api.listFunds();
      setFunds(listRes.funds);
      setActiveTab('overview');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'FUND_LIMIT_REACHED') {
        if (err.quota) {
          setFundQuota(err.quota);
        } else {
          await refreshFundQuota();
        }
        setCreateOpen(false);
        setLimitModalTriggeredByCreate(true);
        setLimitModalOpen(true);
        return;
      }
      throw err;
    }
  };

  const handleDeleteFund = async (fundId: string, confirmName: string) => {
    await api.deleteFund(fundId, confirmName);
    setLastDrawResult(null);
    const nextPreferredId = selectedFundId === fundId ? null : selectedFundId;
    await refreshFunds(nextPreferredId);
    setActiveTab('overview');
  };

  const handleJoinFund = async (inviteCode: string) => {
    const res = await api.joinFund(inviteCode);
    setSelectedFund(res.fund);
    setSelectedFundId(res.fund.id);
    setPendingInviteCode('');
    if (window.location.search.includes('invite=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    const listRes = await api.listFunds();
    setFunds(listRes.funds);
    setActiveTab('overview');
  };

  const handleConfirmMyPayment = async () => {
    if (!selectedFund) return;
    setBusyAction(true);
    setActionError(null);
    try {
      const res = await api.confirmOwnPayment(selectedFund.id);
      setSelectedFund(res.fund);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusyAction(false);
    }
  };

  const handleVerifyMemberPayment = async (memberUserId: string) => {
    if (!selectedFund) return;
    setBusyAction(true);
    setActionError(null);
    try {
      const res = await api.verifyMemberPayment(selectedFund.id, { memberUserId });
      setSelectedFund(res.fund);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusyAction(false);
    }
  };

  const handleVerifyAllPending = async () => {
    if (!selectedFund) return;
    setBusyAction(true);
    setActionError(null);
    try {
      const res = await api.verifyMemberPayment(selectedFund.id, { verifyAll: true });
      setSelectedFund(res.fund);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusyAction(false);
    }
  };

  const handleRunDraw = async () => {
    if (!selectedFund) return;
    setBusyAction(true);
    setActionError(null);
    try {
      const res = await api.runDraw(selectedFund.id);
      setSelectedFund(res.fund);
      setLastDrawResult(res.draw);
      const listRes = await api.listFunds();
      setFunds(listRes.funds);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateInvite = async (payload: {
    targetName: string;
    targetEmail: string;
    targetPhone: string;
  }) => {
    if (!selectedFund) {
      throw new Error(t.errors.generic);
    }
    const res = await api.createInvitation(selectedFund.id, payload);
    setSelectedFund(res.fund);
    return res.invite;
  };

  const handleRevokeInvite = async (inviteId: string) => {
    if (!selectedFund) return;
    setBusyAction(true);
    setActionError(null);
    try {
      const res = await api.revokeInvitation(selectedFund.id, inviteId);
      setSelectedFund(res.fund);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddMember = async (payload: { name: string; email: string; phone: string }) => {
    if (!selectedFund) {
      throw new Error(t.errors.generic);
    }
    const res = await api.addMember(selectedFund.id, payload);
    setSelectedFund(res.fund);
    const listRes = await api.listFunds();
    setFunds(listRes.funds);
    return {
      mode: res.mode,
      inviteCode: res.inviteCode,
      invite: res.invite,
    };
  };

  const handleRemoveMember = async (memberUserId: string) => {
    if (!selectedFund) return;
    setBusyAction(true);
    setActionError(null);
    try {
      const res = await api.removeMember(selectedFund.id, memberUserId);
      setSelectedFund(res.fund);
      const listRes = await api.listFunds();
      setFunds(listRes.funds);
    } catch (err) {
      const message = err instanceof Error ? err.message : t.errors.generic;
      setActionError(message);
      throw err;
    } finally {
      setBusyAction(false);
    }
  };

  const handleReplaceMember = async (
    memberUserId: string,
    payload: {
      newName: string;
      newEmail: string;
      newPhone: string;
      transferCurrentPayment: boolean;
    }
  ) => {
    if (!selectedFund) {
      throw new Error(t.errors.generic);
    }
    const res = await api.replaceMember(selectedFund.id, memberUserId, payload);
    setSelectedFund(res.fund);
    const listRes = await api.listFunds();
    setFunds(listRes.funds);
    return {
      mode: res.mode,
      inviteCode: res.inviteCode,
      invite: res.invite,
    };
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen glass-app-bg flex items-center justify-center p-6">
        <div className="w-full max-w-sm glass-panel rounded-2xl p-6 text-center space-y-2">
          <div className="flex justify-center">
            <BrandLogo lang={lang} />
          </div>
          <p className="text-xs text-[var(--theme-ink-muted)]">{t.auth.loading}</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthView
        lang={lang}
        pendingInviteCode={pendingInviteCode}
        onToggleLang={() => setLang((prev) => (prev === 'fa' ? 'en' : 'fa'))}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  if (!user.activeRole) {
    return (
      <>
        <RoleSelectView
          lang={lang}
          user={user}
          pendingInviteCode={pendingInviteCode}
          onToggleLang={() => setLang((prev) => (prev === 'fa' ? 'en' : 'fa'))}
          onSelectRole={handleSelectRole}
          onOpenProfile={() => setProfileOpen(true)}
          onLogout={handleLogout}
        />
        <ProfileModal
          lang={lang}
          open={profileOpen}
          user={user}
          onClose={() => setProfileOpen(false)}
          onSave={handleSaveProfile}
        />
      </>
    );
  }

  const activeRole = user.activeRole;
  const nextRole: AppRole = activeRole === 'admin' ? 'member' : 'admin';

  return (
    <div className="min-h-screen glass-app-bg text-[var(--theme-ink)] pb-24 md:pb-10">
      <TopBar
        lang={lang}
        activeRole={activeRole}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onCreateFund={handleOpenCreateOrLimit}
        onJoinFund={() => setJoinOpen(true)}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-7">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          {/* Desktop Sidebar */}
          <aside className="hidden md:flex md:col-span-4 lg:col-span-3 flex-col gap-4 sticky top-24">
            {/* Funds Switcher */}
            <section className="glass-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-[var(--theme-ink-muted)]">
                  {activeRole === 'admin'
                    ? t.dashboard.adminFundsTitle
                    : t.dashboard.memberFundsTitle}
                </h2>
                {activeRole === 'admin' ? (
                  <button
                    type="button"
                    onClick={handleOpenCreateOrLimit}
                    className="text-xs font-semibold text-[var(--theme-primary)] hover:underline whitespace-nowrap"
                  >
                    {t.actions.createFund}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setJoinOpen(true)}
                    className="text-xs font-semibold text-[var(--theme-primary)] hover:underline whitespace-nowrap"
                  >
                    {t.actions.joinFund}
                  </button>
                )}
              </div>

              {funds.length === 0 ? (
                <p className="text-xs text-[var(--theme-ink-subtle)] py-2">
                  {activeRole === 'admin'
                    ? t.dashboard.noFundsAdminTitle
                    : t.dashboard.noFundsMemberTitle}
                </p>
              ) : (
                <div className="space-y-2">
                  {funds.map((f) => {
                    const active = f.id === selectedFundId;
                    const fillPct = f.maxMembers > 0 ? Math.min(100, Math.round((f.memberCount / f.maxMembers) * 100)) : 0;
                    const canDelete = canAdminDeleteFund(f, user.id, activeRole);
                    return (
                      <div
                        key={f.id}
                        className={`flex items-stretch gap-1.5 rounded-xl border transition-all ${
                          active
                            ? 'bg-[var(--theme-primary)]/10 border-[var(--theme-primary)]/45 text-[var(--theme-ink)] shadow-xs'
                            : 'bg-[var(--theme-surface-soft)] border-[var(--theme-border)]/60 hover:border-[var(--theme-border-strong)] text-[var(--theme-ink-secondary)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectFund(f.id)}
                          className="flex-1 min-w-0 text-start p-3 rounded-xl focus-visible:outline-2 focus-visible:outline-[var(--theme-primary)]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold truncate">{f.name}</p>
                            <span className="text-[11px] font-medium text-[var(--theme-ink-muted)] tabular-nums shrink-0">
                              {formatNumber(f.memberCount, lang)}/{formatNumber(f.maxMembers, lang)}
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--theme-ink-muted)] mt-0.5 tabular-nums">
                            {formatCurrency(f.contributionAmount, lang)} · {t.dashboard.periodLabel}{' '}
                            {formatNumber(f.currentPeriod, lang)}
                          </p>
                          <div className="mt-2 h-1 w-full rounded-full bg-[var(--theme-surface-muted)] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                active ? 'bg-[var(--theme-primary)]' : 'bg-[var(--theme-ink-subtle)]/50'
                              }`}
                              style={{ width: `${fillPct}%` }}
                            />
                          </div>
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteFundTarget({ id: f.id, name: f.name })}
                            aria-label={`${t.actions.deleteFund} ${f.name}`}
                            title={t.actions.deleteFund}
                            className="shrink-0 w-9 flex items-center justify-center rounded-xl text-[var(--theme-ink-subtle)] hover:text-[var(--theme-danger-text)] hover:bg-[var(--theme-danger-bg)] transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {activeRole === 'admin' && fundQuota && !fundQuota.isUnlimited && (
                <div className="pt-3 border-t border-[var(--theme-surface-muted)] space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[var(--theme-ink-muted)]">{t.fundLimit.quotaTitle}</span>
                    <span className="font-semibold text-[var(--theme-ink)] tabular-nums">
                      {formatNumber(fundQuota.activeAdminFunds, lang)} {t.fundLimit.usageOf}{' '}
                      {formatNumber(fundQuota.maxFunds, lang)} {t.fundLimit.fundsUnit}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenLimitPanel}
                    className={`w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                      fundQuota.latestRequest?.status === 'pending'
                        ? 'border-[var(--theme-accent)]/45 bg-[var(--theme-accent)]/12 text-[var(--theme-accent-strong)] hover:bg-[var(--theme-accent)]/18'
                        : 'border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]'
                    }`}
                  >
                    {fundQuota.latestRequest?.status === 'pending' ? (
                      <>
                        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{t.fundLimit.pendingTitle}</span>
                      </>
                    ) : (
                      <>
                        <Layers className="w-3.5 h-3.5 text-[var(--theme-primary)] shrink-0" aria-hidden="true" />
                        <span>{t.fundLimit.requestMoreBtn}</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </section>

            {/* Account & Preferences Panel */}
            <section className="glass-panel rounded-2xl p-4 space-y-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar name={user.name} avatarUrl={user.avatarUrl} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[var(--theme-ink)] truncate">{user.name}</p>
                  <p className="text-xs text-[var(--theme-ink-muted)] truncate" dir="ltr">
                    {user.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  aria-label={t.profile.editButton}
                  title={t.profile.editButton}
                  className="shrink-0 min-w-[36px] min-h-[36px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-[var(--theme-primary)] hover:bg-[var(--theme-surface-alt)] flex items-center justify-center transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {user.bio ? (
                <p className="text-xs text-[var(--theme-ink-secondary)] leading-relaxed line-clamp-2 bg-[var(--theme-surface-soft)] rounded-xl px-3 py-2 border border-[var(--theme-border)]">
                  {user.bio}
                </p>
              ) : (
                <p className="text-xs text-[var(--theme-ink-subtle)]">{t.profile.noBioYet}</p>
              )}

              <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--theme-surface-soft)] border border-[var(--theme-border)] px-3 py-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--theme-ink)]">
                  {activeRole === 'admin' ? (
                    <Shield className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                  ) : (
                    <Users className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                  )}
                  <span>
                    {activeRole === 'admin'
                      ? t.roleSelect.currentRoleAdmin
                      : t.roleSelect.currentRoleMember}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleSelectRole(nextRole).catch(() => undefined)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--theme-primary)] hover:underline whitespace-nowrap disabled:opacity-50"
                >
                  <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
                  <span>{t.roleSelect.switchRole}</span>
                </button>
              </div>

              <div className="pt-2.5 border-t border-[var(--theme-surface-muted)]">
                <ThemePalettePicker
                  lang={lang}
                  activeTheme={theme}
                  onSelectTheme={handleSelectTheme}
                />
              </div>

              <div className="pt-2.5 border-t border-[var(--theme-surface-muted)] space-y-2">
                {canAccessSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => setSuperAdminOpen(true)}
                    className="w-full inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors whitespace-nowrap"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                    <span>{t.superAdmin.openButton}</span>
                  </button>
                )}

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setLang((prev) => (prev === 'fa' ? 'en' : 'fa'))}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-xs font-medium text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors whitespace-nowrap"
                  >
                    <Globe className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                    <span>{lang === 'fa' ? t.actions.switchToEn : t.actions.switchToFa}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-medium text-[var(--theme-danger-text)] hover:bg-[var(--theme-danger-bg)] transition-colors whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.actions.signOut}</span>
                  </button>
                </div>
              </div>
            </section>
          </aside>

          {/* Main Workspace */}
          <main className="md:col-span-8 lg:col-span-9 space-y-5 min-w-0">
            {/* Mobile Account & Fund Switcher Strip (scrolls naturally, zero sticky height) */}
            <div className="md:hidden glass-panel rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <UserAvatar name={user.name} avatarUrl={user.avatarUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[var(--theme-ink)] truncate">{user.name}</p>
                    <p className="text-[11px] text-[var(--theme-ink-muted)] truncate" dir="ltr">
                      {user.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  className="shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                  <span>{t.profile.editButton}</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[var(--theme-surface-muted)]">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleSelectRole(nextRole).catch(() => undefined)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] whitespace-nowrap disabled:opacity-50"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                  <span>
                    {activeRole === 'admin'
                      ? t.roleSelect.currentRoleAdmin
                      : t.roleSelect.currentRoleMember}
                  </span>
                </button>
                {canAccessSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => setSuperAdminOpen(true)}
                    aria-label={t.superAdmin.openButton}
                    className="min-w-[38px] min-h-[38px] rounded-lg border border-[var(--theme-border-strong)] flex items-center justify-center text-[var(--theme-primary)] hover:bg-[var(--theme-surface-soft)]"
                  >
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLang((prev) => (prev === 'fa' ? 'en' : 'fa'))}
                  aria-label={lang === 'fa' ? t.actions.switchToEn : t.actions.switchToFa}
                  className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-lg border border-[var(--theme-border-strong)] text-xs font-medium text-[var(--theme-ink)] hover:bg-[var(--theme-surface-soft)]"
                >
                  <Globe className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                  <span>{lang === 'fa' ? 'EN' : 'FA'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label={t.actions.signOut}
                  className="min-w-[38px] min-h-[38px] rounded-lg border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] flex items-center justify-center text-[var(--theme-danger-text)] hover:opacity-90"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {user.bio && (
                <p className="text-xs text-[var(--theme-ink-secondary)] leading-relaxed line-clamp-2 bg-[var(--theme-surface-soft)] rounded-xl px-3 py-2 border border-[var(--theme-border)]">
                  {user.bio}
                </p>
              )}

              <ThemePalettePicker
                lang={lang}
                activeTheme={theme}
                onSelectTheme={handleSelectTheme}
                compact
              />

              {funds.length > 0 && (
                <div>
                  <label htmlFor="mobile-fund-select" className="sr-only">
                    {t.dashboard.selectFundPrompt}
                  </label>
                  <select
                    id="mobile-fund-select"
                    value={selectedFundId ?? ''}
                    onChange={(e) => handleSelectFund(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm font-semibold text-[var(--theme-ink)]"
                  >
                    {funds.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({formatNumber(f.memberCount, lang)}/{formatNumber(f.maxMembers, lang)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeRole === 'admin' && fundQuota && !fundQuota.isUnlimited && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--theme-surface-muted)]">
                  <span className="text-xs text-[var(--theme-ink-muted)] tabular-nums">
                    {t.fundLimit.quotaTitle}:{' '}
                    <strong className="text-[var(--theme-ink)]">
                      {formatNumber(fundQuota.activeAdminFunds, lang)}/{formatNumber(fundQuota.maxFunds, lang)}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={handleOpenLimitPanel}
                    className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border text-xs font-semibold whitespace-nowrap ${
                      fundQuota.latestRequest?.status === 'pending'
                        ? 'border-[var(--theme-accent)]/45 bg-[var(--theme-accent)]/12 text-[var(--theme-accent-strong)]'
                        : 'border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-[var(--theme-ink)]'
                    }`}
                  >
                    {fundQuota.latestRequest?.status === 'pending' ? (
                      <>
                        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{t.fundLimit.pendingTitle}</span>
                      </>
                    ) : (
                      <>
                        <Layers className="w-3.5 h-3.5 text-[var(--theme-primary)] shrink-0" aria-hidden="true" />
                        <span>{t.fundLimit.requestMoreBtn}</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {liveNotice && (
              <div
                role="status"
                aria-live="polite"
                className={`rounded-2xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 transition-all ${
                  liveNotice.isDraw
                    ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)]/12 text-[var(--theme-primary)]'
                    : 'border-[var(--theme-accent)]/40 bg-[var(--theme-accent)]/10 text-[var(--theme-ink)]'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Bell className="w-4 h-4 shrink-0 text-[var(--theme-primary)]" aria-hidden="true" />
                  <span className="truncate">{liveNotice.text}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setLiveNotice(null)}
                  aria-label={t.actions.close}
                  className="p-1 rounded-lg hover:bg-[var(--theme-surface-alt)] shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {actionError && (
              <div
                role="alert"
                className="rounded-2xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] px-4 py-3 text-xs font-medium text-[var(--theme-danger-text)] flex items-center justify-between gap-3"
              >
                <span>{actionError}</span>
                <button
                  type="button"
                  onClick={() => setActionError(null)}
                  className="text-xs font-semibold underline shrink-0"
                >
                  {t.actions.close}
                </button>
              </div>
            )}

            {/* Temporarily disabled Assistant view; restore `activeTab === 'assistant'` branch to re-enable AiAssistantSection.
            {activeTab === 'assistant' ? (
              <AiAssistantSection lang={lang} fund={selectedFund} />
            ) : loadingFund ? (
            */}
            {activeTab === 'guide' ? (
              <AppPortfolioSection
                lang={lang}
                variant="workspace"
                activeRole={activeRole}
                onPrimaryAction={() =>
                  activeRole === 'admin' ? handleOpenCreateOrLimit() : setJoinOpen(true)
                }
                onSecondaryAction={() => setActiveTab('overview')}
              />
            ) : loadingFund ? (
              <div className="glass-panel rounded-2xl p-8 text-center text-sm text-[var(--theme-ink-muted)]">
                {t.auth.loading}
              </div>
            ) : !selectedFund ? (
              <section className="glass-panel rounded-2xl p-8 sm:p-12 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[var(--theme-primary)]/10 text-[var(--theme-primary)] flex items-center justify-center mx-auto">
                  <Wallet className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h1 className="text-lg font-bold text-[var(--theme-ink)]">
                    {activeRole === 'admin'
                      ? t.dashboard.noFundsAdminTitle
                      : t.dashboard.noFundsMemberTitle}
                  </h1>
                  <p className="text-sm text-[var(--theme-ink-muted)]">
                    {activeRole === 'admin'
                      ? t.dashboard.noFundsAdminDesc
                      : t.dashboard.noFundsMemberDesc}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  {activeRole === 'admin' ? (
                    <button
                      type="button"
                      onClick={handleOpenCreateOrLimit}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-sm font-semibold hover:bg-[var(--theme-primary-hover)]"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>{t.actions.createFund}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setJoinOpen(true)}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-sm font-semibold hover:bg-[var(--theme-primary-hover)]"
                    >
                      <Ticket className="w-4 h-4" aria-hidden="true" />
                      <span>{t.actions.joinFund}</span>
                    </button>
                  )}
                </div>
              </section>
            ) : activeTab === 'overview' ? (
              <OverviewSection
                lang={lang}
                user={user}
                fund={selectedFund}
                activeFundsCount={funds.length}
                busyAction={busyAction}
                onConfirmMyPayment={handleConfirmMyPayment}
                onNavigateTab={setActiveTab}
                onOpenJoinModal={() => setJoinOpen(true)}
                onRequestDeleteFund={() =>
                  setDeleteFundTarget({ id: selectedFund.id, name: selectedFund.name })
                }
              />
            ) : activeTab === 'payments' ? (
              <MembersPaymentsSection
                lang={lang}
                user={user}
                fund={selectedFund}
                busyAction={busyAction}
                onConfirmMyPayment={handleConfirmMyPayment}
                onVerifyMemberPayment={handleVerifyMemberPayment}
                onVerifyAllPending={handleVerifyAllPending}
                onCreateInvite={handleCreateInvite}
                onRevokeInvite={handleRevokeInvite}
                onAddMember={handleAddMember}
                onRemoveMember={handleRemoveMember}
                onReplaceMember={handleReplaceMember}
              />
            ) : activeTab === 'spin' ? (
              <LuckySpinSection
                lang={lang}
                theme={theme}
                user={user}
                fund={selectedFund}
              />
            ) : (
              <LotterySection
                lang={lang}
                fund={selectedFund}
                busyAction={busyAction}
                lastDrawResult={lastDrawResult}
                onRunDraw={handleRunDraw}
                onNavigateTab={setActiveTab}
              />
            )}
          </main>
        </div>
      </div>

      <MobileBottomNav lang={lang} activeTab={activeTab} onSelectTab={setActiveTab} />

      <CreateFundModal
        lang={lang}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={handleCreateFund}
      />

      <JoinFundModal
        lang={lang}
        open={joinOpen}
        initialCode={pendingInviteCode}
        onClose={() => setJoinOpen(false)}
        onJoin={handleJoinFund}
      />

      <ProfileModal
        lang={lang}
        open={profileOpen}
        user={user}
        onClose={() => setProfileOpen(false)}
        onSave={handleSaveProfile}
      />

      <DeleteFundModal
        lang={lang}
        fund={deleteFundTarget}
        onClose={() => setDeleteFundTarget(null)}
        onConfirmDelete={handleDeleteFund}
      />

      <FundLimitRequestModal
        lang={lang}
        open={limitModalOpen}
        quota={fundQuota}
        triggeredByLimitReached={limitModalTriggeredByCreate}
        onClose={() => setLimitModalOpen(false)}
        onQuotaUpdated={(nextQuota) => setFundQuota(nextQuota)}
        onProceedCreateFund={() => setCreateOpen(true)}
      />

      {canAccessSuperAdmin && (
        <SuperAdminConsole
          lang={lang}
          open={superAdminOpen}
          onClose={() => setSuperAdminOpen(false)}
          onFundsChanged={() => refreshFunds(selectedFundId)}
        />
      )}
    </div>
  );
}
