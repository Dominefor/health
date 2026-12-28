import { useState } from 'react';
import {
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HeartPulse,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import type { NotificationPermissionReport } from '../services/notificationService';
import type { FontSizeMode, ThemeMode, UserGender, UserProfile } from '../types/health';
import { getGenderCopy } from '../utils/genderUtils';

interface OnboardingTourModalProps {
  profile: UserProfile;
  hasDemoItems: boolean;
  permReport?: NotificationPermissionReport | null;
  onRequestNotificationPermission?: () => void;
  onRequestBatteryExemption?: () => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onClearDemo: () => void;
  onComplete: () => void;
}

export function OnboardingTourModal({
  profile,
  hasDemoItems,
  permReport,
  onRequestNotificationPermission,
  onRequestBatteryExemption,
  onUpdateProfile,
  onClearDemo,
  onComplete,
}: OnboardingTourModalProps) {
  const [step, setStep] = useState(0);
  const totalSteps = 4;
  const copy = getGenderCopy(profile.gender);

  const genderOptions: Array<{ id: UserGender; label: string; hint: string }> = [
    { id: 'female', label: 'Женский', hint: '«Выпила»' },
    { id: 'male', label: 'Мужской', hint: '«Выпил»' },
  ];

  const fontOptions: Array<{ id: FontSizeMode; label: string }> = [
    { id: 'normal', label: 'Обычный' },
    { id: 'large', label: 'Крупный' },
    { id: 'xlarge', label: 'Очень крупный' },
  ];

  const themeOptions: Array<{ id: ThemeMode; label: string }> = [
    { id: 'light', label: 'Светлая' },
    { id: 'dark', label: 'Ночная' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 pt-safe pb-safe overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="w-full max-w-xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] rounded-2xl sm:rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] flex flex-col overflow-hidden">
        {/* Pinned Top Bar */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-6 py-3 sm:py-4 border-b border-[var(--border-hairline)]">
          <span className="text-sm font-semibold text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
            Шаг {step + 1} из {totalSteps}
          </span>
          <button
            type="button"
            onClick={onComplete}
            className="min-h-[44px] px-3 rounded-xl text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <span>Пропустить</span>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4 sm:space-y-5">
          {step === 0 && (
            <div className="space-y-4">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[var(--accent-sage-soft)] text-[var(--accent-sage)] flex items-center justify-center">
                <HeartPulse size={26} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2
                  id="onboarding-title"
                  className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] leading-snug break-words"
                >
                  Добро пожаловать в «Заботу о здоровье»
                </h2>
                <p className="mt-1.5 text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
                  Настройте комфортный размер текста, тему оформления и обращение к вам. Все
                  параметры можно изменить позже в настройках.
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Обращение (пол)
                </p>
                <div
                  className="grid grid-cols-2 gap-2"
                  role="group"
                  aria-label="Обращение (пол)"
                >
                  {genderOptions.map((opt) => {
                    const active = (profile.gender ?? 'female') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onUpdateProfile({ gender: opt.id })}
                        className={`min-h-[48px] px-2.5 py-2 rounded-2xl border text-sm font-semibold text-center leading-tight transition-colors min-w-0 ${
                          active
                            ? 'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)]'
                            : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                        }`}
                      >
                        <span className="block truncate">{opt.label}</span>
                        <span
                          className={`block text-[11px] font-medium mt-0.5 ${
                            active ? 'text-[#FAF7F2]/90' : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="onboard-name"
                  className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5"
                >
                  Как приложение будет к вам обращаться?
                </label>
                <input
                  id="onboard-name"
                  type="text"
                  value={profile.addressName}
                  onChange={(e) => onUpdateProfile({ addressName: e.target.value })}
                  placeholder={copy.addressNamePlaceholder}
                  className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                />
              </div>

              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-[var(--text-primary)]">Размер шрифта</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {fontOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={profile.fontSize === opt.id}
                      onClick={() => onUpdateProfile({ fontSize: opt.id })}
                      className={`min-h-[48px] px-3 py-2 rounded-2xl border text-sm font-semibold text-center leading-snug transition-colors ${
                        profile.fontSize === opt.id
                          ? 'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)]'
                          : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-[var(--text-primary)]">Тема оформления</p>
                <div className="grid grid-cols-2 gap-2">
                  {themeOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={profile.theme === opt.id}
                      onClick={() => onUpdateProfile({ theme: opt.id })}
                      className={`min-h-[48px] px-3 rounded-2xl border text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors min-w-0 ${
                        profile.theme === opt.id
                          ? 'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)]'
                          : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                      }`}
                    >
                      {opt.id === 'light' ? (
                        <Sun size={18} className="shrink-0" aria-hidden="true" />
                      ) : (
                        <Moon size={18} className="shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[var(--accent-sage-soft)] text-[var(--accent-sage)] flex items-center justify-center">
                <CheckCircle2 size={26} aria-hidden="true" />
              </div>
              <h2
                id="onboarding-title"
                className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] leading-snug break-words"
              >
                Экран «Сегодня» — ваш спокойный план дня
              </h2>
              <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
                Все лекарства сгруппированы по времени суток: «Утро», «День», «Вечер» и «Перед
                сном». На карточке видны дозировка, привязка к еде и ваши примечания.
              </p>
              <ul className="space-y-2 text-sm sm:text-base text-[var(--text-primary)] bg-[var(--bg-canvas)] rounded-2xl p-3.5 sm:p-4 border border-[var(--border-hairline)]">
                <li>• Крупная кнопка «Выпить» фиксирует точное время приёма.</li>
                <li>
                  • При повторном нажатии на «Выпито» программа переспросит перед отменой, чтобы не
                  возникло путаницы.
                </li>
                <li>• Приём можно отложить на 15 минут или отметить пропуск с причиной.</li>
              </ul>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)] flex items-center justify-center">
                <Bell size={26} aria-hidden="true" />
              </div>
              <h2
                id="onboarding-title"
                className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] leading-snug break-words"
              >
                Напоминания о приёме лекарств
              </h2>
              <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
                Приложение подаёт мягкий, но заметный звуковой сигнал, когда подходит время приёма.
                В настройках есть кнопка проверки звука через 5 секунд.
              </p>
              <ul className="space-y-2 text-sm sm:text-base text-[var(--text-primary)] bg-[var(--bg-canvas)] rounded-2xl p-3.5 sm:p-4 border border-[var(--border-hairline)]">
                <li>
                  • Если не отметить «{copy.takenButton}», приложение может мягко напомнить ещё
                  раз.
                </li>
                <li>
                  • При желании в разделе «Настройки» можно включить учёт количества таблеток и
                  подсказки о пополнении запаса.
                </li>
              </ul>

              {permReport?.isNative && onRequestNotificationPermission && (
                <div className="rounded-2xl bg-[var(--accent-terracotta-soft)]/75 p-3.5 sm:p-4 space-y-2.5">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {permReport.displayPermission === 'granted'
                      ? 'Уведомления на телефоне разрешены — напоминания будут приходить вовремя.'
                      : 'Чтобы напоминания о таблетках приходили на экран телефона, разрешите отправку уведомлений:'}
                  </p>
                  {permReport.displayPermission !== 'granted' && (
                    <button
                      type="button"
                      onClick={onRequestNotificationPermission}
                      className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[var(--accent-terracotta)] text-[#FAF7F2] font-semibold text-sm"
                    >
                      Разрешить уведомления сейчас
                    </button>
                  )}
                  {permReport.displayPermission === 'granted' &&
                    permReport.ignoringBatteryOptimizations === false &&
                    onRequestBatteryExemption && (
                      <button
                        type="button"
                        onClick={onRequestBatteryExemption}
                        className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-sm"
                      >
                        Разрешить работу в фоне (без экономии батареи)
                      </button>
                    )}
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[var(--accent-sage-soft)] text-[var(--accent-sage)] flex items-center justify-center">
                <BookOpen size={26} aria-hidden="true" />
              </div>
              <h2
                id="onboarding-title"
                className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] leading-snug break-words"
              >
                Дневник, отчёт врачу и сохранность данных
              </h2>
              <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
                Записывайте давление, пульс и глюкозу крови в разделе «Дневник» — графики покажут
                динамику за 7 или 30 дней. В «Календаре» можно сформировать готовую текстовую
                сводку для врача.
              </p>
              <p className="text-sm text-[var(--text-secondary)] bg-[var(--bg-canvas)] rounded-2xl p-3.5 sm:p-4 border border-[var(--border-hairline)]">
                Все данные хранятся только на вашем устройстве. Для переноса на телефон или
                сохранения архива в разделе «Настройки» доступна резервная копия (JSON).
              </p>

              {hasDemoItems && (
                <div className="rounded-2xl bg-[var(--accent-amber-soft)] p-3.5 sm:p-4 space-y-2">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Мы добавили несколько демонстрационных примеров (с пометкой «Пример»), чтобы вы
                    сразу увидели, как устроен экран.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClearDemo();
                      onComplete();
                    }}
                    className="w-full sm:w-auto min-h-[48px] px-4 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Очистить примеры и начать с чистого листа
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pinned Footer Navigation */}
        <div className="shrink-0 flex items-center justify-between gap-2.5 px-4 sm:px-6 py-3 sm:py-4 border-t border-[var(--border-hairline)] bg-[var(--bg-card)]">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep(step - 1)}
              className="min-h-[48px] px-3.5 sm:px-5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold text-sm sm:text-base inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
            >
              <ChevronLeft size={18} aria-hidden="true" />
              <span>Назад</span>
            </button>
          ) : (
            <div />
          )}

          {step < totalSteps - 1 ? (
            <button
              type="button"
              onClick={() => setStep(step + 1)}
              className="min-h-[48px] px-4 sm:px-6 py-2.5 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] font-semibold text-sm sm:text-base inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>Далее</span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onComplete}
              className="min-h-[48px] px-4 sm:px-6 py-2.5 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] font-semibold text-sm sm:text-base whitespace-nowrap shrink-0"
            >
              Начать работу
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
