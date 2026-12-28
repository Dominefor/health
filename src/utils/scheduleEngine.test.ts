import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRolling7DayNotificationPlan,
  estimateDaysRemaining,
  generateDeterministicNotificationId,
  generateDoctorReportText,
  getCourseProgress,
  getDayAdherenceSummary,
  getMonthAnalytics,
  getOverdueUnconfirmedDoses,
  getScheduledDosesForDate,
  isLowStock,
  isMedicationScheduledOnDate,
} from './scheduleEngine';
import {
  clearDemoItems,
  markDoseTaken,
  migrateAppData,
  refillMedicationStock,
  snoozeDose,
  undoDoseTaken,
  validateAndParseBackup,
} from '../services/storageService';
import { createInitialSeedData } from '../data/seedData';
import type { Medication } from '../types/health';

function makeMed(overrides: Partial<Medication>): Medication {
  return {
    id: 'med-test',
    name: 'Тестовый препарат',
    form: 'tablet',
    dosageAmount: '10',
    dosageUnit: 'мг',
    mealTiming: 'after_meal',
    notes: '',
    color: 'sage',
    icon: 'pill',
    schedule: { mode: 'daily', times: ['08:00'] },
    stockCount: 10,
    dosePerIntake: 1,
    packSize: 30,
    lowStockThresholdDays: 5,
    lowStockThresholdUnits: 3,
    createdAt: '2026-12-01T08:00:00.000Z',
    ...overrides,
  };
}

test('schedule modes evaluate dates accurately', () => {
  const weekdayMed = makeMed({
    id: 'm-wd',
    schedule: { mode: 'weekdays', times: ['09:00'], weekdays: [1, 3, 5] }, // Mon, Wed, Fri
  });
  // 2026-12-16 is Wednesday (3)
  assert.equal(isMedicationScheduledOnDate(weekdayMed, '2026-12-16'), true);
  // 2026-12-17 is Thursday (4)
  assert.equal(isMedicationScheduledOnDate(weekdayMed, '2026-12-17'), false);

  const intervalMed = makeMed({
    id: 'm-int',
    schedule: { mode: 'interval', times: ['10:00'], intervalDays: 3, startDate: '2026-12-10' },
  });
  assert.equal(isMedicationScheduledOnDate(intervalMed, '2026-12-10'), true);
  assert.equal(isMedicationScheduledOnDate(intervalMed, '2026-12-11'), false);
  assert.equal(isMedicationScheduledOnDate(intervalMed, '2026-12-13'), true);
  assert.equal(isMedicationScheduledOnDate(intervalMed, '2026-12-16'), true);

  const courseMed = makeMed({
    id: 'm-course',
    schedule: { mode: 'course', times: ['08:00', '20:00'], startDate: '2026-12-10', courseDays: 5 },
  });
  assert.equal(isMedicationScheduledOnDate(courseMed, '2026-12-10'), true);
  assert.equal(isMedicationScheduledOnDate(courseMed, '2026-12-14'), true);
  assert.equal(isMedicationScheduledOnDate(courseMed, '2026-12-15'), false);
  assert.deepEqual(getCourseProgress(courseMed, '2026-12-12'), {
    currentDay: 3,
    totalDays: 5,
    remainingDays: 3,
    finished: false,
  });

  const prnMed = makeMed({ id: 'm-prn', schedule: { mode: 'prn', times: [] } });
  assert.equal(isMedicationScheduledOnDate(prnMed, '2026-12-16'), false);
});

test('markDoseTaken decrements stock and undoDoseTaken restores stock accurately', () => {
  const seed = createInitialSeedData(new Date(2026, 11, 16, 9, 0, 0));
  const targetMed = seed.medications.find((m) => m.id === 'demo-med-bisoprolol')!;
  assert.equal(targetMed.stockCount, 4);

  const afterTake = markDoseTaken(seed, 'demo-med-bisoprolol', '2026-12-16', '09:00', new Date(2026, 11, 16, 9, 5));
  assert.equal(afterTake.medications.find((m) => m.id === 'demo-med-bisoprolol')!.stockCount, 3);

  // Double-calling markDoseTaken does not double-decrement
  const afterDoubleTake = markDoseTaken(afterTake, 'demo-med-bisoprolol', '2026-12-16', '09:00');
  assert.equal(afterDoubleTake.medications.find((m) => m.id === 'demo-med-bisoprolol')!.stockCount, 3);

  const afterUndo = undoDoseTaken(afterDoubleTake, 'demo-med-bisoprolol', '2026-12-16', '09:00');
  assert.equal(afterUndo.medications.find((m) => m.id === 'demo-med-bisoprolol')!.stockCount, 4);
  const scheduledToday = getScheduledDosesForDate(afterUndo.medications, afterUndo.doseLogs, '2026-12-16');
  assert.equal(scheduledToday.find((i) => i.medication.id === 'demo-med-bisoprolol')?.log, undefined);
});

test('snoozeDose updates status and refillMedicationStock increases stock', () => {
  const seed = createInitialSeedData(new Date(2026, 11, 16, 9, 0, 0));
  const snoozed = snoozeDose(seed, 'demo-med-euthyrox', '2026-12-16', '07:30', 15, new Date(2026, 11, 16, 7, 30));
  const log = snoozed.doseLogs.find(
    (l) => l.medicationId === 'demo-med-euthyrox' && l.date === '2026-12-16'
  );
  assert.equal(log?.status, 'snoozed');
  assert.equal(log?.snoozedUntil, '07:45');

  const refilled = refillMedicationStock(snoozed.medications, 'demo-med-bisoprolol', 30);
  assert.equal(refilled.find((m) => m.id === 'demo-med-bisoprolol')?.stockCount, 34);
});

test('low stock detection and days remaining estimation', () => {
  const lowMed = makeMed({ stockCount: 4, dosePerIntake: 1, lowStockThresholdDays: 5, lowStockThresholdUnits: 3 });
  assert.equal(estimateDaysRemaining(lowMed), 4);
  assert.equal(isLowStock(lowMed), true);

  const okMed = makeMed({ stockCount: 20, dosePerIntake: 1, lowStockThresholdDays: 5, lowStockThresholdUnits: 3 });
  assert.equal(estimateDaysRemaining(okMed), 20);
  assert.equal(isLowStock(okMed), false);
});

test('deterministic 32-bit notification IDs and 7-day rolling schedule', () => {
  const id1 = generateDeterministicNotificationId('demo-med-euthyrox_2026-12-16_07:30');
  const id2 = generateDeterministicNotificationId('demo-med-euthyrox_2026-12-16_07:30');
  const id3 = generateDeterministicNotificationId('demo-med-bisoprolol_2026-12-16_09:00');
  assert.equal(id1, id2);
  assert.notEqual(id1, id3);
  assert.ok(Number.isInteger(id1) && id1 >= 1 && id1 <= 2147483647);
  assert.ok(Number.isInteger(id3) && id3 >= 1 && id3 <= 2147483647);

  const seed = createInitialSeedData(new Date(2026, 11, 16, 8, 0, 0));
  const nowTs = new Date(2026, 11, 16, 8, 0, 0).getTime();

  const singlePlan = buildRolling7DayNotificationPlan(seed.medications, '2026-12-16', nowTs, {
    enabled: false,
    intervalMinutes: 10,
    maxRepeats: 3,
  });
  // 07:30 on 2026-12-16 is in the past relative to 08:00, so today has 09:00 and 21:00 (2), plus 6 days * 3 = 18 -> 20 total
  assert.equal(singlePlan.length, 20);
  assert.equal(singlePlan[0].time, '09:00');
  assert.equal(singlePlan[0].date, '2026-12-16');

  // With repeat reminders enabled (3 repeats every 10 min => 4 attempts per dose)
  const repeatPlan = buildRolling7DayNotificationPlan(seed.medications, '2026-12-16', nowTs, {
    enabled: true,
    intervalMinutes: 10,
    maxRepeats: 3,
  });
  // 20 doses * 4 attempts = 80 notifications, all with unique 32-bit positive IDs
  assert.equal(repeatPlan.length, 80);
  assert.equal(repeatPlan[0].fireTimeHHMM, '09:00');
  assert.equal(repeatPlan[0].repeatAttempt, 0);
  assert.equal(repeatPlan[1].fireTimeHHMM, '09:10');
  assert.equal(repeatPlan[1].repeatAttempt, 1);
  assert.equal(repeatPlan[2].fireTimeHHMM, '09:20');
  assert.equal(repeatPlan[3].fireTimeHHMM, '09:30');
  const uniqueIds = new Set(repeatPlan.map((p) => p.id));
  assert.equal(uniqueIds.size, 80);
});

test('current-minute grace window schedules newly saved dose within 55s while skipping older doses', () => {
  const med = makeMed({
    id: 'med-grace',
    name: 'Верошпирон',
    schedule: { mode: 'daily', times: ['07:30', '15:15'] },
  });
  // Suppose now is 15:15:15 on 2026-12-16
  const nowTs = new Date(2026, 11, 16, 15, 15, 15, 0).getTime();
  const plan = buildRolling7DayNotificationPlan([med], '2026-12-16', nowTs, {
    enabled: false,
    intervalMinutes: 10,
    maxRepeats: 3,
  });

  // 07:30 today should be skipped; 15:15 today should fire at nowTs + 2500ms; plus 6 future days * 2 = 12 => 13 total
  assert.equal(plan.length, 13);
  assert.equal(plan[0].date, '2026-12-16');
  assert.equal(plan[0].time, '15:15');
  assert.equal(plan[0].fireAtTimestamp, nowTs + 2500);
});

test('getOverdueUnconfirmedDoses identifies untaken and elapsed snoozed doses accurately', () => {
  const seed = createInitialSeedData(new Date(2026, 11, 16, 10, 0, 0));
  // Euthyrox 07:30 and Bisoprolol 09:00 are untaken; Atorvastatin 21:00 is future
  const itemsToday = getScheduledDosesForDate(seed.medications, seed.doseLogs, '2026-12-16');
  const overdueAt10 = getOverdueUnconfirmedDoses(itemsToday, '10:00');
  assert.equal(overdueAt10.length, 2);

  // Mark Euthyrox 07:30 taken -> only Bisoprolol 09:00 remains overdue
  const afterEuthyrox = markDoseTaken(
    seed,
    'demo-med-euthyrox',
    '2026-12-16',
    '07:30',
    new Date(2026, 11, 16, 10, 0, 0)
  );
  const itemsAfterEuthyrox = getScheduledDosesForDate(
    afterEuthyrox.medications,
    afterEuthyrox.doseLogs,
    '2026-12-16'
  );
  const overdueAfterEuthyrox = getOverdueUnconfirmedDoses(itemsAfterEuthyrox, '10:00');
  assert.equal(overdueAfterEuthyrox.length, 1);
  assert.equal(overdueAfterEuthyrox[0].medication.id, 'demo-med-bisoprolol');

  // Snooze Bisoprolol to 10:15 -> at 10:05 it should not be overdue, at 10:15 it becomes overdue again
  const snoozedState = snoozeDose(
    afterEuthyrox,
    'demo-med-bisoprolol',
    '2026-12-16',
    '09:00',
    15,
    new Date(2026, 11, 16, 10, 0, 0)
  );
  const itemsAfterSnooze = getScheduledDosesForDate(
    snoozedState.medications,
    snoozedState.doseLogs,
    '2026-12-16'
  );
  assert.equal(getOverdueUnconfirmedDoses(itemsAfterSnooze, '10:05').length, 0);
  assert.equal(getOverdueUnconfirmedDoses(itemsAfterSnooze, '10:15').length, 1);
});

test('calendar adherence summary, month analytics, doctor report, and backup validation', () => {
  const seed = createInitialSeedData(new Date(2026, 11, 16, 9, 0, 0));
  const summaryYesterday = getDayAdherenceSummary(seed.medications, seed.doseLogs, '2026-12-15', '2026-12-16');
  assert.equal(summaryYesterday.takenCount, 2);
  assert.equal(summaryYesterday.totalScheduled, 3);
  assert.equal(summaryYesterday.status, 'partial');

  const analytics = getMonthAnalytics(seed.medications, seed.doseLogs, 2026, 11, '2026-12-16');
  assert.ok(analytics.totalScheduled > 0);
  assert.ok(analytics.adherencePercent >= 0 && analytics.adherencePercent <= 100);

  const report = generateDoctorReportText(seed.profile, seed.medications, seed.doseLogs, seed.vitals, '2026-12-16');
  assert.ok(report.includes('Валентина Ивановна'));
  assert.ok(report.includes('Эутирокс'));
  assert.ok(report.includes('СВОДКА ДЛЯ ВРАЧА'));

  const validJson = JSON.stringify(seed);
  const parsed = validateAndParseBackup(validJson);
  assert.equal(parsed.ok, true);

  const badParsed = validateAndParseBackup('{"hello": "world"}');
  assert.equal(badParsed.ok, false);

  const cleared = clearDemoItems(seed);
  assert.equal(cleared.medications.length, 0);
  assert.equal(cleared.vitals.length, 0);
  assert.equal(cleared.personalNotes.length, 0);
});

test('migrateAppData disables stock tracking on v1 upgrades and preserves explicit v2 settings', () => {
  const freshSeed = createInitialSeedData(new Date(2026, 11, 16, 9, 0, 0));
  assert.equal(freshSeed.schemaVersion, 2);
  assert.equal(freshSeed.profile.stockTrackingEnabled, false);
  assert.equal(freshSeed.profile.gender, 'female');

  const upgradedFromV1 = migrateAppData({
    schemaVersion: 1,
    profile: {
      ...freshSeed.profile,
      stockTrackingEnabled: true,
      gender: undefined as unknown as 'female',
    },
    medications: [],
    doseLogs: [],
    vitals: [],
    personalNotes: [],
  });
  assert.equal(upgradedFromV1.schemaVersion, 2);
  assert.equal(upgradedFromV1.profile.stockTrackingEnabled, false);
  assert.equal(upgradedFromV1.profile.gender, 'female');

  const preservedV2 = migrateAppData({
    schemaVersion: 2,
    profile: {
      ...freshSeed.profile,
      stockTrackingEnabled: true,
      gender: 'male',
    },
    medications: [],
    doseLogs: [],
    vitals: [],
    personalNotes: [],
  });
  assert.equal(preservedV2.schemaVersion, 2);
  assert.equal(preservedV2.profile.stockTrackingEnabled, true);
  assert.equal(preservedV2.profile.gender, 'male');
});
