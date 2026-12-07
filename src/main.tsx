import { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './roadmap.css';
import './desktop/desktop.css';
import './mobile/mobile.css';

import {
  Task,
  RoadmapMap,
  Note,
  FileItem,
  NodeStatus
} from './types';

import {
  getStoredRoadmaps,
  saveStoredRoadmaps,
  getStoredTasks,
  saveStoredTasks,
  getStoredNotes,
  saveStoredNotes,
  getStoredFiles,
  saveStoredFiles
} from './utils/storage';

import { daymarkDB } from './utils/indexedDB';
import { computePayloadChecksum, logSecurityEvent, validateBackupSchema } from './utils/security';
import { platformDownloadFile } from './platform/downloadBridge';
import { generateId } from './utils/id';
import {
  checkAndNotifyDueTasks,
  notifyFocusSprintWarning,
  notifyFocusCompleted,
  startFocusBackgroundNotifications,
  updateFocusOngoingNotification,
  stopFocusBackgroundNotifications,
  requestNotificationPermission
} from './utils/notificationService';
import { showCautionToast } from './utils/toast';
import { ensureLedgerBackfill, logLedgerEvent } from './utils/activityLedger';
import {
  syncWidgetsWithState,
  consumePendingWidgetActions,
  consumeInitialWidgetLaunchAction,
  subscribeWidgetLaunchEvents,
  type WidgetLaunchAction
} from './utils/widgetBridge';
import { usePlatformInfo } from './platform/detectPlatform';
import { DesktopShell } from './desktop/DesktopShell';
import { MobileShell } from './mobile/MobileShell';
import { DialogOptions } from './components/AppDialogModal';

import { TodayPage } from './pages/TodayPage';
import { TasksPage } from './pages/TasksPage';
import { RoadmapsPage } from './pages/RoadmapsPage';
import { NotesPage } from './pages/NotesPage';
import { FilesPage } from './pages/FilesPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppTour } from './components/AppTour';

function App() {
  const platform = usePlatformInfo();
  const [showSplash, setShowSplash] = useState<boolean>(true);
  const [dialogState, setDialogState] = useState<DialogOptions>({
    isOpen: false,
    title: '',
    message: ''
  });

  const [globalExportModal, setGlobalExportModal] = useState<{
    isOpen: boolean;
    title: string;
    filename: string;
    content: string;
    mimeType: string;
  }>({
    isOpen: false,
    title: '',
    filename: '',
    content: '',
    mimeType: 'text/plain'
  });

  const showCustomDialog = (opts: Omit<DialogOptions, 'isOpen'>) => {
    setDialogState({ ...opts, isOpen: true });
  };

  const [activePage, setActivePage] = useState<string>(() => {
    const hash = window.location.hash.replace('#', '').trim();
    const validPages = ['Today', 'Tasks', 'Roadmaps', 'Notes', 'Files', 'Reports', 'Settings'];
    const matchedFromHash = validPages.find(p => p.toLowerCase() === hash.toLowerCase());
    if (matchedFromHash) return matchedFromHash;

    const stored = localStorage.getItem('daymark.activePage');
    if (stored && validPages.includes(stored)) return stored;

    return 'Today';
  });
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [mobileNoteEditorOpen, setMobileNoteEditorOpen] = useState<boolean>(false);
  const [mobileNoteInfoOpen, setMobileNoteInfoOpen] = useState<boolean>(false);
  const [focusedNoteId, setFocusedNoteId] = useState<string | null>(null);
  const [isTourOpen, setIsTourOpen] = useState<boolean>(false);
  const launchedFromWidgetRef = useRef<boolean>(false);
  const [roadmaps, setRoadmaps] = useState<RoadmapMap[]>(getStoredRoadmaps);
  const [activeMapId, setActiveMapId] = useState<string>(roadmaps[0]?.id || 'launch');
  const [tasks, setTasks] = useState<Task[]>(getStoredTasks);
  const [notes, setNotes] = useState<Note[]>(getStoredNotes);
  const [files, setFiles] = useState<FileItem[]>(getStoredFiles);

  useEffect(() => {
    localStorage.setItem('daymark.activePage', activePage);
    if (window.location.hash.replace('#', '').toLowerCase() !== activePage.toLowerCase()) {
      window.location.hash = activePage.toLowerCase();
    }
    if (activePage !== 'Notes') {
      setMobileNoteEditorOpen(false);
      setMobileNoteInfoOpen(false);
    }
  }, [activePage]);

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '').trim();
      const validPages = ['Today', 'Tasks', 'Roadmaps', 'Notes', 'Files', 'Reports', 'Settings'];
      const matched = validPages.find(p => p.toLowerCase() === hash.toLowerCase());
      if (matched) {
        setActivePage(matched);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const [isDark, setIsDark] = useState<boolean>(() => {
    return localStorage.getItem('daymark.theme') === 'dark';
  });

  const [workspaceName, setWorkspaceName] = useState<string>(() => {
    return localStorage.getItem('daymark.workspaceName') || 'Personal Workspace';
  });

  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);

  // Global Keyboard Shortcuts (Ctrl+K, Alt+N, Alt+T, Alt+R, Alt+S, Alt+Space)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Ctrl + K -> Toggle Command Palette Search
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
      // Alt + N -> Jump to Notes
      else if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setActivePage('Notes');
      }
      // Alt + T -> Jump to Tasks
      else if (e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setActivePage('Tasks');
      }
      // Alt + R -> Jump to Roadmaps
      else if (e.altKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        setActivePage('Roadmaps');
      }
      // Alt + S -> Jump to Settings
      else if (e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setActivePage('Settings');
      }
      // Alt + Space -> Start/Pause Focus Timer Sprint
      else if (e.altKey && e.code === 'Space') {
        e.preventDefault();
        setIsTimerActive((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const isHydratedRef = useRef(false);
  const [isStorageHydrated, setIsStorageHydrated] = useState(false);

  // Sync state to local storage only after initial IndexedDB hydration finishes
  // so large binary file payloads (PDF/XLSX/DOCX) in IndexedDB are never overwritten on boot.
  useEffect(() => {
    if (!isHydratedRef.current) return;
    saveStoredRoadmaps(roadmaps);
  }, [roadmaps]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    saveStoredTasks(tasks);
  }, [tasks]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    saveStoredNotes(notes);
  }, [notes]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    saveStoredFiles(files);
  }, [files]);

  useEffect(() => {
    localStorage.setItem('daymark.workspaceName', workspaceName);
  }, [workspaceName]);

  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    localStorage.setItem('daymark.theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  // IndexedDB Auto-Boot & Data Hydration Effect
  useEffect(() => {
    async function hydrateFromIndexedDB() {
      try {
        const payload = await daymarkDB.exportFullPayload();
        if (payload.roadmaps && payload.roadmaps.length > 0) setRoadmaps(payload.roadmaps);
        if (payload.tasks && payload.tasks.length > 0) setTasks(payload.tasks);
        if (payload.notes && payload.notes.length > 0) setNotes(payload.notes);
        if (payload.files && payload.files.length > 0) setFiles(payload.files);

        ensureLedgerBackfill(
          payload.tasks && payload.tasks.length > 0 ? payload.tasks : tasks,
          payload.files && payload.files.length > 0 ? payload.files : files,
          payload.notes && payload.notes.length > 0 ? payload.notes : notes,
          payload.roadmaps && payload.roadmaps.length > 0 ? payload.roadmaps : roadmaps
        );
      } catch (err) {
        console.warn('IndexedDB initial hydration warning:', err);
      } finally {
        isHydratedRef.current = true;
        setIsStorageHydrated(true);
      }
    }
    hydrateFromIndexedDB();
  }, []);

  const handleImportBackup = async (file: File): Promise<boolean> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const text = e.target?.result as string;
          const data = JSON.parse(text);

          const validation = validateBackupSchema(data);
          if (!validation.isValid) {
            showCustomDialog({
              title: 'Backup Validation Failed',
              message: `The selected JSON backup file is invalid: ${validation.error}`,
              type: 'danger'
            });
            resolve(false);
            return;
          }

          if (data.checksum && typeof data.checksum === 'string') {
            const expected = await computePayloadChecksum({
              roadmaps: data.roadmaps || [],
              tasks: data.tasks || [],
              notes: data.notes || [],
              files: data.files || []
            });
            if (expected !== data.checksum) {
              showCustomDialog({
                title: 'Backup Integrity Mismatch',
                message: 'The backup checksum did not match its contents. The file may have been altered or corrupted.',
                type: 'danger'
              });
              resolve(false);
              return;
            }
          }

          const nextTasks = Array.isArray(data.tasks) ? data.tasks : tasks;
          const nextRoadmaps = Array.isArray(data.roadmaps) && data.roadmaps.length > 0 ? data.roadmaps : roadmaps;
          const nextNotes = Array.isArray(data.notes) ? data.notes : notes;
          const nextFiles = Array.isArray(data.files) ? data.files : files;

          if (Array.isArray(data.tasks)) setTasks(nextTasks);
          if (Array.isArray(data.roadmaps)) {
            setRoadmaps(nextRoadmaps);
            if (nextRoadmaps[0]?.id) setActiveMapId(nextRoadmaps[0].id);
          }
          if (Array.isArray(data.notes)) setNotes(nextNotes);
          if (Array.isArray(data.files)) setFiles(nextFiles);

          // Restore optional workspace extras if present in backup snapshot
          if (Array.isArray(data.mobileFileFolders)) {
            localStorage.setItem('daymark.mobileFileFolders', JSON.stringify(data.mobileFileFolders));
          }
          if (Array.isArray(data.noteFolders)) {
            localStorage.setItem('daymark.noteFolders', JSON.stringify(data.noteFolders));
          }
          if (Array.isArray(data.routinesList)) {
            localStorage.setItem('daymark.routinesList', JSON.stringify(data.routinesList));
          }
          if (Array.isArray(data.activityLedger)) {
            localStorage.setItem('daymark.activityLedger', JSON.stringify(data.activityLedger));
          }
          if (typeof data.todayFocus === 'string') {
            setMainFocus(data.todayFocus);
          }

          await daymarkDB.importFullPayload({
            roadmaps: nextRoadmaps,
            tasks: nextTasks,
            notes: nextNotes,
            files: nextFiles
          });
          logSecurityEvent('Backup Restored', `Restored ${nextTasks.length} tasks, ${nextNotes.length} notes, ${nextRoadmaps.length} roadmaps, ${nextFiles.length} files.`);

          if (platform.isMobileUI) {
            showCautionToast('Backup restored successfully', 'success');
          } else {
            showCustomDialog({
              title: 'Import Successful',
              message: 'Backup data has been verified and restored into your local IndexedDB storage.',
              type: 'success'
            });
          }
          resolve(true);
        } catch (err) {
          console.error('Import error:', err);
          showCustomDialog({
            title: 'Corrupted Backup File',
            message: 'The selected backup file is corrupted or not a valid JSON structure.',
            type: 'danger'
          });
          resolve(false);
        }
      };
      reader.onerror = () => {
        showCautionToast('Could not read the selected file', 'error');
        resolve(false);
      };
      reader.readAsText(file);
    });
  };


  // Roadmap actions
  const handleUpdateMap = (updatedFields: Partial<RoadmapMap>) => {
    setRoadmaps((prev) =>
      prev.map((m) => {
        if (m.id !== activeMapId) return m;
        if (updatedFields.nodes) {
          updatedFields.nodes.forEach((nextNode) => {
            const oldNode = m.nodes.find((on) => on.id === nextNode.id);
            if (nextNode.state === 'complete' && oldNode?.state !== 'complete') {
              logLedgerEvent('roadmap_node_completed', nextNode.id, nextNode.title, m.title);
            }
          });
        }
        return { ...m, ...updatedFields };
      })
    );
  };

  const handleCreateRoadmap = (customTitle?: string, customDescription?: string) => {
    const newId = generateId();
    const resolvedTitle =
      typeof customTitle === 'string' && customTitle.trim()
        ? customTitle.trim()
        : 'Untitled Roadmap Blueprint';
    const resolvedDesc =
      typeof customDescription === 'string' && customDescription.trim()
        ? customDescription.trim()
        : typeof customTitle === 'string'
        ? ''
        : 'Describe the main milestones and execution graph.';
    const newRoadmap: RoadmapMap = {
      id: newId,
      title: resolvedTitle,
      description: resolvedDesc,
      nodes: []
    };
    setRoadmaps((prev) => [newRoadmap, ...prev]);
    setActiveMapId(newId);
  };

  // Task actions
  const handleAddTask = (newTask: Omit<Task, 'id' | 'createdAt'>) => {
    const task: Task = {
      ...newTask,
      id: generateId(),
      createdAt: new Date().toISOString()
    };
    logLedgerEvent('task_added', task.id, task.title, task.priority);
    if ((task.status || '').toLowerCase() === 'complete') {
      logLedgerEvent('task_completed', task.id, task.title, task.priority);
    }
    setTasks((prev) => [task, ...prev]);
  };

  const handleUpdateTaskStatus = (taskId: string, newStatus: NodeStatus) => {
    const existing = tasks.find((t) => t.id === taskId);
    if (existing && newStatus === 'complete' && existing.status !== 'complete') {
      logLedgerEvent('task_completed', existing.id, existing.title, existing.priority);
    }
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status: newStatus } : t))
    );
  };

  const handleUpdateTask = (updatedTask: Task) => {
    const existing = tasks.find((t) => t.id === updatedTask.id);
    if (updatedTask.status === 'complete' && existing?.status !== 'complete') {
      logLedgerEvent('task_completed', updatedTask.id, updatedTask.title, updatedTask.priority);
    }
    setTasks((prev) => prev.map((t) => (t.id === updatedTask.id ? updatedTask : t)));
  };

  const handleDeleteTask = (taskId: string) => {
    const existing = tasks.find((t) => t.id === taskId);
    if (existing) {
      logLedgerEvent('task_deleted', existing.id, existing.title, existing.status);
    }
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
  };

  // Note actions
  const handleSaveNote = (updatedNote: Note) => {
    setNotes((prev) => {
      const exists = prev.some((n) => n.id === updatedNote.id);
      if (exists) {
        return prev.map((n) => (n.id === updatedNote.id ? updatedNote : n));
      }
      return [updatedNote, ...prev];
    });
  };

  const handleCreateTodayLogNote = (title: string, content: string) => {
    const existingIndex = notes.findIndex((n) => n.title.includes('Work Log'));
    if (existingIndex !== -1) {
      const updated = {
        ...notes[existingIndex],
        title,
        content,
        updatedAt: new Date().toISOString()
      };
      setNotes((prev) => prev.map((n, i) => (i === existingIndex ? updated : n)));
    } else {
      const newNote: Note = {
        id: generateId(),
        title,
        content,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      setNotes((prev) => [newNote, ...prev]);
    }
  };

  const handleCreateNote = (folderId?: string, title?: string, content?: string): Note => {
    const newNote: Note = {
      id: generateId(),
      title: title?.trim() || 'Untitled Note',
      content: content || '',
      folderId: folderId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    logLedgerEvent('note_created', newNote.id, newNote.title);
    setNotes((prev) => [newNote, ...prev]);
    return newNote;
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  };

  // File actions
  const handleAddFile = (newFile: Omit<FileItem, 'id' | 'uploadedAt'>) => {
    const file: FileItem = {
      ...newFile,
      id: generateId(),
      uploadedAt: new Date().toISOString().split('T')[0]
    };
    logLedgerEvent('file_uploaded', file.id, file.name, file.extension || file.type);
    setFiles((prev) => [file, ...prev]);
  };

  const handleUpdateFile = (updated: FileItem) => {
    setFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
  };

  const handleDeleteFile = (id: string) => {
    const existing = files.find((f) => f.id === id);
    if (existing) {
      logLedgerEvent('file_deleted', existing.id, existing.name);
    }
    setFiles((prev) => prev.filter((f) => f.id !== id));
  };

  // Backup and Export with Integrity Checksum
  const handleExportBackup = async () => {
    const dbPayload = await daymarkDB.exportFullPayload().catch(() => null);
    const fullFiles = dbPayload?.files?.length === files.length && dbPayload.files.length > 0 ? dbPayload.files : files;
    const basePayload = {
      roadmaps,
      tasks,
      notes,
      files: fullFiles,
      exportedAt: new Date().toISOString()
    };
    const checksum = await computePayloadChecksum(basePayload);

    const safeReadArray = (key: string) => {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : undefined;
      } catch {
        return undefined;
      }
    };

    const fullBackup = {
      ...basePayload,
      checksum,
      todayFocus: mainFocus,
      mobileFileFolders: safeReadArray('daymark.mobileFileFolders'),
      noteFolders: safeReadArray('daymark.noteFolders'),
      routinesList: safeReadArray('daymark.routinesList'),
      activityLedger: safeReadArray('daymark.activityLedger')
    };

    const jsonStr = JSON.stringify(fullBackup, null, 2);
    const filename = `Daymark_Backup_${new Date().toISOString().split('T')[0]}.json`;

    if (platform.isMobileUI) {
      const res = await platformDownloadFile(filename, jsonStr, 'application/json');
      if (res.success) {
        logSecurityEvent('Backup Exported', `Full JSON snapshot saved (${filename})`);
        showCautionToast(`Backup saved: ${res.savedPath || filename}`, 'success');
      } else {
        showCautionToast(res.error || 'Backup export failed', 'error');
      }
      return res;
    }

    setGlobalExportModal({
      isOpen: true,
      title: 'Export JSON Backup',
      filename,
      content: jsonStr,
      mimeType: 'application/json'
    });
    return { success: true, filename };
  };

  const handleExportCSV = async () => {
    const headers = ['ID', 'Title', 'Priority', 'Status', 'Category', 'Due Date', 'Created At'];
    const rows = tasks.map((t) => [
      `"${t.id}"`,
      `"${t.title.replace(/"/g, '""')}"`,
      `"${t.priority}"`,
      `"${t.status}"`,
      `"${(t.category || '').replace(/"/g, '""')}"`,
      `"${t.dueDate || ''}"`,
      `"${t.createdAt}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const filename = `Daymark_Tasks_${new Date().toISOString().split('T')[0]}.csv`;

    if (platform.isMobileUI) {
      const res = await platformDownloadFile(filename, '\uFEFF' + csvContent, 'text/csv');
      if (res.success) {
        logSecurityEvent('CSV Exported', `Tasks CSV saved (${filename})`);
        showCautionToast(`Tasks CSV saved: ${res.savedPath || filename}`, 'success');
      } else {
        showCautionToast(res.error || 'CSV export failed', 'error');
      }
      return res;
    }

    setGlobalExportModal({
      isOpen: true,
      title: 'Export Tasks CSV Spreadsheet',
      filename,
      content: csvContent,
      mimeType: 'text/csv'
    });
    return { success: true, filename };
  };

  const handleExportText = async () => {
    if (platform.isMobileUI && notes.length === 0) {
      showCautionToast('No notes available to export', 'info');
      return { success: false, error: 'No notes to export' };
    }

    const content = notes
      .map(
        (n) =>
          `==================================================\nTITLE: ${n.title}\nUPDATED: ${n.updatedAt}\n==================================================\n${n.content}\n\n`
      )
      .join('\n');

    const filename = `Daymark_Notes_${new Date().toISOString().split('T')[0]}.txt`;

    if (platform.isMobileUI) {
      const res = await platformDownloadFile(filename, content, 'text/plain');
      if (res.success) {
        logSecurityEvent('Notes Exported', `Notes TXT saved (${filename})`);
        showCautionToast(`Notes TXT saved: ${res.savedPath || filename}`, 'success');
      } else {
        showCautionToast(res.error || 'Notes export failed', 'error');
      }
      return res;
    }

    setGlobalExportModal({
      isOpen: true,
      title: 'Export Notes Text Summary',
      filename,
      content,
      mimeType: 'text/plain'
    });
    return { success: true, filename };
  };

  const handleResetData = () => {
    showCustomDialog({
      title: 'Purge Local Storage',
      message: 'Are you sure you want to reset all local records? This permanently erases your offline tasks, notes, roadmaps, folders, routines, and uploaded files.',
      type: 'danger',
      confirmLabel: 'Purge Storage',
      cancelLabel: 'Keep Data',
      onConfirm: async () => {
        try {
          await daymarkDB.clearAllDatabaseData();
        } catch (err) {
          console.warn('Error clearing IndexedDB:', err);
        }
        const savedTheme = localStorage.getItem('daymark.theme') || 'dark';
        const savedTourDone = localStorage.getItem('daymark.tourCompleted');
        localStorage.clear();
        localStorage.setItem('daymark.theme', savedTheme);
        if (savedTourDone) localStorage.setItem('daymark.tourCompleted', savedTourDone);
        localStorage.setItem('daymark.tasks', '[]');
        localStorage.setItem('daymark.notes', '[]');
        localStorage.setItem('daymark.files', '[]');
        localStorage.setItem('daymark.mobileFileFolders', '[]');
        localStorage.setItem('daymark.noteFolders', '[]');
        localStorage.setItem('daymark.routinesList', '[]');
        localStorage.setItem('daymark.activityLedger', '[]');
        localStorage.setItem('daymark.roadmaps', '[]');

        if (platform.isMobileUI) {
          setTasks([]);
          setNotes([]);
          setFiles([]);
          setRoadmaps([]);
          setActiveMapId('');
          setMainFocus('');
          setFocusDone(false);
          logSecurityEvent('Local Storage Purged', 'All tasks, notes, files, folders, and ledger history erased.', 'warn');
          showCautionToast('All local storage purged', 'success');
        } else {
          window.location.reload();
        }
      }
    });
  };

  const handleDeleteRoadmap = (mapId: string) => {
    showCustomDialog({
      title: 'Delete Roadmap Blueprint',
      message: 'Are you sure you want to delete this roadmap milestone canvas? This action cannot be undone.',
      type: 'danger',
      confirmLabel: 'Delete Roadmap',
      cancelLabel: 'Cancel',
      onConfirm: () => {
        const remaining = roadmaps.filter((m) => m.id !== mapId);
        if (remaining.length === 0) {
          const fresh: RoadmapMap = {
            id: generateId(),
            title: 'Untitled Roadmap Blueprint',
            description: 'Describe the main milestones and execution graph.',
            nodes: []
          };
          setRoadmaps([fresh]);
          setActiveMapId(fresh.id);
        } else {
          setRoadmaps(remaining);
          setActiveMapId(remaining[0].id);
        }
      }
    });
  };


  // Daily Main Focus & Global Timer State
  const [mainFocus, setMainFocus] = useState(() => {
    return localStorage.getItem('daymark.todayFocus') || '';
  });
  const [focusDone, setFocusDone] = useState(() => {
    return localStorage.getItem('daymark.todayFocusDone') === 'true';
  });
  const [customMinutes, setCustomMinutes] = useState<number>(() => {
    try {
      const stored = localStorage.getItem('daymark.focusTimerMinutes');
      return stored ? parseInt(stored, 10) || 25 : 25;
    } catch {
      return 25;
    }
  });
  const [timerSeconds, setTimerSeconds] = useState<number>(() => {
    try {
      const savedEnd = Number(localStorage.getItem('daymark.focusEndTimeMs') || '0');
      if (savedEnd > Date.now()) {
        return Math.max(1, Math.ceil((savedEnd - Date.now()) / 1000));
      }
      const stored = localStorage.getItem('daymark.focusTimerMinutes');
      return (stored ? parseInt(stored, 10) || 25 : 25) * 60;
    } catch {
      return 25 * 60;
    }
  });
  const [isTimerActive, setIsTimerActive] = useState<boolean>(() => {
    try {
      const savedEnd = Number(localStorage.getItem('daymark.focusEndTimeMs') || '0');
      return savedEnd > Date.now();
    } catch {
      return false;
    }
  });

  const audioCtxRef = useRef<AudioContext | null>(null);
  const focusEndTimeMsRef = useRef<number | null>(
    (() => {
      try {
        const savedEnd = Number(localStorage.getItem('daymark.focusEndTimeMs') || '0');
        return savedEnd > Date.now() ? savedEnd : null;
      } catch {
        return null;
      }
    })()
  );

  const unlockFocusAudio = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
    } catch {}
  };

  // Sync Main Focus to local storage
  useEffect(() => {
    localStorage.setItem('daymark.todayFocus', mainFocus);
  }, [mainFocus]);

  useEffect(() => {
    localStorage.setItem('daymark.todayFocusDone', String(focusDone));
  }, [focusDone]);

  const playFocusCompletionChime = () => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([420, 140, 420, 140, 420, 140, 650]);
      }

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      // 3.8-second multi-pulse Focus Alarm bell sequence (0.0s -> 3.85s)
      const alarmNotes = [
        // Pulse 1 (0.0s)
        { freq: 587.33, time: 0.0, dur: 0.45 },  // D5
        { freq: 739.99, time: 0.16, dur: 0.45 }, // F#5
        { freq: 880.0, time: 0.32, dur: 0.55 },  // A5
        { freq: 1174.66, time: 0.48, dur: 0.65 }, // D6
        // Pulse 2 (1.0s)
        { freq: 587.33, time: 1.0, dur: 0.45 },
        { freq: 739.99, time: 1.16, dur: 0.45 },
        { freq: 880.0, time: 1.32, dur: 0.55 },
        { freq: 1174.66, time: 1.48, dur: 0.65 },
        // Pulse 3 (2.0s)
        { freq: 587.33, time: 2.0, dur: 0.45 },
        { freq: 739.99, time: 2.16, dur: 0.45 },
        { freq: 880.0, time: 2.32, dur: 0.55 },
        { freq: 1174.66, time: 2.48, dur: 0.65 },
        // Final Resolve (2.95s -> 3.85s)
        { freq: 880.0, time: 2.95, dur: 0.45 },
        { freq: 1174.66, time: 3.12, dur: 0.78 }
      ];

      alarmNotes.forEach((n) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, ctx.currentTime + n.time);

        gain.gain.setValueAtTime(0.0001, ctx.currentTime + n.time);
        gain.gain.linearRampToValueAtTime(0.32, ctx.currentTime + n.time + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + n.time + n.dur);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(ctx.currentTime + n.time);
        osc.stop(ctx.currentTime + n.time + n.dur + 0.04);
      });
    } catch (err) {
      console.warn('Audio alarm playback warning:', err);
    }
  };

  // Background Proactive Task Due Date Notification Check
  useEffect(() => {
    requestNotificationPermission();
    checkAndNotifyDueTasks(tasks);

    const interval = setInterval(() => {
      checkAndNotifyDueTasks(tasks);
    }, 60000); // Check every 60s in background

    return () => clearInterval(interval);
  }, [tasks]);

  // Global Wall-Clock Synced Focus Timer + Background Notification Bar Effect
  useEffect(() => {
    if (!isTimerActive) {
      if (focusEndTimeMsRef.current !== null) {
        focusEndTimeMsRef.current = null;
        localStorage.removeItem('daymark.focusEndTimeMs');
        void stopFocusBackgroundNotifications(true);
      }
      return;
    }

    const initialRemaining = Math.max(1, timerSeconds);
    const endMs =
      focusEndTimeMsRef.current && focusEndTimeMsRef.current > Date.now()
        ? focusEndTimeMsRef.current
        : Date.now() + initialRemaining * 1000;

    focusEndTimeMsRef.current = endMs;
    localStorage.setItem('daymark.focusEndTimeMs', String(endMs));
    void startFocusBackgroundNotifications(mainFocus, endMs, initialRemaining);

    let lastNotifBucket = Math.floor(initialRemaining / 15);
    let warningSent = initialRemaining <= 60;
    let completedHandled = false;

    const syncTimerState = () => {
      if (completedHandled) return;
      const remaining = Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
      setTimerSeconds(remaining);

      if (!warningSent && remaining <= 60 && remaining > 0) {
        warningSent = true;
        notifyFocusSprintWarning(mainFocus);
      }

      const bucket = Math.floor(remaining / 15);
      if (remaining > 0 && bucket !== lastNotifBucket) {
        lastNotifBucket = bucket;
        void updateFocusOngoingNotification(mainFocus, endMs, remaining);
      }

      if (remaining <= 0) {
        completedHandled = true;
        focusEndTimeMsRef.current = null;
        localStorage.removeItem('daymark.focusEndTimeMs');
        setIsTimerActive(false);
        void stopFocusBackgroundNotifications(false);
        playFocusCompletionChime();
        notifyFocusCompleted(mainFocus);
        showCautionToast(`Focus Sprint complete: "${mainFocus || 'Daily Main Focus'}"`, 'success');
      }
    };

    const interval = setInterval(syncTimerState, 500);
    const handleResume = () => syncTimerState();
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, [isTimerActive, mainFocus]);

  const handleSetTimerActive: React.Dispatch<React.SetStateAction<boolean>> = (action) => {
    unlockFocusAudio();
    setIsTimerActive(action);
  };

  // Sync Tasks, Notes, Folders, and Focus Timer to Android Home Screen Widgets
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  const applyPendingWidgetChanges = async () => {
    const pending = await consumePendingWidgetActions();
    if (!pending) return;

    if (pending.completedTaskIds && pending.completedTaskIds.length > 0) {
      const doneSet = new Set(pending.completedTaskIds);
      doneSet.forEach((tid) => {
        const match = tasksRef.current.find((t) => t.id === tid);
        if (match && match.status !== 'complete') {
          logLedgerEvent('task_completed', match.id, match.title, match.priority);
        }
      });
      setTasks((prev) =>
        prev.map((t) => (doneSet.has(t.id) ? { ...t, status: 'complete' as NodeStatus } : t))
      );
    }

    if (pending.newNotes && pending.newNotes.length > 0) {
      const toRichHtml = (raw: string) => {
        if (!raw) return '';
        if (/<[a-z][\s\S]*>/i.test(raw)) return raw;
        return raw
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/\r?\n/g, '<br>');
      };
      const createdList: Note[] = pending.newNotes.map((wn) => {
        const stamp = wn.updatedAt || new Date().toISOString();
        return {
          id: wn.id,
          title: wn.title || 'Quick Widget Note',
          content: toRichHtml(wn.content || ''),
          folderId: wn.folderId || undefined,
          createdAt: stamp,
          updatedAt: stamp
        };
      });
      setNotes((prev) => {
        const existingIds = new Set(prev.map((n) => n.id));
        const toPrepend = createdList.filter((n) => !existingIds.has(n.id));
        return toPrepend.length > 0 ? [...toPrepend, ...prev] : prev;
      });
      createdList.forEach((n) => logLedgerEvent('note_created', n.id, n.title));
    }

    if (pending.focusChanged) {
      const nextRunning = Boolean(pending.focusIsRunning);
      const nextEnd = nextRunning && pending.focusEndTimeMs ? pending.focusEndTimeMs : null;
      focusEndTimeMsRef.current = nextEnd;
      if (nextEnd) {
        localStorage.setItem('daymark.focusEndTimeMs', String(nextEnd));
      } else {
        localStorage.removeItem('daymark.focusEndTimeMs');
      }
      if (typeof pending.focusRemainingSeconds === 'number') {
        setTimerSeconds(pending.focusRemainingSeconds);
      }
      setIsTimerActive(nextRunning);
      if (typeof pending.focusDone === 'boolean') {
        setFocusDone(pending.focusDone);
      }
    }
  };

  const handleWidgetLaunchAction = async (action: WidgetLaunchAction | null) => {
    if (!action) return;
    launchedFromWidgetRef.current = true;
    setIsTourOpen(false);
    await applyPendingWidgetChanges();
    if (action.route === 'note' && action.noteId) {
      setFocusedNoteId(action.noteId);
      setActivePage('Notes');
    } else if (action.route === 'tasks') {
      setActivePage('Tasks');
      if (action.openAdd) {
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent('daymark:mobile-fab-add', { detail: { page: 'Tasks' } }));
        }, 120);
      }
    } else if (action.route === 'today') {
      setActivePage('Today');
    }
  };

  useEffect(() => {
    void (async () => {
      await applyPendingWidgetChanges();
      const initialAction = await consumeInitialWidgetLaunchAction();
      if (initialAction) {
        await handleWidgetLaunchAction(initialAction);
      }
    })();

    let unsubscribe: (() => void) | null = null;
    void subscribeWidgetLaunchEvents((action) => {
      void handleWidgetLaunchAction(action);
    }).then((fn) => {
      unsubscribe = fn;
    });

    const handleResumeSync = () => {
      if (document.visibilityState === 'visible') {
        void applyPendingWidgetChanges();
      }
    };
    document.addEventListener('visibilitychange', handleResumeSync);
    window.addEventListener('focus', handleResumeSync);

    return () => {
      unsubscribe?.();
      document.removeEventListener('visibilitychange', handleResumeSync);
      window.removeEventListener('focus', handleResumeSync);
    };
  }, []);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    const syncNow = () => {
      void syncWidgetsWithState({
        tasks,
        notes,
        focusTitle: mainFocus,
        focusTotalMinutes: customMinutes,
        focusRemainingSeconds: timerSeconds,
        focusIsRunning: isTimerActive,
        focusEndTimeMs: focusEndTimeMsRef.current,
        focusDone
      });
    };
    syncNow();
    window.addEventListener('daymark:note-folders-updated', syncNow);
    return () => window.removeEventListener('daymark:note-folders-updated', syncNow);
  }, [isStorageHydrated, tasks, notes, mainFocus, customMinutes, isTimerActive, focusDone, isTimerActive ? 0 : timerSeconds]);


  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const remainder = sec % 60;
    return `${mins.toString().padStart(2, '0')}:${remainder.toString().padStart(2, '0')}`;
  };

  // Floating Mini-Player State (Apple Music / Spotify Style)
  const [isMiniPlayerOpen, setIsMiniPlayerOpen] = useState(false);
  const [isMiniPlayerMinimized, setIsMiniPlayerMinimized] = useState(false);
  const [miniPlayerPos, setMiniPlayerPos] = useState(() => {
    try {
      const stored = localStorage.getItem('daymark.miniPlayerPos');
      if (stored) return JSON.parse(stored);
    } catch {}
    return {
      x: typeof window !== 'undefined' ? Math.max(20, window.innerWidth - 410) : 800,
      y: typeof window !== 'undefined' ? Math.max(20, window.innerHeight - 240) : 500
    };
  });
  const [isDraggingPlayer, setIsDraggingPlayer] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    localStorage.setItem('daymark.miniPlayerPos', JSON.stringify(miniPlayerPos));
  }, [miniPlayerPos]);

  const handleMouseDownPlayer = (e: React.MouseEvent) => {
    setIsDraggingPlayer(true);
    setDragOffset({
      x: e.clientX - miniPlayerPos.x,
      y: e.clientY - miniPlayerPos.y
    });
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingPlayer) return;
      const clampedX = Math.max(10, Math.min(window.innerWidth - 240, e.clientX - dragOffset.x));
      const clampedY = Math.max(10, Math.min(window.innerHeight - 120, e.clientY - dragOffset.y));
      setMiniPlayerPos({ x: clampedX, y: clampedY });
    };

    const handleMouseUp = () => {
      setIsDraggingPlayer(false);
    };

    if (isDraggingPlayer) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingPlayer, dragOffset]);

  const handlePopOutDesktopWindow = () => {
    const width = 360;
    const height = 220;
    const left = window.screen.width - width - 40;
    const top = window.screen.height - height - 80;

    const popup = window.open(
      '',
      'DaymarkFocusMiniPlayer',
      `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=no,status=no,resizable=yes`
    );

    if (!popup) return;

    const cleanTitle = mainFocus.replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    popup.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Focus Mini-Player</title>
          <style>
            body {
              font-family: system-ui, -apple-system, sans-serif;
              background: #181714;
              color: #e7e0d4;
              margin: 0;
              padding: 16px;
              box-sizing: border-box;
              user-select: none;
            }
            .pip-container {
              display: flex;
              flex-direction: column;
              height: 100%;
              gap: 8px;
            }
            .pip-head {
              display: flex;
              justify-content: space-between;
              font-size: 10.5px;
              font-weight: 700;
              color: #dc8064;
              letter-spacing: 0.05em;
            }
            .pip-title {
              font-size: 13px;
              font-weight: 700;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
              margin: 2px 0 0;
            }
            .pip-timer {
              font-size: 34px;
              font-weight: 800;
              font-family: monospace;
              color: #dc8064;
              letter-spacing: 0.04em;
              line-height: 1.1;
            }
            .pip-controls {
              display: flex;
              gap: 6px;
              margin-top: auto;
            }
            button {
              flex: 1;
              padding: 8px 6px;
              border: 1px solid #454138;
              background: #24221e;
              color: #e7e0d4;
              border-radius: 6px;
              font-size: 12px;
              font-weight: 600;
              cursor: pointer;
            }
            button.primary {
              background: #dc8064;
              color: #ffffff;
              border-color: #dc8064;
            }
          </style>
        </head>
        <body>
          <div class="pip-container">
            <div class="pip-head">
              <span>DAILY MAIN FOCUS</span>
              <span id="pip-status">${focusDone ? 'COMPLETED' : isTimerActive ? 'ACTIVE' : 'IDLE'}</span>
            </div>
            <div class="pip-title">${cleanTitle}</div>
            <div class="pip-timer" id="pip-timer">${formatTimer(timerSeconds)}</div>
            <div class="pip-controls">
              <button class="primary" id="btn-toggle">${isTimerActive ? 'Pause' : 'Start'}</button>
              <button id="btn-reset">Reset</button>
              <button id="btn-add5">+5m</button>
              <button id="btn-done">${focusDone ? 'Undo' : 'Done'}</button>
            </div>
          </div>
          <script>
            document.getElementById('btn-toggle').onclick = () => window.opener && window.opener.postMessage('toggle_timer', '*');
            document.getElementById('btn-reset').onclick = () => window.opener && window.opener.postMessage('reset_timer', '*');
            document.getElementById('btn-add5').onclick = () => window.opener && window.opener.postMessage('add5_timer', '*');
            document.getElementById('btn-done').onclick = () => window.opener && window.opener.postMessage('toggle_done', '*');
          </script>
        </body>
      </html>
    `);

    popup.document.close();
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data === 'toggle_timer') {
        setIsTimerActive((prev) => !prev);
      } else if (event.data === 'reset_timer') {
        setIsTimerActive(false);
        setTimerSeconds(customMinutes * 60);
      } else if (event.data === 'add5_timer') {
        setTimerSeconds((prev) => prev + 300);
      } else if (event.data === 'toggle_done') {
        setFocusDone((prev) => !prev);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [customMinutes]);

  // Header action mapping
  const getHeaderAction = (): { label: string; onClick: () => void } | undefined => {
    return undefined;
  };

  const headerAction = getHeaderAction();

  const renderPage = () => {
    switch (activePage) {
      case 'Today':
        return (
          <TodayPage
            tasks={tasks}
            onUpdateTaskStatus={handleUpdateTaskStatus}
            onAddTask={handleAddTask}
            notes={notes}
            onSaveNote={handleCreateTodayLogNote}
            roadmaps={roadmaps}
            onNavigate={setActivePage}
            onShowDialog={showCustomDialog}
            mainFocus={mainFocus}
            setMainFocus={setMainFocus}
            focusDone={focusDone}
            setFocusDone={setFocusDone}
            customMinutes={customMinutes}
            setCustomMinutes={setCustomMinutes}
            timerSeconds={timerSeconds}
            setTimerSeconds={setTimerSeconds}
            isTimerActive={isTimerActive}
            setIsTimerActive={handleSetTimerActive}
            isMiniPlayerOpen={isMiniPlayerOpen}
            setIsMiniPlayerOpen={setIsMiniPlayerOpen}
            isMobile={platform.isMobileUI}
          />
        );
      case 'Tasks':
        return (
          <TasksPage
            tasks={tasks}
            onAddTask={handleAddTask}
            onUpdateTask={handleUpdateTask}
            onDeleteTask={handleDeleteTask}
            onShowDialog={showCustomDialog}
            isMobile={platform.isMobileUI}
          />
        );
      case 'Roadmaps':
        return (
          <RoadmapsPage
            roadmaps={roadmaps}
            activeMapId={activeMapId}
            onSelectMap={setActiveMapId}
            onUpdateMap={handleUpdateMap}
            onCreateMap={handleCreateRoadmap}
            onDeleteMap={handleDeleteRoadmap}
            onShowDialog={showCustomDialog}
            isMobile={platform.isMobileUI}
          />
        );
      case 'Notes':
        return (
          <NotesPage
            notes={notes}
            onSaveNote={handleSaveNote}
            onCreateNote={handleCreateNote}
            onDeleteNote={handleDeleteNote}
            onShowDialog={showCustomDialog}
            isMobile={platform.isMobileUI}
            mobileEditorOpen={mobileNoteEditorOpen}
            onSetMobileEditorOpen={setMobileNoteEditorOpen}
            mobileInfoOpen={mobileNoteInfoOpen}
            onSetMobileInfoOpen={setMobileNoteInfoOpen}
            focusedNoteId={focusedNoteId}
            onConsumeFocusedNoteId={() => setFocusedNoteId(null)}
          />
        );
      case 'Files':
        return (
          <FilesPage
            files={files}
            onAddFile={handleAddFile}
            onUpdateFile={handleUpdateFile}
            onDeleteFile={handleDeleteFile}
            onShowDialog={showCustomDialog}
            isMobile={platform.isMobileUI}
          />
        );
      case 'Reports':
        return (
          <ReportsPage
            tasks={tasks}
            roadmaps={roadmaps}
            notes={notes}
            files={files}
            isMobile={platform.isMobileUI}
          />
        );
      case 'Settings':
        return (
          <SettingsPage
            isDark={isDark}
            onToggleDark={() => setIsDark((prev) => !prev)}
            workspaceName={workspaceName}
            onUpdateWorkspaceName={setWorkspaceName}
            onOpenLegal={setLegalModal}
            onExportData={handleExportBackup}
            onImportData={handleImportBackup}
            onResetData={handleResetData}
            onExportCSV={handleExportCSV}
            onExportText={handleExportText}
            onShowDialog={showCustomDialog}
            tasksCount={tasks.length}
            roadmapsCount={roadmaps.length}
            notesCount={notes.length}
            filesCount={files.length}
            files={files}
            isMobile={platform.isMobileUI}
            onReplayTour={() => {
              setMobileNoteEditorOpen(false);
              setMobileNoteInfoOpen(false);
              setIsSearchOpen(false);
              setActivePage('Today');
              setIsTourOpen(true);
            }}
          />
        );
      default:
        return <NotFoundPage onGoHome={() => setActivePage('Today')} />;
    }
  };

  const closeDialog = () => setDialogState((prev) => ({ ...prev, isOpen: false }));
  const closeExportModal = () => setGlobalExportModal((prev) => ({ ...prev, isOpen: false }));

  if (platform.isMobileUI) {
    const handleCompleteMobileSplash = () => {
      setShowSplash(false);
      if (!launchedFromWidgetRef.current && !localStorage.getItem('daymark.tourCompleted')) {
        // Mark immediately on first launch so even app termination won't repeat the auto-tour
        localStorage.setItem('daymark.tourCompleted', 'true');
        window.setTimeout(() => {
          if (!launchedFromWidgetRef.current) {
            setActivePage('Today');
            setIsTourOpen(true);
          }
        }, 250);
      }
    };

    const handleCloseTour = () => {
      localStorage.setItem('daymark.tourCompleted', 'true');
      setIsTourOpen(false);
    };

    return (
      <>
        <MobileShell
          showSplash={showSplash}
          onCompleteSplash={handleCompleteMobileSplash}
          activePage={activePage}
          onSelectPage={setActivePage}
          workspaceName={workspaceName}
          tasks={tasks}
          notes={notes}
          roadmaps={roadmaps}
          files={files}
          headerAction={headerAction}
          isSearchOpen={isSearchOpen}
          setIsSearchOpen={setIsSearchOpen}
          renderPage={renderPage}
          legalModal={legalModal}
          setLegalModal={setLegalModal}
          dialogState={dialogState}
          closeDialog={closeDialog}
          globalExportModal={globalExportModal}
          closeExportModal={closeExportModal}
          screenTier={platform.screenTier}
          isNoteEditorOpen={mobileNoteEditorOpen}
          hasMobileBackOverride={activePage === 'Notes' && mobileNoteEditorOpen}
          onHeaderBack={
            activePage === 'Notes' && mobileNoteEditorOpen
              ? () => {
                  setMobileNoteInfoOpen(false);
                  setMobileNoteEditorOpen(false);
                }
              : undefined
          }
          mobileInfoButton={
            activePage === 'Notes' && mobileNoteEditorOpen
              ? {
                  onClick: () => setMobileNoteInfoOpen((prev) => !prev),
                  active: mobileNoteInfoOpen
                }
              : null
          }
        />
        <AppTour
          isOpen={isTourOpen}
          activePage={activePage}
          onNavigatePage={(p) => {
            setMobileNoteEditorOpen(false);
            setMobileNoteInfoOpen(false);
            setActivePage(p);
          }}
          onClose={handleCloseTour}
        />
      </>
    );
  }

  return (
    <DesktopShell
      showSplash={showSplash}
      onCompleteSplash={() => setShowSplash(false)}
      activePage={activePage}
      onSelectPage={setActivePage}
      workspaceName={workspaceName}
      tasks={tasks}
      notes={notes}
      roadmaps={roadmaps}
      files={files}
      headerAction={headerAction}
      isSearchOpen={isSearchOpen}
      setIsSearchOpen={setIsSearchOpen}
      renderPage={renderPage}
      legalModal={legalModal}
      setLegalModal={setLegalModal}
      dialogState={dialogState}
      closeDialog={closeDialog}
      globalExportModal={globalExportModal}
      closeExportModal={closeExportModal}
      mainFocus={mainFocus}
      focusDone={focusDone}
      setFocusDone={setFocusDone}
      customMinutes={customMinutes}
      timerSeconds={timerSeconds}
      setTimerSeconds={setTimerSeconds}
      isTimerActive={isTimerActive}
      setIsTimerActive={setIsTimerActive}
      formatTimer={formatTimer}
      isMiniPlayerOpen={isMiniPlayerOpen}
      setIsMiniPlayerOpen={setIsMiniPlayerOpen}
      isMiniPlayerMinimized={isMiniPlayerMinimized}
      setIsMiniPlayerMinimized={setIsMiniPlayerMinimized}
      miniPlayerPos={miniPlayerPos}
      handleMouseDownPlayer={handleMouseDownPlayer}
      handlePopOutDesktopWindow={handlePopOutDesktopWindow}
    />
  );


}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}

