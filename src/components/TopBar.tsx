import React from 'react';
import { Plus, Ticket } from 'lucide-react';
import { getCopy } from '../shared/i18n';
import { getPortfolioCopy } from '../shared/portfolioData';
import type { AppRole, Language } from '../shared/types';
import { BrandLogo } from './BrandLogo';

// Note: 'assistant' tab is temporarily removed from ActiveTab; re-add '| "assistant"' when restoring AiAssistantSection.
export type ActiveTab = 'overview' | 'payments' | 'lottery' | 'spin' | 'guide';

interface TopBarProps {
  lang: Language;
  activeRole: AppRole;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onCreateFund: () => void;
  onJoinFund: () => void;
}

export function TopBar({
  lang,
  activeRole,
  activeTab,
  onSelectTab,
  onCreateFund,
  onJoinFund,
}: TopBarProps) {
  const t = getCopy(lang);
  const portfolioCopy = getPortfolioCopy(lang);

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'overview', label: t.nav.overview },
    { id: 'payments', label: t.nav.payments },
    { id: 'lottery', label: t.nav.lottery },
    { id: 'spin', label: t.nav.spin },
    { id: 'guide', label: portfolioCopy.navLabel },
    // Temporarily removed Assistant section from primary navigation (keep AiAssistantSection & /api/ai/chat intact for future re-enable).
    // { id: 'assistant', label: t.nav.assistant },
  ];

  return (
    <header className="sticky top-0 z-30 h-14 md:h-16 glass-header border-b">
      <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Brand icon + art-font wordmark */}
        <a
          href="#overview"
          onClick={(e) => {
            e.preventDefault();
            onSelectTab('overview');
          }}
          className="inline-flex items-center rounded-lg shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-primary)]"
        >
          <BrandLogo lang={lang} animated3d />
        </a>

        {/* Zone 2: 4 clean single-line navigation links */}
        <nav
          aria-label={lang === 'fa' ? 'منوی اصلی' : 'Primary navigation'}
          className="hidden md:flex items-center gap-6"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--theme-primary)] ${
                  active
                    ? 'text-[var(--theme-primary)] font-semibold'
                    : 'text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)]'
                }`}
              >
                <span>{item.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[13px] h-0.5 bg-[var(--theme-primary)] rounded-full"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Role-specific Primary CTA */}
        <div className="flex items-center shrink-0">
          {activeRole === 'admin' ? (
            <button
              type="button"
              onClick={onCreateFund}
              className="inline-flex items-center gap-1.5 min-h-[40px] md:min-h-[42px] px-4 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs sm:text-sm font-semibold hover:bg-[var(--theme-primary-hover)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-primary)]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{t.actions.createFund}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onJoinFund}
              className="inline-flex items-center gap-1.5 min-h-[40px] md:min-h-[42px] px-4 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs sm:text-sm font-semibold hover:bg-[var(--theme-primary-hover)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-primary)]"
            >
              <Ticket className="w-4 h-4" aria-hidden="true" />
              <span>{t.actions.joinFund}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
