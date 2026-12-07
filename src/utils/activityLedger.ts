import { Task, FileItem, Note, RoadmapMap } from '../types';
import { getLocalDateString } from './notificationService';

export type LedgerEventType =
  | 'task_added'
  | 'task_completed'
  | 'task_deleted'
  | 'file_uploaded'
  | 'file_deleted'
  | 'note_created'
  | 'roadmap_node_completed';

export interface ActivityLedgerEvent {
  id: string;
  type: LedgerEventType;
  entityId: string;
  title: string;
  meta?: string;
  date: string; // YYYY-MM-DD local date
  timestamp: string; // ISO timestamp
}

const LEDGER_STORAGE_KEY = 'daymark.activityLedger';

function normStatus(s?: string): 'pending' | 'progress' | 'complete' {
  const lower = (s || '').toLowerCase().trim();
  if (lower === 'complete' || lower === 'completed' || lower === 'done') return 'complete';
  if (lower === 'progress' || lower === 'in-progress' || lower === 'in progress' || lower === 'in_progress') {
    return 'progress';
  }
  return 'pending';
}

export function getActivityLedger(): ActivityLedgerEvent[] {
  try {
    const raw = localStorage.getItem(LEDGER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveActivityLedger(events: ActivityLedgerEvent[]) {
  try {
    // Keep up to 3,000 recent events cleanly within localStorage limits
    const trimmed = events.length > 3000 ? events.slice(-3000) : events;
    localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(trimmed));
  } catch (err) {
    console.warn('Could not persist activity ledger:', err);
  }
}

export function logLedgerEvent(
  type: LedgerEventType,
  entityId: string,
  title: string,
  meta?: string,
  customDate?: Date
) {
  const d = customDate || new Date();
  const dateStr = getLocalDateString(d);
  const events = getActivityLedger();

  // Deduplicate idempotent creation/completion markers for the exact same entity+type
  const dedupeTypes: LedgerEventType[] = [
    'task_added',
    'task_completed',
    'file_uploaded',
    'note_created',
    'roadmap_node_completed'
  ];
  if (dedupeTypes.includes(type)) {
    const exists = events.some((e) => e.type === type && e.entityId === entityId);
    if (exists) return;
  }

  const next: ActivityLedgerEvent = {
    id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    entityId,
    title: title || 'Untitled',
    meta,
    date: dateStr,
    timestamp: d.toISOString()
  };

  saveActivityLedger([...events, next]);
}

/**
 * Ensures any existing workspace records created prior to ledger initialization
 * are accurately represented once in the activity ledger.
 */
export function ensureLedgerBackfill(
  tasks: Task[],
  files: FileItem[],
  notes: Note[],
  roadmaps: RoadmapMap[]
) {
  const existing = getActivityLedger();
  const seen = new Set(existing.map((e) => `${e.type}:${e.entityId}`));
  const additions: ActivityLedgerEvent[] = [];

  tasks.forEach((t) => {
    const createdD = t.createdAt ? new Date(t.createdAt) : new Date();
    const validD = isNaN(createdD.getTime()) ? new Date() : createdD;
    const dateStr = getLocalDateString(validD);

    if (!seen.has(`task_added:${t.id}`)) {
      seen.add(`task_added:${t.id}`);
      additions.push({
        id: `bf_ta_${t.id}`,
        type: 'task_added',
        entityId: t.id,
        title: t.title,
        meta: t.priority,
        date: dateStr,
        timestamp: validD.toISOString()
      });
    }

    if (normStatus(t.status) === 'complete' && !seen.has(`task_completed:${t.id}`)) {
      seen.add(`task_completed:${t.id}`);
      additions.push({
        id: `bf_tc_${t.id}`,
        type: 'task_completed',
        entityId: t.id,
        title: t.title,
        meta: t.priority,
        date: dateStr,
        timestamp: validD.toISOString()
      });
    }
  });

  files.forEach((f) => {
    if (!seen.has(`file_uploaded:${f.id}`)) {
      seen.add(`file_uploaded:${f.id}`);
      const d = f.uploadedAt ? new Date(`${f.uploadedAt}T12:00:00`) : new Date();
      const validD = isNaN(d.getTime()) ? new Date() : d;
      additions.push({
        id: `bf_fu_${f.id}`,
        type: 'file_uploaded',
        entityId: f.id,
        title: f.name,
        meta: f.extension || f.type,
        date: getLocalDateString(validD),
        timestamp: validD.toISOString()
      });
    }
  });

  notes.forEach((n) => {
    if (!seen.has(`note_created:${n.id}`)) {
      seen.add(`note_created:${n.id}`);
      const d = n.createdAt ? new Date(n.createdAt) : new Date();
      const validD = isNaN(d.getTime()) ? new Date() : d;
      additions.push({
        id: `bf_nc_${n.id}`,
        type: 'note_created',
        entityId: n.id,
        title: n.title,
        date: getLocalDateString(validD),
        timestamp: validD.toISOString()
      });
    }
  });

  roadmaps.forEach((r) => {
    r.nodes.forEach((n) => {
      if (normStatus(n.state) === 'complete' && !seen.has(`roadmap_node_completed:${n.id}`)) {
        seen.add(`roadmap_node_completed:${n.id}`);
        const now = new Date();
        additions.push({
          id: `bf_rn_${n.id}`,
          type: 'roadmap_node_completed',
          entityId: n.id,
          title: n.title,
          meta: r.title,
          date: getLocalDateString(now),
          timestamp: now.toISOString()
        });
      }
    });
  });

  if (additions.length > 0) {
    saveActivityLedger([...existing, ...additions]);
  }
}
