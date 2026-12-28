import type { AppData, DoseLog, Medication, UserProfile } from '../types/health';
import { createInitialSeedData } from '../data/seedData';
import { addMinutesToTime, toTimeHHMM } from '../utils/dateUtils';
import { makeDoseKey } from '../utils/scheduleEngine';

export const STORAGE_KEY = 'zabota_med_assistant_v1';
export const CURRENT_SCHEMA_VERSION = 2;

export function loadAppData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createInitialSeedData();
    }
    const parsed = JSON.parse(raw) as Partial<AppData>;
    if (!parsed || typeof parsed !== 'object' || !parsed.profile) {
      return createInitialSeedData();
    }
    return migrateAppData(parsed);
  } catch {
    return createInitialSeedData();
  }
}

export function saveAppData(data: AppData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function migrateAppData(raw: Partial<AppData>): AppData {
  const fallback = createInitialSeedData();
  const rawSchemaVersion = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1;
  const stockTrackingEnabled =
    rawSchemaVersion >= 2 ? raw.profile?.stockTrackingEnabled === true : false;
  const gender = raw.profile?.gender === 'male' ? 'male' : 'female';

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    profile: {
      addressName: raw.profile?.addressName || fallback.profile.addressName,
      gender,
      stockTrackingEnabled,
      theme: raw.profile?.theme === 'dark' ? 'dark' : 'light',
      fontSize:
        raw.profile?.fontSize === 'normal' ||
        raw.profile?.fontSize === 'large' ||
        raw.profile?.fontSize === 'xlarge'
          ? raw.profile.fontSize
          : 'large',
      soundEnabled: raw.profile?.soundEnabled ?? true,
      browserNotificationsEnabled: raw.profile?.browserNotificationsEnabled ?? false,
      repeatRemindersEnabled: raw.profile?.repeatRemindersEnabled ?? true,
      repeatIntervalMinutes:
        raw.profile?.repeatIntervalMinutes === 5 ||
        raw.profile?.repeatIntervalMinutes === 10 ||
        raw.profile?.repeatIntervalMinutes === 15
          ? raw.profile.repeatIntervalMinutes
          : 10,
      repeatMaxCount:
        raw.profile?.repeatMaxCount === 2 ||
        raw.profile?.repeatMaxCount === 3 ||
        raw.profile?.repeatMaxCount === 5
          ? raw.profile.repeatMaxCount
          : 3,
      onboardingCompleted: raw.profile?.onboardingCompleted ?? true,
    },
    medications: Array.isArray(raw.medications) ? raw.medications : [],
    doseLogs: Array.isArray(raw.doseLogs) ? raw.doseLogs : [],
    vitals: Array.isArray(raw.vitals) ? raw.vitals : [],
    personalNotes: Array.isArray(raw.personalNotes) ? raw.personalNotes : [],
  };
}

export function clearDemoItems(data: AppData): AppData {
  const demoMedIds = new Set(data.medications.filter((m) => m.isDemo).map((m) => m.id));
  return {
    ...data,
    medications: data.medications.filter((m) => !m.isDemo),
    doseLogs: data.doseLogs.filter((l) => !demoMedIds.has(l.medicationId) && !l.id.startsWith('demo-')),
    vitals: data.vitals.filter((v) => !v.isDemo),
    personalNotes: data.personalNotes.filter((n) => !n.isDemo),
  };
}

export function resetToCleanSlate(profile: UserProfile): AppData {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    profile: { ...profile },
    medications: [],
    doseLogs: [],
    vitals: [],
    personalNotes: [],
  };
}

export type BackupParseResult =
  | { ok: true; data: AppData }
  | { ok: false; error: string };

export function validateAndParseBackup(jsonText: string): BackupParseResult {
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Файл не содержит корректного объекта JSON.' };
    }
    if (!parsed.profile || typeof parsed.profile !== 'object') {
      return { ok: false, error: 'В файле отсутствует раздел профиля (profile).' };
    }
    if (!Array.isArray(parsed.medications)) {
      return { ok: false, error: 'В файле отсутствует список лекарств (medications).' };
    }
    if (!Array.isArray(parsed.doseLogs)) {
      return { ok: false, error: 'В файле отсутствует журнал приёмов (doseLogs).' };
    }
    if (!Array.isArray(parsed.vitals)) {
      return { ok: false, error: 'В файле отсутствует дневник показателей (vitals).' };
    }
    const migrated = migrateAppData(parsed as Partial<AppData>);
    return { ok: true, data: migrated };
  } catch {
    return { ok: false, error: 'Не удалось прочитать файл. Проверьте, что это корректный JSON-бэкап.' };
  }
}

export function markDoseTaken(
  data: AppData,
  medicationId: string,
  date: string,
  scheduledTime: string,
  now: Date = new Date()
): AppData {
  const med = data.medications.find((m) => m.id === medicationId);
  if (!med) return data;

  const existingIdx = data.doseLogs.findIndex(
    (l) => l.medicationId === medicationId && l.date === date && l.scheduledTime === scheduledTime
  );

  // If already taken, don't double-decrement
  if (existingIdx !== -1 && data.doseLogs[existingIdx].status === 'taken') {
    return data;
  }

  const consume = Math.max(0, med.dosePerIntake || 1);
  const actualTime = toTimeHHMM(now);
  const newLog: DoseLog = {
    id:
      existingIdx !== -1
        ? data.doseLogs[existingIdx].id
        : `log_${makeDoseKey(medicationId, date, scheduledTime)}_${now.getTime()}`,
    medicationId,
    date,
    scheduledTime,
    status: 'taken',
    takenAt: now.toISOString(),
    actualTimeDisplay: actualTime,
    doseConsumed: consume,
    createdAt: now.toISOString(),
  };

  const nextLogs = [...data.doseLogs];
  if (existingIdx !== -1) {
    nextLogs[existingIdx] = newLog;
  } else {
    nextLogs.push(newLog);
  }

  const nextMeds = data.medications.map((m) =>
    m.id === medicationId
      ? { ...m, stockCount: Math.max(0, Number((m.stockCount - consume).toFixed(2))) }
      : m
  );

  return { ...data, medications: nextMeds, doseLogs: nextLogs };
}

export function undoDoseTaken(
  data: AppData,
  medicationId: string,
  date: string,
  scheduledTime: string
): AppData {
  const existingIdx = data.doseLogs.findIndex(
    (l) => l.medicationId === medicationId && l.date === date && l.scheduledTime === scheduledTime
  );
  if (existingIdx === -1) return data;

  const existingLog = data.doseLogs[existingIdx];
  const restoreAmount = existingLog.status === 'taken' ? existingLog.doseConsumed ?? 0 : 0;

  const nextLogs = data.doseLogs.filter((_, idx) => idx !== existingIdx);
  const nextMeds =
    restoreAmount > 0
      ? data.medications.map((m) =>
          m.id === medicationId
            ? { ...m, stockCount: Number((m.stockCount + restoreAmount).toFixed(2)) }
            : m
        )
      : data.medications;

  return { ...data, medications: nextMeds, doseLogs: nextLogs };
}

export function logPrnDose(
  data: AppData,
  medicationId: string,
  date: string,
  now: Date = new Date()
): AppData {
  const med = data.medications.find((m) => m.id === medicationId);
  if (!med) return data;
  const consume = Math.max(0, med.dosePerIntake || 1);
  const actualTime = toTimeHHMM(now);
  const newLog: DoseLog = {
    id: `prn_${medicationId}_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
    medicationId,
    date,
    scheduledTime: 'PRN',
    status: 'taken',
    takenAt: now.toISOString(),
    actualTimeDisplay: actualTime,
    doseConsumed: consume,
    createdAt: now.toISOString(),
  };
  const nextMeds = data.medications.map((m) =>
    m.id === medicationId
      ? { ...m, stockCount: Math.max(0, Number((m.stockCount - consume).toFixed(2))) }
      : m
  );
  return { ...data, medications: nextMeds, doseLogs: [newLog, ...data.doseLogs] };
}

export function deletePrnLog(data: AppData, logId: string): AppData {
  const log = data.doseLogs.find((l) => l.id === logId);
  if (!log) return data;
  const restore = log.doseConsumed ?? 0;
  return {
    ...data,
    doseLogs: data.doseLogs.filter((l) => l.id !== logId),
    medications: data.medications.map((m) =>
      m.id === log.medicationId
        ? { ...m, stockCount: Number((m.stockCount + restore).toFixed(2)) }
        : m
    ),
  };
}

export function snoozeDose(
  data: AppData,
  medicationId: string,
  date: string,
  scheduledTime: string,
  minutes: number = 15,
  now: Date = new Date()
): AppData {
  const baseTime = toTimeHHMM(now);
  const snoozedUntil = addMinutesToTime(baseTime, minutes);
  const existingIdx = data.doseLogs.findIndex(
    (l) => l.medicationId === medicationId && l.date === date && l.scheduledTime === scheduledTime
  );
  const med = data.medications.find((m) => m.id === medicationId);
  let nextMeds = data.medications;

  // If previously taken, restore stock first
  if (existingIdx !== -1 && data.doseLogs[existingIdx].status === 'taken') {
    const restore = data.doseLogs[existingIdx].doseConsumed ?? (med?.dosePerIntake || 1);
    nextMeds = data.medications.map((m) =>
      m.id === medicationId ? { ...m, stockCount: Number((m.stockCount + restore).toFixed(2)) } : m
    );
  }

  const newLog: DoseLog = {
    id:
      existingIdx !== -1
        ? data.doseLogs[existingIdx].id
        : `log_${makeDoseKey(medicationId, date, scheduledTime)}_${now.getTime()}`,
    medicationId,
    date,
    scheduledTime,
    status: 'snoozed',
    snoozedUntil,
    createdAt: now.toISOString(),
  };

  const nextLogs = [...data.doseLogs];
  if (existingIdx !== -1) {
    nextLogs[existingIdx] = newLog;
  } else {
    nextLogs.push(newLog);
  }
  return { ...data, medications: nextMeds, doseLogs: nextLogs };
}

export function skipDose(
  data: AppData,
  medicationId: string,
  date: string,
  scheduledTime: string,
  skipReason?: string,
  now: Date = new Date()
): AppData {
  const existingIdx = data.doseLogs.findIndex(
    (l) => l.medicationId === medicationId && l.date === date && l.scheduledTime === scheduledTime
  );
  let nextMeds = data.medications;

  if (existingIdx !== -1 && data.doseLogs[existingIdx].status === 'taken') {
    const restore = data.doseLogs[existingIdx].doseConsumed ?? 0;
    nextMeds = data.medications.map((m) =>
      m.id === medicationId ? { ...m, stockCount: Number((m.stockCount + restore).toFixed(2)) } : m
    );
  }

  const newLog: DoseLog = {
    id:
      existingIdx !== -1
        ? data.doseLogs[existingIdx].id
        : `log_${makeDoseKey(medicationId, date, scheduledTime)}_${now.getTime()}`,
    medicationId,
    date,
    scheduledTime,
    status: 'skipped',
    skipReason: skipReason?.trim() || undefined,
    createdAt: now.toISOString(),
  };

  const nextLogs = [...data.doseLogs];
  if (existingIdx !== -1) {
    nextLogs[existingIdx] = newLog;
  } else {
    nextLogs.push(newLog);
  }
  return { ...data, medications: nextMeds, doseLogs: nextLogs };
}

export function refillMedicationStock(
  medications: Medication[],
  medicationId: string,
  addAmount: number
): Medication[] {
  return medications.map((m) =>
    m.id === medicationId
      ? { ...m, stockCount: Number((m.stockCount + Math.max(0, addAmount)).toFixed(2)) }
      : m
  );
}
