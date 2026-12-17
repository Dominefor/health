import { useEffect, useState } from 'react';
import { Download, Share, WifiOff } from 'lucide-react';
import { isNativePlatform } from '../services/notificationService';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    if (isNativePlatform() || typeof window === 'undefined') return;

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function PWAInstallButton({ fullWidth = false }: { fullWidth?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isNativePlatform() || isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`${
          fullWidth ? 'w-full' : ''
        } min-h-[48px] px-4 py-2.5 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors`}
      >
        <Download size={18} aria-hidden="true" />
        <span>Установить на экран</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`${
            fullWidth ? 'w-full' : ''
          } min-h-[48px] px-4 py-2.5 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-[var(--text-primary)] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors`}
        >
          <Share size={18} aria-hidden="true" />
          <span>На экран iPhone</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 space-y-4 shadow-xl">
              <h2
                id="ios-install-title"
                className="font-display text-xl font-semibold text-[var(--text-primary)]"
              >
                Добавление на экран iPhone
              </h2>
              <ol className="space-y-2.5 text-sm text-[var(--text-secondary)] leading-relaxed list-decimal list-inside">
                <li>
                  Нажмите кнопку <strong>«Поделиться»</strong> (квадрат со стрелкой вверх) на панели
                  Safari.
                </li>
                <li>
                  Прокрутите список вниз и выберите <strong>«На экран Домой»</strong>.
                </li>
                <li>
                  Откройте появившуюся иконку <strong>«Забота»</strong> с рабочего стола — тогда
                  станут доступны фоновые Push-уведомления.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[48px] rounded-2xl bg-[var(--accent-sage)] text-[#FAF7F2] text-base font-semibold"
              >
                Понятно
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    if (isNativePlatform() || typeof window === 'undefined') return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isNativePlatform() || isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 lg:bottom-5 left-4 z-40 inline-flex items-center gap-2 rounded-2xl bg-[var(--accent-terracotta)] px-3.5 py-2 text-xs font-semibold text-[#FAF7F2] shadow-lg"
    >
      <WifiOff size={15} aria-hidden="true" />
      <span>Автономный режим — данные сохраняются на устройстве</span>
    </div>
  );
}
