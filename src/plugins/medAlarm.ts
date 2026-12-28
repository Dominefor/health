import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface MedAlarmDiagnostics {
  sdkInt: number;
  manufacturer: string;
  displayPermission: 'granted' | 'denied' | 'prompt';
  notificationsEnabled: boolean;
  exactAlarmGranted: boolean;
  ignoringBatteryOptimizations: boolean;
  channelImportance: number;
  scheduledCount: number;
  nextFireAt: number;
}

export interface NativeMedAlarmItem {
  id: number;
  doseKey: string;
  medicationId: string;
  medicationName: string;
  dosageLabel: string;
  mealLabel: string;
  date: string;
  scheduledTime: string;
  repeatAttempt: number;
  totalRepeats: number;
  fireAtTimestamp: number;
  title: string;
  body: string;
  ongoing: boolean;
  autoCancel: boolean;
  silent?: boolean;
  takenActionLabel?: string;
}

export interface PendingNativeAction {
  actionId: 'TAKEN' | 'SNOOZE_15';
  medicationId: string;
  medicationName: string;
  dosageLabel: string;
  mealLabel: string;
  date: string;
  scheduledTime: string;
  id: number;
}

export interface MedAlarmPluginInterface {
  getDiagnostics(): Promise<MedAlarmDiagnostics>;
  requestNotificationPermission(): Promise<MedAlarmDiagnostics>;
  requestExactAlarmSetting(): Promise<MedAlarmDiagnostics>;
  requestBatteryExemption(): Promise<MedAlarmDiagnostics>;
  openAppNotificationSettings(): Promise<MedAlarmDiagnostics>;
  scheduleBatch(options: {
    alarms: NativeMedAlarmItem[];
    resolvedDoseKeys: string[];
  }): Promise<{
    scheduled: number;
    exactAlarmGranted: boolean;
    notificationsEnabled: boolean;
  }>;
  sendInstantNotification(options: { item: NativeMedAlarmItem }): Promise<void>;
  scheduleTestAlarm(options: { item: NativeMedAlarmItem }): Promise<void>;
  consumePendingActions(): Promise<{ actions: PendingNativeAction[] }>;
  downloadWebBundle(options: { zipUrl: string; version: string }): Promise<{
    path: string;
    version: string;
  }>;
  addListener(
    eventName: 'medAlarmFired' | 'medAlarmTapped',
    listenerFunc: (item: NativeMedAlarmItem) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'medAlarmAction',
    listenerFunc: (action: PendingNativeAction) => void
  ): Promise<PluginListenerHandle>;
}

export const MedAlarm = registerPlugin<MedAlarmPluginInterface>('MedAlarm');
