package com.daymark.app.widgets;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import com.daymark.app.MainActivity;
import com.daymark.app.R;

public class FocusAlarmReceiver extends BroadcastReceiver {
    private static final String CHANNEL_ID = "daymark_focus_alerts";

    @Override
    public void onReceive(Context context, Intent intent) {
        SharedPreferences p = WidgetStore.prefs(context);
        String focusTitle = p.getString(WidgetStore.KEY_FOCUS_TITLE, "Daily Main Focus");

        p.edit()
            .putBoolean(WidgetStore.KEY_FOCUS_RUNNING, false)
            .putLong(WidgetStore.KEY_FOCUS_END_MS, 0L)
            .putInt(WidgetStore.KEY_FOCUS_REMAINING_SEC, 0)
            .putBoolean(WidgetStore.KEY_FOCUS_DIRTY, true)
            .apply();

        FocusWidgetProvider.refreshAll(context);
        showCompletionNotification(context, focusTitle);
    }

    private void showCompletionNotification(Context context, String focusTitle) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "Focus Sprint Alerts",
                NotificationManager.IMPORTANCE_HIGH
            );
            ch.enableVibration(true);
            nm.createNotificationChannel(ch);
        }

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        openIntent.putExtra("daymark_route", "today");
        PendingIntent pi = PendingIntent.getActivity(
            context,
            99002,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_daymark)
            .setColor(0xFFDC8064)
            .setContentTitle("Focus Sprint Complete!")
            .setContentText("Time is up for \"" + focusTitle + "\".")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setContentIntent(pi);

        try {
            nm.notify(99002, builder.build());
        } catch (SecurityException ignored) {}
    }
}
