import type { DoseLog, Medication } from '../types/health';
import { toISODate, toTimeHHMM } from './dateUtils';
import {
  buildRolling7DayNotificationPlan,
  generateDeterministicNotificationId,
  makeDoseKey,
} from './scheduleEngine';

export interface WebPushAlarmPayload {
  key: string;
  doseKey: string;
  fireAtTimestamp: number;
  title: string;
  body: string;
}

export interface WebPushScheduleOptions {
  repeatRemindersEnabled: boolean;
  repeatIntervalMinutes: number;
  repeatMaxCount: number;
}

export type WorkerUrlValidation =
  | { ok: true; url: string }
  | { ok: false; error: string };

export function normalizeWorkerUrl(raw: string): WorkerUrlValidation {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Укажите адрес вашего Cloudflare Worker (например: https://zabota-push.name.workers.dev).',
    };
  }

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return {
      ok: false,
      error: 'Некорректный формат ссылки. Проверьте адрес Worker.',
    };
  }

  const isLocalhost =
    parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !isLocalhost) {
    return {
      ok: false,
      error: 'Адрес Worker должен начинаться с https://',
    };
  }

  return {
    ok: true,
    url: `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`,
  };
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function formatWorkerConnectionError(err: unknown, workerUrl?: string): string {
  const isTimeout = err instanceof DOMException && err.name === 'AbortError';
  const msg = err instanceof Error ? err.message : String(err || '');
  const isNetworkBlock = /load failed|failed to fetch|networkerror|network request failed|timed out/i.test(
    msg
  );

  if (isTimeout || isNetworkBlock) {
    const host = workerUrl ? ` (${workerUrl.replace(/^https?:\/\//, '')})` : '';
    return `Не удалось связаться с Worker${host}. В России мобильные операторы часто блокируют домены *.workers.dev без VPN — попробуйте включить VPN для проверки или привязать свой домен в Cloudflare.`;
  }

  return msg || 'Не удалось подключиться к Cloudflare Worker. Проверьте ссылку и интернет.';
}

export function buildWebPushAlarmItems(
  medications: Medication[],
  doseLogs: DoseLog[],
  options: WebPushScheduleOptions,
  nowTimestamp: number = Date.now(),
  maxItems: number = 80
): WebPushAlarmPayload[] {
  const now = new Date(nowTimestamp);
  const todayStr = toISODate(now);
  const repeats = options.repeatRemindersEnabled ? Math.max(0, options.repeatMaxCount) : 0;
  const intervalMs = Math.max(1, options.repeatIntervalMinutes) * 60 * 1000;

  const plan = buildRolling7DayNotificationPlan(medications, todayStr, nowTimestamp, {
    enabled: options.repeatRemindersEnabled,
    intervalMinutes: options.repeatIntervalMinutes,
    maxRepeats: options.repeatMaxCount,
  });

  const resolvedDoseKeys = new Set(
    doseLogs
      .filter((l) => l.status === 'taken' || l.status === 'skipped')
      .map((l) => makeDoseKey(l.medicationId, l.date, l.scheduledTime))
  );

  const snoozedDoseKeys = new Set(
    doseLogs
      .filter((l) => l.status === 'snoozed' && l.snoozedUntil)
      .map((l) => makeDoseKey(l.medicationId, l.date, l.scheduledTime))
  );

  const activePlan = plan.filter(
    (item) => !resolvedDoseKeys.has(item.doseKey) && !snoozedDoseKeys.has(item.doseKey)
  );

  const snoozePlan: typeof activePlan = [];
  for (const log of doseLogs) {
    if (log.status !== 'snoozed' || !log.snoozedUntil || log.date < todayStr) continue;
    const med = medications.find((m) => m.id === log.medicationId);
    if (!med || med.archived) continue;

    const [y, m, d] = log.date.split('-').map(Number);
    const [hh, mm] = log.snoozedUntil.split(':').map(Number);
    const baseFireAt = new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
    const doseKey = makeDoseKey(med.id, log.date, log.scheduledTime);

    for (let attempt = 0; attempt <= repeats; attempt++) {
      const rawFireAt = baseFireAt + attempt * intervalMs;
      let fireAt = rawFireAt;
      if (rawFireAt <= nowTimestamp) {
        if (attempt === 0 && nowTimestamp - rawFireAt < 55_000) {
          fireAt = nowTimestamp + 2500;
        } else {
          continue;
        }
      }
      const fireDt = new Date(fireAt);
      const attemptKey = `snooze_${log.id}_${log.snoozedUntil}_r${attempt}`;
      snoozePlan.push({
        id: generateDeterministicNotificationId(attemptKey),
        key: attemptKey,
        doseKey,
        medicationId: med.id,
        medicationName: med.name,
        dosageLabel: `${med.dosageAmount} ${med.dosageUnit} (${med.dosePerIntake} шт.)`,
        mealLabel: 'Напоминание после отсрочки',
        date: toISODate(fireDt),
        time: log.scheduledTime,
        fireTimeHHMM: toTimeHHMM(fireDt),
        fireAtTimestamp: fireAt,
        repeatAttempt: attempt,
        totalRepeats: repeats,
      });
    }
  }

  return [...activePlan, ...snoozePlan]
    .sort((a, b) => a.fireAtTimestamp - b.fireAtTimestamp)
    .slice(0, maxItems)
    .map((item) => ({
      key: item.key,
      doseKey: item.doseKey,
      fireAtTimestamp: item.fireAtTimestamp,
      title:
        item.repeatAttempt > 0
          ? `Повтор (${item.repeatAttempt} из ${item.totalRepeats}): ${item.medicationName}`
          : `Время приёма: ${item.medicationName}`,
      body: `${item.dosageLabel} · ${item.mealLabel} (в ${item.time})`,
    }));
}
