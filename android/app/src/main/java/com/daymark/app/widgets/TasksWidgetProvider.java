package com.daymark.app.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;

import com.daymark.app.MainActivity;
import com.daymark.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

public class TasksWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_COMPLETE_TASK = "com.daymark.app.widgets.ACTION_COMPLETE_TASK";
    public static final String EXTRA_TASK_ID = "extra_task_id";

    private static final int[] ROW_IDS = {
        R.id.task_row_1, R.id.task_row_2, R.id.task_row_3, R.id.task_row_4, R.id.task_row_5
    };
    private static final int[] CHECK_IDS = {
        R.id.task_check_1, R.id.task_check_2, R.id.task_check_3, R.id.task_check_4, R.id.task_check_5
    };
    private static final int[] TITLE_IDS = {
        R.id.task_title_1, R.id.task_title_2, R.id.task_title_3, R.id.task_title_4, R.id.task_title_5
    };
    private static final int[] TAG_IDS = {
        R.id.task_tag_1, R.id.task_tag_2, R.id.task_tag_3, R.id.task_tag_4, R.id.task_tag_5
    };

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_COMPLETE_TASK.equals(intent.getAction())) {
            String taskId = intent.getStringExtra(EXTRA_TASK_ID);
            if (taskId != null && !taskId.isEmpty()) {
                WidgetStore.markTaskCompletedFromWidget(context, taskId);
                AppWidgetManager mgr = AppWidgetManager.getInstance(context);
                int[] ids = mgr.getAppWidgetIds(new ComponentName(context, TasksWidgetProvider.class));
                for (int appWidgetId : ids) {
                    updateAppWidget(context, mgr, appWidgetId);
                }
            }
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
    }

    public static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_tasks);
        JSONArray tasks = WidgetStore.getTasksArray(context);
        int activeCount = tasks.length();

        views.setTextViewText(R.id.widget_tasks_count, activeCount + " active");

        // Header opens Tasks page
        views.setOnClickPendingIntent(R.id.widget_tasks_header, createOpenTasksIntent(context, 1001, false));
        // + button opens Tasks quick add
        views.setOnClickPendingIntent(R.id.widget_tasks_add_btn, createOpenTasksIntent(context, 1002, true));

        if (activeCount == 0) {
            views.setViewVisibility(R.id.widget_tasks_empty, View.VISIBLE);
            views.setOnClickPendingIntent(R.id.widget_tasks_empty, createOpenTasksIntent(context, 1003, true));
            for (int i = 0; i < ROW_IDS.length; i++) {
                views.setViewVisibility(ROW_IDS[i], View.GONE);
            }
        } else {
            views.setViewVisibility(R.id.widget_tasks_empty, View.GONE);
            for (int i = 0; i < ROW_IDS.length; i++) {
                if (i < activeCount) {
                    JSONObject task = tasks.optJSONObject(i);
                    String id = task != null ? task.optString("id", "") : "";
                    String title = task != null ? task.optString("title", "Untitled Task") : "Untitled Task";
                    String priority = task != null ? task.optString("priority", "med") : "med";
                    String status = task != null ? task.optString("status", "pending") : "pending";

                    views.setViewVisibility(ROW_IDS[i], View.VISIBLE);
                    views.setTextViewText(TITLE_IDS[i], title);

                    String tagText = "high".equalsIgnoreCase(priority)
                        ? "HIGH"
                        : "progress".equalsIgnoreCase(status)
                        ? "DOING"
                        : "low".equalsIgnoreCase(priority)
                        ? "LOW"
                        : "MED";
                    int tagColor = "high".equalsIgnoreCase(priority)
                        ? context.getResources().getColor(R.color.widget_accent, null)
                        : "progress".equalsIgnoreCase(status)
                        ? context.getResources().getColor(R.color.widget_green, null)
                        : context.getResources().getColor(R.color.widget_amber, null);

                    views.setTextViewText(TAG_IDS[i], tagText);
                    views.setTextColor(TAG_IDS[i], tagColor);
                    views.setImageViewResource(
                        CHECK_IDS[i],
                        "high".equalsIgnoreCase(priority)
                            ? R.drawable.widget_checkbox_high
                            : "low".equalsIgnoreCase(priority)
                            ? R.drawable.widget_checkbox_low
                            : R.drawable.widget_checkbox_med
                    );

                    // Checkbox action
                    Intent checkIntent = new Intent(context, TasksWidgetProvider.class);
                    checkIntent.setAction(ACTION_COMPLETE_TASK);
                    checkIntent.putExtra(EXTRA_TASK_ID, id);
                    PendingIntent checkPi = PendingIntent.getBroadcast(
                        context,
                        2000 + i + appWidgetId * 10,
                        checkIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    );
                    views.setOnClickPendingIntent(CHECK_IDS[i], checkPi);

                    // Row click opens app Tasks page
                    views.setOnClickPendingIntent(
                        ROW_IDS[i],
                        createOpenTasksIntent(context, 3000 + i + appWidgetId * 10, false)
                    );
                } else {
                    views.setViewVisibility(ROW_IDS[i], View.GONE);
                }
            }
        }

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    private static PendingIntent createOpenTasksIntent(Context context, int requestCode, boolean openAdd) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        intent.putExtra("daymark_route", "tasks");
        if (openAdd) {
            intent.putExtra("daymark_open_add", true);
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
