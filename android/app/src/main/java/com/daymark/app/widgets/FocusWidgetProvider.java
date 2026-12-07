package com.daymark.app.widgets;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

import com.daymark.app.MainActivity;
import com.daymark.app.R;

import java.util.Locale;

public class FocusWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_TOGGLE_FOCUS = "com.daymark.app.widgets.ACTION_TOGGLE_FOCUS";
    public static final String ACTION_RESET_FOCUS = "com.daymark.app.widgets.ACTION_RESET_FOCUS";
    public static final String ACTION_ADD_FIVE_MIN = "com.daymark.app.widgets.ACTION_ADD_FIVE_MIN";

    private static final int ALARM_REQUEST_CODE = 77011;

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (ACTION_TOGGLE_FOCUS.equals(action)) {
            handleToggleFocus(context);
        } else if (ACTION_RESET_FOCUS.equals(action)) {
            handleResetFocus(context);
        } else if (ACTION_ADD_FIVE_MIN.equals(action)) {
            handleAddFiveMinutes(context);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
    }

    private void handleToggleFocus(Context context) {
        SharedPreferences p = WidgetStore.prefs(context);
        int totalMin = Math.max(1, p.getInt(WidgetStore.KEY_FOCUS_TOTAL_MIN, 25));
        int remainingSec = Math.max(0, p.getInt(WidgetStore.KEY_FOCUS_REMAINING_SEC, totalMin * 60));
        boolean isRunning = p.getBoolean(WidgetStore.KEY_FOCUS_RUNNING, false);
        long endMs = p.getLong(WidgetStore.KEY_FOCUS_END_MS, 0L);
        long now = System.currentTimeMillis();

        if (isRunning && endMs > now) {
            // Pause
            int rem = Math.max(1, (int) Math.ceil((endMs - now) / 1000.0));
            p.edit()
                .putBoolean(WidgetStore.KEY_FOCUS_RUNNING, false)
                .putLong(WidgetStore.KEY_FOCUS_END_MS, 0L)
                .putInt(WidgetStore.KEY_FOCUS_REMAINING_SEC, rem)
                .putBoolean(WidgetStore.KEY_FOCUS_DIRTY, true)
                .apply();
            cancelAlarm(context);
        } else {
            // Start / Resume
            if (remainingSec <= 0) {
                remainingSec = totalMin * 60;
            }
            long nextEnd = now + (remainingSec * 1000L);
            p.edit()
                .putBoolean(WidgetStore.KEY_FOCUS_RUNNING, true)
                .putLong(WidgetStore.KEY_FOCUS_END_MS, nextEnd)
                .putInt(WidgetStore.KEY_FOCUS_REMAINING_SEC, remainingSec)
                .putBoolean(WidgetStore.KEY_FOCUS_DONE, false)
                .putBoolean(WidgetStore.KEY_FOCUS_DIRTY, true)
                .apply();
            scheduleAlarm(context, nextEnd);
        }
        refreshAll(context);
    }

    private void handleResetFocus(Context context) {
        SharedPreferences p = WidgetStore.prefs(context);
        int totalMin = Math.max(1, p.getInt(WidgetStore.KEY_FOCUS_TOTAL_MIN, 25));
        p.edit()
            .putBoolean(WidgetStore.KEY_FOCUS_RUNNING, false)
            .putLong(WidgetStore.KEY_FOCUS_END_MS, 0L)
            .putInt(WidgetStore.KEY_FOCUS_REMAINING_SEC, totalMin * 60)
            .putBoolean(WidgetStore.KEY_FOCUS_DONE, false)
            .putBoolean(WidgetStore.KEY_FOCUS_DIRTY, true)
            .apply();
        cancelAlarm(context);
        refreshAll(context);
    }

    private void handleAddFiveMinutes(Context context) {
        SharedPreferences p = WidgetStore.prefs(context);
        int totalMin = Math.max(1, p.getInt(WidgetStore.KEY_FOCUS_TOTAL_MIN, 25));
        boolean isRunning = p.getBoolean(WidgetStore.KEY_FOCUS_RUNNING, false);
        long endMs = p.getLong(WidgetStore.KEY_FOCUS_END_MS, 0L);
        long now = System.currentTimeMillis();

        if (isRunning && endMs > now) {
            long nextEnd = endMs + 300_000L;
            int rem = Math.max(1, (int) Math.ceil((nextEnd - now) / 1000.0));
            p.edit()
                .putLong(WidgetStore.KEY_FOCUS_END_MS, nextEnd)
                .putInt(WidgetStore.KEY_FOCUS_REMAINING_SEC, rem)
                .putBoolean(WidgetStore.KEY_FOCUS_DIRTY, true)
                .apply();
            scheduleAlarm(context, nextEnd);
        } else {
            int baseSec = Math.max(0, p.getInt(WidgetStore.KEY_FOCUS_REMAINING_SEC, totalMin * 60));
            p.edit()
                .putInt(WidgetStore.KEY_FOCUS_REMAINING_SEC, baseSec + 300)
                .putBoolean(WidgetStore.KEY_FOCUS_DIRTY, true)
                .apply();
        }
        refreshAll(context);
    }

    public static void scheduleAlarm(Context context, long triggerAtMillis) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = getAlarmPendingIntent(context);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
        } else {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
        }
    }

    public static void cancelAlarm(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.cancel(getAlarmPendingIntent(context));
    }

    private static PendingIntent getAlarmPendingIntent(Context context) {
        Intent intent = new Intent(context, FocusAlarmReceiver.class);
        return PendingIntent.getBroadcast(
            context,
            ALARM_REQUEST_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static void refreshAll(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, FocusWidgetProvider.class));
        for (int appWidgetId : ids) {
            updateAppWidget(context, mgr, appWidgetId);
        }
    }

    public static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_focus);
        SharedPreferences p = WidgetStore.prefs(context);

        String title = p.getString(WidgetStore.KEY_FOCUS_TITLE, "Set Daily Main Focus");
        int totalMin = Math.max(1, p.getInt(WidgetStore.KEY_FOCUS_TOTAL_MIN, 25));
        int remainingSec = Math.max(0, p.getInt(WidgetStore.KEY_FOCUS_REMAINING_SEC, totalMin * 60));
        boolean isRunning = p.getBoolean(WidgetStore.KEY_FOCUS_RUNNING, false);
        long endMs = p.getLong(WidgetStore.KEY_FOCUS_END_MS, 0L);
        boolean focusDone = p.getBoolean(WidgetStore.KEY_FOCUS_DONE, false);
        long now = System.currentTimeMillis();

        views.setTextViewText(R.id.widget_focus_title, title);

        if (isRunning && endMs > now) {
            long remMs = endMs - now;
            views.setViewVisibility(R.id.widget_focus_chronometer, View.VISIBLE);
            views.setViewVisibility(R.id.widget_focus_timer_static, View.GONE);
            views.setChronometerCountDown(R.id.widget_focus_chronometer, true);
            views.setChronometer(
                R.id.widget_focus_chronometer,
                SystemClock.elapsedRealtime() + remMs,
                "%s",
                true
            );
            views.setTextViewText(R.id.widget_focus_badge, "RUNNING");
            views.setTextColor(R.id.widget_focus_badge, context.getResources().getColor(R.color.widget_green, null));
            views.setTextViewText(R.id.widget_focus_toggle_btn, "Pause");
        } else {
            if (isRunning && endMs <= now) {
                isRunning = false;
                remainingSec = 0;
                p.edit()
                    .putBoolean(WidgetStore.KEY_FOCUS_RUNNING, false)
                    .putInt(WidgetStore.KEY_FOCUS_REMAINING_SEC, 0)
                    .apply();
            }
            views.setViewVisibility(R.id.widget_focus_chronometer, View.GONE);
            views.setViewVisibility(R.id.widget_focus_timer_static, View.VISIBLE);
            int mins = remainingSec / 60;
            int secs = remainingSec % 60;
            views.setTextViewText(
                R.id.widget_focus_timer_static,
                String.format(Locale.US, "%02d:%02d", mins, secs)
            );
            String badge = focusDone ? "DONE" : (remainingSec < totalMin * 60 && remainingSec > 0 ? "PAUSED" : "READY");
            views.setTextViewText(R.id.widget_focus_badge, badge);
            views.setTextColor(
                R.id.widget_focus_badge,
                context.getResources().getColor(focusDone ? R.color.widget_green : R.color.widget_accent, null)
            );
            views.setTextViewText(R.id.widget_focus_toggle_btn, "Start");
        }

        // Open Today page when tapping card
        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        openIntent.putExtra("daymark_route", "today");
        PendingIntent openPi = PendingIntent.getActivity(
            context,
            70001,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_focus_root, openPi);
        views.setOnClickPendingIntent(R.id.widget_focus_title, openPi);

        // Button broadcasts
        views.setOnClickPendingIntent(
            R.id.widget_focus_toggle_btn,
            createActionPi(context, ACTION_TOGGLE_FOCUS, 71001)
        );
        views.setOnClickPendingIntent(
            R.id.widget_focus_add5_btn,
            createActionPi(context, ACTION_ADD_FIVE_MIN, 71002)
        );
        views.setOnClickPendingIntent(
            R.id.widget_focus_reset_btn,
            createActionPi(context, ACTION_RESET_FOCUS, 71003)
        );

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    private static PendingIntent createActionPi(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, FocusWidgetProvider.class);
        intent.setAction(action);
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
