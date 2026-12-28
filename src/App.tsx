import { useEffect, useRef, useState } from 'react';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import {
  Activity,
  CalendarDays,
  CheckSquare,
  Moon,
  Pill,
  Settings,
  Sun,
  Type,
} from 'lucide-react';
import { AlarmModal } from './components/AlarmModal';
import { CalendarView } from './components/CalendarView';
import { DiaryView } from './components/DiaryView';
import { GuidesAndSettingsView } from './components/GuidesAndSettingsView';
import { MedicationsView } from './components/MedicationsView';
import { OnboardingTourModal } from './components/OnboardingTourModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallPrompt';
import { TodayView } from './components/TodayView';
import {
  isNativePlatform,
  notificationService,
  type ActiveAlarmPayload,
  type NotificationPermissionReport,
} from './services/notificationService';
import { syncWebPushSchedule } from './services/pushService';
import {
  clearDemoItems,
  deletePrnLog,
  loadAppData,
  logPrnDose,
  markDoseTaken,
  refillMedicationStock,
  resetToCleanSlate,
  saveAppData,
  skipDose,
  snoozeDose,
  undoDoseTaken,
} from './services/storageService';
import { getGenderCopy } from './utils/genderUtils';
import type {
  AppData,
  AppTab,
  FontSizeMode,
  Medication,
  PersonalNote,
  UserProfile,
  VitalsEntry,
} from './types/health';

const FONT_SIZE_CYCLE: FontSizeMode[] = ['normal', 'large', 'xlarge'];
const FONT_SIZE_LABELS: Record<FontSizeMode, string> = {
  normal: 'Обычный',
  large: 'Крупный',
  xlarge: 'Очень крупный',
};

const NAV_TABS: Array<{ id: AppTab; label: string; icon: typeof CheckSquare }> = [
  { id: 'today', label: 'Сегодня', icon: CheckSquare },
  { id: 'calendar', label: 'Календарь', icon: CalendarDays },
  { id: 'meds', label: 'Аптечка', icon: Pill },
  { id: 'diary', label: 'Дневник', icon: Activity },
  { id: 'guides', label: 'Настройки', icon: Settings },
];

export default function App() {
  const [data, setData] = useState<AppData>(() => loadAppData());
  const [activeTab, setActiveTab] = useState<AppTab>('today');
  const [activeAlarm, setActiveAlarm] = useState<ActiveAlarmPayload | null>(null);
  const [permReport, setPermReport] = useState<NotificationPermissionReport | null>(null);
  const [autostartSkipped] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  });
  const latestDataRef = useRef(data);
  latestDataRef.current = data;
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  // Persist to localStorage & sync DOM theme / font scale / Android SystemBars style
  useEffect(() => {
    saveAppData(data);
    const root = document.documentElement;
    root.classList.toggle('dark', data.profile.theme === 'dark');
    root.setAttribute('data-font-scale', data.profile.fontSize);

    if (isNativePlatform()) {
      SystemBars.setStyle({
        style: data.profile.theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
      }).catch(() => {});
    }
  }, [data]);

  // Always scroll to top when switching tabs
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [activeTab]);

  // Request native permissions on first launch, consume offline actions & re-sync on resume
  useEffect(() => {
    let active = true;
    const applyPendingActions = async () => {
      const pending = await notificationService.consumePendingNativeActions();
      if (!active || pending.length === 0) return;
      setData((prev) => {
        let next = prev;
        for (const act of pending) {
          if (act.actionId === 'TAKEN') {
            next = markDoseTaken(next, act.medicationId, act.date, act.scheduledTime);
          } else if (act.actionId === 'SNOOZE_15') {
            next = snoozeDose(next, act.medicationId, act.date, act.scheduledTime, 15);
          }
        }
        return next;
      });
    };

    const syncCurrent = async () => {
      const current = latestDataRef.current;
      await notificationService.syncRolling7DaySchedule(current.medications, current.doseLogs, {
        soundEnabled: current.profile.soundEnabled,
        browserNotificationsEnabled: current.profile.browserNotificationsEnabled,
        repeatRemindersEnabled: current.profile.repeatRemindersEnabled,
        repeatIntervalMinutes: current.profile.repeatIntervalMinutes,
        repeatMaxCount: current.profile.repeatMaxCount,
        takenActionLabel: getGenderCopy(current.profile.gender).takenButton,
      });
      await syncWebPushSchedule(current.medications, current.doseLogs, {
        repeatRemindersEnabled: current.profile.repeatRemindersEnabled,
        repeatIntervalMinutes: current.profile.repeatIntervalMinutes,
        repeatMaxCount: current.profile.repeatMaxCount,
      });
    };

    const initNativeAndPerms = async () => {
      await notificationService.initializeNativeChannels();
      await applyPendingActions();
      let report = await notificationService.checkPermissionsAndHealth();
      if (report.isNative && report.displayPermission === 'prompt') {
        report = await notificationService.requestPermissions();
      }
      if (!active) return;
      setPermReport(report);
      await syncCurrent();
      const refreshed = await notificationService.checkPermissionsAndHealth();
      if (active) setPermReport(refreshed);
    };

    initNativeAndPerms();

    const handleResume = async () => {
      if (document.visibilityState === 'hidden') return;
      await applyPendingActions();
      await syncCurrent();
      const report = await notificationService.checkPermissionsAndHealth();
      if (active) setPermReport(report);
    };

    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);
    return () => {
      active = false;
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, []);

  // Sync notification scheduler & native callbacks whenever medications/logs/settings change
  useEffect(() => {
    notificationService.setCallbacks(
      (payload) => setActiveAlarm(payload),
      (actionId, payload) => {
        if (actionId === 'TAKEN') {
          setData((prev) =>
            markDoseTaken(prev, payload.medicationId, payload.date, payload.scheduledTime)
          );
        } else if (actionId === 'SNOOZE_15') {
          setData((prev) =>
            snoozeDose(prev, payload.medicationId, payload.date, payload.scheduledTime, 15)
          );
        }
      }
    );

    notificationService
      .syncRolling7DaySchedule(data.medications, data.doseLogs, {
        soundEnabled: data.profile.soundEnabled,
        browserNotificationsEnabled: data.profile.browserNotificationsEnabled,
        repeatRemindersEnabled: data.profile.repeatRemindersEnabled,
        repeatIntervalMinutes: data.profile.repeatIntervalMinutes,
        repeatMaxCount: data.profile.repeatMaxCount,
        takenActionLabel: getGenderCopy(data.profile.gender).takenButton,
      })
      .then(() => notificationService.checkPermissionsAndHealth())
      .then((report) => setPermReport(report))
      .catch(() => {});

    syncWebPushSchedule(data.medications, data.doseLogs, {
      repeatRemindersEnabled: data.profile.repeatRemindersEnabled,
      repeatIntervalMinutes: data.profile.repeatIntervalMinutes,
      repeatMaxCount: data.profile.repeatMaxCount,
    }).catch(() => {});
  }, [
    data.medications,
    data.doseLogs,
    data.profile.soundEnabled,
    data.profile.browserNotificationsEnabled,
    data.profile.repeatRemindersEnabled,
    data.profile.repeatIntervalMinutes,
    data.profile.repeatMaxCount,
    data.profile.gender,
  ]);

  const resyncAndRefreshReport = async (report: NotificationPermissionReport) => {
    setPermReport(report);
    await notificationService.syncRolling7DaySchedule(data.medications, data.doseLogs, {
      soundEnabled: data.profile.soundEnabled,
      browserNotificationsEnabled: data.profile.browserNotificationsEnabled,
      repeatRemindersEnabled: data.profile.repeatRemindersEnabled,
      repeatIntervalMinutes: data.profile.repeatIntervalMinutes,
      repeatMaxCount: data.profile.repeatMaxCount,
      takenActionLabel: getGenderCopy(data.profile.gender).takenButton,
    });
    const refreshed = await notificationService.checkPermissionsAndHealth();
    setPermReport(refreshed);
  };

  const handleRequestNotificationPermission = async () => {
    const report = await notificationService.requestPermissions();
    if (report.displayPermission === 'granted') {
      updateProfile({ browserNotificationsEnabled: true });
    }
    await resyncAndRefreshReport(report);
  };

  const handleRequestExactAlarm = async () => {
    const report = await notificationService.requestExactAlarmPermission();
    await resyncAndRefreshReport(report);
  };

  const handleRequestBatteryExemption = async () => {
    const report = await notificationService.requestBatteryExemption();
    await resyncAndRefreshReport(report);
  };

  const handleOpenNotificationSettings = async () => {
    const report = await notificationService.openNativeNotificationSettings();
    await resyncAndRefreshReport(report);
  };

  const updateProfile = (patch: Partial<UserProfile>) => {
    setData((prev) => ({ ...prev, profile: { ...prev.profile, ...patch } }));
  };

  const cycleFontSize = () => {
    const idx = FONT_SIZE_CYCLE.indexOf(data.profile.fontSize);
    const next = FONT_SIZE_CYCLE[(idx + 1) % FONT_SIZE_CYCLE.length];
    updateProfile({ fontSize: next });
  };

  const toggleTheme = () => {
    updateProfile({ theme: data.profile.theme === 'dark' ? 'light' : 'dark' });
  };

  const handleSaveMedication = (med: Medication) => {
    setData((prev) => {
      const exists = prev.medications.some((m) => m.id === med.id);
      return {
        ...prev,
        medications: exists
          ? prev.medications.map((m) => (m.id === med.id ? med : m))
          : [...prev.medications, med],
      };
    });
  };

  const handleDeleteMedication = (id: string) => {
    setData((prev) => ({
      ...prev,
      medications: prev.medications.filter((m) => m.id !== id),
    }));
  };

  const handleSaveNote = (note: PersonalNote) => {
    setData((prev) => {
      const exists = prev.personalNotes.some((n) => n.id === note.id);
      return {
        ...prev,
        personalNotes: exists
          ? prev.personalNotes.map((n) => (n.id === note.id ? note : n))
          : [note, ...prev.personalNotes],
      };
    });
  };

  const showOnboarding = !data.profile.onboardingCompleted && !autostartSkipped;
  const hasDemoItems =
    data.medications.some((m) => m.isDemo) ||
    data.vitals.some((v) => v.isDemo) ||
    data.personalNotes.some((n) => n.isDemo);

  const handleMainTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    if (showOnboarding || activeAlarm) {
      swipeStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'input, textarea, select, [data-no-swipe], .overflow-x-auto, [role="dialog"], [role="alertdialog"]'
      )
    ) {
      swipeStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleMainTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    if (showOnboarding || activeAlarm) return;

    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.5) return;

    const idx = NAV_TABS.findIndex((t) => t.id === activeTab);
    if (idx === -1) return;
    const nextIdx = dx < 0 ? idx + 1 : idx - 1;
    if (nextIdx >= 0 && nextIdx < NAV_TABS.length) {
      setActiveTab(NAV_TABS[nextIdx].id);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col overflow-x-clip">
      {/* Sticky Compact Top Bar (pt-safe wraps fixed-height row so safe area never crushes buttons) */}
      <header className="sticky top-0 z-30 pt-safe bg-[var(--bg-card)]/95 backdrop-blur-md border-b border-[var(--border-hairline)] no-print">
        <div className="h-[56px] lg:h-[64px] px-3 sm:px-5 lg:px-8 flex items-center justify-between gap-2">
          <span className="font-display text-[17px] sm:text-[20px] font-semibold text-[var(--text-primary)] truncate min-w-0">
            Забота о здоровье
          </span>

          {/* Font Scale & Theme Controls (fixed px sizes so header stays inside 360px viewport) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Desktop segmented font size */}
            <div
              className="hidden md:flex items-center gap-1 rounded-xl bg-[var(--bg-subtle)] p-1"
              role="group"
              aria-label="Размер шрифта"
            >
              {FONT_SIZE_CYCLE.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => updateProfile({ fontSize: sz })}
                  className={`min-h-[38px] px-3 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors ${
                    data.profile.fontSize === sz
                      ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {FONT_SIZE_LABELS[sz]}
                </button>
              ))}
            </div>

            {/* Mobile compact font size cycle button */}
            <button
              type="button"
              onClick={cycleFontSize}
              className="md:hidden min-h-[44px] px-2.5 rounded-xl bg-[var(--bg-subtle)] text-[var(--text-primary)] text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              aria-label={`Размер шрифта: ${FONT_SIZE_LABELS[data.profile.fontSize]}. Нажмите для переключения`}
            >
              <Type size={15} aria-hidden="true" />
              <span>
                {data.profile.fontSize === 'normal'
                  ? 'Обычный'
                  : data.profile.fontSize === 'large'
                  ? 'Крупный'
                  : 'Макс.'}
              </span>
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-[var(--text-primary)] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              aria-label={
                data.profile.theme === 'dark'
                  ? 'Переключить на светлую тему'
                  : 'Переключить на ночную тему'
              }
            >
              {data.profile.theme === 'dark' ? (
                <Sun size={18} aria-hidden="true" />
              ) : (
                <Moon size={18} aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {data.profile.theme === 'dark' ? 'Светлая' : 'Ночная'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Layout: Desktop Sidebar + Wide Canvas / Mobile Single Column */}
      <div className="flex-1 w-full max-w-7xl mx-auto flex flex-col lg:flex-row">
        {/* Desktop Navigation Rail */}
        <aside
          className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:py-6 lg:px-4 lg:border-r border-[var(--border-hairline)] no-print"
          aria-label="Основная навигация"
        >
          <nav className="space-y-1.5 sticky top-20">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full min-h-[54px] px-4 rounded-2xl font-semibold text-base flex items-center gap-3 transition-colors ${
                    active
                      ? 'bg-[var(--accent-sage)] text-[#FAF7F2]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon size={22} aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="mt-6">
            <PWAInstallButton fullWidth />
          </div>
        </aside>

        {/* Active View Content */}
        <main
          className="flex-1 min-w-0 px-3.5 sm:px-6 lg:px-8 py-5 sm:py-6 pb-[calc(96px+env(safe-area-inset-bottom,0px))] lg:pb-10"
          onTouchStart={handleMainTouchStart}
          onTouchEnd={handleMainTouchEnd}
        >
          {activeTab === 'today' && (
            <TodayView
              profile={data.profile}
              medications={data.medications}
              doseLogs={data.doseLogs}
              permReport={permReport}
              onRequestNotificationPermission={handleRequestNotificationPermission}
              onRequestExactAlarm={handleRequestExactAlarm}
              onRequestBatteryExemption={handleRequestBatteryExemption}
              onTakeDose={(medId, date, time) =>
                setData((prev) => markDoseTaken(prev, medId, date, time))
              }
              onUndoDose={(medId, date, time) =>
                setData((prev) => undoDoseTaken(prev, medId, date, time))
              }
              onSnoozeDose={(medId, date, time) =>
                setData((prev) => snoozeDose(prev, medId, date, time, 15))
              }
              onSkipDose={(medId, date, time, reason) =>
                setData((prev) => skipDose(prev, medId, date, time, reason))
              }
              onLogPrn={(medId, date) => setData((prev) => logPrnDose(prev, medId, date))}
              onDeletePrnLog={(logId) => setData((prev) => deletePrnLog(prev, logId))}
              onOpenQuickVitals={() => setActiveTab('diary')}
              onNavigateToMeds={() => setActiveTab('meds')}
            />
          )}

          {activeTab === 'calendar' && (
            <CalendarView
              profile={data.profile}
              medications={data.medications}
              doseLogs={data.doseLogs}
              vitals={data.vitals}
              onTakeDose={(medId, date, time) =>
                setData((prev) => markDoseTaken(prev, medId, date, time))
              }
              onUndoDose={(medId, date, time) =>
                setData((prev) => undoDoseTaken(prev, medId, date, time))
              }
            />
          )}

          {activeTab === 'meds' && (
            <MedicationsView
              medications={data.medications}
              stockTrackingEnabled={Boolean(data.profile.stockTrackingEnabled)}
              onSaveMedication={handleSaveMedication}
              onDeleteMedication={handleDeleteMedication}
              onRefillStock={(id, amount) =>
                setData((prev) => ({
                  ...prev,
                  medications: refillMedicationStock(prev.medications, id, amount),
                }))
              }
            />
          )}

          {activeTab === 'diary' && (
            <DiaryView
              vitals={data.vitals}
              onAddVitals={(entry: VitalsEntry) =>
                setData((prev) => ({ ...prev, vitals: [entry, ...prev.vitals] }))
              }
              onDeleteVitals={(id) =>
                setData((prev) => ({
                  ...prev,
                  vitals: prev.vitals.filter((v) => v.id !== id),
                }))
              }
            />
          )}

          {activeTab === 'guides' && (
            <GuidesAndSettingsView
              data={data}
              permReport={permReport}
              onRequestNotificationPermission={handleRequestNotificationPermission}
              onRequestExactAlarm={handleRequestExactAlarm}
              onRequestBatteryExemption={handleRequestBatteryExemption}
              onOpenNotificationSettings={handleOpenNotificationSettings}
              onUpdateProfile={updateProfile}
              onSaveNote={handleSaveNote}
              onDeleteNote={(id) =>
                setData((prev) => ({
                  ...prev,
                  personalNotes: prev.personalNotes.filter((n) => n.id !== id),
                }))
              }
              onRestoreBackup={(restored) => setData(restored)}
              onRestartOnboarding={() => updateProfile({ onboardingCompleted: false })}
              onClearDemoItems={() => setData((prev) => clearDemoItems(prev))}
              onResetAllData={() => setData((prev) => resetToCleanSlate(prev.profile))}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (pb-nav-safe & px-2.5 clear iPhone rounded screen corners and home indicator) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 pb-nav-safe bg-[var(--bg-card)]/95 backdrop-blur-md border-t border-[var(--border-hairline)] no-print"
        aria-label="Нижняя навигация"
      >
        <div className="h-[64px] grid grid-cols-5 items-center px-2.5 sm:px-5">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[54px] rounded-xl flex flex-col items-center justify-center gap-0.5 px-0.5 transition-colors ${
                  active
                    ? 'bg-[var(--accent-sage-soft)] text-[var(--accent-sage)] font-bold'
                    : 'text-[var(--text-secondary)] font-medium'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={22} strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
                <span className="text-[10.5px] sm:text-[11px] leading-tight truncate max-w-full">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* First-Launch Interactive Onboarding Tour */}
      {showOnboarding && (
        <OnboardingTourModal
          profile={data.profile}
          hasDemoItems={hasDemoItems}
          permReport={permReport}
          onRequestNotificationPermission={handleRequestNotificationPermission}
          onRequestBatteryExemption={handleRequestBatteryExemption}
          onUpdateProfile={updateProfile}
          onClearDemo={() => setData((prev) => clearDemoItems(prev))}
          onComplete={() => {
            updateProfile({ onboardingCompleted: true });
            if (permReport?.isNative && permReport.displayPermission !== 'granted') {
              handleRequestNotificationPermission();
            }
          }}
        />
      )}

      {/* In-App Sound & Alarm Modal */}
      {activeAlarm && (
        <AlarmModal
          alarm={activeAlarm}
          gender={data.profile.gender}
          repeatRemindersEnabled={data.profile.repeatRemindersEnabled}
          repeatIntervalMinutes={data.profile.repeatIntervalMinutes}
          onTaken={(alarm) => {
            setData((prev) =>
              markDoseTaken(prev, alarm.medicationId, alarm.date, alarm.scheduledTime)
            );
            setActiveAlarm(null);
          }}
          onSnooze={(alarm) => {
            setData((prev) =>
              snoozeDose(prev, alarm.medicationId, alarm.date, alarm.scheduledTime, 15)
            );
            setActiveAlarm(null);
          }}
          onDismiss={() => setActiveAlarm(null)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
