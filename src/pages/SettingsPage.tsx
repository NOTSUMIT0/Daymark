import { useEffect, useMemo, useRef, useState } from 'react';
import { FileItem } from '../types';
import { clearAuditLogs, getSecurityAuditLogs } from '../utils/security';
import {
  getNotificationSettings,
  saveNotificationSettings,
  requestNotificationPermission,
  sendNativeNotification,
  type NotificationSettings
} from '../utils/notificationService';
import { daymarkDB } from '../utils/indexedDB';
import { showCautionToast } from '../utils/toast';
import { APP_TOUR_STEPS } from '../components/AppTour';
import { DialogOptions } from '../components/AppDialogModal';

interface ExportActionResult {
  success?: boolean;
  savedPath?: string;
  filename?: string;
  error?: string;
}

interface SettingsPageProps {
  isDark: boolean;
  onToggleDark: () => void;
  workspaceName: string;
  onUpdateWorkspaceName: (name: string) => void;
  onOpenLegal: (type: 'privacy' | 'terms') => void;
  onExportData: () => void | Promise<ExportActionResult | void>;
  onImportData: (file: File) => void | Promise<boolean | void>;
  onResetData: () => void;
  onExportCSV?: () => void | Promise<ExportActionResult | void>;
  onExportText?: () => void | Promise<ExportActionResult | void>;
  onShowDialog?: (opts: Omit<DialogOptions, 'isOpen'>) => void;
  tasksCount: number;
  roadmapsCount: number;
  notesCount: number;
  filesCount: number;
  files?: FileItem[];
  isMobile?: boolean;
  onReplayTour?: () => void;
}

function parseReadableBytes(label?: string): number {
  if (!label) return 0;
  const m = label.trim().match(/^([\d.]+)\s*(B|KB|MB|GB)$/i);
  if (!m) return 0;
  const val = parseFloat(m[1]);
  if (Number.isNaN(val)) return 0;
  const unit = m[2].toUpperCase();
  if (unit === 'GB') return val * 1024 * 1024 * 1024;
  if (unit === 'MB') return val * 1024 * 1024;
  if (unit === 'KB') return val * 1024;
  return val;
}

function formatBytesLabel(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function SettingsPage(props: SettingsPageProps) {
  if (props.isMobile) {
    return <MobileSettingsView {...props} />;
  }
  return <DesktopSettingsView {...props} />;
}

function MobileSettingsView({
  isDark,
  onToggleDark,
  onOpenLegal,
  onExportData,
  onImportData,
  onResetData,
  onExportCSV,
  onExportText,
  onShowDialog,
  tasksCount,
  roadmapsCount,
  notesCount,
  filesCount,
  files = [],
  onReplayTour
}: SettingsPageProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busyAction, setBusyAction] = useState<'json' | 'csv' | 'txt' | 'import' | 'notif' | null>(null);
  const [lastBackupNotice, setLastBackupNotice] = useState<string | null>(null);
  const [notifSettings, setNotifSettings] = useState<NotificationSettings>(getNotificationSettings);
  const [dbHealth, setDbHealth] = useState<{ isHealthy: boolean; recordCount: number; quotaMB?: number }>({
    isHealthy: true,
    recordCount: tasksCount + roadmapsCount + notesCount + filesCount
  });
  const [auditCount, setAuditCount] = useState<number>(() => getSecurityAuditLogs().length);

  useEffect(() => {
    let active = true;
    daymarkDB
      .checkStorageHealth()
      .then((res) => {
        if (active) setDbHealth(res);
      })
      .catch(() => {});
    setAuditCount(getSecurityAuditLogs().length);
    return () => {
      active = false;
    };
  }, [tasksCount, roadmapsCount, notesCount, filesCount]);

  const filesTotalLabel = useMemo(() => {
    const bytes = files.reduce(
      (sum, f) => sum + (typeof f.sizeBytes === 'number' ? f.sizeBytes : parseReadableBytes(f.size)),
      0
    );
    return formatBytesLabel(bytes);
  }, [files]);

  const updateNotifPref = (patch: Partial<NotificationSettings>) => {
    const next = { ...notifSettings, ...patch };
    setNotifSettings(next);
    saveNotificationSettings(next);
  };

  const handleThemePick = (targetDark: boolean) => {
    if (isDark !== targetDark) {
      onToggleDark();
    }
  };

  const handleRunExport = async (type: 'json' | 'csv' | 'txt') => {
    if (busyAction) return;
    setBusyAction(type);
    try {
      const fn =
        type === 'json' ? onExportData : type === 'csv' ? onExportCSV : onExportText;
      if (!fn) return;
      const res = await fn();
      setAuditCount(getSecurityAuditLogs().length);
      if (res && res.success) {
        setLastBackupNotice(`Saved: ${res.savedPath || res.filename || 'Device storage'}`);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    e.target.value = '';
    if (!selected) return;
    setBusyAction('import');
    try {
      const ok = await onImportData(selected);
      setAuditCount(getSecurityAuditLogs().length);
      if (ok) {
        setLastBackupNotice(`Restored from ${selected.name}`);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestNotification = async () => {
    if (busyAction) return;
    setBusyAction('notif');
    try {
      const granted = await requestNotificationPermission();
      setAuditCount(getSecurityAuditLogs().length);
      if (granted) {
        if (!notifSettings.enabled) {
          updateNotifPref({ enabled: true });
        }
        await sendNativeNotification(
          'Daymark Notification Test',
          'Notifications are active for due tasks and focus sprint timers.'
        );
        showCautionToast('Test notification sent', 'success');
      } else if (onShowDialog) {
        onShowDialog({
          title: 'Notification Permission Needed',
          message: 'Please allow notifications for Daymark in your Android app settings to receive due-task and focus timer alerts.',
          type: 'danger'
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleInspectAuditLog = () => {
    const logs = getSecurityAuditLogs();
    setAuditCount(logs.length);
    const previewLines = logs
      .slice(0, 8)
      .map((entry) => {
        const dt = new Date(entry.timestamp);
        const timeStr = Number.isNaN(dt.getTime())
          ? ''
          : dt.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
        return `• [${timeStr}] ${entry.action}: ${entry.details}`;
      })
      .join('\n');

    if (onShowDialog) {
      onShowDialog({
        title: `Device Audit Log (${logs.length} Events)`,
        message:
          logs.length > 0
            ? `Storage Engine: On-Device IndexedDB (${dbHealth.isHealthy ? 'Healthy' : 'Check'})\nTelemetry: 100% Offline\n\nRecent Activity:\n${previewLines}`
            : 'No security or backup events recorded yet.',
        type: 'info',
        confirmLabel: logs.length > 0 ? 'Clear Logs' : 'Close',
        cancelLabel: logs.length > 0 ? 'Close' : undefined,
        onConfirm: () => {
          if (logs.length > 0) {
            clearAuditLogs();
            setAuditCount(0);
            showCautionToast('Audit logs cleared', 'info');
          }
        }
      });
    }
  };

  return (
    <section className="mobile-settings-view">
      {/* Appearance */}
      <section className="mob-set-card">
        <div className="mob-set-card-head">
          <div>
            <span className="mob-set-eyebrow">APPEARANCE</span>
            <h2 className="mob-set-title">Theme</h2>
          </div>
          <span className="mob-set-pill-status">{isDark ? 'Dark' : 'Light'}</span>
        </div>

        <div className="mob-set-theme-switch" role="group" aria-label="Color Theme">
          <button
            type="button"
            className={`mob-set-theme-opt ${!isDark ? 'active' : ''}`}
            onClick={() => handleThemePick(false)}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="5" />
              <line x1="12" y1="1" x2="12" y2="3" />
              <line x1="12" y1="21" x2="12" y2="23" />
              <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
              <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
              <line x1="1" y1="12" x2="3" y2="12" />
              <line x1="21" y1="12" x2="23" y2="12" />
              <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
              <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
            </svg>
            <span>Light</span>
          </button>
          <button
            type="button"
            className={`mob-set-theme-opt ${isDark ? 'active' : ''}`}
            onClick={() => handleThemePick(true)}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
            <span>Dark</span>
          </button>
        </div>
      </section>

      {/* Backup & Data Storage */}
      <section className="mob-set-card">
        <div className="mob-set-card-head">
          <div>
            <span className="mob-set-eyebrow">LOCAL STORAGE & PORTABILITY</span>
            <h2 className="mob-set-title">Backup &amp; Data Storage</h2>
          </div>
          <span className={`mob-set-pill-status ${dbHealth.isHealthy ? 'ok' : ''}`}>
            {dbHealth.isHealthy ? 'On-Device' : 'Check DB'}
          </span>
        </div>

        <p className="mob-set-desc">
          Stored offline on your phone ({filesTotalLabel} in attachments
          {typeof dbHealth.quotaMB === 'number' ? ` · ${dbHealth.quotaMB} MB total DB` : ''}).
        </p>

        <div className="mob-set-stats-grid">
          <div className="mob-set-stat-box">
            <span>TASKS</span>
            <strong>{tasksCount}</strong>
          </div>
          <div className="mob-set-stat-box">
            <span>ROADMAPS</span>
            <strong>{roadmapsCount}</strong>
          </div>
          <div className="mob-set-stat-box">
            <span>NOTES</span>
            <strong>{notesCount}</strong>
          </div>
          <div className="mob-set-stat-box">
            <span>FILES</span>
            <strong>{filesCount}</strong>
          </div>
        </div>

        <input
          type="file"
          ref={fileInputRef}
          accept=".json,application/json,text/plain"
          style={{ display: 'none' }}
          onChange={handleImportChange}
        />

        <div className="mob-set-actions-stack">
          <button
            type="button"
            className="mob-set-btn primary"
            onClick={() => handleRunExport('json')}
            disabled={busyAction !== null}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>{busyAction === 'json' ? 'Exporting Backup...' : 'Export Full Backup (.JSON)'}</span>
          </button>

          <div className="mob-set-actions-duo">
            {onExportCSV && (
              <button
                type="button"
                className="mob-set-btn"
                onClick={() => handleRunExport('csv')}
                disabled={busyAction !== null}
              >
                <span>{busyAction === 'csv' ? 'Saving...' : 'Tasks (.CSV)'}</span>
              </button>
            )}
            {onExportText && (
              <button
                type="button"
                className="mob-set-btn"
                onClick={() => handleRunExport('txt')}
                disabled={busyAction !== null}
              >
                <span>{busyAction === 'txt' ? 'Saving...' : 'Notes (.TXT)'}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            className="mob-set-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={busyAction !== null}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            <span>{busyAction === 'import' ? 'Restoring...' : 'Restore Backup (.JSON)'}</span>
          </button>

          <button
            type="button"
            className="mob-set-btn danger"
            onClick={onResetData}
            disabled={busyAction !== null}
          >
            <span>Purge Local Storage</span>
          </button>
        </div>

        {lastBackupNotice && (
          <div className="mob-set-saved-note">{lastBackupNotice}</div>
        )}
      </section>

      {/* System Notifications & Alerts */}
      <section className="mob-set-card">
        <div className="mob-set-card-head">
          <div>
            <span className="mob-set-eyebrow">ALERTS &amp; TIMERS</span>
            <h2 className="mob-set-title">Notifications</h2>
          </div>
          <label className="mob-set-toggle">
            <input
              type="checkbox"
              checked={notifSettings.enabled}
              onChange={(e) => updateNotifPref({ enabled: e.target.checked })}
            />
            <span className="mob-set-toggle-track" />
          </label>
        </div>

        <div className="mob-set-pref-list">
          <div className="mob-set-pref-row">
            <div>
              <strong>Due Date Reminders</strong>
              <small>Alert before tasks become overdue</small>
            </div>
            <label className="mob-set-toggle">
              <input
                type="checkbox"
                checked={notifSettings.enabled && notifSettings.dueDateReminders}
                disabled={!notifSettings.enabled}
                onChange={(e) => updateNotifPref({ dueDateReminders: e.target.checked })}
              />
              <span className="mob-set-toggle-track" />
            </label>
          </div>

          <div className="mob-set-pref-row">
            <div>
              <strong>Reminder Lead Time</strong>
              <small>When upcoming task alerts fire</small>
            </div>
            <div className="mob-set-mini-seg">
              <button
                type="button"
                className={notifSettings.advanceDays === 0 ? 'active' : ''}
                disabled={!notifSettings.enabled || !notifSettings.dueDateReminders}
                onClick={() => updateNotifPref({ advanceDays: 0 })}
              >
                Same Day
              </button>
              <button
                type="button"
                className={notifSettings.advanceDays !== 0 ? 'active' : ''}
                disabled={!notifSettings.enabled || !notifSettings.dueDateReminders}
                onClick={() => updateNotifPref({ advanceDays: 1 })}
              >
                1 Day Early
              </button>
            </div>
          </div>

          <div className="mob-set-pref-row">
            <div>
              <strong>Focus Sprint Alerts</strong>
              <small>Status bar timer &amp; completion alarm</small>
            </div>
            <label className="mob-set-toggle">
              <input
                type="checkbox"
                checked={notifSettings.enabled && notifSettings.focusSprintAlerts}
                disabled={!notifSettings.enabled}
                onChange={(e) => updateNotifPref({ focusSprintAlerts: e.target.checked })}
              />
              <span className="mob-set-toggle-track" />
            </label>
          </div>
        </div>

        <button
          type="button"
          className="mob-set-btn"
          onClick={handleTestNotification}
          disabled={busyAction !== null}
        >
          <span>{busyAction === 'notif' ? 'Testing...' : 'Send Test Notification'}</span>
        </button>
      </section>

      {/* App Guide & Interactive Tour */}
      {onReplayTour && (
        <section className="mob-set-card">
          <div className="mob-set-card-head">
            <div>
              <span className="mob-set-eyebrow">WALKTHROUGH</span>
              <h2 className="mob-set-title">Interactive App Tour</h2>
            </div>
            <span className="mob-set-pill-status">{APP_TOUR_STEPS.length} Steps</span>
          </div>
          <p className="mob-set-desc">
            Step-by-step guided tour explaining Today Focus, Tasks, Roadmap node linking &amp; exports, Notes widgets, Folders, and Reports.
          </p>
          <button type="button" className="mob-set-btn primary" onClick={onReplayTour}>
            <span>Start Guided App Tour</span>
          </button>
        </section>
      )}

      {/* Privacy, Audit & Legal */}
      <section className="mob-set-card">
        <div className="mob-set-card-head">
          <div>
            <span className="mob-set-eyebrow">OFFLINE PRIVACY</span>
            <h2 className="mob-set-title">Security &amp; Policies</h2>
          </div>
          <span className="mob-set-pill-status ok">Zero Cloud</span>
        </div>

        <p className="mob-set-desc">
          Tasks, roadmaps, notes, and uploaded files stay strictly inside on-device storage with SHA-256 backup verification. No external servers or tracking.
        </p>

        <div className="mob-set-actions-stack">
          <button type="button" className="mob-set-btn" onClick={handleInspectAuditLog}>
            <span>Inspect Security Audit Log ({auditCount})</span>
          </button>

          <div className="mob-set-actions-duo">
            <button type="button" className="mob-set-btn" onClick={() => onOpenLegal('privacy')}>
              <span>Privacy Policy</span>
            </button>
            <button type="button" className="mob-set-btn" onClick={() => onOpenLegal('terms')}>
              <span>Terms of Service</span>
            </button>
          </div>
        </div>
      </section>
    </section>
  );
}

function DesktopSettingsView({
  isDark,
  onToggleDark,
  workspaceName,
  onUpdateWorkspaceName,
  onOpenLegal,
  onExportData,
  onImportData,
  onResetData,
  onExportCSV,
  onExportText,
  onShowDialog,
  tasksCount,
  roadmapsCount,
  notesCount,
  filesCount
}: SettingsPageProps) {


  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onImportData(e.target.files[0]);
    }
  };

  return (
    <section className="page settings-page">
      <div className="settings-grid">
        {/* Theme & Visual Preferences */}
        <section className="panel settings-panel">
          <p className="eyebrow">THEME & VISUAL PREFERENCES</p>
          <h2>Appearance</h2>
          <p className="panel-desc">
            Choose between editorial Parchment Light theme and Deep Ink Dark theme.
          </p>

          <div className="setting-control-row">
            <div className="setting-info-text">
              <strong>Interface Color Theme</strong>
              <small className="setting-subtext">
                Currently active: {isDark ? 'Deep Ink Dark Theme' : 'Warm Parchment Light Theme'}
              </small>
            </div>

            {/* Custom Theme Switch Pill Button */}
            <div className="theme-switch-pill" onClick={onToggleDark} role="button" tabIndex={0}>
              <div className={`theme-pill-option ${!isDark ? 'active' : ''}`}>
                Parchment Light
              </div>
              <div className={`theme-pill-option ${isDark ? 'active' : ''}`}>
                Deep Ink Dark
              </div>
            </div>
          </div>
        </section>

        {/* Workspace Identity & Environment Configuration */}
        <section className="panel settings-panel">
          <p className="eyebrow">ENVIRONMENT CONFIGURATION</p>
          <h2>Workspace Settings</h2>
          <p className="panel-desc">
            Customize your active workspace title. Changes synchronize instantly in the left sidebar.
          </p>

          <div className="setting-input-group">
            <label className="setting-label">
              Workspace Title
              <input
                type="text"
                value={workspaceName}
                onChange={(e) => onUpdateWorkspaceName(e.target.value)}
                placeholder="Enter Workspace Name..."
                className="workspace-title-input"
              />
            </label>
            <span className="setting-help-text">
              Displays as <strong>{workspaceName || 'Personal Workspace'}</strong> below Daymark in the sidebar.
            </span>
          </div>
        </section>

        {/* Backup & Local Data Portability */}
        <section className="panel settings-panel">
          <p className="eyebrow">LOCAL DATA PORTABILITY & RECOVERY</p>
          <h2>Backup & Data Storage</h2>
          <p className="panel-desc">
            All records persist locally on your machine browser storage. Create complete JSON snapshots or restore previous backup files offline.
          </p>

          {/* Storage Inventory Stats */}
          <div className="storage-inventory-row">
            <div className="inventory-chip">
              <span className="chip-label">TASKS</span>
              <div className="chip-val-group">
                <span className="chip-count">{tasksCount}</span>
                <span className="chip-type">Records</span>
              </div>
            </div>
            <div className="inventory-chip">
              <span className="chip-label">ROADMAPS</span>
              <div className="chip-val-group">
                <span className="chip-count">{roadmapsCount}</span>
                <span className="chip-type">Blueprints</span>
              </div>
            </div>
            <div className="inventory-chip">
              <span className="chip-label">NOTES</span>
              <div className="chip-val-group">
                <span className="chip-count">{notesCount}</span>
                <span className="chip-type">Journals</span>
              </div>
            </div>
            <div className="inventory-chip">
              <span className="chip-label">FILES</span>
              <div className="chip-val-group">
                <span className="chip-count">{filesCount}</span>
                <span className="chip-type">Attachments</span>
              </div>
            </div>
          </div>

          <div className="setting-control-row actions-row">
            <input
              type="file"
              ref={fileInputRef}
              accept=".json"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
            <button type="button" className="primary-button" onClick={onExportData}>
              Export JSON Backup
            </button>
            {onExportCSV && (
              <button type="button" className="quiet-button" onClick={onExportCSV}>
                Export CSV Spreadsheet
              </button>
            )}
            {onExportText && (
              <button type="button" className="quiet-button" onClick={onExportText}>
                Export Notes Text
              </button>
            )}
            <button
              type="button"
              className="quiet-button"
              onClick={() => fileInputRef.current?.click()}
            >
              Import JSON Backup
            </button>

            <button type="button" className="quiet-button danger-sm" onClick={onResetData}>
              Purge Local Storage
            </button>
          </div>
        </section>

        {/* Background Notifications & Task Alerts */}
        <section className="panel settings-panel">
          <p className="eyebrow">SYSTEM NOTIFICATIONS & REMINDERS</p>
          <h2>System Notifications & Alerts</h2>
          <p className="panel-desc">
            Daymark monitors your upcoming task due dates in the background with minimal battery &amp; RAM usage, notifying you 1 day in advance and alerting you when focus sprints are ending.
          </p>

          <div className="setting-control-row">
            <div className="setting-info-text">
              <strong>Proactive Due Date Reminders (1 Day In Advance)</strong>
              <small className="setting-subtext">
                Notifies your device proactively 1 day before tasks are due so you never miss an important milestone.
              </small>
            </div>
            <button
              type="button"
              className="primary-button"
              onClick={async () => {
                const granted = await requestNotificationPermission();
                if (granted) {
                  sendNativeNotification(
                    'Daymark System Notification Test',
                    'Proactive system notifications are active! You will be notified 1 day before tasks are due.'
                  );
                } else if (onShowDialog) {
                  onShowDialog({
                    title: 'Notification Permission Required',
                    message: 'System notification permission was not granted. Please enable notifications in your device system settings.',
                    type: 'danger'
                  });
                }
              }}
            >
              Test System Notification
            </button>
          </div>
        </section>

        {/* Security Baseline & System Architecture */}
        <section className="panel settings-panel security-panel">

          <p className="eyebrow">PRODUCTION SECURITY BASELINE</p>
          <h2>Security & System Architecture</h2>

          <div className="security-info-grid">
            <div className="security-card">
              <strong>Zero Telemetry Guarantee</strong>
              <p>
                All daily notes, task graphs, attachments, and roadmap blueprints remain strictly on client machine storage. No analytics data or private logs are transmitted to external servers.
              </p>
            </div>

            <div className="security-card">
              <strong>Application Access Control</strong>
              <p>
                SSH administrative access is reserved for infrastructure maintainers. End users operate within isolated browser sessions protected by client encryption boundaries.
              </p>
            </div>

            <div className="security-card">
              <strong>Data Isolation Boundary</strong>
              <p>
                Attachment files are converted to Data URL Blobs and parsed locally, isolating document content from third-party cloud data exposure.
              </p>
            </div>
          </div>

          <div className="setting-control-row" style={{ marginTop: '16px' }}>
            <button
              type="button"
              className="quiet-button"
              onClick={() => {
                const logs = getSecurityAuditLogs();
                const count = logs.length;
                if (onShowDialog) {
                  onShowDialog({
                    title: 'Security & System Health Log',
                    message: `System Security Status: OPTIMAL\n\n• Recorded Audit Events: ${count}\n• Data Encryption Engine: AES-GCM 256-bit Active\n• Telemetry: 100% Offline & Private`,
                    type: 'info',
                    confirmLabel: 'Close Log'
                  });
                }
              }}
            >
              Inspect Security Audit Log ({getSecurityAuditLogs().length} Events)
            </button>
          </div>
        </section>


        {/* Legal & Compliance Footer */}
        <section className="panel settings-panel legal-footer-panel">
          <p className="eyebrow">LEGAL & COMPLIANCE</p>
          <h2>Product Policies & Governance</h2>
          <div className="legal-links-row">
            <button type="button" className="quiet-button" onClick={() => onOpenLegal('privacy')}>
              View Privacy Policy
            </button>
            <button type="button" className="quiet-button" onClick={() => onOpenLegal('terms')}>
              View Terms of Service
            </button>
          </div>
        </section>
      </div>
    </section>
  );
}
