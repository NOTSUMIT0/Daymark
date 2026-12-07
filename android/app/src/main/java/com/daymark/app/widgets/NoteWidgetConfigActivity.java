package com.daymark.app.widgets;

import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;

import com.daymark.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

public class NoteWidgetConfigActivity extends AppCompatActivity {
    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private String selectedFilterFolderId = "all";
    private String selectedCreateFolderId = "";
    private String selectedCreateFolderName = "Personal";

    private JSONArray folders = new JSONArray();
    private JSONArray notes = new JSONArray();

    private LinearLayout panelPick;
    private View panelCreate;
    private Button tabPick;
    private Button tabCreate;
    private LinearLayout folderChipsContainer;
    private LinearLayout createFoldersContainer;
    private LinearLayout notesListContainer;
    private EditText inputTitle;
    private EditText inputBody;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setResult(RESULT_CANCELED);
        setContentView(R.layout.activity_note_widget_config);

        Intent intent = getIntent();
        Bundle extras = intent != null ? intent.getExtras() : null;
        if (extras != null) {
            appWidgetId = extras.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        }
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }

        folders = WidgetStore.getFoldersArray(this);
        notes = WidgetStore.getMergedNotesArray(this);

        if (folders.length() > 0) {
            JSONObject first = folders.optJSONObject(0);
            if (first != null) {
                selectedCreateFolderId = first.optString("id", "");
                selectedCreateFolderName = first.optString("name", "Notes");
            }
        }

        panelPick = findViewById(R.id.config_panel_pick);
        panelCreate = findViewById(R.id.config_panel_create);
        tabPick = findViewById(R.id.config_tab_pick);
        tabCreate = findViewById(R.id.config_tab_create);
        folderChipsContainer = findViewById(R.id.config_folder_chips);
        createFoldersContainer = findViewById(R.id.config_create_folders);
        notesListContainer = findViewById(R.id.config_notes_list);
        inputTitle = findViewById(R.id.config_new_title);
        inputBody = findViewById(R.id.config_new_body);

        Button submitNewBtn = findViewById(R.id.config_create_submit);
        Button cancelBtn = findViewById(R.id.config_cancel_btn);

        tabPick.setOnClickListener(v -> switchTab(true));
        tabCreate.setOnClickListener(v -> switchTab(false));
        submitNewBtn.setOnClickListener(v -> handleCreateAndPin());
        cancelBtn.setOnClickListener(v -> finish());

        // If user has no notes yet, default directly to creating one
        if (notes.length() == 0) {
            switchTab(false);
        } else {
            switchTab(true);
        }

        renderFolderChips();
        renderCreateFolderChips();
        renderNotesList();
    }

    private void switchTab(boolean showPick) {
        panelPick.setVisibility(showPick ? View.VISIBLE : View.GONE);
        panelCreate.setVisibility(showPick ? View.GONE : View.VISIBLE);

        tabPick.setBackgroundResource(showPick ? R.drawable.widget_btn_primary : R.drawable.widget_btn_subtle);
        tabPick.setTextColor(getColor(showPick ? R.color.widget_white : R.color.widget_quiet));

        tabCreate.setBackgroundResource(showPick ? R.drawable.widget_btn_subtle : R.drawable.widget_btn_primary);
        tabCreate.setTextColor(getColor(showPick ? R.color.widget_quiet : R.color.widget_white));
    }

    private void renderFolderChips() {
        folderChipsContainer.removeAllViews();
        addChip(folderChipsContainer, "all", "All Notes", "all".equals(selectedFilterFolderId), id -> {
            selectedFilterFolderId = id;
            renderFolderChips();
            renderNotesList();
        });

        for (int i = 0; i < folders.length(); i++) {
            JSONObject f = folders.optJSONObject(i);
            if (f == null) continue;
            final String fid = f.optString("id", "");
            final String fname = f.optString("name", "Folder");
            addChip(folderChipsContainer, fid, fname, fid.equals(selectedFilterFolderId), id -> {
                selectedFilterFolderId = id;
                renderFolderChips();
                renderNotesList();
            });
        }
    }

    private void renderCreateFolderChips() {
        createFoldersContainer.removeAllViews();
        for (int i = 0; i < folders.length(); i++) {
            JSONObject f = folders.optJSONObject(i);
            if (f == null) continue;
            final String fid = f.optString("id", "");
            final String fname = f.optString("name", "Folder");
            addChip(createFoldersContainer, fid, fname, fid.equals(selectedCreateFolderId), id -> {
                selectedCreateFolderId = fid;
                selectedCreateFolderName = fname;
                renderCreateFolderChips();
            });
        }
    }

    private interface ChipClickListener {
        void onClick(String id);
    }

    private void addChip(LinearLayout parent, String id, String label, boolean active, ChipClickListener listener) {
        TextView chip = new TextView(this);
        chip.setText(label);
        chip.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f);
        chip.setTypeface(null, android.graphics.Typeface.BOLD);
        chip.setPadding(dp(14), dp(8), dp(14), dp(8));
        chip.setBackgroundResource(active ? R.drawable.widget_btn_primary : R.drawable.widget_bg_inner);
        chip.setTextColor(getColor(active ? R.color.widget_white : R.color.widget_quiet));

        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.setMarginEnd(dp(8));
        chip.setLayoutParams(lp);
        chip.setOnClickListener(v -> listener.onClick(id));
        parent.addView(chip);
    }

    private void renderNotesList() {
        notesListContainer.removeAllViews();
        int shown = 0;

        for (int i = 0; i < notes.length(); i++) {
            JSONObject n = notes.optJSONObject(i);
            if (n == null) continue;
            String folderId = n.optString("folderId", "");
            if (!"all".equals(selectedFilterFolderId) && !selectedFilterFolderId.equals(folderId)) {
                continue;
            }
            shown++;
            final String noteId = n.optString("id", "");
            String title = n.optString("title", "Untitled Note");
            String folderName = n.optString("folderName", "Notes");
            String body = cleanPreview(n.optString("content", ""));

            LinearLayout card = new LinearLayout(this);
            card.setOrientation(LinearLayout.VERTICAL);
            card.setBackgroundResource(R.drawable.widget_bg_inner);
            card.setPadding(dp(14), dp(12), dp(14), dp(12));
            LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            );
            cardLp.bottomMargin = dp(9);
            card.setLayoutParams(cardLp);

            TextView badgeTv = new TextView(this);
            badgeTv.setText(folderName.toUpperCase(Locale.US));
            badgeTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f);
            badgeTv.setTypeface(null, android.graphics.Typeface.BOLD);
            badgeTv.setTextColor(getColor(R.color.widget_accent));
            card.addView(badgeTv);

            TextView titleTv = new TextView(this);
            titleTv.setText(title);
            titleTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
            titleTv.setTypeface(android.graphics.Typeface.SERIF, android.graphics.Typeface.BOLD);
            titleTv.setTextColor(getColor(R.color.widget_ink));
            titleTv.setPadding(0, dp(3), 0, dp(3));
            card.addView(titleTv);

            if (!body.isEmpty()) {
                TextView bodyTv = new TextView(this);
                bodyTv.setText(body);
                bodyTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f);
                bodyTv.setTextColor(getColor(R.color.widget_quiet));
                bodyTv.setMaxLines(3);
                bodyTv.setEllipsize(TextUtils.TruncateAt.END);
                card.addView(bodyTv);
            }

            card.setOnClickListener(v -> finishWithNoteId(noteId));
            notesListContainer.addView(card);
        }

        if (shown == 0) {
            TextView empty = new TextView(this);
            empty.setText("No notes found in this folder. Switch to \"+ Write New Note\" to create one directly.");
            empty.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
            empty.setTextColor(getColor(R.color.widget_quiet));
            empty.setBackgroundResource(R.drawable.widget_bg_inner);
            empty.setPadding(dp(16), dp(20), dp(16), dp(20));
            notesListContainer.addView(empty);
        }
    }

    private void handleCreateAndPin() {
        String title = inputTitle.getText() != null ? inputTitle.getText().toString().trim() : "";
        String body = inputBody.getText() != null ? inputBody.getText().toString().trim() : "";

        if (title.isEmpty() && body.isEmpty()) {
            Toast.makeText(this, "Enter a note title or details", Toast.LENGTH_SHORT).show();
            return;
        }
        if (title.isEmpty()) {
            title = "Quick Widget Note";
        }

        String noteId = "note_w_" + System.currentTimeMillis();
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
        String iso = sdf.format(new Date());

        WidgetStore.addPendingNewNote(
            this,
            noteId,
            title,
            body,
            selectedCreateFolderId,
            selectedCreateFolderName,
            iso
        );
        finishWithNoteId(noteId);
    }

    private void finishWithNoteId(String noteId) {
        WidgetStore.setWidgetNoteId(this, appWidgetId, noteId);
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        NotesWidgetProvider.updateAppWidget(this, manager, appWidgetId);

        Intent resultValue = new Intent();
        resultValue.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        setResult(RESULT_OK, resultValue);
        finish();
    }

    private static String cleanPreview(String raw) {
        if (raw == null) return "";
        return raw
            .replaceAll("<br\\s*/?>", "\n")
            .replaceAll("</p>|</div>|</li>", "\n")
            .replaceAll("<[^>]*>", "")
            .replace("&nbsp;", " ")
            .replace("&amp;", "&")
            .replaceAll("\\s+", " ")
            .trim();
    }

    private int dp(int val) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, val, getResources().getDisplayMetrics()
        ));
    }
}
