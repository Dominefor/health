import {
  evaluateUpdateRelease,
  type GitHubReleaseResponse,
  type UpdateCheckResult,
} from '../utils/versionUtils';

export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION || '1.0.0';
export const GITHUB_REPO: string = import.meta.env.VITE_GITHUB_REPO || 'Dominefor/health';

export type UpdateCheckOutcome =
  | { ok: true; result: UpdateCheckResult }
  | { ok: false; errorMessage: string; releasesPageUrl: string };

export async function checkLatestGitHubUpdate(
  repo: string = GITHUB_REPO,
  currentVersion: string = APP_VERSION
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
    const result = evaluateUpdateRelease(currentVersion, release);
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
