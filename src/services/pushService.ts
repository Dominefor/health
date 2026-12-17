import type { DoseLog, Medication } from '../types/health';
import {
  buildWebPushAlarmItems,
  formatWorkerConnectionError,
  normalizeWorkerUrl,
  urlBase64ToUint8Array,
  type WebPushScheduleOptions,
} from '../utils/pushUtils';
import { isNativePlatform } from './notificationService';

const WEB_PUSH_STORAGE_KEY = 'zabota_web_push_config_v1';

export interface WebPushConfig {
  enabled: boolean;
  workerUrl: string;
  deviceId: string;
  lastSyncAt?: string;
  scheduledCount?: number;
}

export interface WebPushEnvironment {
  isNative: boolean;
  isIOS: boolean;
  isStandalone: boolean;
  requiresIosHomeScreen: boolean;
  hasNotificationApi: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  permission: 'granted' | 'denied' | 'default' | 'unsupported';
}

function createDeviceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `web_${crypto.randomUUID()}`;
  }
  return `web_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function loadWebPushConfig(): WebPushConfig {
  if (typeof localStorage === 'undefined') {
    return { enabled: false, workerUrl: '', deviceId: createDeviceId() };
  }
  try {
    const raw = localStorage.getItem(WEB_PUSH_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WebPushConfig>;
      if (parsed && typeof parsed === 'object') {
        const cfg: WebPushConfig = {
          enabled: Boolean(parsed.enabled),
          workerUrl: typeof parsed.workerUrl === 'string' ? parsed.workerUrl : '',
          deviceId:
            typeof parsed.deviceId === 'string' && parsed.deviceId
              ? parsed.deviceId
              : createDeviceId(),
          lastSyncAt: typeof parsed.lastSyncAt === 'string' ? parsed.lastSyncAt : undefined,
          scheduledCount:
            typeof parsed.scheduledCount === 'number' ? parsed.scheduledCount : undefined,
        };
        if (!parsed.deviceId) {
          saveWebPushConfig(cfg);
        }
        return cfg;
      }
    }
  } catch {
    // ignore corrupted storage
  }
  const initial: WebPushConfig = {
    enabled: false,
    workerUrl: '',
    deviceId: createDeviceId(),
  };
  saveWebPushConfig(initial);
  return initial;
}

export function saveWebPushConfig(config: WebPushConfig): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(WEB_PUSH_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore quota errors
  }
}

export function getWebPushEnvironment(): WebPushEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isNative: false,
      isIOS: false,
      isStandalone: false,
      requiresIosHomeScreen: false,
      hasNotificationApi: false,
      hasServiceWorker: false,
      hasPushManager: false,
      permission: 'unsupported',
    };
  }

  const isNative = isNativePlatform();
  const ua = navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;

  const hasNotificationApi = 'Notification' in window;
  const hasServiceWorker = 'serviceWorker' in navigator;
  const hasPushManager = 'PushManager' in window;
  const permission = hasNotificationApi ? Notification.permission : 'unsupported';

  return {
    isNative,
    isIOS,
    isStandalone,
    requiresIosHomeScreen: !isNative && isIOS && !isStandalone,
    hasNotificationApi,
    hasServiceWorker,
    hasPushManager,
    permission,
  };
}

async function waitForServiceWorkerReady(timeoutMs: number = 8000): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Браузер не поддерживает Service Worker.');
  }

  // Ensure registration is triggered if main.tsx hasn't finished yet
  const existing = await navigator.serviceWorker.getRegistration('./');
  if (!existing) {
    await navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  }

  const timeoutPromise = new Promise<never>((_, reject) => {
    window.setTimeout(
      () =>
        reject(
          new Error(
            'Сервис-воркер не успел запуститься. Обновите страницу и повторите попытку.'
          )
        ),
      timeoutMs
    );
  });

  return Promise.race([navigator.serviceWorker.ready, timeoutPromise]);
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = 9000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function connectWebPush(
  workerUrlRaw: string,
  medications: Medication[],
  doseLogs: DoseLog[],
  options: WebPushScheduleOptions
): Promise<{ ok: true; config: WebPushConfig } | { ok: false; error: string }> {
  if (isNativePlatform()) {
    return { ok: false, error: 'На Android APK используются встроенные системные будильники.' };
  }

  const env = getWebPushEnvironment();
  if (env.requiresIosHomeScreen) {
    return {
      ok: false,
      error:
        'На iPhone сначала добавьте сайт на рабочий стол: нажмите «Поделиться» внизу Safari → «На экран Домой», затем откройте иконку с рабочего стола.',
    };
  }
  if (!env.hasNotificationApi || !env.hasServiceWorker || !env.hasPushManager) {
    return {
      ok: false,
      error:
        'Этот браузер не поддерживает фоновые Web Push уведомления. На iPhone используйте Safari с иконки на экране «Домой».',
    };
  }

  const normalized = normalizeWorkerUrl(workerUrlRaw);
  if (!normalized.ok) {
    return { ok: false, error: normalized.error };
  }
  const workerUrl = normalized.url;

  try {
    // 1. Request notification permission immediately inside click gesture (iOS Safari requires zero async gap before prompt)
    const permission =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    if (permission !== 'granted') {
      return {
        ok: false,
        error:
          'Разрешение на уведомления не выдано. Включите уведомления для «Забота» в настройках iPhone или браузера.',
      };
    }

    // 2. Fetch VAPID public key from Worker (with 9s timeout)
    let keyRes: Response;
    try {
      keyRes = await fetchWithTimeout(`${workerUrl}/vapid-public-key`, { method: 'GET' }, 9000);
    } catch (netErr) {
      return { ok: false, error: formatWorkerConnectionError(netErr, workerUrl) };
    }

    const keyJson = (await keyRes.json().catch(() => ({}))) as {
      ok?: boolean;
      publicKey?: string;
      error?: string;
    };
    if (!keyRes.ok || !keyJson.publicKey) {
      return {
        ok: false,
        error:
          keyJson.error ||
          `Worker вернул ошибку (${keyRes.status}). Проверьте, привязано ли хранилище ZABOTA_KV.`,
      };
    }

    // 3. Get or create PushSubscription bound to this Worker's VAPID key
    const reg = await waitForServiceWorkerReady();
    const appServerKey = urlBase64ToUint8Array(keyJson.publicKey) as unknown as BufferSource;
    let subscription = await reg.pushManager.getSubscription();

    if (subscription) {
      const currentKey = subscription.options?.applicationServerKey;
      if (currentKey) {
        const curBytes = new Uint8Array(currentKey);
        const nextBytes = new Uint8Array(appServerKey as ArrayBuffer);
        const sameKey =
          curBytes.length === nextBytes.length &&
          curBytes.every((b, idx) => b === nextBytes[idx]);
        if (!sameKey) {
          await subscription.unsubscribe().catch(() => {});
          subscription = null;
        }
      }
    }

    if (!subscription) {
      try {
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey,
        });
      } catch (subErr) {
        const detail = subErr instanceof Error ? subErr.message : '';
        return {
          ok: false,
          error: detail
            ? `Не удалось создать Push-подписку в браузере (${detail}). Попробуйте закрыть приложение из памяти и открыть заново.`
            : 'Не удалось создать Push-подписку в браузере.',
        };
      }
    }

    // 4. Sync upcoming schedule to Worker KV
    const prevConfig = loadWebPushConfig();
    const alarms = buildWebPushAlarmItems(medications, doseLogs, options);

    let subRes: Response;
    try {
      subRes = await fetchWithTimeout(
        `${workerUrl}/subscribe`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: prevConfig.deviceId,
            subscription: subscription.toJSON(),
            alarms,
          }),
        },
        9000
      );
    } catch (netErr) {
      return { ok: false, error: formatWorkerConnectionError(netErr, workerUrl) };
    }

    const subJson = (await subRes.json().catch(() => ({}))) as {
      ok?: boolean;
      scheduledCount?: number;
      error?: string;
    };
    if (!subRes.ok || !subJson.ok) {
      return {
        ok: false,
        error: subJson.error || `Не удалось сохранить расписание в Worker (${subRes.status}).`,
      };
    }

    const nextConfig: WebPushConfig = {
      enabled: true,
      workerUrl,
      deviceId: prevConfig.deviceId,
      lastSyncAt: new Date().toISOString(),
      scheduledCount: subJson.scheduledCount ?? alarms.length,
    };
    saveWebPushConfig(nextConfig);
    return { ok: true, config: nextConfig };
  } catch (err) {
    return {
      ok: false,
      error: formatWorkerConnectionError(err, workerUrl),
    };
  }
}

export async function syncWebPushSchedule(
  medications: Medication[],
  doseLogs: DoseLog[],
  options: WebPushScheduleOptions
): Promise<WebPushConfig | null> {
  if (isNativePlatform()) return null;
  const config = loadWebPushConfig();
  if (!config.enabled || !config.workerUrl) return null;

  const env = getWebPushEnvironment();
  if (!env.hasServiceWorker || !env.hasPushManager || env.permission !== 'granted') {
    return null;
  }

  try {
    const reg = await navigator.serviceWorker.getRegistration('./');
    if (!reg) return null;
    const subscription = await reg.pushManager.getSubscription();
    if (!subscription) return null;

    const alarms = buildWebPushAlarmItems(medications, doseLogs, options);
    const res = await fetch(`${config.workerUrl}/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: config.deviceId,
        subscription: subscription.toJSON(),
        alarms,
      }),
    });
    if (!res.ok) return null;

    const updated: WebPushConfig = {
      ...config,
      lastSyncAt: new Date().toISOString(),
      scheduledCount: alarms.length,
    };
    saveWebPushConfig(updated);
    return updated;
  } catch {
    return null;
  }
}

export async function sendWebPushTest(
  workerUrlRaw?: string
): Promise<{ ok: boolean; message: string }> {
  if (isNativePlatform()) {
    return { ok: false, message: 'В Android APK используется локальный тест уведомлений.' };
  }
  const config = loadWebPushConfig();
  const targetUrlRaw = workerUrlRaw?.trim() || config.workerUrl;
  const normalized = normalizeWorkerUrl(targetUrlRaw);
  if (!normalized.ok) {
    return { ok: false, message: normalized.error };
  }

  try {
    const reg = await waitForServiceWorkerReady();
    const subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
      return {
        ok: false,
        message: 'Подписка ещё не создана. Нажмите «Подключить Push-уведомления».',
      };
    }

    const res = await fetchWithTimeout(
      `${normalized.url}/test`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: config.deviceId,
          subscription: subscription.toJSON(),
        }),
      },
      9000
    );
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        message: data.error || `Ошибка отправки тестового Push (${res.status}).`,
      };
    }

    return {
      ok: true,
      message: 'Тестовый Push отправлен! Если приложение свёрнуто, уведомление придёт через 1–3 секунды.',
    };
  } catch (err) {
    return {
      ok: false,
      message: formatWorkerConnectionError(err, normalized.url),
    };
  }
}

export async function disconnectWebPush(): Promise<WebPushConfig> {
  const prev = loadWebPushConfig();
  if (!isNativePlatform()) {
    try {
      if (prev.workerUrl) {
        await fetch(`${prev.workerUrl}/unsubscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId: prev.deviceId }),
        }).catch(() => {});
      }
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('./');
        const sub = await reg?.pushManager.getSubscription();
        await sub?.unsubscribe().catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  const next: WebPushConfig = {
    ...prev,
    enabled: false,
    scheduledCount: 0,
  };
  saveWebPushConfig(next);
  return next;
}
