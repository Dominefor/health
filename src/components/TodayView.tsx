import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BellRing,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type {
  DayPeriod,
  DoseLog,
  Medication,
  ScheduledDoseItem,
  UserProfile,
} from '../types/health';
import {
  addDays,
  formatRussianDateFull,
  getGreetingForHour,
  toISODate,
  toTimeHHMM,
} from '../utils/dateUtils';
import {
  MEAL_TIMING_LABELS,
  PERIOD_LABELS,
  getCourseProgress,
  getOverdueUnconfirmedDoses,
  getScheduledDosesForDate,
  isLowStock,
} from '../utils/scheduleEngine';
import type { NotificationPermissionReport } from '../services/notificationService';
import { getGenderCopy } from '../utils/genderUtils';
import { MedicationBadgeIcon } from './MedicationBadgeIcon';

interface TodayViewProps {
  profile: UserProfile;
  medications: Medication[];
  doseLogs: DoseLog[];
  permReport?: NotificationPermissionReport | null;
  onRequestNotificationPermission?: () => void;
  onRequestExactAlarm?: () => void;
  onRequestBatteryExemption?: () => void;
  onTakeDose: (medicationId: string, date: string, scheduledTime: string) => void;
  onUndoDose: (medicationId: string, date: string, scheduledTime: string) => void;
  onSnoozeDose: (medicationId: string, date: string, scheduledTime: string) => void;
  onSkipDose: (medicationId: string, date: string, scheduledTime: string, reason?: string) => void;
  onLogPrn: (medicationId: string, date: string) => void;
  onDeletePrnLog: (logId: string) => void;
  onOpenQuickVitals: () => void;
  onNavigateToMeds: () => void;
}

const PERIOD_ORDER: DayPeriod[] = ['morning', 'day', 'evening', 'bedtime'];

export function TodayView({
  profile,
  medications,
  doseLogs,
  permReport,
  onRequestNotificationPermission,
  onRequestExactAlarm,
  onRequestBatteryExemption,
  onTakeDose,
  onUndoDose,
  onSnoozeDose,
  onSkipDose,
  onLogPrn,
  onDeletePrnLog,
  onOpenQuickVitals,
  onNavigateToMeds,
}: TodayViewProps) {
  const todayStr = toISODate(new Date());
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [currentHHMM, setCurrentHHMM] = useState<string>(() => toTimeHHMM(new Date()));
  const [undoConfirmTarget, setUndoConfirmTarget] = useState<ScheduledDoseItem | null>(null);
  const [skipTarget, setSkipTarget] = useState<ScheduledDoseItem | null>(null);
  const [skipReasonInput, setSkipReasonInput] = useState('');
  const [batteryBannerDismissed, setBatteryBannerDismissed] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      setCurrentHHMM(toTimeHHMM(new Date()));
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  const nowHour = new Date().getHours();
  const greeting = getGreetingForHour(nowHour);
  const scheduledItems = getScheduledDosesForDate(medications, doseLogs, selectedDate);

  const totalCount = scheduledItems.length;
  const takenCount = scheduledItems.filter((item) => item.log?.status === 'taken').length;
  const progressPercent = totalCount > 0 ? Math.round((takenCount / totalCount) * 100) : 0;

  const stockEnabled = Boolean(profile.stockTrackingEnabled);
  const copy = getGenderCopy(profile.gender);
  const lowStockMeds = stockEnabled ? medications.filter((m) => isLowStock(m)) : [];
  const prnMeds = medications.filter((m) => !m.archived && m.schedule.mode === 'prn');
  const prnLogsToday = doseLogs.filter(
    (l) => l.date === selectedDate && l.scheduledTime === 'PRN'
  );

  const groupedByPeriod = PERIOD_ORDER.map((period) => ({
    period,
    meta: PERIOD_LABELS[period],
    items: scheduledItems.filter((item) => item.period === period),
  })).filter((group) => group.items.length > 0);

  const isSelectedToday = selectedDate === todayStr;
  const overdueDoses = isSelectedToday
    ? getOverdueUnconfirmedDoses(scheduledItems, currentHHMM)
    : [];
  const overdueKeySet = new Set(overdueDoses.map((d) => d.key));

  return (
    <div className="space-y-6">
      {/* Greeting & Date Switcher */}
      <section className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight [text-wrap:balance]">
            {greeting}, {profile.addressName || copy.addressNamePlaceholder}
          </h1>
          <p className="mt-1 text-base text-[var(--text-secondary)]">
            {formatRussianDateFull(selectedDate)}
            {isSelectedToday ? ' · Сегодня' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-1">
            <button
              type="button"
              onClick={() => setSelectedDate(addDays(selectedDate, -1))}
              className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              aria-label="Предыдущий день"
            >
              <ChevronLeft size={22} />
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(todayStr)}
              className={`min-h-[48px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors ${
                isSelectedToday
                  ? 'bg-[var(--accent-sage)] text-[#FAF7F2]'
                  : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              Сегодня
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(addDays(selectedDate, 1))}
              className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              aria-label="Следующий день"
            >
              <ChevronRight size={22} />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenQuickVitals}
            className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold text-sm flex items-center justify-center gap-2 text-center leading-snug transition-colors"
          >
            <Activity size={20} className="text-[var(--accent-terracotta)] shrink-0" aria-hidden="true" />
            <span>Записать давление / сахар</span>
          </button>
        </div>
      </section>

      {/* Native Notification, Exact Alarm & Battery Exemption Action Card */}
      {permReport?.isNative &&
        (permReport.displayPermission !== 'granted' ||
          permReport.exactAlarmSetting === 'denied' ||
          (permReport.ignoringBatteryOptimizations === false && !batteryBannerDismissed)) && (
          <section
            aria-label="Настройка надёжных уведомлений"
            className="rounded-3xl bg-[var(--accent-terracotta-soft)] border border-[var(--accent-terracotta-warm)]/50 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3 min-w-0">
              <BellRing
                size={22}
                className="text-[var(--accent-terracotta)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-base font-bold text-[var(--text-primary)]">
                  {permReport.displayPermission !== 'granted'
                    ? 'Уведомления на телефоне отключены'
                    : permReport.exactAlarmSetting === 'denied'
                    ? 'Нужно разрешение на точные будильники'
                    : 'Телефон может ограничивать фоновые сигналы'}
                </p>
                <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                  {permReport.guidanceRu}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {permReport.displayPermission !== 'granted' && onRequestNotificationPermission && (
                <button
                  type="button"
                  onClick={onRequestNotificationPermission}
                  className="min-h-[48px] px-5 py-2.5 rounded-2xl bg-[var(--accent-terracotta)] text-[#FAF7F2] font-semibold text-sm text-center"
                >
                  Разрешить уведомления
                </button>
              )}
              {permReport.displayPermission === 'granted' &&
                permReport.exactAlarmSetting === 'denied' &&
                onRequestExactAlarm && (
                  <button
                    type="button"
                    onClick={onRequestExactAlarm}
                    className="min-h-[48px] px-5 py-2.5 rounded-2xl bg-[var(--accent-terracotta)] text-[#FAF7F2] font-semibold text-sm text-center"
                  >
                    Включить точные сигналы
                  </button>
                )}
              {permReport.displayPermission === 'granted' &&
                permReport.exactAlarmSetting !== 'denied' &&
                permReport.ignoringBatteryOptimizations === false &&
                onRequestBatteryExemption && (
                  <>
                    <button
                      type="button"
                      onClick={onRequestBatteryExemption}
                      className="min-h-[48px] px-5 py-2.5 rounded-2xl bg-[var(--accent-terracotta)] text-[#FAF7F2] font-semibold text-sm text-center"
                    >
                      Без ограничений батареи
                    </button>
                    <button
                      type="button"
                      onClick={() => setBatteryBannerDismissed(true)}
                      className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-secondary)] font-semibold text-sm"
                    >
                      Позже
                    </button>
                  </>
                )}
            </div>
          </section>
        )}

      {/* Progress Summary + Low Stock Banner */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div
          className={`${
            lowStockMeds.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
          } rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-6 flex flex-col justify-between gap-3 sm:gap-4`}
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[var(--text-secondary)]">
                План приёма на {isSelectedToday ? 'сегодня' : formatRussianDateFull(selectedDate)}
              </p>
              <p className="mt-0.5 text-lg sm:text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                {totalCount === 0
                  ? 'На этот день приёмов не запланировано'
                  : `Выпито ${takenCount} из ${totalCount} приёмов`}
              </p>
            </div>
            {totalCount > 0 && (
              <div className="text-right shrink-0">
                <span className="font-mono-num text-2xl sm:text-3xl font-bold text-[var(--accent-sage)]">
                  {progressPercent}%
                </span>
              </div>
            )}
          </div>

          {totalCount > 0 && (
            <div
              className="w-full h-3 rounded-full bg-[var(--bg-subtle)] overflow-hidden"
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Прогресс приёма лекарств"
            >
              <div
                className="h-full rounded-full bg-[var(--accent-sage)] transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          )}
        </div>

        {lowStockMeds.length > 0 && (
          <div className="lg:col-span-5 rounded-3xl bg-[var(--accent-terracotta-soft)] border border-[var(--accent-terracotta-warm)]/35 p-4 sm:p-6 flex flex-col sm:flex-row lg:flex-col justify-between items-start sm:items-center lg:items-start gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle
                size={22}
                className="text-[var(--accent-terracotta)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Заканчивается запас ({lowStockMeds.length})
                </h2>
                <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                  {lowStockMeds
                    .slice(0, 3)
                    .map((m) => `${m.name} (${m.stockCount} шт.)`)
                    .join(', ')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onNavigateToMeds}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap shrink-0"
            >
              Проверить аптечку
            </button>
          </div>
        )}
      </section>

      {/* Persistent Overdue Unconfirmed Reminder Banner */}
      {overdueDoses.length > 0 && (
        <section
          aria-labelledby="overdue-banner-title"
          className="rounded-3xl bg-[var(--accent-terracotta-soft)] border border-[var(--accent-terracotta-warm)]/45 p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-start gap-3">
            <BellRing
              size={22}
              className="text-[var(--accent-terracotta)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <h2
                id="overdue-banner-title"
                className="text-base sm:text-lg font-bold text-[var(--text-primary)]"
              >
                Ожидают отметки о приёме ({overdueDoses.length})
              </h2>
              <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                {profile.repeatRemindersEnabled
                  ? `Напоминание повторяется каждые ${profile.repeatIntervalMinutes} мин и не исчезнет, пока не отметите приём.`
                  : 'Напоминание остаётся на экране, пока не отметите «Выпить» или «Пропустить».'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {overdueDoses.map((item) => (
              <div
                key={`overdue_${item.key}`}
                className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0"
              >
                <div className="min-w-0">
                  <p className="text-base font-bold text-[var(--text-primary)] [overflow-wrap:anywhere]">
                    {item.medication.name}
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    По расписанию в {item.scheduledTime} · {item.medication.dosePerIntake} шт.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onTakeDose(item.medication.id, selectedDate, item.scheduledTime)
                  }
                  className="min-h-[48px] px-4 py-2 rounded-xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] font-semibold text-sm inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                >
                  <Check size={18} strokeWidth={2.5} aria-hidden="true" />
                  <span>Выпить</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Scheduled Dose Groups */}
      {groupedByPeriod.length === 0 ? (
        <section className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-8 text-center">
          <p className="text-lg font-semibold text-[var(--text-primary)]">
            Нет запланированных препаратов на выбранную дату
          </p>
          <p className="mt-2 text-base text-[var(--text-secondary)]">
            Добавьте лекарство в разделе «Аптечка», чтобы здесь появился удобный список приёма.
          </p>
          <button
            type="button"
            onClick={onNavigateToMeds}
            className="mt-5 min-h-[48px] px-6 py-3 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <Plus size={20} />
            <span>Открыть аптечку</span>
          </button>
        </section>
      ) : (
        <div className="space-y-6">
          {groupedByPeriod.map((group) => (
            <section key={group.period} aria-labelledby={`period-${group.period}`}>
              <div className="flex items-baseline justify-between mb-3 px-1">
                <h2
                  id={`period-${group.period}`}
                  className="font-display text-xl font-semibold text-[var(--text-primary)]"
                >
                  {group.meta.title}
                </h2>
                <span className="text-sm text-[var(--text-muted)]">{group.meta.subtitle}</span>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {group.items.map((item) => {
                  const { medication, scheduledTime, log } = item;
                  const isTaken = log?.status === 'taken';
                  const isSnoozed = log?.status === 'snoozed';
                  const isSkipped = log?.status === 'skipped';
                  const isOverdue = overdueKeySet.has(item.key);
                  const courseInfo = getCourseProgress(medication, selectedDate);

                  return (
                    <article
                      key={item.key}
                      className={`rounded-3xl border p-4 sm:p-5 transition-colors flex flex-col justify-between gap-4 min-w-0 ${
                        isTaken
                          ? 'bg-[var(--accent-sage-soft)]/70 border-[var(--accent-sage)]/40'
                          : isOverdue
                          ? 'bg-[var(--bg-card)] border-[var(--accent-terracotta-warm)]/65'
                          : 'bg-[var(--bg-card)] border-[var(--border-hairline)]'
                      }`}
                    >
                      <div className="flex items-start gap-3 sm:gap-4 min-w-0">
                        <MedicationBadgeIcon
                          icon={medication.icon}
                          color={medication.color}
                          size="md"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                            <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)] leading-snug min-w-0 [overflow-wrap:anywhere]">
                              {medication.name}
                            </h3>
                            <span className="font-mono-num text-lg font-bold text-[var(--text-primary)] shrink-0">
                              {scheduledTime}
                            </span>
                          </div>

                          <p className="mt-1 text-sm font-medium text-[var(--text-secondary)]">
                            <span>
                              {medication.dosageAmount} {medication.dosageUnit}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>{MEAL_TIMING_LABELS[medication.mealTiming]}</span>
                            {courseInfo && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>
                                  День {courseInfo.currentDay} из {courseInfo.totalDays}
                                </span>
                              </>
                            )}
                            {medication.isDemo && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="text-[var(--accent-terracotta)] font-semibold">
                                  Пример
                                </span>
                              </>
                            )}
                          </p>

                          {medication.notes.trim() && (
                            <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
                              {medication.notes}
                            </p>
                          )}

                          {isOverdue && (
                            <p className="mt-2 text-sm font-semibold text-[var(--accent-terracotta)] flex items-center gap-1.5">
                              <BellRing size={16} className="shrink-0" aria-hidden="true" />
                              <span>
                                {isSnoozed && log?.snoozedUntil
                                  ? `Время отсрочки (${log.snoozedUntil}) наступило · Ожидает отметки`
                                  : `Время приёма (${scheduledTime}) прошло · Ожидает отметки`}
                              </span>
                            </p>
                          )}

                          {isSnoozed && log?.snoozedUntil && !isOverdue && (
                            <p className="mt-2 text-sm font-semibold text-[var(--accent-amber)] flex items-center gap-1.5">
                              <Clock size={16} aria-hidden="true" />
                              <span>Отложено до {log.snoozedUntil}</span>
                            </p>
                          )}

                          {isSkipped && (
                            <p className="mt-2 text-sm font-semibold text-[var(--accent-terracotta)] flex items-center gap-1.5">
                              <XCircle size={16} aria-hidden="true" />
                              <span>
                                Пропущено
                                {log.skipReason ? `: ${log.skipReason}` : ''}
                              </span>
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Card Actions */}
                      <div className="pt-1 space-y-2">
                        {isTaken ? (
                          <button
                            type="button"
                            onClick={() => setUndoConfirmTarget(item)}
                            className="w-full min-h-[48px] px-5 py-2.5 rounded-2xl bg-[var(--accent-sage)] text-[#FAF7F2] font-semibold text-base inline-flex items-center justify-center gap-2 hover:bg-[var(--accent-sage-hover)] transition-colors"
                            aria-label={`${medication.name} выпито в ${log?.actualTimeDisplay}. Нажмите, чтобы изменить отметку`}
                          >
                            <Check size={20} strokeWidth={2.5} aria-hidden="true" />
                            <span>Выпито в {log?.actualTimeDisplay}</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                onTakeDose(medication.id, selectedDate, scheduledTime)
                              }
                              className="w-full min-h-[48px] px-6 py-2.5 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] font-semibold text-base inline-flex items-center justify-center gap-2 transition-colors"
                            >
                              <Check size={20} strokeWidth={2.5} aria-hidden="true" />
                              <span>Выпить</span>
                            </button>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onSnoozeDose(medication.id, selectedDate, scheduledTime)
                                }
                                className="min-h-[48px] px-2.5 py-2 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-[var(--text-primary)] font-medium text-sm inline-flex items-center justify-center gap-1.5 text-center leading-tight transition-colors"
                              >
                                <Clock size={17} className="shrink-0" aria-hidden="true" />
                                <span>Отложить 15 мин</span>
                              </button>

                              {!isSkipped ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSkipTarget(item);
                                    setSkipReasonInput('');
                                  }}
                                  className="min-h-[48px] px-2.5 py-2 rounded-2xl border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-medium text-sm inline-flex items-center justify-center gap-1.5 text-center leading-tight transition-colors"
                                >
                                  <span>Пропустить</span>
                                </button>
                              ) : (
                                <div />
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* PRN (On-Demand) Bottom Block */}
      {prnMeds.length > 0 && (
        <section
          aria-labelledby="period-prn"
          className="pt-4 border-t border-[var(--border-hairline)]"
        >
          <div className="flex items-baseline justify-between mb-3 px-1">
            <h2
              id="period-prn"
              className="font-display text-xl font-semibold text-[var(--text-primary)]"
            >
              По требованию (без расписания)
            </h2>
            <span className="text-sm text-[var(--text-muted)]">при необходимости</span>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {prnMeds.map((med) => {
              const medLogsToday = prnLogsToday.filter((l) => l.medicationId === med.id);
              return (
                <article
                  key={med.id}
                  className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-4">
                    <MedicationBadgeIcon icon={med.icon} color={med.color} size="md" />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-lg font-bold text-[var(--text-primary)]">{med.name}</h3>
                      <p className="mt-1 text-sm text-[var(--text-secondary)]">
                        {med.dosageAmount} {med.dosageUnit} · {MEAL_TIMING_LABELS[med.mealTiming]}
                        {stockEnabled ? ` · Остаток: ${med.stockCount} шт.` : ''}
                        {med.isDemo ? ' · Пример' : ''}
                      </p>
                      {med.notes.trim() && (
                        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">{med.notes}</p>
                      )}
                      {medLogsToday.length > 0 && (
                        <div className="mt-3 space-y-1.5">
                          {medLogsToday.map((pl) => (
                            <div
                              key={pl.id}
                              className="flex items-center justify-between gap-2 text-sm text-[var(--accent-sage)] font-semibold"
                            >
                              <span>Принято в {pl.actualTimeDisplay}</span>
                              <button
                                type="button"
                                onClick={() => onDeletePrnLog(pl.id)}
                                className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1"
                                aria-label={`Отменить внеплановый приём ${med.name} в ${pl.actualTimeDisplay}`}
                              >
                                <RotateCcw size={14} aria-hidden="true" />
                                <span>Отменить</span>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onLogPrn(med.id, selectedDate)}
                    className="min-h-[48px] w-full sm:w-auto self-start px-5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-base inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Plus size={20} aria-hidden="true" />
                    <span>Зафиксировать приём</span>
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Accidental Tap Undo Guard Modal */}
      {undoConfirmTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="undo-dialog-title"
        >
          <div className="w-full max-w-md rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 space-y-4">
            <h2
              id="undo-dialog-title"
              className="font-display text-xl font-semibold text-[var(--text-primary)]"
            >
              Отменить отметку о приёме?
            </h2>
            <p className="text-base text-[var(--text-secondary)]">
              Препарат <strong>{undoConfirmTarget.medication.name}</strong> (
              {undoConfirmTarget.scheduledTime}) уже отмечен как принятый.
              {stockEnabled
                ? ' Если отменить отметку, остаток таблеток в аптечке вернётся обратно.'
                : ' Вы уверены, что хотите отменить отметку о приёме?'}
            </p>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  onUndoDose(
                    undoConfirmTarget.medication.id,
                    undoConfirmTarget.date,
                    undoConfirmTarget.scheduledTime
                  );
                  setUndoConfirmTarget(null);
                }}
                className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl bg-[var(--accent-terracotta)] text-[#FAF7F2] font-semibold text-base"
              >
                Да, отменить отметку
              </button>
              <button
                type="button"
                onClick={() => setUndoConfirmTarget(null)}
                className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold text-base"
              >
                Нет, оставить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Skip Reason Modal */}
      {skipTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="skip-dialog-title"
        >
          <div className="w-full max-w-md rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 space-y-4">
            <h2
              id="skip-dialog-title"
              className="font-display text-xl font-semibold text-[var(--text-primary)]"
            >
              Пропустить приём?
            </h2>
            <p className="text-base text-[var(--text-secondary)]">
              {skipTarget.medication.name} · {skipTarget.scheduledTime}
            </p>
            <div>
              <label
                htmlFor="skip-reason-input"
                className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5"
              >
                Причина пропуска (необязательно)
              </label>
              <input
                id="skip-reason-input"
                type="text"
                value={skipReasonInput}
                onChange={(e) => setSkipReasonInput(e.target.value)}
                placeholder={copy.skipReasonPlaceholder}
                className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  onSkipDose(
                    skipTarget.medication.id,
                    skipTarget.date,
                    skipTarget.scheduledTime,
                    skipReasonInput
                  );
                  setSkipTarget(null);
                }}
                className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl bg-[var(--accent-terracotta)] text-[#FAF7F2] font-semibold text-base"
              >
                Подтвердить пропуск
              </button>
              <button
                type="button"
                onClick={() => setSkipTarget(null)}
                className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold text-base"
              >
                Назад
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
