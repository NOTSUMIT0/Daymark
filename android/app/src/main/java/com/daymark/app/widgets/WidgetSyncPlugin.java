package com.daymark.app.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.widget.RemoteViews;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

@CapacitorPlugin(name = "WidgetSync")
public class WidgetSyncPlugin extends Plugin {
    private JSObject pendingLaunchAction = null;

    @Override
    public void load() {
        super.load();
        if (getActivity() != null && getActivity().getIntent() != null) {
            extractLaunchAction(getActivity().getIntent(), false);
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent != null) {
            extractLaunchAction(intent, true);
        }
    }

    private void extractLaunchAction(Intent intent, boolean emitListener) {
        String route = intent.getStringExtra("daymark_route");
        if (route == null || route.isEmpty()) return;

        JSObject action = new JSObject();
        action.put("route", route);
        String noteId = intent.getStringExtra("daymark_note_id");
        if (noteId != null && !noteId.isEmpty()) {
            action.put("noteId", noteId);
        }
        if (intent.getBooleanExtra("daymark_open_add", false)) {
            action.put("openAdd", true);
        }

        // Clear consumed extras on the Intent so config changes don't replay stale route
        intent.removeExtra("daymark_route");
        intent.removeExtra("daymark_note_id");
        intent.removeExtra("daymark_open_add");

        pendingLaunchAction = action;
        if (emitListener) {
            notifyListeners("widgetLaunch", action, true);
        }
    }

    @PluginMethod
    public void getLaunchAction(PluginCall call) {
        JSObject result = new JSObject();
        if (pendingLaunchAction != null) {
            result.put("hasAction", true);
            result.put("action", pendingLaunchAction);
            pendingLaunchAction = null;
        } else {
            result.put("hasAction", false);
        }
        call.resolve(result);
    }

    @PluginMethod
    public void syncState(PluginCall call) {
        String tasksJson = call.getString("tasksJson", "[]");
        String notesJson = call.getString("notesJson", "[]");
        String foldersJson = call.getString("foldersJson", "[]");
        String focusTitle = call.getString("focusTitle", "Daily Main Focus");
        int focusTotalMinutes = call.getInt("focusTotalMinutes", 25);
        int focusRemainingSeconds = call.getInt("focusRemainingSeconds", 1500);
        boolean focusIsRunning = call.getBoolean("focusIsRunning", false);
        long focusEndTimeMs = call.getLong("focusEndTimeMs", 0L);
        boolean focusDone = call.getBoolean("focusDone", false);

        WidgetStore.saveSyncedState(
            getContext(),
            tasksJson,
            notesJson,
            foldersJson,
            focusTitle,
            focusTotalMinutes,
            focusRemainingSeconds,
            focusIsRunning,
            focusEndTimeMs,
            focusDone
        );

        call.resolve();
    }

    @PluginMethod
    public void consumePendingActions(PluginCall call) {
        SharedPreferences p = WidgetStore.prefs(getContext());
        JSObject ret = new JSObject();

        try {
            String rawCompleted = p.getString(WidgetStore.KEY_PENDING_COMPLETED_TASKS, "[]");
            ret.put("completedTaskIds", new JSArray(rawCompleted));
        } catch (Exception e) {
            ret.put("completedTaskIds", new JSArray());
        }

        try {
            String rawNewNotes = p.getString(WidgetStore.KEY_PENDING_NEW_NOTES, "[]");
            ret.put("newNotes", new JSArray(rawNewNotes));
        } catch (Exception e) {
            ret.put("newNotes", new JSArray());
        }

        boolean focusDirty = p.getBoolean(WidgetStore.KEY_FOCUS_DIRTY, false);
        ret.put("focusChanged", focusDirty);
        if (focusDirty) {
            boolean isRunning = p.getBoolean(WidgetStore.KEY_FOCUS_RUNNING, false);
            long endMs = p.getLong(WidgetStore.KEY_FOCUS_END_MS, 0L);
            int remSec = p.getInt(WidgetStore.KEY_FOCUS_REMAINING_SEC, 1500);
            if (isRunning && endMs > System.currentTimeMillis()) {
                remSec = Math.max(1, (int) Math.ceil((endMs - System.currentTimeMillis()) / 1000.0));
            } else if (isRunning && endMs <= System.currentTimeMillis()) {
                isRunning = false;
                remSec = 0;
            }
            ret.put("focusIsRunning", isRunning);
            ret.put("focusEndTimeMs", endMs);
            ret.put("focusRemainingSeconds", remSec);
            ret.put("focusDone", p.getBoolean(WidgetStore.KEY_FOCUS_DONE, false));
        }

        p.edit()
            .putString(WidgetStore.KEY_PENDING_COMPLETED_TASKS, "[]")
            .putString(WidgetStore.KEY_PENDING_NEW_NOTES, "[]")
            .putBoolean(WidgetStore.KEY_FOCUS_DIRTY, false)
            .apply();

        call.resolve(ret);
    }

    @PluginMethod
    public void getPinnedNoteWidgets(PluginCall call) {
        Context ctx = getContext();
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, NotesWidgetProvider.class));
        JSArray widgets = new JSArray();
        if (ids != null) {
            for (int id : ids) {
                JSObject w = new JSObject();
                w.put("appWidgetId", id);
                w.put("noteId", WidgetStore.getWidgetNoteId(ctx, id));
                widgets.put(w);
            }
        }
        boolean canPin = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && mgr.isRequestPinAppWidgetSupported();
        JSObject ret = new JSObject();
        ret.put("canPin", canPin);
        ret.put("widgets", widgets);
        call.resolve(ret);
    }

    @PluginMethod
    public void assignNoteToWidget(PluginCall call) {
        Integer appWidgetId = call.getInt("appWidgetId");
        String noteId = call.getString("noteId", "");
        if (appWidgetId == null || noteId.isEmpty()) {
            call.reject("Missing appWidgetId or noteId");
            return;
        }
        Context ctx = getContext();
        WidgetStore.setWidgetNoteId(ctx, appWidgetId, noteId);
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        NotesWidgetProvider.updateAppWidget(ctx, mgr, appWidgetId);
        call.resolve(new JSObject().put("success", true));
    }

    @PluginMethod
    public void pinNoteWidget(PluginCall call) {
        String noteId = call.getString("noteId", "");
        if (noteId.isEmpty()) {
            call.reject("Missing noteId");
            return;
        }
        Context ctx = getContext();
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || !mgr.isRequestPinAppWidgetSupported()) {
            call.resolve(new JSObject().put("supported", false).put("requested", false));
            return;
        }

        WidgetStore.setLastRequestedPinNoteId(ctx, noteId);

        Intent callbackIntent = new Intent(ctx, NotePinCallbackReceiver.class);
        callbackIntent.putExtra(NotePinCallbackReceiver.EXTRA_PINNED_NOTE_ID, noteId);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_MUTABLE;
        }
        PendingIntent successCallback = PendingIntent.getBroadcast(
            ctx,
            (int) (System.currentTimeMillis() & 0x7FFFFFFF),
            callbackIntent,
            flags
        );

        Bundle extras = new Bundle();
        RemoteViews preview = NotesWidgetProvider.buildRemoteViews(ctx, AppWidgetManager.INVALID_APPWIDGET_ID, noteId);
        extras.putParcelable(AppWidgetManager.EXTRA_APPWIDGET_PREVIEW, preview);

        boolean requested = mgr.requestPinAppWidget(
            new ComponentName(ctx, NotesWidgetProvider.class),
            extras,
            successCallback
        );
        call.resolve(new JSObject().put("supported", true).put("requested", requested));
    }
}
