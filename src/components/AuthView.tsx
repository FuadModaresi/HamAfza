import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Globe, ShieldCheck, Ticket, Users } from 'lucide-react';
import { api } from '../lib/api';
import { getCopy } from '../shared/i18n';
import { getPortfolioCopy } from '../shared/portfolioData';
import type { Language, UserProfile } from '../shared/types';
import { AppPortfolioSection } from './AppPortfolioSection';
import { BrandLogo } from './BrandLogo';
import { HeroFunds3dSvg } from './HeroFunds3dSvg';

interface AuthViewProps {
  lang: Language;
  pendingInviteCode?: string;
  onToggleLang: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthView({
  lang,
  pendingInviteCode = '',
  onToggleLang,
  onAuthenticated,
}: AuthViewProps) {
  const t = getCopy(lang);
  const portfolioCopy = getPortfolioCopy(lang);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register({ name, email, phone, password });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  const scrollToPortfolio = () => {
    document.getElementById('hamafza-portfolio')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const scrollToAuth = () => {
    document.getElementById('auth-form-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      document.getElementById('auth-email')?.focus();
    }, 350);
  };

  const ArrowIcon = lang === 'fa' ? ArrowLeft : ArrowRight;

  return (
    <div className="min-h-screen glass-app-bg text-[var(--theme-ink)] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 shrink-0">
          <BrandLogo lang={lang} animated3d />
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={scrollToPortfolio}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs sm:text-sm font-medium text-[var(--theme-ink-secondary)] hover:text-[var(--theme-primary)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--theme-primary)]"
          >
            <BookOpen className="w-4 h-4 text-[var(--theme-primary)] shrink-0" aria-hidden="true" />
            <span>{portfolioCopy.navLabel}</span>
          </button>
          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl glass-panel-soft text-sm font-medium text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--theme-primary)]"
          >
            <Globe className="w-4 h-4 text-[var(--theme-primary)]" aria-hidden="true" />
            <span>{lang === 'fa' ? t.actions.switchToEn : t.actions.switchToFa}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-12">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:items-stretch">
          {/* Editorial Hero Panel */}
          <section className="lg:col-span-6 glass-panel rounded-3xl overflow-hidden flex flex-col justify-between">
            <div className="p-6 sm:p-8 space-y-4">
              <p className="text-xs font-medium text-[var(--theme-primary)] tracking-tight">
                {t.brandTagline}
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold leading-snug text-[var(--theme-ink)] [text-wrap:balance]">
                {t.auth.heroTitle}
              </h1>
              <p className="text-sm sm:text-base text-[var(--theme-ink-muted)] leading-relaxed">
                {t.auth.heroSubtitle}
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--theme-ink-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[var(--theme-primary)]" aria-hidden="true" />
                  {lang === 'fa' ? 'قرعه‌کشی رمزنگاری‌شده SHA-256' : 'SHA-256 Verifiable Draws'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-[var(--theme-primary)]" aria-hidden="true" />
                  {lang === 'fa' ? 'دعوت اختصاصی برای هر عضو' : 'Unique Per-Member Invites'}
                </span>
              </div>
            </div>

            <div className="relative h-56 sm:h-72 lg:h-80 w-full bg-[var(--theme-surface-muted)] border-t border-[var(--theme-border)]">
              <HeroFunds3dSvg lang={lang} />
            </div>
          </section>

          {/* Clean Sign In & Registration */}
          <section
            id="auth-form-panel"
            className="lg:col-span-6 glass-panel rounded-3xl p-6 sm:p-8 flex flex-col justify-between gap-6"
          >
            <div className="space-y-5">
              {pendingInviteCode && (
                <div className="rounded-2xl border border-[var(--theme-primary)]/30 bg-[var(--theme-primary)]/8 px-4 py-3 flex items-center gap-2.5 text-xs font-medium text-[var(--theme-primary)]">
                  <Ticket className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {t.auth.inviteBanner}{' '}
                    <span className="font-mono-tabular font-bold">({pendingInviteCode})</span>
                  </span>
                </div>
              )}

              {/* Segmented Tabs */}
              <div
                role="tablist"
                aria-label={lang === 'fa' ? 'انتخاب ورود یا ثبت‌نام' : 'Authentication mode'}
                className="grid grid-cols-2 gap-1 p-1 bg-[var(--theme-surface-alt)] rounded-xl"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`min-h-[44px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-[var(--theme-surface-card)] text-[var(--theme-ink)] shadow-xs'
                      : 'text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)]'
                  }`}
                >
                  {t.auth.loginTab}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`min-h-[44px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-[var(--theme-surface-card)] text-[var(--theme-ink)] shadow-xs'
                      : 'text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)]'
                  }`}
                >
                  {t.auth.registerTab}
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="auth-name" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
                        {t.auth.nameLabel}
                      </label>
                      <input
                        id="auth-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="auth-phone" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
                        {t.auth.phoneLabel}
                      </label>
                      <input
                        id="auth-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="09120000000"
                        className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] font-mono-tabular focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
                    {t.auth.emailLabel}
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] text-left focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
                  />
                </div>

                <div>
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
                    {t.auth.passwordLabel}
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] text-left focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--theme-danger-text)]"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-sm font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-primary)]"
                >
                  <span>{busy ? t.auth.loading : mode === 'login' ? t.actions.signIn : t.actions.register}</span>
                  <ArrowIcon className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>
            </div>

            <div className="pt-4 border-t border-[var(--theme-border)]">
              <p className="text-xs text-[var(--theme-ink-muted)] leading-relaxed">
                {t.auth.roleAfterLoginHint}
              </p>
            </div>
          </section>
        </div>

        <AppPortfolioSection
          lang={lang}
          variant="landing"
          onPrimaryAction={scrollToAuth}
        />
      </main>
    </div>
  );
}
