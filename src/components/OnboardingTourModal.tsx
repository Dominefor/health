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
import type { FontSizeMode, ThemeMode, UserProfile } from '../types/health';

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
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="w-full max-w-xl rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
          <span className="text-sm font-semibold text-[var(--text-secondary)] tabular-nums">
            Шаг {step + 1} из {totalSteps}
          </span>
          <button
            type="button"
            onClick={onComplete}
            className="min-h-[44px] px-3 rounded-xl text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1"
          >
            <span>Пропустить</span>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          {step === 0 && (
            <div className="space-y-5">
              <div className="w-14 h-14 rounded-2xl bg-[var(--accent-sage-soft)] text-[var(--accent-sage)] flex items-center justify-center">
                <HeartPulse size={30} aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="onboarding-title"
                  className="font-display text-2xl font-semibold text-[var(--text-primary)]"
                >
                  Добро пожаловать в «Заботу о здоровье»
                </h2>
                <p className="mt-2 text-base text-[var(--text-secondary)]">
                  Настройте комфортный размер текста, тему оформления и обращение к вам прямо
                  сейчас. Все параметры можно изменить позже.
                </p>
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
                  placeholder="Валентина Ивановна"
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                />
              </div>

              <div className="space-y-2">
                <p className="text-sm font-semibold text-[var(--text-primary)]">Размер шрифта</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {fontOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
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

              <div className="space-y-2">
                <p className="text-sm font-semibold text-[var(--text-primary)]">Тема оформления</p>
                <div className="grid grid-cols-2 gap-2">
                  {themeOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateProfile({ theme: opt.id })}
                      className={`min-h-[48px] px-4 rounded-2xl border text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                        profile.theme === opt.id
                          ? 'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)]'
                          : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                      }`}
                    >
                      {opt.id === 'light' ? <Sun size={18} /> : <Moon size={18} />}
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[var(--accent-sage-soft)] text-[var(--accent-sage)] flex items-center justify-center">
                <CheckCircle2 size={30} aria-hidden="true" />
              </div>
              <h2
                id="onboarding-title"
                className="font-display text-2xl font-semibold text-[var(--text-primary)]"
              >
                Экран «Сегодня» — ваш спокойный план дня
              </h2>
              <p className="text-base text-[var(--text-secondary)] leading-relaxed">
                Все лекарства сгруппированы по времени суток: «Утро», «День», «Вечер» и «Перед
                сном». На карточке видны дозировка, привязка к еде и ваши примечания.
              </p>
              <ul className="space-y-2 text-base text-[var(--text-primary)] bg-[var(--bg-canvas)] rounded-2xl p-4 border border-[var(--border-hairline)]">
                <li>• Крупная кнопка «Выпить» фиксирует точное время приёма.</li>
                <li>• При повторном нажатии на «Выпито» программа переспросит перед отменой, чтобы не возникло путаницы.</li>
                <li>• Приём можно отложить на 15 минут или отметить пропуск с причиной.</li>
              </ul>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)] flex items-center justify-center">
                <Bell size={30} aria-hidden="true" />
              </div>
              <h2
                id="onboarding-title"
                className="font-display text-2xl font-semibold text-[var(--text-primary)]"
              >
                Напоминания и контроль запаса таблеток
              </h2>
              <p className="text-base text-[var(--text-secondary)] leading-relaxed">
                Приложение подаёт мягкий, но заметный звуковой сигнал, когда подходит время приёма.
                В настройках есть кнопка проверки звука через 5 секунд.
              </p>
              <ul className="space-y-2 text-base text-[var(--text-primary)] bg-[var(--bg-canvas)] rounded-2xl p-4 border border-[var(--border-hairline)]">
                <li>• Остаток в «Аптечке» уменьшается автоматически после каждой отметки «Выпить».</li>
                <li>• Если препарат подходит к концу, появится бережное предупреждение и кнопка «+ упаковка».</li>
              </ul>

              {permReport?.isNative && onRequestNotificationPermission && (
                <div className="rounded-2xl bg-[var(--accent-terracotta-soft)]/75 p-4 space-y-2.5">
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
              <div className="w-14 h-14 rounded-2xl bg-[var(--accent-sage-soft)] text-[var(--accent-sage)] flex items-center justify-center">
                <BookOpen size={30} aria-hidden="true" />
              </div>
              <h2
                id="onboarding-title"
                className="font-display text-2xl font-semibold text-[var(--text-primary)]"
              >
                Дневник, отчёт врачу и сохранность данных
              </h2>
              <p className="text-base text-[var(--text-secondary)] leading-relaxed">
                Записывайте давление, пульс и глюкозу крови в разделе «Дневник» — графики покажут
                динамику за 7 или 30 дней. В «Календаре» можно сформировать готовую текстовую
                сводку для врача.
              </p>
              <p className="text-sm text-[var(--text-secondary)] bg-[var(--bg-canvas)] rounded-2xl p-4 border border-[var(--border-hairline)]">
                Все данные хранятся только на вашем устройстве. Для переноса на телефон или
                сохранения архива в разделе «Настройки» доступна резервная копия (JSON).
              </p>

              {hasDemoItems && (
                <div className="rounded-2xl bg-[var(--accent-amber-soft)] p-4 space-y-2">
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
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Очистить примеры и начать с чистого листа
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Footer navigation */}
          <div className="flex items-center justify-between gap-3 pt-2">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep(step - 1)}
                className="min-h-[48px] px-5 py-3 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold text-base inline-flex items-center gap-1.5"
              >
                <ChevronLeft size={20} />
                <span>Назад</span>
              </button>
            ) : (
              <div />
            )}

            {step < totalSteps - 1 ? (
              <button
                type="button"
                onClick={() => setStep(step + 1)}
                className="min-h-[48px] px-6 py-3 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] font-semibold text-base inline-flex items-center gap-1.5"
              >
                <span>Далее</span>
                <ChevronRight size={20} />
              </button>
            ) : (
              <button
                type="button"
                onClick={onComplete}
                className="min-h-[48px] px-6 py-3 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] font-semibold text-base"
              >
                Начать работу
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
