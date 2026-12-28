import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type {
  DosageUnit,
  MealTiming,
  Medication,
  MedicationColor,
  MedicationForm,
  MedicationIcon,
  ScheduleMode,
} from '../types/health';
import { toISODate, WEEKDAYS_SHORT_ISO } from '../utils/dateUtils';
import { MEAL_TIMING_LABELS, MEDICATION_FORM_LABELS } from '../utils/scheduleEngine';
import { MEDICATION_COLOR_MAP, MedicationBadgeIcon } from './MedicationBadgeIcon';

interface MedicationFormModalProps {
  initialMedication?: Medication | null;
  stockTrackingEnabled: boolean;
  onSave: (med: Medication) => void;
  onClose: () => void;
}

const FORMS: MedicationForm[] = ['tablet', 'capsule', 'drops', 'injection', 'powder', 'solution'];
const UNITS: DosageUnit[] = ['мг', 'мкг', 'мл', 'шт.', 'капли', 'МЕ'];
const MEALS: MealTiming[] = ['fasting', 'before_meal', 'with_meal', 'after_meal', 'any'];
const COLORS: MedicationColor[] = ['sage', 'terracotta', 'ochre', 'teal', 'plum', 'slate'];
const ICONS: Array<{ id: MedicationIcon; label: string }> = [
  { id: 'pill', label: 'Круглая' },
  { id: 'tablet', label: 'Таблетка' },
  { id: 'capsule', label: 'Капсула' },
  { id: 'drops', label: 'Капли' },
  { id: 'syringe', label: 'Укол' },
  { id: 'sachet', label: 'Порошок' },
];

export function MedicationFormModal({
  initialMedication,
  stockTrackingEnabled,
  onSave,
  onClose,
}: MedicationFormModalProps) {
  const todayStr = toISODate(new Date());

  const [name, setName] = useState(initialMedication?.name ?? '');
  const [form, setForm] = useState<MedicationForm>(initialMedication?.form ?? 'tablet');
  const [dosageAmount, setDosageAmount] = useState(initialMedication?.dosageAmount ?? '');
  const [dosageUnit, setDosageUnit] = useState<DosageUnit>(initialMedication?.dosageUnit ?? 'мг');
  const [mealTiming, setMealTiming] = useState<MealTiming>(
    initialMedication?.mealTiming ?? 'after_meal'
  );
  const [notes, setNotes] = useState(initialMedication?.notes ?? '');
  const [color, setColor] = useState<MedicationColor>(initialMedication?.color ?? 'sage');
  const [icon, setIcon] = useState<MedicationIcon>(initialMedication?.icon ?? 'pill');

  const [mode, setMode] = useState<ScheduleMode>(initialMedication?.schedule.mode ?? 'daily');
  const [times, setTimes] = useState<string[]>(
    initialMedication?.schedule.times.length ? initialMedication.schedule.times : ['08:00']
  );
  const [weekdays, setWeekdays] = useState<number[]>(
    initialMedication?.schedule.weekdays?.length ? initialMedication.schedule.weekdays : [1, 3, 5]
  );
  const [intervalDays, setIntervalDays] = useState<number>(
    initialMedication?.schedule.intervalDays ?? 2
  );
  const [startDate, setStartDate] = useState<string>(
    initialMedication?.schedule.startDate ?? todayStr
  );
  const [courseDays, setCourseDays] = useState<number>(
    initialMedication?.schedule.courseDays ?? 14
  );

  const [stockCount, setStockCount] = useState<string>(
    String(initialMedication?.stockCount ?? 30)
  );
  const [dosePerIntake, setDosePerIntake] = useState<string>(
    String(initialMedication?.dosePerIntake ?? 1)
  );
  const [packSize, setPackSize] = useState<string>(String(initialMedication?.packSize ?? 30));
  const [thresholdDays, setThresholdDays] = useState<string>(
    String(initialMedication?.lowStockThresholdDays ?? 5)
  );
  const [thresholdUnits, setThresholdUnits] = useState<string>(
    String(initialMedication?.lowStockThresholdUnits ?? 5)
  );

  const [errorText, setErrorText] = useState('');

  const handleAddTime = () => {
    if (times.length >= 4) return;
    const defaults = ['08:00', '13:00', '19:00', '21:30'];
    setTimes([...times, defaults[times.length] || '12:00']);
  };

  const handleUpdateTime = (idx: number, val: string) => {
    const next = [...times];
    next[idx] = val;
    setTimes(next);
  };

  const handleRemoveTime = (idx: number) => {
    if (times.length <= 1) return;
    setTimes(times.filter((_, i) => i !== idx));
  };

  const toggleWeekday = (dayNum: number) => {
    if (weekdays.includes(dayNum)) {
      if (weekdays.length === 1) return;
      setWeekdays(weekdays.filter((d) => d !== dayNum));
    } else {
      setWeekdays([...weekdays, dayNum].sort((a, b) => a - b));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorText('Пожалуйста, укажите название препарата.');
      return;
    }
    if (!dosageAmount.trim()) {
      setErrorText('Пожалуйста, укажите дозировку (например, 5 или 1).');
      return;
    }
    if (mode !== 'prn' && times.length === 0) {
      setErrorText('Добавьте хотя бы одно время приёма.');
      return;
    }

    const parsedStock = Math.max(0, Number(stockCount.replace(',', '.')) || 0);
    const parsedDose = Math.max(0.25, Number(dosePerIntake.replace(',', '.')) || 1);
    const parsedPack = Math.max(1, Number(packSize.replace(',', '.')) || 30);

    const med: Medication = {
      id: initialMedication?.id ?? `med_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      form,
      dosageAmount: dosageAmount.trim(),
      dosageUnit,
      mealTiming,
      notes: notes.trim(),
      color,
      icon,
      schedule: {
        mode,
        times: mode === 'prn' ? [] : [...times].sort(),
        weekdays: mode === 'weekdays' ? weekdays : undefined,
        intervalDays: mode === 'interval' ? Math.max(1, intervalDays) : undefined,
        startDate:
          mode === 'interval' || mode === 'course' || mode === 'daily' ? startDate : undefined,
        courseDays: mode === 'course' ? Math.max(1, courseDays) : undefined,
      },
      stockCount: parsedStock,
      dosePerIntake: parsedDose,
      packSize: parsedPack,
      lowStockThresholdDays: Math.max(1, Number(thresholdDays) || 5),
      lowStockThresholdUnits: Math.max(0, Number(thresholdUnits) || 5),
      isDemo: false,
      createdAt: initialMedication?.createdAt ?? new Date().toISOString(),
    };

    onSave(med);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="med-modal-title"
    >
      <div className="w-full max-w-2xl rounded-t-3xl sm:rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] max-h-[92dvh] flex flex-col overflow-hidden pb-safe">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
          <h2
            id="med-modal-title"
            className="font-display text-xl font-semibold text-[var(--text-primary)]"
          >
            {initialMedication ? 'Редактировать препарат' : 'Добавить лекарство'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
            aria-label="Закрыть окно"
          >
            <X size={24} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-6">
          {errorText && (
            <div
              role="alert"
              className="p-4 rounded-2xl bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)] font-semibold text-sm"
            >
              {errorText}
            </div>
          )}

          {/* Basic Info */}
          <div className="space-y-4">
            <div>
              <label
                htmlFor="med-name"
                className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5"
              >
                Название препарата
              </label>
              <input
                id="med-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Например: Эутирокс или Бисопролол"
                className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="med-form"
                  className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5"
                >
                  Форма выпуска
                </label>
                <select
                  id="med-form"
                  value={form}
                  onChange={(e) => setForm(e.target.value as MedicationForm)}
                  className="w-full min-h-[48px] px-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                >
                  {FORMS.map((f) => (
                    <option key={f} value={f}>
                      {MEDICATION_FORM_LABELS[f]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="med-dosage"
                  className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5"
                >
                  Дозировка
                </label>
                <input
                  id="med-dosage"
                  type="text"
                  value={dosageAmount}
                  onChange={(e) => setDosageAmount(e.target.value)}
                  placeholder="Например: 5"
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                />
              </div>

              <div>
                <label
                  htmlFor="med-unit"
                  className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5"
                >
                  Единица
                </label>
                <select
                  id="med-unit"
                  value={dosageUnit}
                  onChange={(e) => setDosageUnit(e.target.value as DosageUnit)}
                  className="w-full min-h-[48px] px-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="med-meal"
                className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5"
              >
                Связь с приёмом пищи
              </label>
              <select
                id="med-meal"
                value={mealTiming}
                onChange={(e) => setMealTiming(e.target.value as MealTiming)}
                className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
              >
                {MEALS.map((m) => (
                  <option key={m} value={m}>
                    {MEAL_TIMING_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Visual Identification */}
          <div className="space-y-3 pt-2 border-t border-[var(--border-hairline)]">
            <div className="flex items-center gap-3">
              <MedicationBadgeIcon icon={icon} color={color} size="md" />
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Внешний вид значка в списке
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Помогает быстро узнавать таблетки по цвету и форме
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {COLORS.map((c) => {
                const palette = MEDICATION_COLOR_MAP[c];
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`min-h-[48px] px-3.5 rounded-2xl text-sm font-medium border transition-colors ${
                      color === c
                        ? `${palette.bg} ${palette.fg} border-current font-semibold`
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {palette.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2">
              {ICONS.map((ic) => (
                <button
                  key={ic.id}
                  type="button"
                  onClick={() => setIcon(ic.id)}
                  className={`min-h-[48px] px-3.5 rounded-2xl text-sm font-medium border transition-colors ${
                    icon === ic.id
                      ? 'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)] font-semibold'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                  }`}
                >
                  {ic.label}
                </button>
              ))}
            </div>
          </div>

          {/* Schedule Mode */}
          <div className="space-y-4 pt-2 border-t border-[var(--border-hairline)]">
            <p className="text-sm font-semibold text-[var(--text-primary)]">Режим приёма</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: 'daily', label: 'Ежедневно' },
                  { id: 'weekdays', label: 'По дням недели' },
                  { id: 'interval', label: 'С интервалом' },
                  { id: 'course', label: 'Курсом' },
                  { id: 'prn', label: 'По требованию' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={`min-h-[48px] px-3 py-2 rounded-2xl text-sm font-semibold border transition-colors ${
                    mode === item.id
                      ? 'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {mode === 'weekdays' && (
              <div>
                <p className="text-sm font-medium text-[var(--text-secondary)] mb-2">
                  Выберите дни недели:
                </p>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAYS_SHORT_ISO.map((label, idx) => {
                    const dayNum = idx + 1;
                    const active = weekdays.includes(dayNum);
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => toggleWeekday(dayNum)}
                        className={`min-h-[48px] min-w-[48px] px-3 rounded-2xl font-semibold text-sm border transition-colors ${
                          active
                            ? 'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)]'
                            : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                        }`}
                        aria-pressed={active}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {mode === 'interval' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="med-interval-days"
                    className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5"
                  >
                    Принимать каждые (дней)
                  </label>
                  <input
                    id="med-interval-days"
                    type="number"
                    min={1}
                    max={60}
                    value={intervalDays}
                    onChange={(e) => setIntervalDays(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                  />
                </div>
                <div>
                  <label
                    htmlFor="med-interval-start"
                    className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5"
                  >
                    Дата первого приёма
                  </label>
                  <input
                    id="med-interval-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                  />
                </div>
              </div>
            )}

            {mode === 'course' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="med-course-start"
                    className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5"
                  >
                    Дата начала курса
                  </label>
                  <input
                    id="med-course-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                  />
                </div>
                <div>
                  <label
                    htmlFor="med-course-days"
                    className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5"
                  >
                    Длительность курса (дней)
                  </label>
                  <input
                    id="med-course-days"
                    type="number"
                    min={1}
                    max={365}
                    value={courseDays}
                    onChange={(e) => setCourseDays(Math.max(1, Number(e.target.value) || 7))}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                  />
                </div>
              </div>
            )}

            {mode !== 'prn' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Время приёма (до 4 раз в сутки)
                  </p>
                  {times.length < 4 && (
                    <button
                      type="button"
                      onClick={handleAddTime}
                      className="min-h-[48px] px-4 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                    >
                      <Plus size={18} />
                      <span>Добавить время</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {times.map((t, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        type="time"
                        value={t}
                        onChange={(e) => handleUpdateTime(idx, e.target.value)}
                        aria-label={`Время приёма ${idx + 1}`}
                        className="w-full min-h-[48px] px-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-mono-num text-base"
                      />
                      {times.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveTime(idx)}
                          className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl hover:bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)]"
                          aria-label={`Удалить время ${t}`}
                        >
                          <Trash2 size={18} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Stock & Thresholds (shown only when stock tracking is enabled in settings) */}
          {stockTrackingEnabled && (
            <div className="space-y-4 pt-2 border-t border-[var(--border-hairline)]">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Учёт остатка в аптечке
              </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label
                  htmlFor="med-stock"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Сейчас в наличии (шт.)
                </label>
                <input
                  id="med-stock"
                  type="number"
                  step="0.5"
                  min={0}
                  value={stockCount}
                  onChange={(e) => setStockCount(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                />
              </div>
              <div>
                <label
                  htmlFor="med-consume"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Таблеток (доз) за 1 приём
                </label>
                <input
                  id="med-consume"
                  type="number"
                  step="0.25"
                  min={0.25}
                  value={dosePerIntake}
                  onChange={(e) => setDosePerIntake(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                />
                <p className="mt-1 text-xs text-[var(--text-muted)]">Обычно: 1 шт.</p>
              </div>
              <div>
                <label
                  htmlFor="med-pack"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Штук в упаковке
                </label>
                <input
                  id="med-pack"
                  type="number"
                  min={1}
                  value={packSize}
                  onChange={(e) => setPackSize(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                />
              </div>
              <div>
                <label
                  htmlFor="med-warn-days"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Предупредить за (дней)
                </label>
                <input
                  id="med-warn-days"
                  type="number"
                  min={1}
                  value={thresholdDays}
                  onChange={(e) => setThresholdDays(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="med-warn-units"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Или когда останется меньше или равно (шт.)
              </label>
              <input
                id="med-warn-units"
                type="number"
                min={0}
                value={thresholdUnits}
                onChange={(e) => setThresholdUnits(e.target.value)}
                className="w-full sm:w-48 min-h-[48px] px-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
              />
            </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <label
              htmlFor="med-notes"
              className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5"
            >
              Примечания и указания врача
            </label>
            <textarea
              id="med-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Например: контролировать пульс перед приёмом, запивать водой"
              className="w-full p-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="submit"
              className="min-h-[48px] flex-1 px-6 py-3 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] font-semibold text-base"
            >
              {initialMedication ? 'Сохранить изменения' : 'Добавить в аптечку'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-6 py-3 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold text-base"
            >
              Отмена
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
