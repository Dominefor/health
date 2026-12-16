import type { DayPeriod } from '../types/health';

const MONTHS_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const MONTHS_NOMINATIVE = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

const MONTHS_SHORT = [
  'янв',
  'фев',
  'мар',
  'апр',
  'мая',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
];

const WEEKDAYS_FULL = [
  'воскресенье',
  'понедельник',
  'вторник',
  'среда',
  'четверг',
  'пятница',
  'суббота',
];

export const WEEKDAYS_SHORT_ISO = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toTimeHHMM(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function parseISODate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(dateStr: string, days: number): string {
  const dt = parseISODate(dateStr);
  dt.setDate(dt.getDate() + days);
  return toISODate(dt);
}

export function diffDays(startDateStr: string, endDateStr: string): number {
  const start = parseISODate(startDateStr);
  const end = parseISODate(endDateStr);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((end.getTime() - start.getTime()) / msPerDay);
}

/**
 * Returns ISO weekday: 1 = Monday ... 7 = Sunday
 */
export function getIsoWeekday(dateStr: string): number {
  const day = parseISODate(dateStr).getDay();
  return day === 0 ? 7 : day;
}

export function formatRussianDateFull(dateStr: string): string {
  const dt = parseISODate(dateStr);
  const dayNum = dt.getDate();
  const monthName = MONTHS_GENITIVE[dt.getMonth()];
  const weekday = WEEKDAYS_FULL[dt.getDay()];
  return `${dayNum} ${monthName}, ${weekday}`;
}

export function formatRussianDateShort(dateStr: string): string {
  const dt = parseISODate(dateStr);
  const dayNum = dt.getDate();
  const monthShort = MONTHS_SHORT[dt.getMonth()];
  return `${dayNum} ${monthShort}`;
}

export function formatRussianMonthYear(year: number, monthIndex0: number): string {
  return `${MONTHS_NOMINATIVE[monthIndex0]} ${year}`;
}

export function getDayPeriod(timeStr: string): DayPeriod {
  if (timeStr === 'PRN') return 'prn';
  const [hStr] = timeStr.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return 'day';
  if (h < 12) return 'morning';
  if (h < 17) return 'day';
  if (h < 21) return 'evening';
  return 'bedtime';
}

export function addMinutesToTime(timeStr: string, minutesToAdd: number): string {
  const [h, m] = timeStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  const total = ((h * 60 + m + minutesToAdd) % (24 * 60) + 24 * 60) % (24 * 60);
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

export function getWeekDatesContaining(dateStr: string): string[] {
  const weekday = getIsoWeekday(dateStr); // 1..7
  const monday = addDays(dateStr, -(weekday - 1));
  return Array.from({ length: 7 }, (_, idx) => addDays(monday, idx));
}

export function getMonthCalendarCells(year: number, monthIndex0: number): (string | null)[] {
  const firstDay = new Date(year, monthIndex0, 1, 12, 0, 0, 0);
  const daysInMonth = new Date(year, monthIndex0 + 1, 0, 12, 0, 0, 0).getDate();
  const firstIsoWeekday = firstDay.getDay() === 0 ? 7 : firstDay.getDay();
  const cells: (string | null)[] = [];

  for (let i = 1; i < firstIsoWeekday; i++) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const dt = new Date(year, monthIndex0, day, 12, 0, 0, 0);
    cells.push(toISODate(dt));
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

export function getGreetingForHour(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Доброе утро';
  if (hour >= 12 && hour < 17) return 'Добрый день';
  if (hour >= 17 && hour < 23) return 'Добрый вечер';
  return 'Доброй ночи';
}
