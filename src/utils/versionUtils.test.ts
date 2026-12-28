import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareVersions,
  evaluateUpdateRelease,
  getLatestApkDownloadUrl,
  isAndroidDevice,
  normalizeVersion,
  selectApkReleaseAsset,
  selectWebOtaAsset,
} from './versionUtils';

test('normalizeVersion strips leading v and pre-release metadata', () => {
  assert.equal(normalizeVersion('v1.0.12'), '1.0.12');
  assert.equal(normalizeVersion('V2.3.4-beta.1'), '2.3.4');
  assert.equal(normalizeVersion(' 1.0.0 '), '1.0.0');
});

test('compareVersions handles multi-digit segments numerically', () => {
  assert.equal(compareVersions('1.0.10', '1.0.2'), 1);
  assert.equal(compareVersions('v1.0.2', '1.0.10'), -1);
  assert.equal(compareVersions('v1.2.0', '1.2'), 0);
  assert.equal(compareVersions('2.0.0', '1.99.99'), 1);
});

test('selectApkReleaseAsset picks preferred zabota APK asset', () => {
  const asset = selectApkReleaseAsset([
    { name: 'checksums.txt', browser_download_url: 'https://example.com/c.txt', size: 100 },
    { name: 'other.apk', browser_download_url: 'https://example.com/o.apk', size: 4000000 },
    {
      name: 'zabota.apk',
      browser_download_url: 'https://example.com/zabota.apk',
      size: 4800000,
    },
  ]);
  assert.equal(asset?.name, 'zabota.apk');
});

test('selectWebOtaAsset extracts nativeSchema from zabota-web-nsN.zip', () => {
  const match = selectWebOtaAsset([
    { name: 'zabota.apk', browser_download_url: 'https://example.com/zabota.apk', size: 4800000 },
    {
      name: 'zabota-web-ns2.zip',
      browser_download_url: 'https://example.com/zabota-web-ns2.zip',
      size: 512000,
    },
  ]);
  assert.equal(match?.asset.name, 'zabota-web-ns2.zip');
  assert.equal(match?.nativeSchema, 2);
});

test('evaluateUpdateRelease detects light OTA when nativeSchema matches, and requires APK when nativeSchema bumps', () => {
  const lightOta = evaluateUpdateRelease(
    '1.0.3',
    {
      tag_name: 'v1.0.5',
      html_url: 'https://github.com/Dominefor/health/releases/tag/v1.0.5',
      published_at: '2026-12-17T10:00:00Z',
      body: 'Исправлены отступы и уведомления',
      assets: [
        {
          name: 'zabota.apk',
          browser_download_url: 'https://github.com/Dominefor/health/releases/download/v1.0.5/zabota.apk',
          size: 5242880,
        },
        {
          name: 'zabota-web-ns1.zip',
          browser_download_url: 'https://github.com/Dominefor/health/releases/download/v1.0.5/zabota-web-ns1.zip',
          size: 420000,
        },
      ],
    },
    1
  );
  assert.equal(lightOta.status, 'update_available');
  assert.equal(lightOta.latestVersion, '1.0.5');
  assert.equal(lightOta.apkSizeMb, '5.0');
  assert.equal(lightOta.otaName, 'zabota-web-ns1.zip');
  assert.equal(lightOta.requiresApkUpgrade, false);

  const nativeBump = evaluateUpdateRelease(
    '1.0.3',
    {
      tag_name: 'v1.0.8',
      html_url: 'https://github.com/Dominefor/health/releases/tag/v1.0.8',
      assets: [
        {
          name: 'zabota.apk',
          browser_download_url: 'https://github.com/Dominefor/health/releases/download/v1.0.8/zabota.apk',
          size: 5242880,
        },
        {
          name: 'zabota-web-ns2.zip',
          browser_download_url: 'https://github.com/Dominefor/health/releases/download/v1.0.8/zabota-web-ns2.zip',
          size: 450000,
        },
      ],
    },
    1
  );
  assert.equal(nativeBump.status, 'update_available');
  assert.equal(nativeBump.requiresApkUpgrade, true);
  assert.equal(nativeBump.otaUrl, undefined);

  const upToDate = evaluateUpdateRelease('1.0.5', {
    tag_name: 'v1.0.5',
    html_url: 'https://github.com/Dominefor/health/releases/tag/v1.0.5',
    assets: [],
  });
  assert.equal(upToDate.status, 'up_to_date');

  const noApk = evaluateUpdateRelease('1.0.3', {
    tag_name: 'v1.0.6',
    html_url: 'https://github.com/Dominefor/health/releases/tag/v1.0.6',
    assets: [{ name: 'source.zip', browser_download_url: 'https://example.com/s.zip', size: 1000 }],
  });
  assert.equal(noApk.status, 'no_apk_asset');
});

test('isAndroidDevice and getLatestApkDownloadUrl handle platforms and repo URLs cleanly', () => {
  assert.equal(
    isAndroidDevice('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36', false),
    true
  );
  assert.equal(isAndroidDevice('SomeUnknownUA', true), true);
  assert.equal(
    isAndroidDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', false),
    false
  );
  assert.equal(
    isAndroidDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)', false),
    false
  );

  assert.equal(
    getLatestApkDownloadUrl('Dominefor/health'),
    'https://github.com/Dominefor/health/releases/latest/download/zabota.apk'
  );
  assert.equal(
    getLatestApkDownloadUrl('https://github.com/Dominefor/health///'),
    'https://github.com/Dominefor/health/releases/latest/download/zabota.apk'
  );
});
