import { useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  PackagePlus,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { Medication } from '../types/health';
import { toISODate } from '../utils/dateUtils';
import {
  MEAL_TIMING_LABELS,
  MEDICATION_FORM_LABELS,
  estimateDaysRemaining,
  formatScheduleSummary,
  getCourseProgress,
  isLowStock,
} from '../utils/scheduleEngine';
import { MedicationBadgeIcon } from './MedicationBadgeIcon';
import { MedicationFormModal } from './MedicationFormModal';

interface MedicationsViewProps {
  medications: Medication[];
  stockTrackingEnabled: boolean;
  onSaveMedication: (med: Medication) => void;
  onDeleteMedication: (id: string) => void;
  onRefillStock: (id: string, amount: number) => void;
}

export function MedicationsView({
  medications,
  stockTrackingEnabled,
  onSaveMedication,
  onDeleteMedication,
  onRefillStock,
}: MedicationsViewProps) {
  const [search, setSearch] = useState('');
  const [editingMed, setEditingMed] = useState<Medication | null | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<Medication | null>(null);
  const [customRefillId, setCustomRefillId] = useState<string | null>(null);
  const [customRefillAmount, setCustomRefillAmount] = useState('30');

  const todayStr = toISODate(new Date());
  const activeMeds = medications.filter((m) => !m.archived);
  const filteredMeds = activeMeds.filter((m) =>
    m.name.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
            Моя аптечка
          </h1>
          <p className="mt-1 text-base text-[var(--text-secondary)]">
            {stockTrackingEnabled
              ? 'Назначения, расписание приёма и учёт остатка препаратов'
              : 'Назначения и расписание приёма препаратов'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setEditingMed(null)}
          className="min-h-[48px] px-6 py-3 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] font-semibold text-base inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
        >
          <Plus size={20} />
          <span>Добавить лекарство</span>
        </button>
      </div>

      {activeMeds.length > 0 && (
        <div className="relative max-w-md">
          <Search
            size={20}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск лекарства..."
            aria-label="Поиск препарата по названию"
            className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
          />
        </div>
      )}

      {filteredMeds.length === 0 ? (
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 sm:p-8 text-center">
          <p className="text-lg font-semibold text-[var(--text-primary)]">
            {activeMeds.length === 0
              ? 'В аптечке пока нет препаратов'
              : 'По вашему запросу препараты не найдены'}
          </p>
          <p className="mt-2 text-base text-[var(--text-secondary)]">
            {activeMeds.length === 0
              ? stockTrackingEnabled
                ? 'Нажмите «Добавить лекарство», чтобы настроить схему приёма и учёт остатка.'
                : 'Нажмите «Добавить лекарство», чтобы настроить схему приёма.'
              : 'Попробуйте изменить строку поиска.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredMeds.map((med) => {
            const low = isLowStock(med);
            const daysLeft = estimateDaysRemaining(med);
            const course = getCourseProgress(med, todayStr);

            return (
              <article
                key={med.id}
                className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-6 flex flex-col justify-between gap-4 min-w-0"
              >
                <div className="space-y-3 min-w-0">
                  <div className="flex items-start gap-3 sm:gap-4 min-w-0">
                    <MedicationBadgeIcon icon={med.icon} color={med.color} size="md" />
                    <div className="min-w-0 flex-1">
                      <h2 className="text-base sm:text-xl font-bold text-[var(--text-primary)] leading-snug [overflow-wrap:anywhere]">
                        {med.name}
                      </h2>
                      <p className="mt-1 text-sm font-medium text-[var(--text-secondary)] [overflow-wrap:anywhere]">
                        {MEDICATION_FORM_LABELS[med.form]} · {med.dosageAmount} {med.dosageUnit} ·{' '}
                        {MEAL_TIMING_LABELS[med.mealTiming]}
                        {med.isDemo ? ' · Пример' : ''}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-[var(--accent-sage)] [overflow-wrap:anywhere]">
                        {formatScheduleSummary(med)}
                      </p>
                      {course && (
                        <p className="mt-1 text-sm text-[var(--text-secondary)]">
                          {course.finished
                            ? 'Курс завершён'
                            : `Курс: день ${course.currentDay} из ${course.totalDays} (осталось ${course.remainingDays} дн.)`}
                        </p>
                      )}
                    </div>
                  </div>

                  {med.notes.trim() && (
                    <p className="text-sm text-[var(--text-secondary)] bg-[var(--bg-canvas)] rounded-2xl p-3.5 border border-[var(--border-hairline)] [overflow-wrap:anywhere]">
                      {med.notes}
                    </p>
                  )}

                  {/* Stock indicator */}
                  {stockTrackingEnabled && (
                    <div
                      className={`rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 ${
                        low
                          ? 'bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {low && <AlertTriangle size={20} className="shrink-0" aria-hidden="true" />}
                        <span className="text-sm font-semibold tabular-nums">
                          Остаток: {med.stockCount} шт.
                          {daysLeft !== null ? ` (хватит ≈ на ${daysLeft} дн.)` : ''}
                        </span>
                      </div>
                      {low && <span className="text-xs font-bold">Пора пополнить</span>}
                    </div>
                  )}
                </div>

                {/* Refill & Edit Controls */}
                <div className="space-y-3 pt-1">
                  {customRefillId === med.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        value={customRefillAmount}
                        onChange={(e) => setCustomRefillAmount(e.target.value)}
                        aria-label="Количество штук для пополнения"
                        className="w-28 min-h-[48px] px-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const num = Math.max(1, Number(customRefillAmount) || med.packSize);
                          onRefillStock(med.id, num);
                          setCustomRefillId(null);
                        }}
                        className="min-h-[48px] px-4 rounded-2xl bg-[var(--accent-sage)] text-[#FAF7F2] font-semibold text-sm"
                      >
                        Добавить
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomRefillId(null)}
                        className="min-h-[48px] px-4 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] font-medium text-sm"
                      >
                        Отмена
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {stockTrackingEnabled && (
                        <>
                          <button
                            type="button"
                            onClick={() => onRefillStock(med.id, med.packSize)}
                            className="min-h-[48px] px-4 py-2 rounded-2xl bg-[var(--accent-sage-soft)] hover:bg-[var(--accent-sage)]/20 text-[var(--accent-sage)] font-semibold text-sm inline-flex items-center justify-center gap-1.5 text-center leading-snug transition-colors"
                          >
                            <PackagePlus size={18} className="shrink-0" aria-hidden="true" />
                            <span>+ упаковка ({med.packSize} шт.)</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setCustomRefillId(med.id);
                              setCustomRefillAmount(String(med.packSize));
                            }}
                            className="min-h-[48px] px-3.5 py-2 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-[var(--text-primary)] font-medium text-sm text-center leading-snug transition-colors"
                          >
                            Другое число
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => setEditingMed(med)}
                        className="min-h-[48px] px-4 py-2 rounded-2xl border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-medium text-sm inline-flex items-center justify-center gap-1.5 transition-colors"
                        aria-label={`Изменить ${med.name}`}
                      >
                        <Edit3 size={17} className="shrink-0" aria-hidden="true" />
                        <span>Изменить</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(med)}
                        className="min-h-[48px] min-w-[48px] px-3 py-2 rounded-2xl border border-[var(--border-hairline)] hover:bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)] font-medium text-sm inline-flex items-center justify-center gap-1.5 transition-colors"
                        aria-label={`Удалить ${med.name}`}
                      >
                        <Trash2 size={18} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editingMed !== undefined && (
        <MedicationFormModal
          initialMedication={editingMed}
          stockTrackingEnabled={stockTrackingEnabled}
          onSave={(saved) => {
            onSaveMedication(saved);
            setEditingMed(undefined);
          }}
          onClose={() => setEditingMed(undefined)}
        />
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="del-med-title"
        >
          <div className="w-full max-w-md rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 space-y-4">
            <h2
              id="del-med-title"
              className="font-display text-xl font-semibold text-[var(--text-primary)]"
            >
              Удалить препарат?
            </h2>
            <p className="text-base text-[var(--text-secondary)]">
              Препарат <strong>{deleteTarget.name}</strong> будет удалён из списка аптечки и
              будущего расписания.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  onDeleteMedication(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl bg-[var(--accent-terracotta)] text-[#FAF7F2] font-semibold text-base"
              >
                Удалить
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold text-base"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
