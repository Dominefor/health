import { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
  Printer,
  X,
} from 'lucide-react';
import type { DoseLog, Medication, UserProfile, VitalsEntry } from '../types/health';
import {
  WEEKDAYS_SHORT_ISO,
  addDays,
  formatRussianDateFull,
  formatRussianDateShort,
  formatRussianMonthYear,
  getMonthCalendarCells,
  getWeekDatesContaining,
  toISODate,
} from '../utils/dateUtils';
import {
  MEAL_TIMING_LABELS,
  generateDoctorReportText,
  getDayAdherenceSummary,
  getMonthAnalytics,
  getScheduledDosesForDate,
} from '../utils/scheduleEngine';

interface CalendarViewProps {
  profile: UserProfile;
  medications: Medication[];
  doseLogs: DoseLog[];
  vitals: VitalsEntry[];
  onTakeDose: (medicationId: string, date: string, scheduledTime: string) => void;
  onUndoDose: (medicationId: string, date: string, scheduledTime: string) => void;
}

export function CalendarView({
  profile,
  medications,
  doseLogs,
  vitals,
  onTakeDose,
  onUndoDose,
}: CalendarViewProps) {
  const todayStr = toISODate(new Date());
  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  const initDate = new Date();
  const [year, setYear] = useState(initDate.getFullYear());
  const [month, setMonth] = useState(initDate.getMonth());
  const [weekAnchor, setWeekAnchor] = useState(todayStr);

  const [reportOpen, setReportOpen] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);

  const monthCells = getMonthCalendarCells(year, month);
  const weekDates = getWeekDatesContaining(weekAnchor);
  const analytics = getMonthAnalytics(medications, doseLogs, year, month, todayStr);
  const selectedDayDoses = getScheduledDosesForDate(medications, doseLogs, selectedDate);
  const isSelectedFuture = selectedDate > todayStr;

  const prevMonth = () => {
    if (month === 0) {
      setYear(year - 1);
      setMonth(11);
    } else {
      setMonth(month - 1);
    }
  };

  const nextMonth = () => {
    if (month === 11) {
      setYear(year + 1);
      setMonth(0);
    } else {
      setMonth(month + 1);
    }
  };

  const reportText = generateDoctorReportText(profile, medications, doseLogs, vitals, todayStr);

  const handleCopyReport = async () => {
    try {
      await navigator.clipboard.writeText(reportText);
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2500);
    } catch {
      // Fallback textarea selection
    }
  };

  const statusStyles = {
    all_taken:
      'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)]',
    partial:
      'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)] border-[var(--accent-amber)]/50',
    missed:
      'bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)] border-[var(--accent-terracotta)]/50',
    planned:
      'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-hairline)]',
    none: 'bg-transparent text-[var(--text-muted)] border-transparent',
  };

  const statusMarker = {
    all_taken: '✓',
    partial: '◐',
    missed: '!',
    planned: '•',
    none: '',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
            Календарь и статистика
          </h1>
          <p className="mt-1 text-base text-[var(--text-secondary)]">
            История приёмов, соблюдение графика и отчёт для врача
          </p>
        </div>

        <button
          type="button"
          onClick={() => setReportOpen(true)}
          className="min-h-[48px] px-5 py-3 rounded-2xl bg-[var(--accent-terracotta)] hover:opacity-95 text-[#FAF7F2] font-semibold text-base inline-flex items-center justify-center gap-2 text-center leading-snug transition-opacity"
        >
          <FileText size={20} className="shrink-0" aria-hidden="true" />
          <span>Сформировать отчёт для врача</span>
        </button>
      </div>

      {/* Mode toggle + Navigator */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-1"
          role="tablist"
          aria-label="Режим календаря"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'week'}
            onClick={() => setViewMode('week')}
            className={`min-h-[48px] px-5 rounded-xl font-semibold text-sm transition-colors ${
              viewMode === 'week'
                ? 'bg-[var(--accent-sage)] text-[#FAF7F2]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            Неделя
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'month'}
            onClick={() => setViewMode('month')}
            className={`min-h-[48px] px-5 rounded-xl font-semibold text-sm transition-colors ${
              viewMode === 'month'
                ? 'bg-[var(--accent-sage)] text-[#FAF7F2]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            Месяц
          </button>
        </div>

        {viewMode === 'month' ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={prevMonth}
              className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]"
              aria-label="Предыдущий месяц"
            >
              <ChevronLeft size={22} />
            </button>
            <span className="font-display text-lg font-semibold text-[var(--text-primary)] min-w-[160px] text-center">
              {formatRussianMonthYear(year, month)}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]"
              aria-label="Следующий месяц"
            >
              <ChevronRight size={22} />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setWeekAnchor(addDays(weekAnchor, -7))}
              className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]"
              aria-label="Предыдущая неделя"
            >
              <ChevronLeft size={22} />
            </button>
            <span className="font-semibold text-base text-[var(--text-primary)] min-w-[170px] text-center">
              {formatRussianDateShort(weekDates[0])} – {formatRussianDateShort(weekDates[6])}
            </span>
            <button
              type="button"
              onClick={() => setWeekAnchor(addDays(weekAnchor, 7))}
              className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]"
              aria-label="Следующая неделя"
            >
              <ChevronRight size={22} />
            </button>
          </div>
        )}
      </div>

      {/* Main 2-column grid on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          {viewMode === 'month' ? (
            <section className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-6">
              <div className="grid grid-cols-7 gap-1.5 mb-2 text-center">
                {WEEKDAYS_SHORT_ISO.map((wd) => (
                  <div
                    key={wd}
                    className="py-1.5 text-xs font-bold text-[var(--text-secondary)]"
                  >
                    {wd}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {monthCells.map((dateStr, idx) => {
                  if (!dateStr) {
                    return <div key={`empty-${idx}`} className="min-h-[52px]" />;
                  }
                  const summary = getDayAdherenceSummary(
                    medications,
                    doseLogs,
                    dateStr,
                    todayStr
                  );
                  const dayNum = Number(dateStr.split('-')[2]);
                  const isSelected = dateStr === selectedDate;
                  const isToday = dateStr === todayStr;

                  return (
                    <button
                      key={dateStr}
                      type="button"
                      onClick={() => setSelectedDate(dateStr)}
                      className={`min-h-[52px] rounded-2xl border flex flex-col items-center justify-center p-1 transition-all ${
                        statusStyles[summary.status]
                      } ${
                        isSelected
                          ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-card)]'
                          : ''
                      } ${isToday && !isSelected ? 'ring-1 ring-[var(--accent-sage)]' : ''}`}
                      aria-label={`${formatRussianDateFull(dateStr)}: принято ${summary.takenCount} из ${summary.totalScheduled}`}
                    >
                      <span className="font-mono-num text-sm font-bold leading-none">
                        {dayNum}
                      </span>
                      {summary.totalScheduled > 0 && (
                        <span className="text-[11px] font-bold mt-1 leading-none">
                          {statusMarker[summary.status]}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Legend */}
              <div className="mt-5 pt-4 border-t border-[var(--border-hairline)] flex flex-wrap gap-4 text-xs font-medium text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-md bg-[var(--accent-sage)] text-[#FAF7F2] inline-flex items-center justify-center text-[10px]">
                    ✓
                  </span>
                  Все выпито
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-md bg-[var(--accent-amber-soft)] text-[var(--accent-amber)] border border-[var(--accent-amber)]/40 inline-flex items-center justify-center text-[10px]">
                    ◐
                  </span>
                  Частично
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-md bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)] border border-[var(--accent-terracotta)]/40 inline-flex items-center justify-center text-[10px]">
                    !
                  </span>
                  Пропущено
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-hairline)] inline-flex items-center justify-center text-[10px]">
                    •
                  </span>
                  По плану
                </span>
              </div>
            </section>
          ) : (
            <section className="space-y-3">
              {weekDates.map((dStr, idx) => {
                const summary = getDayAdherenceSummary(medications, doseLogs, dStr, todayStr);
                const items = getScheduledDosesForDate(medications, doseLogs, dStr);
                const isSelected = dStr === selectedDate;
                return (
                  <button
                    key={dStr}
                    type="button"
                    onClick={() => setSelectedDate(dStr)}
                    className={`w-full text-left rounded-3xl p-4 sm:p-5 border transition-colors ${
                      isSelected
                        ? 'bg-[var(--bg-card)] border-[var(--text-primary)]'
                        : 'bg-[var(--bg-card)] border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-base font-bold text-[var(--text-primary)]">
                          {WEEKDAYS_SHORT_ISO[idx]}, {formatRussianDateShort(dStr)}
                          {dStr === todayStr ? ' · Сегодня' : ''}
                        </p>
                        <p className="text-sm text-[var(--text-secondary)] mt-0.5">
                          {items.length === 0
                            ? 'Нет приёмов'
                            : items.map((i) => `${i.medication.name} (${i.scheduledTime})`).join(', ')}
                        </p>
                      </div>
                      {summary.totalScheduled > 0 && (
                        <span
                          className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-bold whitespace-nowrap inline-flex items-center gap-1 ${
                            statusStyles[summary.status]
                          }`}
                        >
                          <span>{statusMarker[summary.status]}</span>
                          <span className="tabular-nums">
                            {summary.takenCount}/{summary.totalScheduled}
                          </span>
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </section>
          )}

          {/* Month Analytics */}
          <section className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              Аналитика за {formatRussianMonthYear(year, month)}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-[var(--bg-subtle)] p-4">
                <p className="text-sm text-[var(--text-secondary)]">Соблюдение режима</p>
                <p className="mt-1 font-mono-num text-3xl font-bold text-[var(--accent-sage)]">
                  {analytics.adherencePercent}%
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
                  Принято {analytics.takenCount} из {analytics.totalScheduled} плановых доз
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--bg-subtle)] p-4">
                <p className="text-sm text-[var(--text-secondary)]">Частые пропуски</p>
                {analytics.topMissed.length === 0 ? (
                  <p className="mt-2 text-sm font-semibold text-[var(--accent-sage)]">
                    Пропусков не зафиксировано
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {analytics.topMissed.slice(0, 3).map((item) => (
                      <li
                        key={item.medicationId}
                        className="text-sm font-medium text-[var(--text-primary)] flex justify-between gap-2"
                      >
                        <span className="truncate">{item.name}</span>
                        <span className="font-mono-num text-[var(--accent-terracotta)] font-semibold shrink-0">
                          {item.missedCount}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Selected Day Details Panel */}
        <section className="lg:col-span-5 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-5 sm:p-6 space-y-4">
          <div>
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              {isSelectedFuture ? 'План на будущую дату' : 'Записи за выбранный день'}
            </p>
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)] mt-0.5">
              {formatRussianDateFull(selectedDate)}
            </h2>
          </div>

          {selectedDayDoses.length === 0 ? (
            <p className="text-base text-[var(--text-secondary)] py-4">
              На эту дату приёмы лекарств не запланированы.
            </p>
          ) : (
            <div className="space-y-3">
              {selectedDayDoses.map((item) => {
                const isTaken = item.log?.status === 'taken';
                const isSkipped = item.log?.status === 'skipped';
                return (
                  <div
                    key={item.key}
                    className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-base font-bold text-[var(--text-primary)]">
                        {item.medication.name}
                      </p>
                      <p className="text-sm text-[var(--text-secondary)]">
                        {item.scheduledTime} · {item.medication.dosageAmount}{' '}
                        {item.medication.dosageUnit} ·{' '}
                        {MEAL_TIMING_LABELS[item.medication.mealTiming]}
                      </p>
                      {isSkipped && (
                        <p className="text-xs font-semibold text-[var(--accent-terracotta)] mt-1">
                          Пропущено{item.log?.skipReason ? `: ${item.log.skipReason}` : ''}
                        </p>
                      )}
                    </div>

                    {!isSelectedFuture ? (
                      isTaken ? (
                        <button
                          type="button"
                          onClick={() =>
                            onUndoDose(item.medication.id, selectedDate, item.scheduledTime)
                          }
                          className="min-h-[48px] px-4 rounded-xl bg-[var(--accent-sage)] text-[#FAF7F2] text-sm font-semibold inline-flex items-center gap-1.5 shrink-0"
                        >
                          <Check size={16} />
                          <span>{item.log?.actualTimeDisplay || 'Выпито'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onTakeDose(item.medication.id, selectedDate, item.scheduledTime)
                          }
                          className="min-h-[48px] px-4 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--accent-sage)] hover:text-[#FAF7F2] text-[var(--text-primary)] text-sm font-semibold shrink-0 transition-colors"
                        >
                          Отметить
                        </button>
                      )
                    ) : (
                      <span className="text-xs font-semibold text-[var(--text-muted)] shrink-0">
                        Запланировано
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Doctor Report Modal */}
      {reportOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="doctor-report-title"
        >
          <div className="w-full max-w-2xl rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)] no-print">
              <h2
                id="doctor-report-title"
                className="font-display text-xl font-semibold text-[var(--text-primary)]"
              >
                Отчёт для лечащего врача
              </h2>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl hover:bg-[var(--bg-subtle)]"
                aria-label="Закрыть отчёт"
              >
                <X size={24} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              <pre className="whitespace-pre-wrap font-sans text-sm sm:text-base leading-relaxed text-[var(--text-primary)] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-2xl p-5">
                {reportText}
              </pre>

              <div className="flex flex-wrap gap-3 no-print">
                <button
                  type="button"
                  onClick={handleCopyReport}
                  className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl bg-[var(--accent-sage)] text-[#FAF7F2] font-semibold text-base inline-flex items-center justify-center gap-2"
                >
                  {copiedReport ? <Check size={20} /> : <Copy size={20} />}
                  <span>{copiedReport ? 'Текст скопирован' : 'Скопировать текст'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold text-base inline-flex items-center justify-center gap-2"
                >
                  <Printer size={20} />
                  <span>Печать / Сохранить PDF</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
