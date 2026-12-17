import { Capacitor } from '@capacitor/core';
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
}

export interface NotificationPermissionReport {
  platform: 'android' | 'ios' | 'web';
  isNative: boolean;
  displayPermission: 'granted' | 'denied' | 'prompt' | 'unsupported';
  exactAlarmSetting?: 'granted' | 'denied' | 'prompt' | 'unknown';
  guidanceRu: string;
}

const ANDROID_CHANNEL_ID = 'zabota_med_reminders_v2';
const ACTION_TYPE_ID = 'MED_DOSE_ACTIONS';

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

async function getLocalNotificationsPlugin() {
  const mod = await import('@capacitor/local-notifications');
  return mod.LocalNotifications;
}

class NotificationService {
  private onAlarmTrigger: ((payload: ActiveAlarmPayload) => void) | null = null;
  private onNativeAction:
    | ((actionId: 'TAKEN' | 'SNOOZE_15', payload: ActiveAlarmPayload) => void)
    | null = null;
  private nativeInitialized = false;
  private soundEnabled = true;

  public setCallbacks(
    onAlarm: (payload: ActiveAlarmPayload) => void,
    onAction: (actionId: 'TAKEN' | 'SNOOZE_15', payload: ActiveAlarmPayload) => void
  ): void {
    this.onAlarmTrigger = onAlarm;
    this.onNativeAction = onAction;
  }

  public async initializeNativeChannels(): Promise<void> {
    if (!isNativePlatform() || this.nativeInitialized) return;
    try {
      const LocalNotifications = await getLocalNotificationsPlugin();
      if (Capacitor.getPlatform() === 'android') {
        await LocalNotifications.createChannel({
          id: ANDROID_CHANNEL_ID,
          name: 'Напоминания о приёме лекарств',
          description: 'Важные звуковые напоминания по расписанию приёма лекарств',
          importance: 5,
          visibility: 1,
          vibration: true,
        });
      }

      await LocalNotifications.registerActionTypes({
        types: [
          {
            id: ACTION_TYPE_ID,
            actions: [
              { id: 'TAKEN', title: 'Выпила ✅' },
              { id: 'SNOOZE_15', title: 'Отложить на 15 мин ⏰' },
            ],
          },
        ],
      });

      await LocalNotifications.addListener('localNotificationReceived', (notification) => {
        const extra = (notification.extra || {}) as Partial<ActiveAlarmPayload> & {
          attemptKey?: string;
        };
        if (!extra.medicationId || !extra.date || !extra.scheduledTime) return;
        if (extra.attemptKey) {
          if (triggeredWebKeys.has(extra.attemptKey)) return;
          triggeredWebKeys.add(extra.attemptKey);
        }
        const payload: ActiveAlarmPayload = {
          id: notification.id,
          medicationId: extra.medicationId,
          medicationName: extra.medicationName || 'Лекарство',
          dosageLabel: extra.dosageLabel || '',
          mealLabel: extra.mealLabel || '',
          date: extra.date,
          scheduledTime: extra.scheduledTime,
          repeatAttempt: extra.repeatAttempt,
          totalRepeats: extra.totalRepeats,
        };
        if (this.soundEnabled) {
          playAlarmChime();
        }
        this.onAlarmTrigger?.(payload);
      });

      await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
        const extra = (event.notification.extra || {}) as Partial<ActiveAlarmPayload>;
        if (!extra.medicationId || !extra.date || !extra.scheduledTime) return;
        const payload: ActiveAlarmPayload = {
          id: event.notification.id,
          medicationId: extra.medicationId,
          medicationName: extra.medicationName || 'Лекарство',
          dosageLabel: extra.dosageLabel || '',
          mealLabel: extra.mealLabel || '',
          date: extra.date,
          scheduledTime: extra.scheduledTime,
          repeatAttempt: extra.repeatAttempt,
          totalRepeats: extra.totalRepeats,
        };
        if (event.actionId === 'TAKEN' || event.actionId === 'SNOOZE_15') {
          this.onNativeAction?.(event.actionId, payload);
        } else {
          this.onAlarmTrigger?.(payload);
        }
      });

      this.nativeInitialized = true;
    } catch {
      // Safe fallback when plugin is unavailable in web preview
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

    try {
      const LocalNotifications = await getLocalNotificationsPlugin();
      const permStatus = await LocalNotifications.checkPermissions();
      let exactSetting: 'granted' | 'denied' | 'prompt' | 'unknown' = 'unknown';

      if (platform === 'android' && typeof LocalNotifications.checkExactNotificationSetting === 'function') {
        try {
          const exact = await LocalNotifications.checkExactNotificationSetting();
          exactSetting = (exact.exact_alarm as 'granted' | 'denied' | 'prompt') || 'unknown';
        } catch {
          exactSetting = 'unknown';
        }
      }

      let guidanceRu = 'Напоминания настроены и готовы к работе.';
      if (permStatus.display !== 'granted') {
        guidanceRu =
          'Разрешите отправку уведомлений для приложения «Забота о здоровье», чтобы получать напоминания при закрытом экране.';
      } else if (exactSetting === 'denied') {
        guidanceRu =
          'На Android 12+ включите «Будильники и напоминания» (Точные будильники) в настройках приложения и отключите оптимизацию батареи, чтобы сигналы приходили минута в минуту.';
      }

      return {
        platform,
        isNative: true,
        displayPermission: permStatus.display as 'granted' | 'denied' | 'prompt',
        exactAlarmSetting: exactSetting,
        guidanceRu,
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

    try {
      const LocalNotifications = await getLocalNotificationsPlugin();
      const res = await LocalNotifications.requestPermissions();
      if (
        res.display === 'granted' &&
        Capacitor.getPlatform() === 'android' &&
        typeof LocalNotifications.changeExactNotificationSetting === 'function'
      ) {
        const exact = await LocalNotifications.checkExactNotificationSetting();
        if (exact.exact_alarm !== 'granted') {
          await LocalNotifications.changeExactNotificationSetting();
        }
      }
    } catch {
      // ignore
    }
    return this.checkPermissionsAndHealth();
  }

  public async syncRolling7DaySchedule(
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

    // Doses that are already marked taken or skipped do not need any reminders or repeats
    const resolvedDoseKeys = new Set(
      doseLogs
        .filter((l) => l.status === 'taken' || l.status === 'skipped')
        .map((l) => makeDoseKey(l.medicationId, l.date, l.scheduledTime))
    );

    // Doses that were explicitly snoozed defer to their snooze schedule
    const snoozedDoseKeys = new Set(
      doseLogs
        .filter((l) => l.status === 'snoozed' && l.snoozedUntil)
        .map((l) => makeDoseKey(l.medicationId, l.date, l.scheduledTime))
    );

    const activePlan = plan.filter(
      (item) => !resolvedDoseKeys.has(item.doseKey) && !snoozedDoseKeys.has(item.doseKey)
    );

    // Build snooze plan (+ its own repeat attempts if user still does not mark taken)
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

    if (isNativePlatform()) {
      await this.initializeNativeChannels();
      try {
        const LocalNotifications = await getLocalNotificationsPlugin();
        const perm = await LocalNotifications.checkPermissions();

        const pending = await LocalNotifications.getPending();
        if (pending.notifications.length > 0) {
          await LocalNotifications.cancel({
            notifications: pending.notifications.map((n) => ({ id: n.id })),
          });
        }

        // Remove already-delivered sticky notifications for doses that are now taken, skipped, or snoozed
        if (typeof LocalNotifications.getDeliveredNotifications === 'function') {
          try {
            const delivered = await LocalNotifications.getDeliveredNotifications();
            const toClear = delivered.notifications.filter((n) => {
              const dk = (n.extra as { doseKey?: string } | undefined)?.doseKey;
              return dk ? resolvedDoseKeys.has(dk) || snoozedDoseKeys.has(dk) : false;
            });
            if (toClear.length > 0) {
              await LocalNotifications.removeDeliveredNotifications({ notifications: toClear });
            }
          } catch {
            // ignore if unsupported
          }
        }

        // Only call native schedule when display permission is already granted so background
        // syncs never silently reject or abruptly open Android Special App Access settings.
        if (perm.display === 'granted' && combinedPlan.length > 0) {
          await LocalNotifications.schedule({
            notifications: combinedPlan.slice(0, 60).map((item) => ({
              id: item.id,
              title:
                item.repeatAttempt > 0
                  ? `Повторное напоминание (${item.repeatAttempt} из ${item.totalRepeats}): ${item.medicationName}`
                  : `Время приёма: ${item.medicationName}`,
              body: `${item.dosageLabel} · ${item.mealLabel} (в ${item.time})`,
              channelId: ANDROID_CHANNEL_ID,
              actionTypeId: ACTION_TYPE_ID,
              foreground: true,
              isExactNotification: true,
              isExactMandatory: false,
              ongoing: options.repeatRemindersEnabled,
              autoCancel: !options.repeatRemindersEnabled,
              schedule: {
                at: new Date(item.fireAtTimestamp),
                allowWhileIdle: true,
              },
              extra: {
                attemptKey: item.key,
                doseKey: item.doseKey,
                medicationId: item.medicationId,
                medicationName: item.medicationName,
                dosageLabel: item.dosageLabel,
                mealLabel: item.mealLabel,
                date: item.date,
                scheduledTime: item.time,
                repeatAttempt: item.repeatAttempt,
                totalRepeats: item.totalRepeats,
              },
            })),
          });
        }
      } catch {
        // Fallback silently; foreground timer below still ensures in-app chime/modal works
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
        if (
          item.date === currDate &&
          item.fireTimeHHMM === currTime &&
          !triggeredWebKeys.has(item.key)
        ) {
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
        const title =
          (payload.repeatAttempt ?? 0) > 0 && payload.totalRepeats
            ? `Повтор (${payload.repeatAttempt} из ${payload.totalRepeats}): ${payload.medicationName}`
            : `Время приёма: ${payload.medicationName}`;
        new Notification(title, {
          body: `${payload.dosageLabel} · ${payload.mealLabel}`,
          tag: `med_${payload.id}`,
          requireInteraction: !payload.isTest,
        });
      } catch {
        // ignore in environments where Notification constructor is restricted
      }
    }
  }

  public async scheduleTestNotification(
    soundEnabled: boolean,
    browserNotificationsEnabled: boolean
  ): Promise<void> {
    const testId = generateDeterministicNotificationId('test_notification_5s');
    const payload: ActiveAlarmPayload = {
      id: testId,
      medicationId: 'test-med',
      medicationName: 'Тестовое напоминание',
      dosageLabel: 'Проверка звука и оповещения',
      mealLabel: 'Всё работает корректно',
      date: toISODate(new Date()),
      scheduledTime: toTimeHHMM(new Date()),
      isTest: true,
    };

    // Prime AudioContext synchronously on user gesture so 5s later audio plays cleanly
    if (soundEnabled) {
      getAudioContext();
    }

    if (isNativePlatform()) {
      await this.initializeNativeChannels();
      try {
        const LocalNotifications = await getLocalNotificationsPlugin();
        let perm = await LocalNotifications.checkPermissions();
        if (perm.display !== 'granted') {
          await this.requestPermissions();
          perm = await LocalNotifications.checkPermissions();
        }
        if (perm.display === 'granted') {
          await LocalNotifications.schedule({
            notifications: [
              {
                id: testId,
                title: 'Проверка будильника: Забота о здоровье',
                body: 'Звук и уведомления работают исправно!',
                channelId: ANDROID_CHANNEL_ID,
                foreground: true,
                isExactNotification: true,
                isExactMandatory: false,
                schedule: {
                  at: new Date(Date.now() + 5000),
                  allowWhileIdle: true,
                },
              },
            ],
          });
        }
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
