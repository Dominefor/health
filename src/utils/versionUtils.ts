export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
  content_type?: string;
}

export interface GitHubReleaseResponse {
  tag_name: string;
  name?: string;
  body?: string;
  html_url: string;
  published_at?: string;
  prerelease?: boolean;
  draft?: boolean;
  assets?: GitHubReleaseAsset[];
}

export interface UpdateCheckResult {
  status: 'up_to_date' | 'update_available' | 'no_apk_asset';
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  apkUrl?: string;
  apkName?: string;
  apkSizeMb?: string;
  publishedAt?: string;
  notes?: string;
}

export function normalizeVersion(raw: string): string {
  const cleaned = raw.trim().replace(/^v/i, '');
  const mainPart = cleaned.split(/[-+]/)[0] || '0.0.0';
  return mainPart;
}

/**
 * Compares two version strings numerically (major.minor.patch).
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareVersions(a: string, b: string): number {
  const pa = normalizeVersion(a)
    .split('.')
    .map((part) => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) ? n : 0;
    });
  const pb = normalizeVersion(b)
    .split('.')
    .map((part) => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) ? n : 0;
    });

  const maxLen = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < maxLen; i++) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

export function selectApkReleaseAsset(assets: GitHubReleaseAsset[] = []): GitHubReleaseAsset | null {
  const apkAssets = assets.filter(
    (a) => a.name.toLowerCase().endsWith('.apk') && Boolean(a.browser_download_url)
  );
  if (apkAssets.length === 0) return null;

  const preferred = apkAssets.find((a) => a.name.toLowerCase().includes('zabota'));
  return preferred ?? apkAssets[0];
}

export function evaluateUpdateRelease(
  currentVersion: string,
  release: GitHubReleaseResponse
): UpdateCheckResult {
  const normalizedCurrent = normalizeVersion(currentVersion);
  const normalizedLatest = normalizeVersion(release.tag_name || release.name || '0.0.0');
  const apkAsset = selectApkReleaseAsset(release.assets);

  const cmp = compareVersions(normalizedLatest, normalizedCurrent);
  if (cmp <= 0) {
    return {
      status: 'up_to_date',
      currentVersion: normalizedCurrent,
      latestVersion: normalizedLatest,
      releaseUrl: release.html_url,
      publishedAt: release.published_at,
      notes: release.body,
    };
  }

  if (!apkAsset) {
    return {
      status: 'no_apk_asset',
      currentVersion: normalizedCurrent,
      latestVersion: normalizedLatest,
      releaseUrl: release.html_url,
      publishedAt: release.published_at,
      notes: release.body,
    };
  }

  const sizeMb = (apkAsset.size / (1024 * 1024)).toFixed(1);

  return {
    status: 'update_available',
    currentVersion: normalizedCurrent,
    latestVersion: normalizedLatest,
    releaseUrl: release.html_url,
    apkUrl: apkAsset.browser_download_url,
    apkName: apkAsset.name,
    apkSizeMb: sizeMb,
    publishedAt: release.published_at,
    notes: release.body,
  };
}
