import fs from 'node:fs';
import path from 'node:path';

const APP_ID = 'ru.zabota.medassistant';
const PACKAGE_DIR = path.join('android', 'app', 'src', 'main', 'java', ...APP_ID.split('.'));
const MANIFEST_PATH = path.join('android', 'app', 'src', 'main', 'AndroidManifest.xml');
const GRADLE_PATH = path.join('android', 'app', 'build.gradle');
const MAIN_ACTIVITY_PATH = path.join(PACKAGE_DIR, 'MainActivity.java');

const MED_ALARM_HELPER_JAVA = `package ${APP_ID};

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MedAlarmHelper {
    public static final String CHANNEL_ID = "zabota_med_reminders_v3";
    public static final String PREFS_NAME = "zabota_med_alarms_prefs";
    public static final String KEY_ALARMS_JSON = "scheduled_alarms_json";
    public static final String KEY_PENDING_ACTIONS_JSON = "pending_actions_json";
    public static final int TEST_ALARM_ID = 999999;

    private MedAlarmHelper() {}

    public static SharedPreferences getPrefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;

        NotificationChannel existing = nm.getNotificationChannel(CHANNEL_ID);
        if (existing != null && existing.getImportance() >= NotificationManager.IMPORTANCE_HIGH) {
            return;
        }

        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Напоминания о приёме лекарств",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Важные звуковые напоминания по расписанию приёма лекарств");
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[] { 0, 350, 180, 350 });
        channel.enableLights(true);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        if (soundUri == null) {
            soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        }
        if (soundUri != null) {
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .build();
            channel.setSound(soundUri, attrs);
        }
        nm.createNotificationChannel(channel);
    }

    public static boolean canScheduleExact(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return true;
        }
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        return am == null || am.canScheduleExactAlarms();
    }

    public static boolean isIgnoringBatteryOptimizations(Context ctx) {
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
    }

    public static PendingIntent buildAlarmBroadcastIntent(Context ctx, int id, String alarmJson) {
        Intent intent = new Intent(ctx, MedAlarmReceiver.class);
        intent.setPackage(ctx.getPackageName());
        intent.setAction("${APP_ID}.MED_ALARM_" + id);
        intent.putExtra("alarm_id", id);
        if (alarmJson != null) {
            intent.putExtra("alarm_json", alarmJson);
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(ctx, id, intent, flags);
    }

    public static void scheduleSingleAlarm(Context ctx, JSONObject item) {
        int id = item.optInt("id", 0);
        long fireAt = item.optLong("fireAtTimestamp", 0L);
        if (id == 0 || fireAt <= 0L) return;

        long now = System.currentTimeMillis();
        if (fireAt < now - 5000L) {
            return;
        }
        if (fireAt <= now + 500L) {
            fireAt = now + 1500L;
        }

        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        PendingIntent broadcastPi = buildAlarmBroadcastIntent(ctx, id, item.toString());

        Intent showIntent = new Intent(ctx, MainActivity.class);
        showIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent showPi = PendingIntent.getActivity(
            ctx,
            0,
            showIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        if (canScheduleExact(ctx)) {
            AlarmManager.AlarmClockInfo clockInfo = new AlarmManager.AlarmClockInfo(fireAt, showPi);
            am.setAlarmClock(clockInfo, broadcastPi);
        } else {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, fireAt, broadcastPi);
        }
    }

    public static void cancelSingleAlarm(Context ctx, int id) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Intent intent = new Intent(ctx, MedAlarmReceiver.class);
        intent.setPackage(ctx.getPackageName());
        intent.setAction("${APP_ID}.MED_ALARM_" + id);
        int flags = PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getBroadcast(ctx, id, intent, flags);
        if (pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }

    public static void cancelAllScheduledAlarms(Context ctx) {
        SharedPreferences prefs = getPrefs(ctx);
        String raw = prefs.getString(KEY_ALARMS_JSON, "[]");
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item != null) {
                    int id = item.optInt("id", 0);
                    if (id != 0) cancelSingleAlarm(ctx, id);
                }
            }
        } catch (Exception ignored) {}
        prefs.edit().putString(KEY_ALARMS_JSON, "[]").apply();
    }

    public static void cancelAlarmsForDoseKey(Context ctx, String doseKey) {
        if (doseKey == null || doseKey.isEmpty()) return;
        SharedPreferences prefs = getPrefs(ctx);
        String raw = prefs.getString(KEY_ALARMS_JSON, "[]");
        JSONArray remaining = new JSONArray();
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null) continue;
                if (doseKey.equals(item.optString("doseKey", ""))) {
                    int id = item.optInt("id", 0);
                    if (id != 0) cancelSingleAlarm(ctx, id);
                } else {
                    remaining.put(item);
                }
            }
            prefs.edit().putString(KEY_ALARMS_JSON, remaining.toString()).apply();
        } catch (Exception ignored) {}
    }

    public static void cancelDeliveredForDoseKey(Context ctx, String doseKey) {
        if (doseKey == null || doseKey.isEmpty()) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        try {
            for (StatusBarNotification sbn : nm.getActiveNotifications()) {
                Notification n = sbn.getNotification();
                if (n != null && n.extras != null) {
                    if (doseKey.equals(n.extras.getString("doseKey"))) {
                        nm.cancel(sbn.getId());
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    public static void showNotification(Context ctx, JSONObject item) {
        ensureChannel(ctx);
        if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
            return;
        }

        int id = item.optInt("id", 1001);
        String title = item.optString("title", "Время приёма лекарства");
        String body = item.optString("body", "Откройте приложение, чтобы отметить приём.");
        boolean ongoing = item.optBoolean("ongoing", false);
        boolean autoCancel = item.optBoolean("autoCancel", true);
        String doseKey = item.optString("doseKey", "");
        String medicationId = item.optString("medicationId", "");

        Intent tapIntent = new Intent(ctx, MainActivity.class);
        tapIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        tapIntent.putExtra("med_alarm_payload", item.toString());
        PendingIntent tapPi = PendingIntent.getActivity(
            ctx,
            id,
            tapIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Bundle extras = new Bundle();
        extras.putString("doseKey", doseKey);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setColor(0xFF3E6B52)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(ongoing)
            .setAutoCancel(autoCancel)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .addExtras(extras)
            .setContentIntent(tapPi);

        if (item.optBoolean("silent", false)) {
            builder.setSilent(true);
        }

        if (!medicationId.isEmpty() && !"test-med".equals(medicationId)) {
            Intent takenIntent = new Intent(ctx, MedAlarmActionReceiver.class);
            takenIntent.setPackage(ctx.getPackageName());
            takenIntent.setAction("${APP_ID}.ACTION_TAKEN_" + id);
            takenIntent.putExtra("actionId", "TAKEN");
            takenIntent.putExtra("alarm_id", id);
            takenIntent.putExtra("alarm_json", item.toString());
            PendingIntent takenPi = PendingIntent.getBroadcast(
                ctx,
                id * 3 + 1,
                takenIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            String takenLabel = item.optString("takenActionLabel", "Выпила");
            if (takenLabel.isEmpty()) takenLabel = "Выпила";
            builder.addAction(0, takenLabel, takenPi);

            Intent snoozeIntent = new Intent(ctx, MedAlarmActionReceiver.class);
            snoozeIntent.setPackage(ctx.getPackageName());
            snoozeIntent.setAction("${APP_ID}.ACTION_SNOOZE_" + id);
            snoozeIntent.putExtra("actionId", "SNOOZE_15");
            snoozeIntent.putExtra("alarm_id", id);
            snoozeIntent.putExtra("alarm_json", item.toString());
            PendingIntent snoozePi = PendingIntent.getBroadcast(
                ctx,
                id * 3 + 2,
                snoozeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            builder.addAction(0, "Отложить 15 мин", snoozePi);
        }

        try {
            NotificationManagerCompat.from(ctx).notify(id, builder.build());
        } catch (SecurityException ignored) {}
    }

    public static void appendPendingAction(Context ctx, JSONObject actionObj) {
        SharedPreferences prefs = getPrefs(ctx);
        String raw = prefs.getString(KEY_PENDING_ACTIONS_JSON, "[]");
        try {
            JSONArray arr = new JSONArray(raw);
            arr.put(actionObj);
            prefs.edit().putString(KEY_PENDING_ACTIONS_JSON, arr.toString()).commit();
        } catch (Exception ignored) {}
    }

    public static void addAndScheduleAlarm(Context ctx, JSONObject item) {
        SharedPreferences prefs = getPrefs(ctx);
        String raw = prefs.getString(KEY_ALARMS_JSON, "[]");
        try {
            JSONArray arr = new JSONArray(raw);
            arr.put(item);
            prefs.edit().putString(KEY_ALARMS_JSON, arr.toString()).commit();
        } catch (Exception ignored) {}
        scheduleSingleAlarm(ctx, item);
    }
}
`;

const MED_ALARM_RECEIVER_JAVA = `package ${APP_ID};

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.PowerManager;
import org.json.JSONArray;
import org.json.JSONObject;

public class MedAlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wl = null;
        if (pm != null) {
            wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "${APP_ID}:MedAlarmWake");
            wl.acquire(6000L);
        }
        try {
            String rawJson = intent.getStringExtra("alarm_json");
            JSONObject item = null;
            if (rawJson != null && !rawJson.isEmpty()) {
                item = new JSONObject(rawJson);
            } else {
                int id = intent.getIntExtra("alarm_id", 0);
                String saved = MedAlarmHelper.getPrefs(context).getString(MedAlarmHelper.KEY_ALARMS_JSON, "[]");
                JSONArray arr = new JSONArray(saved);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject candidate = arr.optJSONObject(i);
                    if (candidate != null && candidate.optInt("id", 0) == id) {
                        item = candidate;
                        break;
                    }
                }
            }
            if (item != null) {
                MedAlarmHelper.showNotification(context, item);
                MedAlarmPlugin.dispatchForegroundAlarm(item);
            }
        } catch (Exception ignored) {
        } finally {
            if (wl != null && wl.isHeld()) {
                try {
                    wl.release();
                } catch (Exception ignored) {}
            }
        }
    }
}
`;

const MED_ALARM_ACTION_RECEIVER_JAVA = `package ${APP_ID};

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;

public class MedAlarmActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String actionId = intent.getStringExtra("actionId");
        int id = intent.getIntExtra("alarm_id", 0);
        String rawJson = intent.getStringExtra("alarm_json");
        if (actionId == null || rawJson == null) return;

        try {
            JSONObject item = new JSONObject(rawJson);
            String doseKey = item.optString("doseKey", "");

            NotificationManager nm = context.getSystemService(NotificationManager.class);
            if (nm != null && id != 0) {
                nm.cancel(id);
            }
            if (!doseKey.isEmpty()) {
                MedAlarmHelper.cancelDeliveredForDoseKey(context, doseKey);
                MedAlarmHelper.cancelAlarmsForDoseKey(context, doseKey);
            }

            JSONObject actionPayload = new JSONObject();
            actionPayload.put("actionId", actionId);
            actionPayload.put("medicationId", item.optString("medicationId", ""));
            actionPayload.put("medicationName", item.optString("medicationName", "Лекарство"));
            actionPayload.put("dosageLabel", item.optString("dosageLabel", ""));
            actionPayload.put("mealLabel", item.optString("mealLabel", ""));
            actionPayload.put("date", item.optString("date", ""));
            actionPayload.put("scheduledTime", item.optString("scheduledTime", ""));
            actionPayload.put("id", id);

            boolean deliveredLive = MedAlarmPlugin.dispatchForegroundAction(actionPayload);
            if (!deliveredLive) {
                if ("SNOOZE_15".equals(actionId)) {
                    long snoozeAt = System.currentTimeMillis() + 15L * 60L * 1000L;
                    int snoozeId = Math.abs((doseKey + "_native_snooze_" + (snoozeAt / 60000L)).hashCode()) % 80000000 + 100000;
                    JSONObject snoozeItem = new JSONObject(item.toString());
                    snoozeItem.put("id", snoozeId);
                    snoozeItem.put("fireAtTimestamp", snoozeAt);
                    snoozeItem.put("repeatAttempt", 0);
                    snoozeItem.put("title", "Напоминание после отсрочки: " + item.optString("medicationName", "Лекарство"));
                    snoozeItem.put("body", item.optString("dosageLabel", "") + " · Отложено на 15 мин");
                    MedAlarmHelper.addAndScheduleAlarm(context, snoozeItem);
                }
                MedAlarmHelper.appendPendingAction(context, actionPayload);
            }
        } catch (Exception ignored) {}
    }
}
`;

const MED_ALARM_BOOT_RECEIVER_JAVA = `package ${APP_ID};

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.UserManager;
import org.json.JSONArray;
import org.json.JSONObject;

public class MedAlarmBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        UserManager um = context.getSystemService(UserManager.class);
        if (um != null && !um.isUserUnlocked()) return;

        MedAlarmHelper.ensureChannel(context);
        String raw = MedAlarmHelper.getPrefs(context).getString(MedAlarmHelper.KEY_ALARMS_JSON, "[]");
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item != null) {
                    MedAlarmHelper.scheduleSingleAlarm(context, item);
                }
            }
        } catch (Exception ignored) {}
    }
}
`;

const MED_ALARM_PLUGIN_JAVA = `package ${APP_ID};

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "MedAlarm",
    permissions = {
        @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "display")
    }
)
public class MedAlarmPlugin extends Plugin {
    private static final Object LOCK = new Object();
    private static MedAlarmPlugin activeInstance;
    private static volatile boolean isForeground = false;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
        MedAlarmHelper.ensureChannel(getContext());
        if (getActivity() != null && getActivity().getIntent() != null) {
            handleOnNewIntent(getActivity().getIntent());
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        isForeground = true;
    }

    @Override
    protected void handleOnPause() {
        isForeground = false;
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        isForeground = false;
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent == null) return;
        String payload = intent.getStringExtra("med_alarm_payload");
        if (payload != null && !payload.isEmpty()) {
            intent.removeExtra("med_alarm_payload");
            try {
                JSObject obj = new JSObject(payload);
                notifyListeners("medAlarmTapped", obj, true);
            } catch (Exception ignored) {}
        }
    }

    public static void dispatchForegroundAlarm(JSONObject item) {
        MedAlarmPlugin inst = activeInstance;
        if (inst == null || !isForeground) return;
        try {
            JSObject obj = new JSObject(item.toString());
            inst.notifyListeners("medAlarmFired", obj, false);
        } catch (Exception ignored) {}
    }

    public static boolean dispatchForegroundAction(JSONObject actionObj) {
        MedAlarmPlugin inst = activeInstance;
        if (inst == null || !isForeground || inst.getBridge() == null || inst.getBridge().getWebView() == null) {
            return false;
        }
        try {
            JSObject obj = new JSObject(actionObj.toString());
            inst.notifyListeners("medAlarmAction", obj, true);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    @PluginMethod
    public void getDiagnostics(PluginCall call) {
        Context ctx = getContext();
        MedAlarmHelper.ensureChannel(ctx);

        boolean notificationsEnabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();
        String displayState = notificationsEnabled ? "granted" : "denied";
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            PermissionState st = getPermissionState("display");
            if (st == PermissionState.PROMPT) {
                displayState = notificationsEnabled ? "granted" : "prompt";
            } else if (st == PermissionState.DENIED) {
                displayState = notificationsEnabled ? "granted" : "denied";
            }
        }

        int channelImportance = -1;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm != null) {
                NotificationChannel ch = nm.getNotificationChannel(MedAlarmHelper.CHANNEL_ID);
                if (ch != null) {
                    channelImportance = ch.getImportance();
                }
            }
        }

        int scheduledCount = 0;
        long nextFireAt = 0L;
        try {
            JSONArray arr = new JSONArray(MedAlarmHelper.getPrefs(ctx).getString(MedAlarmHelper.KEY_ALARMS_JSON, "[]"));
            long now = System.currentTimeMillis();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject it = arr.optJSONObject(i);
                if (it != null) {
                    long ts = it.optLong("fireAtTimestamp", 0L);
                    if (ts > now - 5000L) {
                        scheduledCount++;
                        if (nextFireAt == 0L || ts < nextFireAt) {
                            nextFireAt = ts;
                        }
                    }
                }
            }
        } catch (Exception ignored) {}

        JSObject ret = new JSObject();
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        ret.put("manufacturer", Build.MANUFACTURER);
        ret.put("displayPermission", displayState);
        ret.put("notificationsEnabled", notificationsEnabled);
        ret.put("exactAlarmGranted", MedAlarmHelper.canScheduleExact(ctx));
        ret.put("ignoringBatteryOptimizations", MedAlarmHelper.isIgnoringBatteryOptimizations(ctx));
        ret.put("channelImportance", channelImportance);
        ret.put("scheduledCount", scheduledCount);
        ret.put("nextFireAt", nextFireAt);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || getPermissionState("display") == PermissionState.GRANTED) {
            getDiagnostics(call);
            return;
        }
        requestPermissionForAlias("display", call, "onPermissionResult");
    }

    @PermissionCallback
    private void onPermissionResult(PluginCall call) {
        getDiagnostics(call);
    }

    @PluginMethod
    public void requestExactAlarmSetting(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !MedAlarmHelper.canScheduleExact(getContext())) {
            try {
                Intent intent = new Intent(
                    Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                startActivityForResult(call, intent, "onSettingsReturn");
                return;
            } catch (Exception ignored) {}
        }
        getDiagnostics(call);
    }

    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        Context ctx = getContext();
        if (!MedAlarmHelper.isIgnoringBatteryOptimizations(ctx)) {
            try {
                Intent intent = new Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + ctx.getPackageName())
                );
                startActivityForResult(call, intent, "onSettingsReturn");
                return;
            } catch (Exception e) {
                try {
                    Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    startActivityForResult(call, fallback, "onSettingsReturn");
                    return;
                } catch (Exception ignored) {}
            }
        }
        getDiagnostics(call);
    }

    @PluginMethod
    public void openAppNotificationSettings(PluginCall call) {
        Context ctx = getContext();
        try {
            Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
            startActivityForResult(call, intent, "onSettingsReturn");
            return;
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + ctx.getPackageName())
                );
                startActivityForResult(call, fallback, "onSettingsReturn");
                return;
            } catch (Exception ignored) {}
        }
        getDiagnostics(call);
    }

    @ActivityCallback
    private void onSettingsReturn(PluginCall call, ActivityResult result) {
        getDiagnostics(call);
    }

    @PluginMethod
    public void scheduleBatch(PluginCall call) {
        Context ctx = getContext();
        synchronized (LOCK) {
            MedAlarmHelper.ensureChannel(ctx);
            MedAlarmHelper.cancelAllScheduledAlarms(ctx);

            JSArray resolvedKeys = call.getArray("resolvedDoseKeys");
            if (resolvedKeys != null) {
                for (int i = 0; i < resolvedKeys.length(); i++) {
                    String dk = resolvedKeys.optString(i, "");
                    if (!dk.isEmpty()) {
                        MedAlarmHelper.cancelDeliveredForDoseKey(ctx, dk);
                    }
                }
            }

            JSArray alarms = call.getArray("alarms");
            JSONArray toSave = new JSONArray();
            int scheduled = 0;
            if (alarms != null && NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
                for (int i = 0; i < alarms.length(); i++) {
                    JSONObject item = alarms.optJSONObject(i);
                    if (item == null) continue;
                    toSave.put(item);
                    MedAlarmHelper.scheduleSingleAlarm(ctx, item);
                    scheduled++;
                }
            }

            MedAlarmHelper.getPrefs(ctx)
                .edit()
                .putString(MedAlarmHelper.KEY_ALARMS_JSON, toSave.toString())
                .commit();

            JSObject ret = new JSObject();
            ret.put("scheduled", scheduled);
            ret.put("exactAlarmGranted", MedAlarmHelper.canScheduleExact(ctx));
            ret.put("notificationsEnabled", NotificationManagerCompat.from(ctx).areNotificationsEnabled());
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void sendInstantNotification(PluginCall call) {
        Context ctx = getContext();
        JSObject itemObj = call.getObject("item");
        if (itemObj == null) {
            call.reject("Missing notification item");
            return;
        }
        MedAlarmHelper.showNotification(ctx, itemObj);
        call.resolve();
    }

    @PluginMethod
    public void scheduleTestAlarm(PluginCall call) {
        Context ctx = getContext();
        JSObject itemObj = call.getObject("item");
        if (itemObj == null) {
            call.reject("Missing notification item");
            return;
        }
        MedAlarmHelper.ensureChannel(ctx);
        MedAlarmHelper.cancelSingleAlarm(ctx, MedAlarmHelper.TEST_ALARM_ID);
        MedAlarmHelper.scheduleSingleAlarm(ctx, itemObj);
        call.resolve();
    }

    @PluginMethod
    public void consumePendingActions(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = MedAlarmHelper.getPrefs(ctx);
        String raw = prefs.getString(MedAlarmHelper.KEY_PENDING_ACTIONS_JSON, "[]");
        prefs.edit().putString(MedAlarmHelper.KEY_PENDING_ACTIONS_JSON, "[]").commit();

        JSObject ret = new JSObject();
        try {
            JSArray arr = new JSArray(raw);
            ret.put("actions", arr);
        } catch (Exception e) {
            ret.put("actions", new JSArray());
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadWebBundle(PluginCall call) {
        String zipUrl = call.getString("zipUrl", "");
        String rawVersion = call.getString("version", "latest");
        if (zipUrl == null ||
            (!zipUrl.startsWith("https://github.com/") &&
             !zipUrl.startsWith("https://objects.githubusercontent.com/") &&
             !zipUrl.startsWith("https://release-assets.githubusercontent.com/"))) {
            call.reject("Недопустимый адрес обновления.");
            return;
        }
        String safeVersion = (rawVersion == null ? "latest" : rawVersion).replaceAll("[^a-zA-Z0-9._-]", "_");
        if (safeVersion.isEmpty()) safeVersion = "latest";
        final String versionTag = safeVersion;
        final Context ctx = getContext().getApplicationContext();

        java.util.concurrent.Executors.newSingleThreadExecutor().execute(() -> {
            java.io.File otaRoot = new java.io.File(ctx.getFilesDir(), "web_ota");
            java.io.File stagingDir = new java.io.File(otaRoot, "staging_" + versionTag);
            java.io.File activeDir = new java.io.File(otaRoot, "active_" + versionTag);
            java.io.File zipFile = new java.io.File(otaRoot, "bundle_" + versionTag + ".zip");

            try {
                deleteRecursive(stagingDir);
                if (!otaRoot.exists()) otaRoot.mkdirs();
                stagingDir.mkdirs();

                // Download ZIP following GitHub redirects manually up to 5 hops
                String currentUrl = zipUrl;
                java.net.HttpURLConnection conn = null;
                for (int hop = 0; hop < 5; hop++) {
                    java.net.URL url = new java.net.URL(currentUrl);
                    conn = (java.net.HttpURLConnection) url.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    int code = conn.getResponseCode();
                    if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null || loc.isEmpty()) {
                            throw new java.io.IOException("Empty redirect location");
                        }
                        currentUrl = loc;
                        continue;
                    }
                    if (code < 200 || code >= 300) {
                        conn.disconnect();
                        throw new java.io.IOException("HTTP status " + code);
                    }
                    break;
                }
                if (conn == null) throw new java.io.IOException("Connection failed");

                try (java.io.InputStream in = new java.io.BufferedInputStream(conn.getInputStream());
                     java.io.FileOutputStream out = new java.io.FileOutputStream(zipFile)) {
                    byte[] buf = new byte[8192];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                    }
                } finally {
                    conn.disconnect();
                }

                // Safely extract ZIP with Zip Slip guard
                String canonicalStaging = stagingDir.getCanonicalPath() + java.io.File.separator;
                try (java.util.zip.ZipInputStream zis = new java.util.zip.ZipInputStream(
                        new java.io.BufferedInputStream(new java.io.FileInputStream(zipFile)))) {
                    java.util.zip.ZipEntry entry;
                    byte[] buf = new byte[8192];
                    while ((entry = zis.getNextEntry()) != null) {
                        java.io.File outFile = new java.io.File(stagingDir, entry.getName());
                        String canonicalOut = outFile.getCanonicalPath();
                        if (!canonicalOut.startsWith(canonicalStaging)) {
                            throw new SecurityException("Blocked unsafe ZIP entry");
                        }
                        if (entry.isDirectory()) {
                            outFile.mkdirs();
                        } else {
                            java.io.File parent = outFile.getParentFile();
                            if (parent != null && !parent.exists()) parent.mkdirs();
                            try (java.io.FileOutputStream fos = new java.io.FileOutputStream(outFile)) {
                                int len;
                                while ((len = zis.read(buf)) > 0) {
                                    fos.write(buf, 0, len);
                                }
                            }
                        }
                        zis.closeEntry();
                    }
                } finally {
                    if (zipFile.exists()) zipFile.delete();
                }

                java.io.File indexFile = new java.io.File(stagingDir, "index.html");
                java.io.File assetsDir = new java.io.File(stagingDir, "assets");
                if (!indexFile.exists() || !assetsDir.isDirectory()) {
                    deleteRecursive(stagingDir);
                    call.reject("Архив обновления повреждён (нет index.html).");
                    return;
                }

                deleteRecursive(activeDir);
                if (!stagingDir.renameTo(activeDir)) {
                    deleteRecursive(stagingDir);
                    call.reject("Не удалось подготовить папку обновления.");
                    return;
                }

                // Clean up older active_* directories
                java.io.File[] children = otaRoot.listFiles();
                if (children != null) {
                    for (java.io.File f : children) {
                        if (f.isDirectory() && f.getName().startsWith("active_") && !f.getName().equals(activeDir.getName())) {
                            deleteRecursive(f);
                        }
                    }
                }

                JSObject ret = new JSObject();
                ret.put("path", activeDir.getAbsolutePath());
                ret.put("version", versionTag);
                call.resolve(ret);
            } catch (Exception e) {
                deleteRecursive(stagingDir);
                if (zipFile.exists()) zipFile.delete();
                call.reject("Не удалось загрузить обновление: " + e.getMessage());
            }
        });
    }

    private static void deleteRecursive(java.io.File target) {
        if (target == null || !target.exists()) return;
        if (target.isDirectory()) {
            java.io.File[] files = target.listFiles();
            if (files != null) {
                for (java.io.File child : files) {
                    deleteRecursive(child);
                }
            }
        }
        target.delete();
    }
}
`;

function main() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error(`AndroidManifest.xml not found at ${MANIFEST_PATH}`);
  }
  fs.mkdirSync(PACKAGE_DIR, { recursive: true });

  fs.writeFileSync(path.join(PACKAGE_DIR, 'MedAlarmHelper.java'), MED_ALARM_HELPER_JAVA);
  fs.writeFileSync(path.join(PACKAGE_DIR, 'MedAlarmReceiver.java'), MED_ALARM_RECEIVER_JAVA);
  fs.writeFileSync(
    path.join(PACKAGE_DIR, 'MedAlarmActionReceiver.java'),
    MED_ALARM_ACTION_RECEIVER_JAVA
  );
  fs.writeFileSync(
    path.join(PACKAGE_DIR, 'MedAlarmBootReceiver.java'),
    MED_ALARM_BOOT_RECEIVER_JAVA
  );
  fs.writeFileSync(path.join(PACKAGE_DIR, 'MedAlarmPlugin.java'), MED_ALARM_PLUGIN_JAVA);

  // Register MedAlarmPlugin in MainActivity.java BEFORE super.onCreate(savedInstanceState)
  // Also ensure APK upgrades clear stale OTA paths and broken OTA directories fall back cleanly.
  const mainActivityContent = `package ${APP_ID};

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        ensureSafeWebBundlePath();
        registerPlugin(MedAlarmPlugin.class);
        super.onCreate(savedInstanceState);
    }

    private void ensureSafeWebBundlePath() {
        try {
            SharedPreferences appPrefs = MedAlarmHelper.getPrefs(this);
            SharedPreferences capPrefs = getSharedPreferences("CapWebViewSettings", Context.MODE_PRIVATE);
            PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
            long currentCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? pi.getLongVersionCode()
                : pi.versionCode;
            long savedCode = appPrefs.getLong("last_apk_version_code", -1L);
            if (savedCode != currentCode) {
                capPrefs.edit().remove("serverBasePath").commit();
                appPrefs.edit().putLong("last_apk_version_code", currentCode).commit();
                deleteDir(new File(getFilesDir(), "web_ota"));
                return;
            }
            String customPath = capPrefs.getString("serverBasePath", null);
            if (customPath != null && !customPath.isEmpty() && !customPath.equals("public")) {
                File idx = new File(customPath, "index.html");
                if (!idx.exists()) {
                    capPrefs.edit().remove("serverBasePath").commit();
                }
            }
        } catch (Exception ignored) {}
    }

    private static void deleteDir(File dir) {
        if (dir == null || !dir.exists()) return;
        if (dir.isDirectory()) {
            File[] children = dir.listFiles();
            if (children != null) {
                for (File c : children) deleteDir(c);
            }
        }
        dir.delete();
    }
}
`;
  fs.writeFileSync(MAIN_ACTIVITY_PATH, mainActivityContent);

  // Patch AndroidManifest.xml permissions and receivers idempotently
  let xml = fs.readFileSync(MANIFEST_PATH, 'utf8');
  const perms = [
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.SCHEDULE_EXACT_ALARM',
    'android.permission.USE_EXACT_ALARM',
    'android.permission.WAKE_LOCK',
    'android.permission.RECEIVE_BOOT_COMPLETED',
    'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
  ];
  for (const perm of perms) {
    if (!xml.includes(perm)) {
      xml = xml.replace(
        '<application',
        `    <uses-permission android:name="${perm}" />\n\n    <application`
      );
    }
  }

  const receiversXml = `
        <receiver android:name=".MedAlarmReceiver" android:exported="false" />
        <receiver android:name=".MedAlarmActionReceiver" android:exported="false" />
        <receiver android:name=".MedAlarmBootReceiver" android:exported="false">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.LOCKED_BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            </intent-filter>
        </receiver>
    </application>`;

  if (!xml.includes('MedAlarmReceiver')) {
    xml = xml.replace('</application>', receiversXml);
  }
  fs.writeFileSync(MANIFEST_PATH, xml);

  // Stamp versionCode, versionName, and release signingConfigs into android/app/build.gradle
  if (fs.existsSync(GRADLE_PATH)) {
    let gradle = fs.readFileSync(GRADLE_PATH, 'utf8');
    if (process.env.APP_VERSION_CODE) {
      gradle = gradle.replace(
        /versionCode\s+\d+/,
        `versionCode ${process.env.APP_VERSION_CODE}`
      );
    }
    if (process.env.APP_VERSION) {
      gradle = gradle.replace(
        /versionName\s+"[^"]+"/,
        `versionName "${process.env.APP_VERSION}"`
      );
    }

    if (!gradle.includes('signingConfigs {')) {
      gradle = gradle.replace(
        /buildTypes\s*\{/,
        `signingConfigs {
        release {
            def ksPath = System.getenv("KEYSTORE_FILE")
            if (ksPath != null && file(ksPath).exists()) {
                storeFile file(ksPath)
                storePassword System.getenv("KEYSTORE_PASSWORD")
                keyAlias System.getenv("KEY_ALIAS")
                keyPassword System.getenv("KEY_PASSWORD")
            }
        }
    }

    buildTypes {`
      );
    }
    if (!gradle.includes('signingConfig signingConfigs.release')) {
      gradle = gradle.replace(
        /buildTypes\s*\{\s*release\s*\{/,
        `buildTypes {
        release {
            if (System.getenv("KEYSTORE_FILE")) {
                signingConfig signingConfigs.release
            }`
      );
    }
    fs.writeFileSync(GRADLE_PATH, gradle);
  }

  console.log('Successfully patched Android native MedAlarm + OTA + Release signing.');
}

main();
