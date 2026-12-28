import { Capacitor, WebView } from '@capacitor/core';
import { MedAlarm } from '../plugins/medAlarm';
import {
  evaluateUpdateRelease,
  getLatestApkDownloadUrl,
  isAndroidDevice,
  type GitHubReleaseResponse,
  type UpdateCheckResult,
} from '../utils/versionUtils';

export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION || '1.0.0';
export const GITHUB_REPO: string = import.meta.env.VITE_GITHUB_REPO || 'Dominefor/health';
export const NATIVE_SCHEMA_VERSION: number =
  Number.parseInt(import.meta.env.VITE_NATIVE_SCHEMA || '1', 10) || 1;
export const LATEST_APK_URL: string = getLatestApkDownloadUrl(GITHUB_REPO);

export function isAndroidClient(): boolean {
  const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return isAndroidDevice(ua, isNativeAndroid);
}

export type UpdateCheckOutcome =
  | { ok: true; result: UpdateCheckResult }
  | { ok: false; errorMessage: string; releasesPageUrl: string };

export async function checkLatestGitHubUpdate(
  repo: string = GITHUB_REPO,
  currentVersion: string = APP_VERSION,
  currentNativeSchema: number = NATIVE_SCHEMA_VERSION
): Promise<UpdateCheckOutcome> {
  const cleanRepo = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
  const releasesPageUrl = `https://github.com/${cleanRepo}/releases`;
  const apiUrl = `https://api.github.com/repos/${cleanRepo}/releases/latest`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(apiUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
      },
      cache: 'no-store',
      signal: controller.signal,
    });

    if (response.status === 404) {
      return {
        ok: false,
        errorMessage:
          'Опубликованных релизов с APK на GitHub пока нет. Они появятся после следующей сборки в Actions.',
        releasesPageUrl,
      };
    }

    if (response.status === 403 || response.status === 429) {
      return {
        ok: false,
        errorMessage:
          'GitHub временно ограничил число проверок. Попробуйте через несколько минут или откройте страницу релизов.',
        releasesPageUrl,
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        errorMessage: `Не удалось проверить обновления (код ответа ${response.status}).`,
        releasesPageUrl,
      };
    }

    const release = (await response.json()) as GitHubReleaseResponse;
    const result = evaluateUpdateRelease(currentVersion, release, currentNativeSchema);
    return { ok: true, result };
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      errorMessage: isTimeout
        ? 'Сервер GitHub не ответил вовремя. Проверьте подключение к интернету и попробуйте снова.'
        : 'Нет подключения к интернету или сервер GitHub недоступен.',
      releasesPageUrl,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function applyWebOtaUpdate(
  zipUrl: string,
  version: string
): Promise<{ ok: true } | { ok: false; errorMessage: string }> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return {
      ok: false,
      errorMessage: 'Быстрое обновление экрана доступно только в приложении Android.',
    };
  }

  try {
    const staged = await MedAlarm.downloadWebBundle({ zipUrl, version });
    await WebView.setServerBasePath({ path: staged.path });
    await WebView.persistServerBasePath();
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return {
      ok: false,
      errorMessage: msg
        ? `Не удалось применить лёгкое обновление: ${msg}. Можно скачать файл zabota.apk вручную ниже.`
        : 'Не удалось применить лёгкое обновление. Попробуйте скачать zabota.apk вручную ниже.',
    };
  }
}

export type WebPwaUpdateStatus =
  | { status: 'reloading'; message: string }
  | { status: 'up_to_date'; message: string }
  | { status: 'error'; message: string };

export async function checkWebPwaUpdate(): Promise<WebPwaUpdateStatus> {
  if (typeof navigator === 'undefined') {
    return { status: 'up_to_date', message: 'Используется актуальная веб-версия.' };
  }

  try {
    // Verify live reachability first with cache-busting ping to manifest
    const pingRes = await fetch(`./manifest.webmanifest?t=${Date.now()}`, {
      cache: 'no-store',
    }).catch(() => null);

    if (!pingRes || !pingRes.ok) {
      return {
        status: 'error',
        message: 'Не удалось связаться с сервером. Проверьте подключение к интернету.',
      };
    }

    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('./');
      if (reg) {
        await reg.update().catch(() => {});

        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          window.setTimeout(() => window.location.reload(), 300);
          return {
            status: 'reloading',
            message: 'Найдена новая версия веб-приложения — обновляем экран...',
          };
        }

        if (reg.installing) {
          const worker = reg.installing;
          const updated = await new Promise<boolean>((resolve) => {
            const timeout = window.setTimeout(() => resolve(false), 5000);
            worker.addEventListener('statechange', () => {
              if (worker.state === 'installed') {
                window.clearTimeout(timeout);
                resolve(true);
              }
            });
          });
          if (updated) {
            const waitingWorker = reg.waiting ?? worker;
            waitingWorker.postMessage({ type: 'SKIP_WAITING' });
            window.setTimeout(() => window.location.reload(), 300);
            return {
              status: 'reloading',
              message: 'Загружена новая версия — перезагружаем приложение...',
            };
          }
        }
      }
    }

    return {
      status: 'up_to_date',
      message: 'У вас уже открыта самая свежая веб-версия приложения.',
    };
  } catch {
    return {
      status: 'error',
      message: 'Не удалось проверить обновление веб-версии. Попробуйте чуть позже.',
    };
  }
}
