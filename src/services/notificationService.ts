import { Capacitor } from '@capacitor/core';
import {
  MedAlarm,
  type MedAlarmDiagnostics,
  type NativeMedAlarmItem,
  type PendingNativeAction,
} from '../plugins/medAlarm';
import type { DoseLog, Medication } from '../types/health';
import { toISODate, toTimeHHMM } from '../utils/dateUtils';
import {
  buildRolling7DayNotificationPlan,
  generateDeterministicNotificationId,
  makeDoseKey,
} from '../utils/scheduleEngine';

export interface ActiveAlarmPayload {
  id: number;
  medicationId: string;
  medicationName: string;
  dosageLabel: string;
  mealLabel: string;
  date: string;
  scheduledTime: string;
  repeatAttempt?: number;
  totalRepeats?: number;
  isTest?: boolean;
}

export interface SyncScheduleOptions {
  soundEnabled: boolean;
  browserNotificationsEnabled: boolean;
  repeatRemindersEnabled: boolean;
  repeatIntervalMinutes: number;
  repeatMaxCount: number;
  takenActionLabel?: string;
}

export interface NotificationPermissionReport {
  platform: 'android' | 'ios' | 'web';
  isNative: boolean;
  displayPermission: 'granted' | 'denied' | 'prompt' | 'unsupported';
  exactAlarmSetting?: 'granted' | 'denied' | 'prompt' | 'unknown';
  ignoringBatteryOptimizations?: boolean;
  scheduledCount?: number;
  nextFireAt?: number;
  channelImportance?: number;
  manufacturer?: string;
  sdkInt?: number;
  guidanceRu: string;
}

const ANDROID_TEST_ID = 999999;

let sharedAudioCtx: AudioContext | null = null;
let webSchedulerTimer: number | null = null;
let testTimer: number | null = null;
const triggeredWebKeys = new Set<string>();

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Plays a pleasant, clearly audible polyphonic chime via Web Audio API without external mp3 files.
 */
export function playAlarmChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [
    { freq: 523.25, start: 0, duration: 0.28 },     // C5
    { freq: 659.25, start: 0.16, duration: 0.28 },  // E5
    { freq: 783.99, start: 0.32, duration: 0.45 },  // G5
    { freq: 1046.5, start: 0.52, duration: 0.55 },  // C6
    { freq: 659.25, start: 1.05, duration: 0.25 },  // E5 repeat
    { freq: 783.99, start: 1.22, duration: 0.55 },  // G5 repeat
  ];

  for (const n of notes) {
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(n.freq, now + n.start);

    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(n.freq * 2, now + n.start);

    gain.gain.setValueAtTime(0.0001, now + n.start);
    gain.gain.exponentialRampToValueAtTime(0.18, now + n.start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);

    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(0.04, now + n.start);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);

    osc.connect(gain);
    harmonic.connect(harmGain);
    harmGain.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now + n.start);
    harmonic.start(now + n.start);
    osc.stop(now + n.start + n.duration + 0.05);
    harmonic.stop(now + n.start + n.duration + 0.05);
  }
}

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function isAndroidNative(): boolean {
  return isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function diagnosticsToReport(diag: MedAlarmDiagnostics): NotificationPermissionReport {
  const displayPermission = diag.notificationsEnabled ? 'granted' : diag.displayPermission;
  const exactAlarmSetting = diag.exactAlarmGranted ? 'granted' : 'denied';
  const mfg = (diag.manufacturer || '').trim();
  const isStrictOem = /samsung|xiaomi|redmi|poco|huawei|honor|oppo|realme|vivo|oneplus/i.test(mfg);

  let guidanceRu = 'Системный будильник Android настроен: уведомления придут даже при выключенном экране.';
  if (displayPermission !== 'granted') {
    guidanceRu =
      'Уведомления запрещены в Android. Нажмите «Разрешить уведомления», чтобы телефон показывал напоминания о приёме лекарств.';
  } else if (!diag.exactAlarmGranted) {
    guidanceRu =
      'Включите разрешение «Будильники и напоминания» в настройках Android, чтобы сигналы приходили минута в минуту.';
  } else if (!diag.ignoringBatteryOptimizations) {
    guidanceRu = isStrictOem
      ? `На устройстве ${mfg || 'Android'} система может усыплять фоновые приложения. Нажмите «Без ограничений батареи», чтобы уведомления не задерживались.`
      : 'Рекомендуем разрешить работу в фоне без ограничений батареи, чтобы система не задерживала будильник во время сна.';
  }

  return {
    platform: 'android',
    isNative: true,
    displayPermission,
    exactAlarmSetting,
    ignoringBatteryOptimizations: diag.ignoringBatteryOptimizations,
    scheduledCount: diag.scheduledCount,
    nextFireAt: diag.nextFireAt,
    channelImportance: diag.channelImportance,
    manufacturer: diag.manufacturer,
    sdkInt: diag.sdkInt,
    guidanceRu,
  };
}

class NotificationService {
  private onAlarmTrigger: ((payload: ActiveAlarmPayload) => void) | null = null;
  private onNativeAction:
    | ((actionId: 'TAKEN' | 'SNOOZE_15', payload: ActiveAlarmPayload) => void)
    | null = null;
  private nativeInitialized = false;
  private soundEnabled = true;
  private syncQueue: Promise<void> = Promise.resolve();
  private latestResolvedDoseKeys = new Set<string>();

  public setCallbacks(
    onAlarm: (payload: ActiveAlarmPayload) => void,
    onAction: (actionId: 'TAKEN' | 'SNOOZE_15', payload: ActiveAlarmPayload) => void
  ): void {
    this.onAlarmTrigger = onAlarm;
    this.onNativeAction = onAction;
  }

  public async initializeNativeChannels(): Promise<void> {
    if (!isNativePlatform() || this.nativeInitialized) return;

    if (isAndroidNative()) {
      try {
        await MedAlarm.addListener('medAlarmFired', (item: NativeMedAlarmItem) => {
          if (!item.medicationId || item.medicationId === 'test-med') return;
          if (item.doseKey && this.latestResolvedDoseKeys.has(item.doseKey)) return;

          const attemptKey = `${item.doseKey}_r${item.repeatAttempt ?? 0}`;
          if (triggeredWebKeys.has(attemptKey)) return;
          triggeredWebKeys.add(attemptKey);

          const payload: ActiveAlarmPayload = {
            id: item.id,
            medicationId: item.medicationId,
            medicationName: item.medicationName || 'Лекарство',
            dosageLabel: item.dosageLabel || '',
            mealLabel: item.mealLabel || '',
            date: item.date,
            scheduledTime: item.scheduledTime,
            repeatAttempt: item.repeatAttempt,
            totalRepeats: item.totalRepeats,
          };
          if (this.soundEnabled) {
            playAlarmChime();
          }
          this.onAlarmTrigger?.(payload);
        });

        await MedAlarm.addListener('medAlarmTapped', (item: NativeMedAlarmItem) => {
          if (!item.medicationId) return;
          const isTest = item.medicationId === 'test-med';
          if (!isTest && item.doseKey && this.latestResolvedDoseKeys.has(item.doseKey)) return;
          this.onAlarmTrigger?.({
            id: item.id,
            medicationId: item.medicationId,
            medicationName: item.medicationName || 'Лекарство',
            dosageLabel: item.dosageLabel || '',
            mealLabel: item.mealLabel || '',
            date: item.date,
            scheduledTime: item.scheduledTime,
            repeatAttempt: item.repeatAttempt,
            totalRepeats: item.totalRepeats,
            isTest,
          });
        });

        await MedAlarm.addListener('medAlarmAction', (action: PendingNativeAction) => {
          if (!action.medicationId || !action.date || !action.scheduledTime) return;
          this.onNativeAction?.(action.actionId, {
            id: action.id,
            medicationId: action.medicationId,
            medicationName: action.medicationName || 'Лекарство',
            dosageLabel: action.dosageLabel || '',
            mealLabel: action.mealLabel || '',
            date: action.date,
            scheduledTime: action.scheduledTime,
          });
        });

        await MedAlarm.getDiagnostics().catch(() => {});
        this.nativeInitialized = true;
      } catch {
        // Fallback silently if plugin unavailable
      }
      return;
    }

    // iOS fallback using @capacitor/local-notifications
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.addListener('localNotificationReceived', (notification) => {
        const extra = (notification.extra || {}) as Partial<ActiveAlarmPayload> & {
          attemptKey?: string;
        };
        if (!extra.medicationId || !extra.date || !extra.scheduledTime) return;
        if (extra.attemptKey) {
          if (triggeredWebKeys.has(extra.attemptKey)) return;
          triggeredWebKeys.add(extra.attemptKey);
        }
        if (this.soundEnabled) playAlarmChime();
        this.onAlarmTrigger?.({
          id: notification.id,
          medicationId: extra.medicationId,
          medicationName: extra.medicationName || 'Лекарство',
          dosageLabel: extra.dosageLabel || '',
          mealLabel: extra.mealLabel || '',
          date: extra.date,
          scheduledTime: extra.scheduledTime,
          repeatAttempt: extra.repeatAttempt,
          totalRepeats: extra.totalRepeats,
        });
      });
      this.nativeInitialized = true;
    } catch {
      // ignore
    }
  }

  public async consumePendingNativeActions(): Promise<PendingNativeAction[]> {
    if (!isAndroidNative()) return [];
    try {
      const res = await MedAlarm.consumePendingActions();
      return Array.isArray(res?.actions) ? res.actions : [];
    } catch {
      return [];
    }
  }

  public async checkPermissionsAndHealth(): Promise<NotificationPermissionReport> {
    const platform = Capacitor.getPlatform() as 'android' | 'ios' | 'web';
    const native = isNativePlatform();

    if (!native) {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        return {
          platform: 'web',
          isNative: false,
          displayPermission: 'unsupported',
          guidanceRu:
            'В этом браузере системные уведомления не поддерживаются, но звуковой и экранный будильник внутри приложения работают исправно.',
        };
      }
      const perm = Notification.permission === 'default' ? 'prompt' : Notification.permission;
      return {
        platform: 'web',
        isNative: false,
        displayPermission: perm,
        guidanceRu:
          perm === 'granted'
            ? 'Уведомления браузера разрешены. При открытой вкладке сработает звук и всплывающее окно.'
            : 'Для уведомлений вне вкладки разрешите показ уведомлений в браузере. Внутри приложения будильник сработает в любом случае.',
      };
    }

    if (isAndroidNative()) {
      try {
        const diag = await MedAlarm.getDiagnostics();
        return diagnosticsToReport(diag);
      } catch {
        return {
          platform: 'android',
          isNative: true,
          displayPermission: 'unsupported',
          guidanceRu: 'Не удалось прочитать диагностику уведомлений Android.',
        };
      }
    }

    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const permStatus = await LocalNotifications.checkPermissions();
      return {
        platform,
        isNative: true,
        displayPermission: permStatus.display as 'granted' | 'denied' | 'prompt',
        guidanceRu:
          permStatus.display === 'granted'
            ? 'Уведомления настроены и готовы к работе.'
            : 'Разрешите отправку уведомлений в настройках устройства.',
      };
    } catch {
      return {
        platform,
        isNative: true,
        displayPermission: 'unsupported',
        guidanceRu: 'Не удалось проверить системные разрешения уведомлений.',
      };
    }
  }

  public async requestPermissions(): Promise<NotificationPermissionReport> {
    if (!isNativePlatform()) {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        try {
          await Notification.requestPermission();
        } catch {
          // ignore
        }
      }
      return this.checkPermissionsAndHealth();
    }

    if (isAndroidNative()) {
      try {
        let diag = await MedAlarm.getDiagnostics();
        if (!diag.notificationsEnabled) {
          if (diag.displayPermission === 'denied') {
            // Android blocks re-prompting once denied; open App Notification Settings directly
            diag = await MedAlarm.openAppNotificationSettings();
          } else {
            diag = await MedAlarm.requestNotificationPermission();
            if (!diag.notificationsEnabled && diag.displayPermission === 'denied') {
              diag = await MedAlarm.openAppNotificationSettings();
            }
          }
        }
        if (diag.notificationsEnabled && !diag.exactAlarmGranted) {
          diag = await MedAlarm.requestExactAlarmSetting();
        }
        return diagnosticsToReport(diag);
      } catch {
        return this.checkPermissionsAndHealth();
      }
    }

    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.requestPermissions();
    } catch {
      // ignore
    }
    return this.checkPermissionsAndHealth();
  }

  public async requestExactAlarmPermission(): Promise<NotificationPermissionReport> {
    if (!isAndroidNative()) return this.checkPermissionsAndHealth();
    try {
      const diag = await MedAlarm.requestExactAlarmSetting();
      return diagnosticsToReport(diag);
    } catch {
      return this.checkPermissionsAndHealth();
    }
  }

  public async requestBatteryExemption(): Promise<NotificationPermissionReport> {
    if (!isAndroidNative()) return this.checkPermissionsAndHealth();
    try {
      const diag = await MedAlarm.requestBatteryExemption();
      return diagnosticsToReport(diag);
    } catch {
      return this.checkPermissionsAndHealth();
    }
  }

  public async openNativeNotificationSettings(): Promise<NotificationPermissionReport> {
    if (!isAndroidNative()) return this.checkPermissionsAndHealth();
    try {
      const diag = await MedAlarm.openAppNotificationSettings();
      return diagnosticsToReport(diag);
    } catch {
      return this.checkPermissionsAndHealth();
    }
  }

  public syncRolling7DaySchedule(
    medications: Medication[],
    doseLogs: DoseLog[],
    options: SyncScheduleOptions
  ): Promise<void> {
    this.syncQueue = this.syncQueue
      .catch(() => {})
      .then(() => this.performSync(medications, doseLogs, options));
    return this.syncQueue;
  }

  private async performSync(
    medications: Medication[],
    doseLogs: DoseLog[],
    options: SyncScheduleOptions
  ): Promise<void> {
    this.soundEnabled = options.soundEnabled;
    const now = new Date();
    const todayStr = toISODate(now);
    const nowTs = now.getTime();
    const repeats = options.repeatRemindersEnabled ? Math.max(0, options.repeatMaxCount) : 0;
    const intervalMs = Math.max(1, options.repeatIntervalMinutes) * 60 * 1000;

    const plan = buildRolling7DayNotificationPlan(medications, todayStr, nowTs, {
      enabled: options.repeatRemindersEnabled,
      intervalMinutes: options.repeatIntervalMinutes,
      maxRepeats: options.repeatMaxCount,
    });

    const resolvedDoseKeys = new Set(
      doseLogs
        .filter((l) => l.status === 'taken' || l.status === 'skipped')
        .map((l) => makeDoseKey(l.medicationId, l.date, l.scheduledTime))
    );
    this.latestResolvedDoseKeys = resolvedDoseKeys;

    const snoozedDoseKeys = new Set(
      doseLogs
        .filter((l) => l.status === 'snoozed' && l.snoozedUntil)
        .map((l) => makeDoseKey(l.medicationId, l.date, l.scheduledTime))
    );

    const activePlan = plan.filter(
      (item) => !resolvedDoseKeys.has(item.doseKey) && !snoozedDoseKeys.has(item.doseKey)
    );

    const snoozePlan: typeof activePlan = [];
    for (const log of doseLogs) {
      if (log.status !== 'snoozed' || !log.snoozedUntil || log.date < todayStr) continue;
      const med = medications.find((m) => m.id === log.medicationId);
      if (!med || med.archived) continue;

      const [y, m, d] = log.date.split('-').map(Number);
      const [hh, mm] = log.snoozedUntil.split(':').map(Number);
      const baseFireAt = new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
      const doseKey = makeDoseKey(med.id, log.date, log.scheduledTime);

      for (let attempt = 0; attempt <= repeats; attempt++) {
        const rawFireAt = baseFireAt + attempt * intervalMs;
        let fireAt = rawFireAt;
        if (rawFireAt <= nowTs) {
          if (attempt === 0 && nowTs - rawFireAt < 55_000) {
            fireAt = nowTs + 2500;
          } else {
            continue;
          }
        }
        const fireDt = new Date(fireAt);
        const fireDateStr = toISODate(fireDt);
        const fireHHMM = toTimeHHMM(fireDt);
        const attemptKey = `snooze_${log.id}_${log.snoozedUntil}_r${attempt}`;

        snoozePlan.push({
          id: generateDeterministicNotificationId(attemptKey),
          key: attemptKey,
          doseKey,
          medicationId: med.id,
          medicationName: med.name,
          dosageLabel: `${med.dosageAmount} ${med.dosageUnit} (${med.dosePerIntake} шт.)`,
          mealLabel: 'Напоминание после отсрочки',
          date: fireDateStr,
          time: log.scheduledTime,
          fireTimeHHMM: fireHHMM,
          fireAtTimestamp: fireAt,
          repeatAttempt: attempt,
          totalRepeats: repeats,
        });
      }
    }

    const combinedPlan = [...activePlan, ...snoozePlan].sort(
      (a, b) => a.fireAtTimestamp - b.fireAtTimestamp
    );

    if (isAndroidNative()) {
      await this.initializeNativeChannels();
      try {
        const alarmsToSchedule: NativeMedAlarmItem[] = combinedPlan.slice(0, 40).map((item) => ({
          id: item.id,
          doseKey: item.doseKey,
          medicationId: item.medicationId,
          medicationName: item.medicationName,
          dosageLabel: item.dosageLabel,
          mealLabel: item.mealLabel,
          date: item.date,
          scheduledTime: item.time,
          repeatAttempt: item.repeatAttempt,
          totalRepeats: item.totalRepeats,
          fireAtTimestamp: item.fireAtTimestamp,
          title:
            item.repeatAttempt > 0
              ? `Повтор (${item.repeatAttempt} из ${item.totalRepeats}): ${item.medicationName}`
              : `Время приёма: ${item.medicationName}`,
          body: `${item.dosageLabel} · ${item.mealLabel} (в ${item.time})`,
          ongoing: options.repeatRemindersEnabled,
          autoCancel: !options.repeatRemindersEnabled,
          silent: !options.soundEnabled,
          takenActionLabel: options.takenActionLabel || 'Выпила',
        }));

        const clearDoseKeys = Array.from(new Set([...resolvedDoseKeys, ...snoozedDoseKeys]));
        await MedAlarm.scheduleBatch({
          alarms: alarmsToSchedule,
          resolvedDoseKeys: clearDoseKeys,
        });
      } catch {
        // Fallback silently; foreground timer below still handles open app
      }
    }

    // Foreground in-app scheduler loop (runs on both Web and Native Android when app is open)
    if (webSchedulerTimer !== null) {
      window.clearInterval(webSchedulerTimer);
      webSchedulerTimer = null;
    }

    const checkForegroundSchedule = () => {
      const current = new Date();
      const currDate = toISODate(current);
      const currTime = toTimeHHMM(current);

      for (const item of combinedPlan) {
        if (this.latestResolvedDoseKeys.has(item.doseKey)) continue;
        const dedupKey = `${item.doseKey}_r${item.repeatAttempt}`;
        if (
          item.date === currDate &&
          item.fireTimeHHMM === currTime &&
          !triggeredWebKeys.has(dedupKey) &&
          !triggeredWebKeys.has(item.key)
        ) {
          triggeredWebKeys.add(dedupKey);
          triggeredWebKeys.add(item.key);
          this.fireWebAlarm(
            {
              id: item.id,
              medicationId: item.medicationId,
              medicationName: item.medicationName,
              dosageLabel: item.dosageLabel,
              mealLabel: item.mealLabel,
              date: item.date,
              scheduledTime: item.time,
              repeatAttempt: item.repeatAttempt,
              totalRepeats: item.totalRepeats,
            },
            options.soundEnabled,
            options.browserNotificationsEnabled
          );
        }
      }
    };

    checkForegroundSchedule();
    webSchedulerTimer = window.setInterval(checkForegroundSchedule, 10000);
  }

  private fireWebAlarm(
    payload: ActiveAlarmPayload,
    soundEnabled: boolean,
    browserNotificationsEnabled: boolean
  ): void {
    if (soundEnabled) {
      playAlarmChime();
    }
    this.onAlarmTrigger?.(payload);

    if (
      !isNativePlatform() &&
      browserNotificationsEnabled &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        const title = payload.isTest
          ? payload.medicationName || 'Проверка уведомлений: Забота о здоровье'
          : (payload.repeatAttempt ?? 0) > 0 && payload.totalRepeats
          ? `Повтор (${payload.repeatAttempt} из ${payload.totalRepeats}): ${payload.medicationName}`
          : `Время приёма: ${payload.medicationName}`;
        new Notification(title, {
          body: `${payload.dosageLabel} · ${payload.mealLabel}`,
          tag: `med_${payload.id}`,
          requireInteraction: !payload.isTest,
        });
      } catch {
        // ignore
      }
    }
  }

  public async sendInstantTestNotification(
    soundEnabled: boolean,
    browserNotificationsEnabled: boolean
  ): Promise<void> {
    if (soundEnabled) {
      getAudioContext();
    }

    const now = new Date();
    const payload: ActiveAlarmPayload = {
      id: ANDROID_TEST_ID - 1,
      medicationId: 'test-med',
      medicationName: 'Мгновенная проверка уведомлений',
      dosageLabel: 'Шторка уведомлений и звук работают',
      mealLabel: 'Тестовое оповещение',
      date: toISODate(now),
      scheduledTime: toTimeHHMM(now),
      isTest: true,
    };

    if (isAndroidNative()) {
      await this.initializeNativeChannels();
      try {
        const diag = await MedAlarm.getDiagnostics();
        if (!diag.notificationsEnabled) {
          await this.requestPermissions();
        }
        await MedAlarm.sendInstantNotification({
          item: {
            id: payload.id,
            doseKey: 'test_instant_dose',
            medicationId: 'test-med',
            medicationName: payload.medicationName,
            dosageLabel: payload.dosageLabel,
            mealLabel: payload.mealLabel,
            date: payload.date,
            scheduledTime: payload.scheduledTime,
            repeatAttempt: 0,
            totalRepeats: 0,
            fireAtTimestamp: Date.now(),
            title: 'Проверка уведомлений: Забота о здоровье',
            body: 'Если вы видите это сообщение в шторке — уведомления разрешены и работают!',
            ongoing: false,
            autoCancel: true,
            silent: !soundEnabled,
          },
        });
      } catch {
        // ignore
      }
    }

    this.fireWebAlarm(payload, soundEnabled, browserNotificationsEnabled);
  }

  public async scheduleTestNotification(
    soundEnabled: boolean,
    browserNotificationsEnabled: boolean
  ): Promise<void> {
    const now = new Date();
    const payload: ActiveAlarmPayload = {
      id: ANDROID_TEST_ID,
      medicationId: 'test-med',
      medicationName: 'Проверка будильника: Забота о здоровье',
      dosageLabel: 'Звуковой сигнал и уведомление работают',
      mealLabel: 'Тестовое оповещение',
      date: toISODate(now),
      scheduledTime: toTimeHHMM(now),
      isTest: true,
    };

    if (soundEnabled) {
      getAudioContext();
    }

    if (isAndroidNative()) {
      await this.initializeNativeChannels();
      try {
        const diag = await MedAlarm.getDiagnostics();
        if (!diag.notificationsEnabled) {
          await this.requestPermissions();
        }
        await MedAlarm.scheduleTestAlarm({
          item: {
            id: ANDROID_TEST_ID,
            doseKey: 'test_5s_dose',
            medicationId: 'test-med',
            medicationName: payload.medicationName,
            dosageLabel: payload.dosageLabel,
            mealLabel: payload.mealLabel,
            date: payload.date,
            scheduledTime: payload.scheduledTime,
            repeatAttempt: 0,
            totalRepeats: 0,
            fireAtTimestamp: Date.now() + 5000,
            title: 'Проверка будильника (5 сек): Забота о здоровье',
            body: 'Системный будильник Android сработал даже в фоне!',
            ongoing: false,
            autoCancel: true,
            silent: !soundEnabled,
          },
        });
      } catch {
        // fallback below
      }
    }

    if (testTimer !== null) {
      window.clearTimeout(testTimer);
    }
    testTimer = window.setTimeout(() => {
      this.fireWebAlarm(payload, soundEnabled, browserNotificationsEnabled);
      testTimer = null;
    }, 5000);
  }

  public stopTimers(): void {
    if (webSchedulerTimer !== null) {
      window.clearInterval(webSchedulerTimer);
      webSchedulerTimer = null;
    }
    if (testTimer !== null) {
      window.clearTimeout(testTimer);
      testTimer = null;
    }
  }
}

export const notificationService = new NotificationService();
