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

export interface WebOtaAssetMatch {
  asset: GitHubReleaseAsset;
  nativeSchema: number;
}

export interface UpdateCheckResult {
  status: 'up_to_date' | 'update_available' | 'no_apk_asset';
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  apkUrl?: string;
  apkName?: string;
  apkSizeMb?: string;
  otaUrl?: string;
  otaName?: string;
  otaSizeMb?: string;
  otaNativeSchema?: number;
  requiresApkUpgrade?: boolean;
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

export function selectWebOtaAsset(assets: GitHubReleaseAsset[] = []): WebOtaAssetMatch | null {
  for (const asset of assets) {
    if (!asset.browser_download_url) continue;
    const match = asset.name.match(/^zabota-web-ns(\d+)\.zip$/i);
    if (match) {
      const nativeSchema = Number.parseInt(match[1], 10);
      if (Number.isFinite(nativeSchema) && nativeSchema > 0) {
        return { asset, nativeSchema };
      }
    }
  }
  return null;
}

export function evaluateUpdateRelease(
  currentVersion: string,
  release: GitHubReleaseResponse,
  currentNativeSchema: number = 1
): UpdateCheckResult {
  const normalizedCurrent = normalizeVersion(currentVersion);
  const normalizedLatest = normalizeVersion(release.tag_name || release.name || '0.0.0');
  const apkAsset = selectApkReleaseAsset(release.assets);
  const otaMatch = selectWebOtaAsset(release.assets);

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

  const otaCompatible = Boolean(otaMatch && otaMatch.nativeSchema <= currentNativeSchema);

  if (!apkAsset && !otaCompatible) {
    return {
      status: 'no_apk_asset',
      currentVersion: normalizedCurrent,
      latestVersion: normalizedLatest,
      releaseUrl: release.html_url,
      publishedAt: release.published_at,
      notes: release.body,
    };
  }

  const apkSizeMb = apkAsset ? (apkAsset.size / (1024 * 1024)).toFixed(1) : undefined;
  const otaSizeMb =
    otaCompatible && otaMatch
      ? Math.max(0.1, otaMatch.asset.size / (1024 * 1024)).toFixed(1)
      : undefined;

  return {
    status: 'update_available',
    currentVersion: normalizedCurrent,
    latestVersion: normalizedLatest,
    releaseUrl: release.html_url,
    apkUrl: apkAsset?.browser_download_url,
    apkName: apkAsset?.name,
    apkSizeMb,
    otaUrl: otaCompatible && otaMatch ? otaMatch.asset.browser_download_url : undefined,
    otaName: otaCompatible && otaMatch ? otaMatch.asset.name : undefined,
    otaSizeMb,
    otaNativeSchema: otaCompatible && otaMatch ? otaMatch.nativeSchema : undefined,
    requiresApkUpgrade: !otaCompatible,
    publishedAt: release.published_at,
    notes: release.body,
  };
}

export function isAndroidDevice(userAgent: string = '', isNativeAndroid: boolean = false): boolean {
  if (isNativeAndroid) return true;
  return /android/i.test(userAgent);
}

export function getLatestApkDownloadUrl(repo: string): string {
  const cleanRepo = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
  return `https://github.com/${cleanRepo}/releases/latest/download/zabota.apk`;
}
