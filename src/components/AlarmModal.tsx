import { BellRing, Check, Clock, X } from 'lucide-react';
import type { ActiveAlarmPayload } from '../services/notificationService';
import type { UserGender } from '../types/health';
import { getGenderCopy } from '../utils/genderUtils';

interface AlarmModalProps {
  alarm: ActiveAlarmPayload;
  gender?: UserGender;
  repeatRemindersEnabled?: boolean;
  repeatIntervalMinutes?: number;
  onTaken: (alarm: ActiveAlarmPayload) => void;
  onSnooze: (alarm: ActiveAlarmPayload) => void;
  onDismiss: () => void;
}

export function AlarmModal({
  alarm,
  gender = 'female',
  repeatRemindersEnabled = true,
  repeatIntervalMinutes = 10,
  onTaken,
  onSnooze,
  onDismiss,
}: AlarmModalProps) {
  const isRepeat = (alarm.repeatAttempt ?? 0) > 0 && (alarm.totalRepeats ?? 0) > 0;
  const copy = getGenderCopy(gender);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alarm-modal-title"
    >
      <div className="w-full max-w-md rounded-3xl bg-[var(--bg-card)] border-2 border-[var(--accent-terracotta-warm)] p-5 sm:p-6 space-y-5 max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)] flex items-center justify-center shrink-0">
                <BellRing size={26} aria-hidden="true" />
              </div>
              <p className="text-sm font-bold text-[var(--accent-terracotta)] leading-snug">
                {alarm.isTest
                  ? 'Проверка будильника'
                  : isRepeat
                  ? `Повторное напоминание (${alarm.repeatAttempt} из ${alarm.totalRepeats}) · ${alarm.scheduledTime}`
                  : `Напоминание · ${alarm.scheduledTime}`}
              </p>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] shrink-0"
              aria-label="Закрыть напоминание"
            >
              <X size={22} />
            </button>
          </div>

          <h2
            id="alarm-modal-title"
            className="font-display text-2xl font-semibold text-[var(--text-primary)] leading-snug break-words"
          >
            {alarm.medicationName}
          </h2>
        </div>

        <p className="text-base text-[var(--text-secondary)]">
          {alarm.dosageLabel} · {alarm.mealLabel}
        </p>

        {!alarm.isTest && repeatRemindersEnabled && (
          <p className="text-sm text-[var(--text-secondary)] rounded-2xl bg-[var(--accent-terracotta-soft)]/70 p-3.5 leading-snug">
            {copy.alarmRepeatHint(repeatIntervalMinutes)}
          </p>
        )}

        {alarm.isTest ? (
          <button
            type="button"
            onClick={onDismiss}
            className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[var(--accent-sage)] text-[#FAF7F2] font-semibold text-base"
          >
            Отлично, звук и уведомление работают
          </button>
        ) : (
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => onTaken(alarm)}
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] font-semibold text-base inline-flex items-center justify-center gap-2"
            >
              <Check size={20} />
              <span>{copy.takenButton}</span>
            </button>
            <button
              type="button"
              onClick={() => onSnooze(alarm)}
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-base inline-flex items-center justify-center gap-2"
            >
              <Clock size={20} />
              <span>Отложить на 15 минут</span>
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="w-full min-h-[48px] px-5 py-2.5 rounded-2xl text-[var(--text-secondary)] font-medium text-sm hover:bg-[var(--bg-subtle)]"
            >
              {repeatRemindersEnabled ? 'Закрыть пока' : 'Закрыть окно'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
