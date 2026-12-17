import test from 'node:test';
import assert from 'node:assert/strict';
import type { DoseLog, Medication } from '../types/health';
import {
  buildWebPushAlarmItems,
  formatWorkerConnectionError,
  normalizeWorkerUrl,
  urlBase64ToUint8Array,
} from './pushUtils';

test('normalizeWorkerUrl validates and cleans workers.dev URLs', () => {
  assert.deepEqual(normalizeWorkerUrl('zabota.user.workers.dev/'), {
    ok: true,
    url: 'https://zabota.user.workers.dev',
  });
  assert.deepEqual(normalizeWorkerUrl('https://zabota.user.workers.dev///'), {
    ok: true,
    url: 'https://zabota.user.workers.dev',
  });
  assert.equal(normalizeWorkerUrl('http://insecure.example.com').ok, false);
  assert.equal(normalizeWorkerUrl('').ok, false);
});

test('formatWorkerConnectionError translates Safari Load failed and timeouts into clear Russian guidance', () => {
  const msg1 = formatWorkerConnectionError(new TypeError('Load failed'), 'https://zabota.user.workers.dev');
  assert.match(msg1, /workers\.dev/);
  assert.match(msg1, /VPN/);

  const abortErr = new DOMException('Aborted', 'AbortError');
  const msg2 = formatWorkerConnectionError(abortErr, 'https://zabota.user.workers.dev');
  assert.match(msg2, /zabota\.user\.workers\.dev/);
});

test('urlBase64ToUint8Array decodes Base64URL VAPID public key', () => {
  const bytes = urlBase64ToUint8Array('SGVsbG8td29ybGRfIQ');
  assert.equal(new TextDecoder().decode(bytes), 'Hello-world_!');
});

test('buildWebPushAlarmItems excludes taken doses and keeps future/snoozed alarms', () => {
  const med: Medication = {
    id: 'med-1',
    name: 'Бисопролол',
    form: 'tablet',
    dosageAmount: '5',
    dosageUnit: 'мг',
    dosePerIntake: 1,
    packSize: 30,
    color: 'sage',
    icon: 'tablet',
    mealTiming: 'before_meal',
    schedule: {
      mode: 'daily',
      times: ['08:00', '20:00'],
      startDate: '2026-05-01',
    },
    stockCount: 20,
    lowStockThresholdUnits: 5,
    lowStockThresholdDays: 5,
    notes: '',
    archived: false,
    createdAt: '2026-05-01T00:00:00.000Z',
  };

  const nowTs = new Date(2026, 4, 10, 7, 30, 0, 0).getTime();
  const logs: DoseLog[] = [
    {
      id: 'log-1',
      medicationId: 'med-1',
      date: '2026-05-10',
      scheduledTime: '08:00',
      status: 'taken',
      createdAt: '2026-05-10T07:55:00.000Z',
    },
  ];

  const items = buildWebPushAlarmItems(
    [med],
    logs,
    {
      repeatRemindersEnabled: false,
      repeatIntervalMinutes: 10,
      repeatMaxCount: 3,
    },
    nowTs,
    5
  );

  assert.equal(items.length, 5);
  assert.equal(items[0].doseKey, 'med-1_2026-05-10_20:00');
  assert.equal(items[0].title, 'Время приёма: Бисопролол');
});
