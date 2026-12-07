import { registerPlugin, PluginListenerHandle } from '@capacitor/core';
import { Note, NoteFolder, Task } from '../types';

export interface WidgetLaunchAction {
  route: 'tasks' | 'note' | 'today';
  noteId?: string;
  openAdd?: boolean;
}

export interface PendingWidgetNewNote {
  id: string;
  title: string;
  content: string;
  folderId?: string;
  folderName?: string;
  updatedAt?: string;
}

export interface PendingWidgetActionsResult {
  completedTaskIds: string[];
  newNotes: PendingWidgetNewNote[];
  focusChanged: boolean;
  focusRemainingSeconds?: number;
  focusIsRunning?: boolean;
  focusEndTimeMs?: number;
  focusDone?: boolean;
}

export interface PinnedNoteWidgetInfo {
  appWidgetId: number;
  noteId: string;
}

interface WidgetSyncPluginInterface {
  syncState(options: {
    tasksJson: string;
    notesJson: string;
    foldersJson: string;
    focusTitle: string;
    focusTotalMinutes: number;
    focusRemainingSeconds: number;
    focusIsRunning: boolean;
    focusEndTimeMs: number;
    focusDone: boolean;
  }): Promise<void>;
  consumePendingActions(): Promise<PendingWidgetActionsResult>;
  getLaunchAction(): Promise<{ hasAction: boolean; action?: WidgetLaunchAction }>;
  getPinnedNoteWidgets(): Promise<{ canPin: boolean; widgets: PinnedNoteWidgetInfo[] }>;
  assignNoteToWidget(options: { appWidgetId: number; noteId: string }): Promise<{ success: boolean }>;
  pinNoteWidget(options: { noteId: string }): Promise<{ supported: boolean; requested: boolean }>;
  addListener(
    eventName: 'widgetLaunch',
    listenerFunc: (action: WidgetLaunchAction) => void
  ): Promise<PluginListenerHandle>;
}

const WidgetSync = registerPlugin<WidgetSyncPluginInterface>('WidgetSync');

function isNativeAndroid(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  return Boolean(cap?.isNativePlatform?.() && cap?.getPlatform?.() === 'android');
}

function getStoredNoteFolders(): NoteFolder[] {
  try {
    const raw = localStorage.getItem('daymark.noteFolders');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return [];
}

export async function syncWidgetsWithState(params: {
  tasks: Task[];
  notes: Note[];
  focusTitle: string;
  focusTotalMinutes: number;
  focusRemainingSeconds: number;
  focusIsRunning: boolean;
  focusEndTimeMs: number | null;
  focusDone: boolean;
}): Promise<void> {
  if (!isNativeAndroid()) return;

  try {
    const folders = getStoredNoteFolders();
    const folderNameMap = new Map<string, string>();
    folders.forEach((f) => folderNameMap.set(f.id, f.name));

    const priorityRank = (p: string) => (p === 'high' ? 0 : p === 'med' ? 1 : 2);
    const activeTasks = params.tasks
      .filter((t) => t.status !== 'complete')
      .sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority))
      .slice(0, 12)
      .map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        status: t.status,
        dueDate: t.dueDate || ''
      }));

    const compactNotes = params.notes.slice(0, 60).map((n) => ({
      id: n.id,
      title: n.title || 'Untitled Note',
      content: (n.content || '').slice(0, 1200),
      folderId: n.folderId || '',
      folderName: n.folderId ? folderNameMap.get(n.folderId) || 'Notes' : 'Notes',
      updatedAt: n.updatedAt
    }));

    await WidgetSync.syncState({
      tasksJson: JSON.stringify(activeTasks),
      notesJson: JSON.stringify(compactNotes),
      foldersJson: JSON.stringify(folders),
      focusTitle: params.focusTitle || 'Daily Main Focus',
      focusTotalMinutes: Math.max(1, params.focusTotalMinutes || 25),
      focusRemainingSeconds: Math.max(0, params.focusRemainingSeconds || 0),
      focusIsRunning: Boolean(params.focusIsRunning),
      focusEndTimeMs: params.focusEndTimeMs || 0,
      focusDone: Boolean(params.focusDone)
    });
  } catch (err) {
    console.warn('Widget state sync warning:', err);
  }
}

export async function consumePendingWidgetActions(): Promise<PendingWidgetActionsResult | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await WidgetSync.consumePendingActions();
  } catch (err) {
    console.warn('Widget pending actions error:', err);
    return null;
  }
}

export async function consumeInitialWidgetLaunchAction(): Promise<WidgetLaunchAction | null> {
  if (!isNativeAndroid()) return null;
  try {
    const res = await WidgetSync.getLaunchAction();
    return res?.hasAction && res.action ? res.action : null;
  } catch (err) {
    console.warn('Widget launch action error:', err);
    return null;
  }
}

export async function subscribeWidgetLaunchEvents(
  onLaunch: (action: WidgetLaunchAction) => void
): Promise<(() => void) | null> {
  if (!isNativeAndroid()) return null;
  try {
    const handle = await WidgetSync.addListener('widgetLaunch', onLaunch);
    return () => {
      void handle.remove();
    };
  } catch {
    return null;
  }
}

export async function getPinnedNoteWidgets(): Promise<{
  canPin: boolean;
  widgets: PinnedNoteWidgetInfo[];
}> {
  if (!isNativeAndroid()) return { canPin: false, widgets: [] };
  try {
    return await WidgetSync.getPinnedNoteWidgets();
  } catch {
    return { canPin: false, widgets: [] };
  }
}

export async function assignNoteToWidget(appWidgetId: number, noteId: string): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await WidgetSync.assignNoteToWidget({ appWidgetId, noteId });
    return Boolean(res?.success);
  } catch {
    return false;
  }
}

export async function pinNoteToHomeScreen(
  noteId: string
): Promise<{ supported: boolean; requested: boolean }> {
  if (!isNativeAndroid()) return { supported: false, requested: false };
  try {
    return await WidgetSync.pinNoteWidget({ noteId });
  } catch {
    return { supported: false, requested: false };
  }
}
