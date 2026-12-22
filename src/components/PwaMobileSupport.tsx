import { useEffect, useMemo, useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import type { Language } from '../shared/types';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'hamafza_pwa_install_dismissed_v1';

export function PwaMobileSupport({ lang: langProp }: { lang?: Language }) {
  const [docLang, setDocLang] = useState<Language>(() =>
    typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'fa'
  );
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [offline, setOffline] = useState<boolean>(() => {
    try {
      return typeof navigator !== 'undefined' && navigator.onLine === false;
    } catch {
      return false;
    }
  });
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  const lang: Language = langProp ?? docLang;

  useEffect(() => {
    if (langProp) return;
    const observer = new MutationObserver(() => {
      setDocLang(document.documentElement.lang === 'en' ? 'en' : 'fa');
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    return () => observer.disconnect();
  }, [langProp]);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallEvent(null);
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const copy = useMemo(
    () =>
      lang === 'fa'
        ? {
            installTitle: 'نصب اپلیکیشن هم‌افزا',
            installDesc: 'تجربه سریع‌تر و آفلاین روی موبایل',
            installCta: 'نصب',
            later: 'بعداً',
            offline: 'اتصال اینترنت قطع است — اطلاعات ذخیره‌شده نمایش داده می‌شود.',
          }
        : {
            installTitle: 'Install HamAfza',
            installDesc: 'Faster, offline-ready mobile experience',
            installCta: 'Install',
            later: 'Later',
            offline: 'You are offline — showing cached data.',
          },
    [lang]
  );

  const handleInstall = async () => {
    if (!installEvent) return;
    try {
      await installEvent.prompt();
      await installEvent.userChoice;
    } catch {
      // ignore prompt errors
    } finally {
      setInstallEvent(null);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const showInstall = Boolean(installEvent) && !dismissed;

  return (
    <>
      {offline && (
        <div
          role="status"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[80] flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-200 backdrop-blur-md shadow-lg"
        >
          <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{copy.offline}</span>
        </div>
      )}

      {showInstall && (
        <div className="fixed bottom-20 md:bottom-5 inset-x-3 md:inset-x-auto md:right-5 z-[70]">
          <div className="mx-auto md:mx-0 max-w-md flex items-center gap-3 rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface)] p-3 shadow-xl backdrop-blur-md">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--theme-primary)]/15 text-[var(--theme-primary)] shrink-0">
              <Download className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--theme-ink)] truncate">
                {copy.installTitle}
              </p>
              <p className="text-[11px] text-[var(--theme-ink-muted)] truncate">
                {copy.installDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={handleInstall}
              className="rounded-lg bg-[var(--theme-primary)] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90"
            >
              {copy.installCta}
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label={copy.later}
              className="rounded-lg p-1.5 text-[var(--theme-ink-muted)] hover:bg-[var(--theme-surface-soft)]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
