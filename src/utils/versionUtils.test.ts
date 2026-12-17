import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareVersions,
  evaluateUpdateRelease,
  normalizeVersion,
  selectApkReleaseAsset,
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
      name: 'zabota-o-zdorovie-v1.0.5.apk',
      browser_download_url: 'https://example.com/z.apk',
      size: 4800000,
    },
  ]);
  assert.equal(asset?.name, 'zabota-o-zdorovie-v1.0.5.apk');
});

test('evaluateUpdateRelease detects update_available, up_to_date, and no_apk_asset', () => {
  const available = evaluateUpdateRelease('1.0.3', {
    tag_name: 'v1.0.5',
    html_url: 'https://github.com/Dominefor/health/releases/tag/v1.0.5',
    published_at: '2026-12-17T10:00:00Z',
    body: 'Исправлены отступы и уведомления',
    assets: [
      {
        name: 'zabota-o-zdorovie-v1.0.5.apk',
        browser_download_url: 'https://github.com/Dominefor/health/releases/download/v1.0.5/zabota.apk',
        size: 5242880,
      },
    ],
  });
  assert.equal(available.status, 'update_available');
  assert.equal(available.latestVersion, '1.0.5');
  assert.equal(available.apkSizeMb, '5.0');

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
