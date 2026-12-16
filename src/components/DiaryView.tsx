import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { VitalsEntry } from '../types/health';
import { formatRussianDateFull, toISODate, toTimeHHMM } from '../utils/dateUtils';
import { VitalsCharts } from './VitalsCharts';

interface DiaryViewProps {
  vitals: VitalsEntry[];
  onAddVitals: (entry: VitalsEntry) => void;
  onDeleteVitals: (id: string) => void;
}

const WELLBEING_SCALE: Array<{ score: 1 | 2 | 3 | 4 | 5; emoji: string; label: string }> = [
  { score: 1, emoji: '😣', label: 'Тяжело' },
  { score: 2, emoji: '😕', label: 'Неважно' },
  { score: 3, emoji: '😐', label: 'Терпимо' },
  { score: 4, emoji: '🙂', label: 'Хорошо' },
  { score: 5, emoji: '😊', label: 'Отлично' },
];

export function DiaryView({ vitals, onAddVitals, onDeleteVitals }: DiaryViewProps) {
  const now = new Date();
  const [date, setDate] = useState(toISODate(now));
  const [time, setTime] = useState(toTimeHHMM(now));
  const [systolic, setSystolic] = useState('');
  const [diastolic, setDiastolic] = useState('');
  const [pulse, setPulse] = useState('');
  const [glucose, setGlucose] = useState('');
  const [temperature, setTemperature] = useState('');
  const [wellbeing, setWellbeing] = useState<1 | 2 | 3 | 4 | 5 | undefined>(4);
  const [note, setNote] = useState('');
  const [errorText, setErrorText] = useState('');
  const [savedToast, setSavedToast] = useState(false);

  const sortedVitals = [...vitals].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sys = systolic ? Number(systolic) : undefined;
    const dia = diastolic ? Number(diastolic) : undefined;
    const pul = pulse ? Number(pulse) : undefined;
    const glu = glucose ? Number(glucose.replace(',', '.')) : undefined;
    const tmp = temperature ? Number(temperature.replace(',', '.')) : undefined;

    if (!sys && !dia && !pul && !glu && !tmp && !note.trim() && !wellbeing) {
      setErrorText('Заполните хотя бы один показатель или текстовую заметку.');
      return;
    }

    if ((sys && !dia) || (!sys && dia)) {
      setErrorText('Укажите оба числа давления: верхнее (систолическое) и нижнее (диастолическое).');
      return;
    }

    setErrorText('');
    const entry: VitalsEntry = {
      id: `vital_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      date,
      time,
      recordedAt: `${date}T${time}:00`,
      systolic: sys,
      diastolic: dia,
      pulse: pul,
      glucose: glu,
      temperature: tmp,
      wellbeing,
      note: note.trim() || undefined,
      isDemo: false,
    };

    onAddVitals(entry);
    setSystolic('');
    setDiastolic('');
    setPulse('');
    setGlucose('');
    setTemperature('');
    setNote('');
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
          Дневник самочувствия
        </h1>
        <p className="mt-1 text-base text-[var(--text-secondary)]">
          Запись артериального давления, пульса, глюкозы и самочувствия
        </p>
      </div>

      {/* Quick Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            Новая запись
          </h2>
          <span className="text-sm text-[var(--text-secondary)]">
            Заполняйте только нужные поля
          </span>
        </div>

        {errorText && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)] font-semibold text-sm"
          >
            {errorText}
          </div>
        )}

        {savedToast && (
          <div
            role="status"
            className="p-4 rounded-2xl bg-[var(--accent-sage-soft)] text-[var(--accent-sage)] font-semibold text-sm"
          >
            Замер сохранён в дневник.
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
          <div>
            <label
              htmlFor="vital-sys"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Верхнее АД
            </label>
            <input
              id="vital-sys"
              type="number"
              min={50}
              max={260}
              value={systolic}
              onChange={(e) => setSystolic(e.target.value)}
              placeholder="125"
              className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-mono-num text-base"
            />
          </div>

          <div>
            <label
              htmlFor="vital-dia"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Нижнее АД
            </label>
            <input
              id="vital-dia"
              type="number"
              min={30}
              max={160}
              value={diastolic}
              onChange={(e) => setDiastolic(e.target.value)}
              placeholder="80"
              className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-mono-num text-base"
            />
          </div>

          <div>
            <label
              htmlFor="vital-pulse"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Пульс (уд/мин)
            </label>
            <input
              id="vital-pulse"
              type="number"
              min={30}
              max={200}
              value={pulse}
              onChange={(e) => setPulse(e.target.value)}
              placeholder="68"
              className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-mono-num text-base"
            />
          </div>

          <div>
            <label
              htmlFor="vital-glucose"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Глюкоза (ммоль/л)
            </label>
            <input
              id="vital-glucose"
              type="number"
              step="0.1"
              min={1}
              max={35}
              value={glucose}
              onChange={(e) => setGlucose(e.target.value)}
              placeholder="5.4"
              className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-mono-num text-base"
            />
          </div>

          <div>
            <label
              htmlFor="vital-temp"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Температура (°C)
            </label>
            <input
              id="vital-temp"
              type="number"
              step="0.1"
              min={34}
              max={42}
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
              placeholder="36.6"
              className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-mono-num text-base"
            />
          </div>

          <div>
            <label
              htmlFor="vital-time"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Время
            </label>
            <input
              id="vital-time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-mono-num text-base"
            />
          </div>
        </div>

        {/* Wellbeing Rating */}
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)] mb-2">
            Самочувствие
          </p>
          <div className="grid grid-cols-5 gap-2">
            {WELLBEING_SCALE.map((w) => {
              const active = wellbeing === w.score;
              return (
                <button
                  key={w.score}
                  type="button"
                  onClick={() => setWellbeing(w.score)}
                  className={`min-h-[56px] px-1.5 py-2 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    active
                      ? 'bg-[var(--accent-sage-soft)] border-[var(--accent-sage)] text-[var(--text-primary)] font-semibold'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                  aria-pressed={active}
                >
                  <span className="text-xl leading-none" aria-hidden="true">
                    {w.emoji}
                  </span>
                  <span className="text-[11px] leading-tight text-center">{w.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-3">
            <label
              htmlFor="vital-date"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Дата
            </label>
            <input
              id="vital-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
            />
          </div>
          <div className="sm:col-span-6">
            <label
              htmlFor="vital-note"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Заметка (симптомы, реакция на препарат, условия замера)
            </label>
            <input
              id="vital-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Например: симптомы, реакция на лекарство"
              className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] font-semibold text-base inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Plus size={20} />
              <span>Сохранить</span>
            </button>
          </div>
        </div>
      </form>

      {/* SVG Charts */}
      <VitalsCharts vitals={vitals} />

      {/* History Feed */}
      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
          Лента замеров ({sortedVitals.length})
        </h2>

        {sortedVitals.length === 0 ? (
          <p className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 text-base text-[var(--text-secondary)]">
            Записей в дневнике пока нет.
          </p>
        ) : (
          <div className="space-y-3">
            {sortedVitals.map((v) => {
              const wb = WELLBEING_SCALE.find((w) => w.score === v.wellbeing);
              return (
                <article
                  key={v.id}
                  className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-5 flex items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <p className="text-sm font-medium text-[var(--text-secondary)]">
                      {formatRussianDateFull(v.date)} ·{' '}
                      <span className="font-mono-num">{v.time}</span>
                      {v.isDemo ? ' · Пример' : ''}
                    </p>
                    <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-lg font-bold text-[var(--text-primary)]">
                      {v.systolic && v.diastolic && (
                        <span className="font-mono-num">
                          АД {v.systolic}/{v.diastolic}{' '}
                          <span className="text-xs font-normal text-[var(--text-secondary)]">
                            мм рт. ст.
                          </span>
                        </span>
                      )}
                      {v.pulse && (
                        <span className="font-mono-num">
                          Пульс {v.pulse}{' '}
                          <span className="text-xs font-normal text-[var(--text-secondary)]">
                            уд/мин
                          </span>
                        </span>
                      )}
                      {v.glucose && (
                        <span className="font-mono-num text-[var(--accent-sage)]">
                          Глюкоза {v.glucose.toFixed(1)}{' '}
                          <span className="text-xs font-normal text-[var(--text-secondary)]">
                            ммоль/л
                          </span>
                        </span>
                      )}
                      {v.temperature && (
                        <span className="font-mono-num">t {v.temperature.toFixed(1)} °C</span>
                      )}
                      {wb && (
                        <span className="text-sm font-semibold text-[var(--text-secondary)]">
                          {wb.emoji} {wb.label}
                        </span>
                      )}
                    </div>
                    {v.note && (
                      <p className="text-sm text-[var(--text-secondary)]">{v.note}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteVitals(v.id)}
                    className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl hover:bg-[var(--accent-terracotta-soft)] text-[var(--text-muted)] hover:text-[var(--accent-terracotta)] shrink-0 transition-colors"
                    aria-label={`Удалить запись за ${v.date} ${v.time}`}
                  >
                    <Trash2 size={18} />
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
