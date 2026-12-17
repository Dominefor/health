import type {
  DayAdherenceSummary,
  DayPeriod,
  DoseLog,
  MealTiming,
  Medication,
  MedicationForm,
  ScheduledDoseItem,
  UserProfile,
  VitalsEntry,
} from '../types/health';
import {
  addDays,
  diffDays,
  formatRussianDateFull,
  formatRussianMonthYear,
  getDayPeriod,
  getIsoWeekday,
  toISODate,
} from './dateUtils';

export const MEAL_TIMING_LABELS: Record<MealTiming, string> = {
  fasting: 'Натощак',
  before_meal: 'До еды',
  with_meal: 'Во время еды',
  after_meal: 'После еды',
  any: 'Независимо от еды',
};

export const MEDICATION_FORM_LABELS: Record<MedicationForm, string> = {
  tablet: 'Таблетки',
  capsule: 'Капсулы',
  drops: 'Капли',
  injection: 'Уколы',
  powder: 'Порошок',
  solution: 'Раствор',
};

export const PERIOD_LABELS: Record<DayPeriod, { title: string; subtitle: string }> = {
  morning: { title: 'Утро', subtitle: 'до 12:00' },
  day: { title: 'День', subtitle: '12:00 – 17:00' },
  evening: { title: 'Вечер', subtitle: '17:00 – 21:00' },
  bedtime: { title: 'Перед сном', subtitle: 'после 21:00' },
  prn: { title: 'По требованию', subtitle: 'без расписания' },
};

export function makeDoseKey(medicationId: string, date: string, scheduledTime: string): string {
  return `${medicationId}_${date}_${scheduledTime}`;
}

export function isMedicationScheduledOnDate(med: Medication, dateStr: string): boolean {
  if (med.archived) return false;
  const { schedule } = med;
  if (schedule.mode === 'prn') return false;

  if (schedule.startDate && dateStr < schedule.startDate) {
    return false;
  }

  switch (schedule.mode) {
    case 'daily':
      return true;
    case 'weekdays': {
      const weekday = getIsoWeekday(dateStr);
      return (schedule.weekdays ?? []).includes(weekday);
    }
    case 'interval': {
      const interval = Math.max(1, schedule.intervalDays ?? 2);
      const start = schedule.startDate || toISODate(new Date(med.createdAt));
      const delta = diffDays(start, dateStr);
      return delta >= 0 && delta % interval === 0;
    }
    case 'course': {
      const start = schedule.startDate || toISODate(new Date(med.createdAt));
      const duration = Math.max(1, schedule.courseDays ?? 7);
      const delta = diffDays(start, dateStr);
      return delta >= 0 && delta < duration;
    }
    default:
      return false;
  }
}

export function getCourseProgress(
  med: Medication,
  referenceDateStr: string
): { currentDay: number; totalDays: number; remainingDays: number; finished: boolean } | null {
  if (med.schedule.mode !== 'course') return null;
  const start = med.schedule.startDate || toISODate(new Date(med.createdAt));
  const totalDays = Math.max(1, med.schedule.courseDays ?? 7);
  const delta = diffDays(start, referenceDateStr);

  if (delta < 0) {
    return { currentDay: 0, totalDays, remainingDays: totalDays, finished: false };
  }
  if (delta >= totalDays) {
    return { currentDay: totalDays, totalDays, remainingDays: 0, finished: true };
  }
  return {
    currentDay: delta + 1,
    totalDays,
    remainingDays: totalDays - delta,
    finished: false,
  };
}

export function getScheduledDosesForDate(
  medications: Medication[],
  doseLogs: DoseLog[],
  dateStr: string
): ScheduledDoseItem[] {
  const logMap = new Map<string, DoseLog>();
  for (const log of doseLogs) {
    if (log.date === dateStr && log.scheduledTime !== 'PRN') {
      logMap.set(makeDoseKey(log.medicationId, log.date, log.scheduledTime), log);
    }
  }

  const items: ScheduledDoseItem[] = [];
  for (const med of medications) {
    if (!isMedicationScheduledOnDate(med, dateStr)) continue;
    const times = [...med.schedule.times].sort();
    for (const time of times) {
      const key = makeDoseKey(med.id, dateStr, time);
      items.push({
        key,
        medication: med,
        date: dateStr,
        scheduledTime: time,
        period: getDayPeriod(time),
        log: logMap.get(key),
      });
    }
  }

  items.sort((a, b) => {
    if (a.scheduledTime !== b.scheduledTime) {
      return a.scheduledTime.localeCompare(b.scheduledTime);
    }
    return a.medication.name.localeCompare(b.medication.name, 'ru');
  });

  return items;
}

export function getDayAdherenceSummary(
  medications: Medication[],
  doseLogs: DoseLog[],
  dateStr: string,
  todayStr: string
): DayAdherenceSummary {
  const items = getScheduledDosesForDate(medications, doseLogs, dateStr);
  const totalScheduled = items.length;
  if (totalScheduled === 0) {
    return { date: dateStr, totalScheduled: 0, takenCount: 0, skippedCount: 0, status: 'none' };
  }

  let takenCount = 0;
  let skippedCount = 0;
  for (const item of items) {
    if (item.log?.status === 'taken') takenCount++;
    else if (item.log?.status === 'skipped') skippedCount++;
  }

  if (takenCount === totalScheduled) {
    return { date: dateStr, totalScheduled, takenCount, skippedCount, status: 'all_taken' };
  }

  if (dateStr > todayStr) {
    return {
      date: dateStr,
      totalScheduled,
      takenCount,
      skippedCount,
      status: takenCount > 0 ? 'partial' : 'planned',
    };
  }

  if (takenCount > 0) {
    return { date: dateStr, totalScheduled, takenCount, skippedCount, status: 'partial' };
  }

  if (dateStr === todayStr && skippedCount === 0) {
    return { date: dateStr, totalScheduled, takenCount, skippedCount, status: 'planned' };
  }

  return { date: dateStr, totalScheduled, takenCount, skippedCount, status: 'missed' };
}

export interface MonthAnalytics {
  totalScheduled: number;
  takenCount: number;
  adherencePercent: number;
  topMissed: Array<{ medicationId: string; name: string; missedCount: number }>;
}

export function getMonthAnalytics(
  medications: Medication[],
  doseLogs: DoseLog[],
  year: number,
  monthIndex0: number,
  todayStr: string
): MonthAnalytics {
  const daysInMonth = new Date(year, monthIndex0 + 1, 0, 12, 0, 0, 0).getDate();
  let totalScheduled = 0;
  let takenCount = 0;
  const missedMap = new Map<string, { name: string; missedCount: number }>();

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(monthIndex0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (dateStr > todayStr) continue;

    const items = getScheduledDosesForDate(medications, doseLogs, dateStr);
    for (const item of items) {
      totalScheduled++;
      if (item.log?.status === 'taken') {
        takenCount++;
      } else if (dateStr < todayStr || item.log?.status === 'skipped') {
        const existing = missedMap.get(item.medication.id);
        if (existing) {
          existing.missedCount++;
        } else {
          missedMap.set(item.medication.id, {
            name: item.medication.name,
            missedCount: 1,
          });
        }
      }
    }
  }

  const adherencePercent =
    totalScheduled > 0 ? Math.round((takenCount / totalScheduled) * 100) : 100;

  const topMissed = Array.from(missedMap.entries())
    .map(([medicationId, val]) => ({ medicationId, ...val }))
    .sort((a, b) => b.missedCount - a.missedCount)
    .slice(0, 5);

  return { totalScheduled, takenCount, adherencePercent, topMissed };
}

export function getDailyConsumptionRate(med: Medication): number {
  if (med.archived || med.schedule.mode === 'prn') return 0;
  const timesCount = med.schedule.times.length;
  const perIntake = Math.max(0.25, med.dosePerIntake || 1);
  const dailyUnits = timesCount * perIntake;

  switch (med.schedule.mode) {
    case 'daily':
    case 'course':
      return dailyUnits;
    case 'weekdays': {
      const daysPerWeek = Math.max(1, med.schedule.weekdays?.length ?? 7);
      return (dailyUnits * daysPerWeek) / 7;
    }
    case 'interval': {
      const interval = Math.max(1, med.schedule.intervalDays ?? 2);
      return dailyUnits / interval;
    }
    default:
      return 0;
  }
}

export function estimateDaysRemaining(med: Medication): number | null {
  const rate = getDailyConsumptionRate(med);
  if (rate <= 0) return null;
  return Math.floor(Math.max(0, med.stockCount) / rate);
}

export function isLowStock(med: Medication): boolean {
  if (med.archived) return false;
  if (med.stockCount <= med.lowStockThresholdUnits) return true;
  const daysLeft = estimateDaysRemaining(med);
  if (daysLeft !== null && daysLeft <= med.lowStockThresholdDays) {
    return true;
  }
  return false;
}

export function formatScheduleSummary(med: Medication): string {
  const { schedule } = med;
  const timesText = schedule.times.join(', ');
  switch (schedule.mode) {
    case 'daily':
      return `Ежедневно · ${timesText}`;
    case 'weekdays': {
      const labels = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
      const days = (schedule.weekdays ?? [])
        .slice()
        .sort((a, b) => a - b)
        .map((d) => labels[d - 1])
        .join(', ');
      return `${days || 'Дни недели'} · ${timesText}`;
    }
    case 'interval':
      return `Раз в ${schedule.intervalDays ?? 2} дн. · ${timesText}`;
    case 'course':
      return `Курс ${schedule.courseDays ?? 7} дн. · ${timesText}`;
    case 'prn':
      return 'По требованию';
    default:
      return '';
  }
}

/**
 * Deterministic positive 32-bit signed integer ID (1 .. 2147483647) for Capacitor Android LocalNotifications.
 * Never uses Date.now().
 */
export function generateDeterministicNotificationId(seed: string): number {
  let hash = 2166136261; // FNV-1a 32-bit offset basis
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positive31 = (hash >>> 0) & 0x7fffffff;
  return positive31 === 0 ? 1 : positive31;
}

export interface PlannedNotificationItem {
  id: number;
  key: string; // unique per attempt
  doseKey: string; // `${medicationId}_${date}_${time}`
  medicationId: string;
  medicationName: string;
  dosageLabel: string;
  mealLabel: string;
  date: string;
  time: string; // scheduled time "HH:MM"
  fireTimeHHMM: string; // actual fire time "HH:MM"
  fireAtTimestamp: number;
  repeatAttempt: number; // 0 = initial, 1..N = repeats
  totalRepeats: number;
}

export interface RepeatReminderConfig {
  enabled: boolean;
  intervalMinutes: number;
  maxRepeats: number;
}

export function buildRolling7DayNotificationPlan(
  medications: Medication[],
  todayStr: string,
  nowTimestamp: number,
  repeatConfig: RepeatReminderConfig = { enabled: true, intervalMinutes: 10, maxRepeats: 3 }
): PlannedNotificationItem[] {
  const plan: PlannedNotificationItem[] = [];
  const repeats = repeatConfig.enabled ? Math.max(0, repeatConfig.maxRepeats) : 0;
  const intervalMs = Math.max(1, repeatConfig.intervalMinutes) * 60 * 1000;

  for (let offset = 0; offset < 7; offset++) {
    const dateStr = addDays(todayStr, offset);
    for (const med of medications) {
      if (!isMedicationScheduledOnDate(med, dateStr)) continue;
      for (const time of med.schedule.times) {
        const [y, m, d] = dateStr.split('-').map(Number);
        const [hh, mm] = time.split(':').map(Number);
        const baseFireAt = new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
        const doseKey = makeDoseKey(med.id, dateStr, time);

        for (let attempt = 0; attempt <= repeats; attempt++) {
          const rawFireAt = baseFireAt + attempt * intervalMs;
          let fireAt = rawFireAt;
          if (rawFireAt <= nowTimestamp) {
            // If user just added/edited a dose for the current minute (e.g. 15:15 at 15:15:10),
            // fire it in ~2.5 seconds rather than silently skipping today's occurrence.
            if (attempt === 0 && nowTimestamp - rawFireAt < 55_000) {
              fireAt = nowTimestamp + 2500;
            } else {
              continue;
            }
          }
          const fireDt = new Date(fireAt);
          const fireDateStr = toISODate(fireDt);
          const fireHHMM = `${String(fireDt.getHours()).padStart(2, '0')}:${String(
            fireDt.getMinutes()
          ).padStart(2, '0')}`;
          const attemptKey = attempt === 0 ? doseKey : `${doseKey}_repeat_${attempt}`;

          plan.push({
            id: generateDeterministicNotificationId(attemptKey),
            key: attemptKey,
            doseKey,
            medicationId: med.id,
            medicationName: med.name,
            dosageLabel: `${med.dosageAmount} ${med.dosageUnit} (${med.dosePerIntake} шт.)`,
            mealLabel: MEAL_TIMING_LABELS[med.mealTiming],
            date: fireDateStr,
            time,
            fireTimeHHMM: fireHHMM,
            fireAtTimestamp: fireAt,
            repeatAttempt: attempt,
            totalRepeats: repeats,
          });
        }
      }
    }
  }
  return plan.sort((a, b) => a.fireAtTimestamp - b.fireAtTimestamp);
}

export function getOverdueUnconfirmedDoses(
  scheduledItems: ScheduledDoseItem[],
  currentHHMM: string
): ScheduledDoseItem[] {
  return scheduledItems.filter((item) => {
    if (!item.log) {
      return item.scheduledTime <= currentHHMM;
    }
    if (item.log.status === 'snoozed') {
      return (item.log.snoozedUntil ?? item.scheduledTime) <= currentHHMM;
    }
    return false;
  });
}

export function generateDoctorReportText(
  profile: UserProfile,
  medications: Medication[],
  doseLogs: DoseLog[],
  vitals: VitalsEntry[],
  todayStr: string
): string {
  const start30 = addDays(todayStr, -29);
  let total30 = 0;
  let taken30 = 0;
  for (let i = 0; i < 30; i++) {
    const d = addDays(start30, i);
    const items = getScheduledDosesForDate(medications, doseLogs, d);
    for (const item of items) {
      total30++;
      if (item.log?.status === 'taken') taken30++;
    }
  }
  const adherence30 = total30 > 0 ? Math.round((taken30 / total30) * 100) : 100;

  const recentVitals = vitals.filter((v) => v.date >= start30 && v.date <= todayStr);
  const bpEntries = recentVitals.filter((v) => v.systolic && v.diastolic);
  const pulseEntries = recentVitals.filter((v) => v.pulse);
  const glucoseEntries = recentVitals.filter((v) => v.glucose);

  const avgSys = bpEntries.length
    ? Math.round(bpEntries.reduce((s, v) => s + (v.systolic || 0), 0) / bpEntries.length)
    : null;
  const avgDia = bpEntries.length
    ? Math.round(bpEntries.reduce((s, v) => s + (v.diastolic || 0), 0) / bpEntries.length)
    : null;
  const avgPulse = pulseEntries.length
    ? Math.round(pulseEntries.reduce((s, v) => s + (v.pulse || 0), 0) / pulseEntries.length)
    : null;
  const avgGlucose = glucoseEntries.length
    ? (
        glucoseEntries.reduce((s, v) => s + (v.glucose || 0), 0) / glucoseEntries.length
      ).toFixed(1)
    : null;

  const activeMeds = medications.filter((m) => !m.archived);
  const lines: string[] = [
    `СВОДКА ДЛЯ ВРАЧА`,
    `Пациент: ${profile.addressName || 'Пользователь'}`,
    `Дата формирования: ${formatRussianDateFull(todayStr)} (${todayStr})`,
    ``,
    `1. ТЕКУЩАЯ МЕДИКАМЕНТОЗНАЯ ТЕРАПИЯ (${activeMeds.length})`,
  ];

  if (activeMeds.length === 0) {
    lines.push('— Активных назначений не внесено.');
  } else {
    activeMeds.forEach((m, idx) => {
      const meal = MEAL_TIMING_LABELS[m.mealTiming];
      lines.push(
        `${idx + 1}. ${m.name} — ${m.dosageAmount} ${m.dosageUnit} (${MEDICATION_FORM_LABELS[m.form].toLowerCase()}), ${formatScheduleSummary(m)}, ${meal.toLowerCase()}`
      );
      if (m.notes.trim()) {
        lines.push(`   Примечание: ${m.notes.trim()}`);
      }
    });
  }

  lines.push('');
  lines.push('2. ПРИВЕРЖЕННОСТЬ ТЕРАПИИ ЗА 30 ДНЕЙ');
  lines.push(
    total30 > 0
      ? `— Выполнено приёмов: ${taken30} из ${total30} (${adherence30}%)`
      : '— Плановых приёмов за период не зафиксировано.'
  );

  const [y, mo] = todayStr.split('-').map(Number);
  const monthAnalytics = getMonthAnalytics(medications, doseLogs, y, mo - 1, todayStr);
  lines.push(
    `— Текущий месяц (${formatRussianMonthYear(y, mo - 1)}): ${monthAnalytics.adherencePercent}%`
  );

  lines.push('');
  lines.push('3. СРЕДНИЕ ПОКАЗАТЕЛИ САМОКОНТРОЛЯ ЗА 30 ДНЕЙ');
  lines.push(
    avgSys && avgDia
      ? `— Среднее АД: ${avgSys}/${avgDia} мм рт. ст. (по ${bpEntries.length} изм.)`
      : '— АД: нет данных за период'
  );
  lines.push(
    avgPulse ? `— Средний пульс: ${avgPulse} уд/мин (по ${pulseEntries.length} изм.)` : '— Пульс: нет данных'
  );
  lines.push(
    avgGlucose
      ? `— Средняя глюкоза крови: ${avgGlucose} ммоль/л (по ${glucoseEntries.length} изм.)`
      : '— Глюкоза: нет данных'
  );

  return lines.join('\n');
}
