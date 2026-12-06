import React, { useState } from 'react';
import { BookOpen, Globe, LogOut, Pencil, Shield, Ticket, Users } from 'lucide-react';
import { getCopy } from '../shared/i18n';
import { getPortfolioCopy } from '../shared/portfolioData';
import type { AppRole, Language, UserProfile } from '../shared/types';
import { AppPortfolioSection } from './AppPortfolioSection';
import { BrandLogo } from './BrandLogo';
import { UserAvatar } from './UserAvatar';

interface RoleSelectViewProps {
  lang: Language;
  user: UserProfile;
  pendingInviteCode?: string;
  onToggleLang: () => void;
  onSelectRole: (role: AppRole) => Promise<void>;
  onOpenProfile: () => void;
  onLogout: () => Promise<void>;
}

export function RoleSelectView({
  lang,
  user,
  pendingInviteCode = '',
  onToggleLang,
  onSelectRole,
  onOpenProfile,
  onLogout,
}: RoleSelectViewProps) {
  const t = getCopy(lang);
  const rs = t.roleSelect;
  const portfolioCopy = getPortfolioCopy(lang);
  const [busyRole, setBusyRole] = useState<AppRole | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePick = async (role: AppRole) => {
    setError(null);
    setBusyRole(role);
    try {
      await onSelectRole(role);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusyRole(null);
    }
  };

  return (
    <div className="min-h-screen glass-app-bg text-[var(--theme-ink)] flex flex-col">
      <header className="w-full max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <BrandLogo lang={lang} animated3d />

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            aria-expanded={showGuide}
            onClick={() => setShowGuide((prev) => !prev)}
            className={`inline-flex items-center gap-2 min-h-[40px] px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
              showGuide
                ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)]/12 text-[var(--theme-primary)]'
                : 'glass-panel-soft border-transparent text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
            <span className="hidden sm:inline">{portfolioCopy.navLabel}</span>
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            className="inline-flex items-center gap-2 min-h-[40px] px-3 rounded-xl glass-panel-soft text-xs font-medium text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors"
          >
            <Pencil className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
            <span className="hidden sm:inline">{t.profile.editButton}</span>
          </button>

          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl glass-panel-soft text-xs font-medium text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors"
          >
            <Globe className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
            <span>{lang === 'fa' ? 'EN' : 'FA'}</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            aria-label={t.actions.signOut}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] text-xs font-medium text-[var(--theme-danger-text)] hover:opacity-90 transition-opacity"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{t.actions.signOut}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 flex flex-col justify-center">
        <div className="space-y-6">
          {/* Signed-in User Identity Card */}
          <div className="glass-panel rounded-2xl p-4 sm:p-5 flex items-center gap-3.5">
            <UserAvatar name={user.name} avatarUrl={user.avatarUrl} size="md" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-[var(--theme-ink)] truncate">{user.name}</p>
              <p className="text-xs text-[var(--theme-ink-muted)] truncate">
                <span dir="ltr">{user.email}</span>
              </p>
            </div>
          </div>

          <div className="space-y-1.5 text-center sm:text-start">
            <h1 className="text-2xl sm:text-3xl font-bold text-[var(--theme-ink)]">{rs.title}</h1>
            <p className="text-sm text-[var(--theme-ink-muted)] leading-relaxed">{rs.subtitle}</p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] px-4 py-3 text-xs font-medium text-[var(--theme-danger-text)]"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Admin Role Card */}
            <section className="glass-panel rounded-3xl p-6 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[var(--theme-primary)]/12 text-[var(--theme-primary)] flex items-center justify-center">
                  <Shield className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-bold text-[var(--theme-ink)]">{rs.adminTitle}</h2>
                  <p className="text-xs sm:text-sm text-[var(--theme-ink-muted)] leading-relaxed">{rs.adminDesc}</p>
                </div>
                <p className="text-xs font-medium text-[var(--theme-primary)] bg-[var(--theme-surface-soft)]/75 border border-[var(--theme-border)] rounded-xl px-3 py-2">
                  {rs.adminIsolationNote}
                </p>
              </div>

              <button
                type="button"
                disabled={busyRole !== null}
                onClick={() => handlePick('admin')}
                className="w-full min-h-[48px] px-4 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-sm font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60 transition-colors"
              >
                {busyRole === 'admin' ? rs.switching : rs.adminEnter}
              </button>
            </section>

            {/* Member Role Card */}
            <section className="glass-panel rounded-3xl p-6 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[var(--theme-accent)]/15 text-[var(--theme-accent-strong)] flex items-center justify-center">
                  <Users className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-bold text-[var(--theme-ink)]">{rs.memberTitle}</h2>
                  <p className="text-xs sm:text-sm text-[var(--theme-ink-muted)] leading-relaxed">{rs.memberDesc}</p>
                </div>
                <p className="text-xs font-medium text-[var(--theme-ink-secondary)] bg-[var(--theme-surface-soft)] border border-[var(--theme-border)] rounded-xl px-3 py-2">
                  {rs.memberInviteNote}
                </p>
                {pendingInviteCode && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--theme-primary)] bg-[var(--theme-primary)]/10 rounded-xl px-3 py-2 font-mono-tabular">
                    <Ticket className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{pendingInviteCode}</span>
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={busyRole !== null}
                onClick={() => handlePick('member')}
                className="w-full min-h-[48px] px-4 rounded-xl border border-[var(--theme-primary)] bg-[var(--theme-surface-soft)] text-[var(--theme-primary)] text-sm font-semibold hover:bg-[var(--theme-primary)] hover:text-[var(--theme-on-primary)] disabled:opacity-60 transition-colors"
              >
                {busyRole === 'member' ? rs.switching : rs.memberEnter}
              </button>
            </section>
          </div>

          {showGuide && (
            <div className="pt-4">
              <AppPortfolioSection
                lang={lang}
                variant="landing"
                onPrimaryAction={() => setShowGuide(false)}
              />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
