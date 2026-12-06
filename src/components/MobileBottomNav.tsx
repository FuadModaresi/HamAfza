import React from 'react';
import { Award, BookOpen, Disc3, LayoutDashboard, Users } from 'lucide-react';
// MessageSquare icon temporarily unused while the Assistant section is disabled.
// import { MessageSquare } from 'lucide-react';
import { getCopy } from '../shared/i18n';
import { getPortfolioCopy } from '../shared/portfolioData';
import type { Language } from '../shared/types';
import type { ActiveTab } from './TopBar';

interface MobileBottomNavProps {
  lang: Language;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
}

export function MobileBottomNav({ lang, activeTab, onSelectTab }: MobileBottomNavProps) {
  const t = getCopy(lang);
  const portfolioCopy = getPortfolioCopy(lang);

  const items: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: t.nav.overview, icon: LayoutDashboard },
    { id: 'payments', label: t.nav.payments, icon: Users },
    { id: 'lottery', label: t.nav.lottery, icon: Award },
    { id: 'spin', label: t.nav.spin, icon: Disc3 },
    { id: 'guide', label: portfolioCopy.navLabel, icon: BookOpen },
    // Temporarily removed Assistant tab from mobile navigation; restore alongside TopBar & App.tsx when re-enabling.
    // { id: 'assistant', label: t.nav.assistant, icon: MessageSquare },
  ];

  return (
    <nav
      aria-label={lang === 'fa' ? 'ناوبری موبایل' : 'Mobile navigation'}
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 glass-header border-t grid grid-cols-5 items-center px-1"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            aria-current={active ? 'page' : undefined}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors px-0.5 ${
              active ? 'text-[var(--theme-primary)]' : 'text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)]'
            }`}
          >
            <Icon className="w-5 h-5" aria-hidden="true" />
            <span className="text-[10px] sm:text-[11px] font-medium leading-none truncate max-w-[60px]">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
