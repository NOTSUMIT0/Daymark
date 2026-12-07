package com.daymark.app.widgets;

import android.appwidget.AppWidgetManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class NotePinCallbackReceiver extends BroadcastReceiver {
    public static final String EXTRA_PINNED_NOTE_ID = "pinned_note_id";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        int appWidgetId = intent.getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID
        );
        String noteId = intent.getStringExtra(EXTRA_PINNED_NOTE_ID);
        if (noteId == null || noteId.isEmpty()) {
            noteId = WidgetStore.consumeLastRequestedPinNoteId(context);
        }

        if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID && noteId != null && !noteId.isEmpty()) {
            WidgetStore.setWidgetNoteId(context, appWidgetId, noteId);
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            NotesWidgetProvider.updateAppWidget(context, manager, appWidgetId);
        }
    }
}
