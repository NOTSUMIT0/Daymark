package com.daymark.app.widgets;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

public final class WidgetStore {
    public static final String PREFS_NAME = "daymark_widget_store";

    public static final String KEY_TASKS_JSON = "tasks_json";
    public static final String KEY_NOTES_JSON = "notes_json";
    public static final String KEY_FOLDERS_JSON = "folders_json";

    public static final String KEY_FOCUS_TITLE = "focus_title";
    public static final String KEY_FOCUS_TOTAL_MIN = "focus_total_minutes";
    public static final String KEY_FOCUS_REMAINING_SEC = "focus_remaining_seconds";
    public static final String KEY_FOCUS_RUNNING = "focus_is_running";
    public static final String KEY_FOCUS_END_MS = "focus_end_time_ms";
    public static final String KEY_FOCUS_DONE = "focus_done";
    public static final String KEY_FOCUS_DIRTY = "focus_dirty";

    public static final String KEY_PENDING_COMPLETED_TASKS = "pending_completed_tasks";
    public static final String KEY_PENDING_NEW_NOTES = "pending_new_notes";
    public static final String KEY_LAST_PIN_NOTE_ID = "last_pin_note_id";
    public static final String PREFIX_WIDGET_NOTE = "widget_note_";

    private WidgetStore() {}

    public static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void saveSyncedState(
            Context context,
            String tasksJson,
            String notesJson,
            String foldersJson,
            String focusTitle,
            int focusTotalMinutes,
            int focusRemainingSeconds,
            boolean focusIsRunning,
            long focusEndTimeMs,
            boolean focusDone
    ) {
        SharedPreferences p = prefs(context);
        SharedPreferences.Editor ed = p.edit();
        ed.putString(KEY_TASKS_JSON, tasksJson != null ? tasksJson : "[]");
        ed.putString(KEY_NOTES_JSON, notesJson != null ? notesJson : "[]");
        ed.putString(KEY_FOLDERS_JSON, foldersJson != null ? foldersJson : "[]");

        // Preserve any pending native widget focus change not yet consumed by JS
        if (!p.getBoolean(KEY_FOCUS_DIRTY, false)) {
            ed.putString(KEY_FOCUS_TITLE, focusTitle != null && !focusTitle.isEmpty() ? focusTitle : "Daily Main Focus");
            ed.putInt(KEY_FOCUS_TOTAL_MIN, Math.max(1, focusTotalMinutes));
            ed.putInt(KEY_FOCUS_REMAINING_SEC, Math.max(0, focusRemainingSeconds));
            ed.putBoolean(KEY_FOCUS_RUNNING, focusIsRunning);
            ed.putLong(KEY_FOCUS_END_MS, focusEndTimeMs);
            ed.putBoolean(KEY_FOCUS_DONE, focusDone);
        }

        ed.apply();
        updateAllWidgets(context);
    }

    public static Set<String> getPendingCompletedTaskIds(Context context) {
        Set<String> set = new HashSet<>();
        try {
            String raw = prefs(context).getString(KEY_PENDING_COMPLETED_TASKS, "[]");
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                String id = arr.optString(i, "");
                if (!id.isEmpty()) set.add(id);
            }
        } catch (Exception ignored) {}
        return set;
    }

    public static void markTaskCompletedFromWidget(Context context, String taskId) {
        if (taskId == null || taskId.isEmpty()) return;
        try {
            SharedPreferences p = prefs(context);
            JSONArray pending = new JSONArray(p.getString(KEY_PENDING_COMPLETED_TASKS, "[]"));
            boolean exists = false;
            for (int i = 0; i < pending.length(); i++) {
                if (taskId.equals(pending.optString(i))) {
                    exists = true;
                    break;
                }
            }
            if (!exists) {
                pending.put(taskId);
            }

            // Also remove immediately from cached active tasks list so widget UI updates right away
            JSONArray currentTasks = new JSONArray(p.getString(KEY_TASKS_JSON, "[]"));
            JSONArray filtered = new JSONArray();
            for (int i = 0; i < currentTasks.length(); i++) {
                JSONObject obj = currentTasks.optJSONObject(i);
                if (obj != null && !taskId.equals(obj.optString("id"))) {
                    filtered.put(obj);
                }
            }

            p.edit()
                .putString(KEY_PENDING_COMPLETED_TASKS, pending.toString())
                .putString(KEY_TASKS_JSON, filtered.toString())
                .apply();
        } catch (Exception ignored) {}
    }

    public static JSONArray getTasksArray(Context context) {
        try {
            String raw = prefs(context).getString(KEY_TASKS_JSON, "[]");
            JSONArray all = new JSONArray(raw);
            Set<String> pendingDone = getPendingCompletedTaskIds(context);
            if (pendingDone.isEmpty()) return all;

            JSONArray filtered = new JSONArray();
            for (int i = 0; i < all.length(); i++) {
                JSONObject item = all.optJSONObject(i);
                if (item != null && !pendingDone.contains(item.optString("id"))) {
                    filtered.put(item);
                }
            }
            return filtered;
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static JSONArray getFoldersArray(Context context) {
        try {
            String raw = prefs(context).getString(KEY_FOLDERS_JSON, "[]");
            JSONArray arr = new JSONArray(raw);
            return arr;
        } catch (Exception ignored) {}
        return new JSONArray();
    }

    public static JSONArray getMergedNotesArray(Context context) {
        JSONArray merged = new JSONArray();
        Set<String> seenIds = new HashSet<>();
        SharedPreferences p = prefs(context);
        try {
            JSONArray pendingNew = new JSONArray(p.getString(KEY_PENDING_NEW_NOTES, "[]"));
            for (int i = 0; i < pendingNew.length(); i++) {
                JSONObject obj = pendingNew.optJSONObject(i);
                if (obj != null) {
                    String id = obj.optString("id");
                    if (!id.isEmpty() && !seenIds.contains(id)) {
                        seenIds.add(id);
                        merged.put(obj);
                    }
                }
            }
        } catch (Exception ignored) {}
        try {
            JSONArray synced = new JSONArray(p.getString(KEY_NOTES_JSON, "[]"));
            for (int i = 0; i < synced.length(); i++) {
                JSONObject obj = synced.optJSONObject(i);
                if (obj != null) {
                    String id = obj.optString("id");
                    if (!id.isEmpty() && !seenIds.contains(id)) {
                        seenIds.add(id);
                        merged.put(obj);
                    }
                }
            }
        } catch (Exception ignored) {}
        return merged;
    }

    public static void addPendingNewNote(
            Context context,
            String id,
            String title,
            String content,
            String folderId,
            String folderName,
            String createdAtIso
    ) {
        try {
            SharedPreferences p = prefs(context);
            JSONArray pending = new JSONArray(p.getString(KEY_PENDING_NEW_NOTES, "[]"));
            JSONObject note = new JSONObject();
            note.put("id", id);
            note.put("title", title);
            note.put("content", content);
            note.put("folderId", folderId != null ? folderId : "");
            note.put("folderName", folderName != null ? folderName : "Notes");
            note.put("updatedAt", createdAtIso);
            pending.put(note);
            p.edit().putString(KEY_PENDING_NEW_NOTES, pending.toString()).apply();
        } catch (Exception ignored) {}
    }

    public static JSONObject findNoteById(Context context, String noteId) {
        if (noteId == null || noteId.isEmpty()) return null;
        JSONArray notes = getMergedNotesArray(context);
        for (int i = 0; i < notes.length(); i++) {
            JSONObject n = notes.optJSONObject(i);
            if (n != null && noteId.equals(n.optString("id"))) {
                return n;
            }
        }
        return null;
    }

    public static void setWidgetNoteId(Context context, int appWidgetId, String noteId) {
        prefs(context).edit().putString(PREFIX_WIDGET_NOTE + appWidgetId, noteId).apply();
    }

    public static String getWidgetNoteId(Context context, int appWidgetId) {
        return prefs(context).getString(PREFIX_WIDGET_NOTE + appWidgetId, "");
    }

    public static void clearWidgetNoteId(Context context, int appWidgetId) {
        prefs(context).edit().remove(PREFIX_WIDGET_NOTE + appWidgetId).apply();
    }

    public static void setLastRequestedPinNoteId(Context context, String noteId) {
        prefs(context).edit().putString(KEY_LAST_PIN_NOTE_ID, noteId != null ? noteId : "").apply();
    }

    public static String consumeLastRequestedPinNoteId(Context context) {
        SharedPreferences p = prefs(context);
        String val = p.getString(KEY_LAST_PIN_NOTE_ID, "");
        if (!val.isEmpty()) {
            p.edit().remove(KEY_LAST_PIN_NOTE_ID).apply();
        }
        return val;
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;

        int[] taskIds = manager.getAppWidgetIds(new ComponentName(context, TasksWidgetProvider.class));
        if (taskIds != null && taskIds.length > 0) {
            Intent intent = new Intent(context, TasksWidgetProvider.class);
            intent.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
            intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, taskIds);
            context.sendBroadcast(intent);
        }

        int[] noteIds = manager.getAppWidgetIds(new ComponentName(context, NotesWidgetProvider.class));
        if (noteIds != null && noteIds.length > 0) {
            Intent intent = new Intent(context, NotesWidgetProvider.class);
            intent.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
            intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, noteIds);
            context.sendBroadcast(intent);
        }

        int[] focusIds = manager.getAppWidgetIds(new ComponentName(context, FocusWidgetProvider.class));
        if (focusIds != null && focusIds.length > 0) {
            Intent intent = new Intent(context, FocusWidgetProvider.class);
            intent.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
            intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, focusIds);
            context.sendBroadcast(intent);
        }
    }
}
