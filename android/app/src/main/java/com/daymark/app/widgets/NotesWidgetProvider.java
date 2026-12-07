package com.daymark.app.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

import com.daymark.app.MainActivity;
import com.daymark.app.R;

import org.json.JSONObject;

public class NotesWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            WidgetStore.clearWidgetNoteId(context, appWidgetId);
        }
    }

    public static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        String noteId = WidgetStore.getWidgetNoteId(context, appWidgetId);
        RemoteViews views = buildRemoteViews(context, appWidgetId, noteId);
        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    public static RemoteViews buildRemoteViews(Context context, int appWidgetId, String noteId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_note);
        JSONObject note = WidgetStore.findNoteById(context, noteId);

        if (note != null) {
            String folder = note.optString("folderName", "NOTES");
            if (folder.isEmpty() || "All Notes".equalsIgnoreCase(folder)) folder = "NOTES";
            String title = note.optString("title", "Untitled Note");
            String body = cleanNotePreview(note.optString("content", ""));
            if (body.isEmpty()) {
                body = "Tap to write or edit this note...";
            }

            views.setTextViewText(R.id.widget_note_folder, folder);
            views.setTextViewText(R.id.widget_note_title, title);
            views.setTextViewText(R.id.widget_note_body, body);

            if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
                // Deep-link straight to this exact Note inside Daymark
                Intent openIntent = new Intent(context, MainActivity.class);
                openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                openIntent.putExtra("daymark_route", "note");
                openIntent.putExtra("daymark_note_id", noteId);
                PendingIntent openPi = PendingIntent.getActivity(
                    context,
                    40000 + appWidgetId,
                    openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                views.setOnClickPendingIntent(R.id.widget_note_root, openPi);
                views.setOnClickPendingIntent(R.id.widget_note_title, openPi);
                views.setOnClickPendingIntent(R.id.widget_note_body, openPi);
            }
        } else {
            views.setTextViewText(R.id.widget_note_folder, "NOTE");
            views.setTextViewText(R.id.widget_note_title, "Tap to Choose a Note");
            views.setTextViewText(
                R.id.widget_note_body,
                "Select a note from any folder or write a quick checklist to pin here."
            );

            if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
                Intent configIntent = new Intent(context, NoteWidgetConfigActivity.class);
                configIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
                configIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                PendingIntent configPi = PendingIntent.getActivity(
                    context,
                    40000 + appWidgetId,
                    configIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                views.setOnClickPendingIntent(R.id.widget_note_root, configPi);
            }
        }

        if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            // "Change" button always re-opens config for this specific widget instance
            Intent switchIntent = new Intent(context, NoteWidgetConfigActivity.class);
            switchIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
            switchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            PendingIntent switchPi = PendingIntent.getActivity(
                context,
                50000 + appWidgetId,
                switchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(R.id.widget_note_switch_btn, switchPi);
        }

        return views;
    }

    private static String cleanNotePreview(String raw) {
        if (raw == null) return "";
        String cleaned = raw
            .replaceAll("<br\\s*/?>", "\n")
            .replaceAll("<div>", "\n")
            .replaceAll("</p>|</div>|</li>", "\n")
            .replaceAll("<li[^>]*>", "• ")
            .replaceAll("<[^>]*>", "")
            .replace("&nbsp;", " ")
            .replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replaceAll("\\n{3,}", "\n\n")
            .trim();
        if (cleaned.length() > 380) {
            return cleaned.substring(0, 377) + "...";
        }
        return cleaned;
    }
}
