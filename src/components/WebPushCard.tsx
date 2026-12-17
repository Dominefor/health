import { useState } from 'react';
import { BellRing, CheckCircle2, Cloud, Send, Unlink } from 'lucide-react';
import {
  connectWebPush,
  disconnectWebPush,
  getWebPushEnvironment,
  loadWebPushConfig,
  sendWebPushTest,
  type WebPushConfig,
} from '../services/pushService';
import type { DoseLog, Medication } from '../types/health';
import type { WebPushScheduleOptions } from '../utils/pushUtils';
import { PWAInstallButton } from './PWAInstallPrompt';

interface WebPushCardProps {
  medications: Medication[];
  doseLogs: DoseLog[];
  scheduleOptions: WebPushScheduleOptions;
}

export function WebPushCard({
  medications,
  doseLogs,
  scheduleOptions,
}: WebPushCardProps) {
  const [config, setConfig] = useState<WebPushConfig>(() => loadWebPushConfig());
  const [workerUrlInput, setWorkerUrlInput] = useState(() => loadWebPushConfig().workerUrl);
  const [busy, setBusy] = useState<'connect' | 'test' | 'disconnect' | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const env = getWebPushEnvironment();
  if (env.isNative) {
    return null;
  }

  const handleConnect = async () => {
    setBusy('connect');
    setStatusMessage(null);
    const result = await connectWebPush(workerUrlInput, medications, doseLogs, scheduleOptions);
    if (result.ok) {
      setConfig(result.config);
      setWorkerUrlInput(result.config.workerUrl);
      setStatusMessage({
        kind: 'success',
        text: `Подключено! Запланировано ближайших напоминаний: ${result.config.scheduledCount ?? 0}.`,
      });
    } else {
      setStatusMessage({
        kind: 'error',
        text: (result as { ok: false; error: string }).error,
      });
    }
    setBusy(null);
  };

  const handleTestPush = async () => {
    setBusy('test');
    setStatusMessage(null);
    const res = await sendWebPushTest(workerUrlInput);
    setStatusMessage({
      kind: res.ok ? 'success' : 'error',
      text: res.message,
    });
    setBusy(null);
  };

  const handleDisconnect = async () => {
    setBusy('disconnect');
    const next = await disconnectWebPush();
    setConfig(next);
    setStatusMessage({
      kind: 'success',
      text: 'Фоновые Push-уведомления для этого устройства отключены.',
    });
    setBusy(null);
  };

  return (
    <div className="pt-4 border-t border-[var(--border-hairline)] space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-2">
          <Cloud
            size={19}
            className="text-[var(--accent-sage)] shrink-0 mt-1"
            aria-hidden="true"
          />
          <h3 className="text-base font-semibold text-[var(--text-primary)] leading-snug">
            Фоновые уведомления iPhone и браузера (Cloudflare Push)
          </h3>
        </div>
        {config.enabled && (
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent-sage)]">
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>Подключено ({config.scheduledCount ?? 0})</span>
          </span>
        )}
      </div>

      {env.requiresIosHomeScreen ? (
        <div className="rounded-2xl bg-[var(--accent-amber-soft)] border border-[var(--accent-terracotta)]/30 p-3.5 space-y-2.5">
          <p className="text-sm font-medium text-[var(--text-primary)] leading-relaxed">
            На iPhone Push-уведомления работают только после добавления на рабочий экран: нажмите в
            Safari <strong>«Поделиться» → «На экран Домой»</strong> и откройте иконку{' '}
            <strong>«Забота»</strong>.
          </p>
          <PWAInstallButton fullWidth />
        </div>
      ) : (
        <PWAInstallButton fullWidth />
      )}

      <div className="space-y-1.5">
        <label
          htmlFor="cf-worker-url"
          className="block text-sm font-semibold text-[var(--text-primary)]"
        >
          Адрес вашего Cloudflare Worker
        </label>
        <input
          id="cf-worker-url"
          type="url"
          value={workerUrlInput}
          onChange={(e) => setWorkerUrlInput(e.target.value)}
          placeholder="https://zabota.name.workers.dev"
          className="w-full min-h-[48px] px-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-sm font-mono"
        />
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Укажите ссылку на свой бесплатный Cloudflare Worker — расписание приёмов будет
          автоматически синхронизироваться, чтобы уведомления приходили на закрытый экран iPhone.
        </p>
      </div>

      {statusMessage && (
        <div
          role={statusMessage.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl p-3.5 text-sm font-semibold ${
            statusMessage.kind === 'error'
              ? 'bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)]'
              : 'bg-[var(--accent-sage-soft)] text-[var(--accent-sage)]'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2.5">
        <button
          type="button"
          onClick={handleConnect}
          disabled={busy !== null}
          className="min-h-[48px] flex-1 px-4 py-2.5 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] disabled:opacity-65 text-[#FAF7F2] font-semibold text-sm inline-flex items-center justify-center gap-2 text-center transition-colors"
        >
          <BellRing size={17} className="shrink-0" aria-hidden="true" />
          <span>
            {busy === 'connect'
              ? 'Подключаем...'
              : config.enabled
              ? 'Обновить Push-подписку'
              : 'Подключить Push-уведомления'}
          </span>
        </button>

        {config.enabled && (
          <button
            type="button"
            onClick={handleTestPush}
            disabled={busy !== null}
            className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-[var(--accent-terracotta)] hover:opacity-95 disabled:opacity-65 text-[#FAF7F2] font-semibold text-sm inline-flex items-center justify-center gap-2"
          >
            <Send size={16} aria-hidden="true" />
            <span>{busy === 'test' ? 'Отправляем...' : 'Тестовый Push'}</span>
          </button>
        )}
      </div>

      {config.enabled && (
        <button
          type="button"
          onClick={handleDisconnect}
          disabled={busy !== null}
          className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-terracotta)] inline-flex items-center gap-1.5"
        >
          <Unlink size={14} aria-hidden="true" />
          <span>Отключить Push на этом устройстве</span>
        </button>
      )}
    </div>
  );
}
