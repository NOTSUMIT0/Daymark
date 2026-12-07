import { Task } from '../types';
import { logSecurityEvent } from './security';

export interface NotificationSettings {
  enabled: boolean;
  dueDateReminders: boolean;
  focusSprintAlerts: boolean;
  advanceDays: number;
}

const SETTINGS_KEY = 'daymark.notificationSettings';
const NOTIFIED_TASKS_KEY = 'daymark.notifiedTaskMap';

const CHANNEL_DUE = 'daymark_due_tasks';
const CHANNEL_MISSED = 'daymark_missed_tasks';
const CHANNEL_FOCUS = 'daymark_focus_alerts';
const CHANNEL_FOCUS_RUNNING = 'daymark_focus_running';

export const FOCUS_ONGOING_ID = 99001;
export const FOCUS_COMPLETE_ID = 99002;
export const FOCUS_WARNING_ID = 99003;

let channelsInitialized = false;
let lastScheduledSignature = '';

export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeTaskStatus(status: string): 'pending' | 'progress' | 'complete' {
  const s = (status || '').toLowerCase().trim();
  if (s === 'complete' || s === 'completed' || s === 'done') return 'complete';
  if (s === 'progress' || s === 'in-progress' || s === 'in progress' || s === 'in_progress' || s === 'doing') {
    return 'progress';
  }
  return 'pending';
}

export function isTaskMissed(task: Task, todayStr: string = getLocalDateString()): boolean {
  const status = normalizeTaskStatus(task.status);
  if (status === 'complete') return false;
  if (!task.dueDate || !task.dueDate.trim()) return false;
  return task.dueDate < todayStr;
}

function hashTaskNotificationId(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(hash % 2000000000) + 1000;
}

async function ensureCapacitorChannels() {
  if (channelsInitialized) return;
  if (typeof window === 'undefined' || !(window as any).Capacitor?.isNativePlatform?.()) return;

  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    if (typeof LocalNotifications.createChannel === 'function') {
      await LocalNotifications.createChannel({
        id: CHANNEL_DUE,
        name: 'Due Task Reminders',
        description: 'Reminders for tasks due today or tomorrow',
        importance: 4,
        visibility: 1
      });
      await LocalNotifications.createChannel({
        id: CHANNEL_MISSED,
        name: 'Missed Task Alerts',
        description: 'Alerts for tasks whose due date has passed while still pending or in progress',
        importance: 5,
        visibility: 1
      });
      await LocalNotifications.createChannel({
        id: CHANNEL_FOCUS,
        name: 'Focus Sprint Alerts',
        description: 'Focus timer completion and warning alerts',
        importance: 5,
        visibility: 1,
        vibration: true
      });
      await LocalNotifications.createChannel({
        id: CHANNEL_FOCUS_RUNNING,
        name: 'Active Focus Timer',
        description: 'Live focus sprint timer status in notification shade',
        importance: 2,
        visibility: 1,
        vibration: false
      });
    }
    channelsInitialized = true;
  } catch (err) {
    console.warn('Capacitor notification channel setup warning:', err);
  }
}

export function getNotificationSettings(): NotificationSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {
    enabled: true,
    dueDateReminders: true,
    focusSprintAlerts: true,
    advanceDays: 1
  };
}

export function saveNotificationSettings(settings: NotificationSettings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

/**
 * Request OS system notification permission (Windows & Android)
 */
export async function requestNotificationPermission(): Promise<boolean> {
  try {
    // 1. Mobile Android (Capacitor) Native Permission
    if (typeof window !== 'undefined' && (window as any).Capacitor?.isNativePlatform?.()) {
      await ensureCapacitorChannels();
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const status = await LocalNotifications.requestPermissions();
      logSecurityEvent('Capacitor Notification Permission', `Status: ${status.display}`, 'info');
      return status.display === 'granted';
    }

    // 2. Web & Desktop Browser Permission
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') return true;
      if (Notification.permission !== 'denied') {
        const permission = await Notification.requestPermission();
        logSecurityEvent('Notification Permission', `Status: ${permission}`, 'info');
        return permission === 'granted';
      }
    }
  } catch (err) {
    console.warn('Native notification permission error:', err);
  }
  return false;
}

/**
 * Trigger a native System OS Notification (Windows Desktop / Web / Mobile)
 */
export async function sendNativeNotification(
  title: string,
  body: string,
  tag?: string,
  channelId: string = CHANNEL_DUE
) {
  const settings = getNotificationSettings();
  if (!settings.enabled) return;

  try {
    // 1. Try Capacitor LocalNotifications for Android Mobile
    if (typeof window !== 'undefined' && (window as any).Capacitor?.isNativePlatform?.()) {
      await ensureCapacitorChannels();
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.schedule({
        notifications: [
          {
            id: tag ? hashTaskNotificationId(tag) : Math.floor(Math.random() * 100000) + 1000,
            title,
            body,
            channelId,
            smallIcon: 'ic_stat_daymark',
            iconColor: '#DC8064',
            schedule: { at: new Date(Date.now() + 150) }
          }
        ]
      });
      return;
    }

    // 2. Try Tauri Desktop Native Notification Plugin if in Tauri container
    if (typeof window !== 'undefined' && (window as any).__TAURI__) {
      try {
        const tauriPlugin = '@tauri-apps/plugin-notification';
        const tauriNotif = await import(/* @vite-ignore */ tauriPlugin);
        let permission = await tauriNotif.isPermissionGranted();
        if (!permission) {
          const permissionGrant = await tauriNotif.requestPermission();
          permission = permissionGrant === 'granted';
        }
        if (permission) {
          tauriNotif.sendNotification({ title, body });
          return;
        }
      } catch {
        console.warn('Tauri notification plugin not installed, falling back to Web API');
      }
    }

    // 3. Fallback to standard Windows Web Notification API
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification(title, {
          body,
          tag,
          icon: '/favicon.svg'
        });
      } else if (Notification.permission !== 'denied') {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
          new Notification(title, { body, tag });
        }
      }
    }
  } catch (err) {
    console.warn('Notification delivery fallback:', err);
  }
}

function getCurrentTimeSlot(): string {
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}

/**
 * Schedule Native Capacitor Local Notifications for Android Native OS Alarm Manager.
 * - Completed tasks: all prior scheduled reminders are cleared.
 * - Passed due date while still pending/in-progress: scheduled strictly as "Missed Task" alerts (never "Due").
 * - Due today / tomorrow: scheduled as Due reminders.
 */
export async function scheduleCapacitorNativeReminders(tasks: Task[]) {
  try {
    if (typeof window === 'undefined' || !(window as any).Capacitor?.isNativePlatform?.()) return;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = getLocalDateString(today);

    const activeTasks = tasks.filter((t) => normalizeTaskStatus(t.status) !== 'complete' && t.dueDate);
    const nextSignature =
      todayStr +
      '|' +
      activeTasks.map((t) => `${t.id}:${t.status}:${t.dueDate}:${t.priority}:${t.title}`).join(';');
    if (nextSignature === lastScheduledSignature) return;
    lastScheduledSignature = nextSignature;

    await ensureCapacitorChannels();
    const { LocalNotifications } = await import('@capacitor/local-notifications');

    // Clear stale scheduled reminders before re-scheduling current active tasks
    try {
      const pending = await LocalNotifications.getPending();
      if (pending.notifications && pending.notifications.length > 0) {
        await LocalNotifications.cancel({
          notifications: pending.notifications.map((n) => ({ id: n.id }))
        });
      }
    } catch (cancelErr) {
      console.warn('Cancel stale reminders warning:', cancelErr);
    }

    if (activeTasks.length === 0) return;

    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = getLocalDateString(tomorrow);

    const notificationsToSchedule: any[] = [];

    activeTasks.forEach((task) => {
      const status = normalizeTaskStatus(task.status);
      const statusLabel = status === 'progress' ? 'In Progress' : 'Pending';
      const isMissed = task.dueDate < todayStr;
      const isDueToday = task.dueDate === todayStr;
      const isDueTomorrow = task.dueDate === tomorrowStr;

      if (!isMissed && !isDueToday && !isDueTomorrow) return;

      let title = '';
      let body = '';
      let channelId = CHANNEL_DUE;

      if (isMissed) {
        title = `Missed Task: "${task.title}"`;
        body = `Due date (${task.dueDate}) passed while task is still ${statusLabel}. Priority: ${task.priority.toUpperCase()}.`;
        channelId = CHANNEL_MISSED;
      } else if (isDueToday) {
        title = `Due Today: "${task.title}"`;
        body = `"${task.title}" is due today (${task.dueDate}). Status: ${statusLabel} · Priority: ${task.priority.toUpperCase()}.`;
      } else {
        title = `Due Tomorrow: "${task.title}"`;
        body = `"${task.title}" is scheduled for tomorrow (${task.dueDate}). Priority: ${task.priority.toUpperCase()}.`;
      }

      const slotTimes = [
        { key: '0900', h: 9, m: 0 },
        { key: '1330', h: 13, m: 30 },
        { key: '1830', h: 18, m: 30 }
      ];

      slotTimes.forEach(({ key, h, m }) => {
        const schedTime = new Date();
        schedTime.setHours(h, m, 0, 0);

        if (schedTime.getTime() > Date.now()) {
          notificationsToSchedule.push({
            id: hashTaskNotificationId(`${task.id}_${todayStr}_${key}_${isMissed ? 'missed' : 'due'}`),
            title,
            body,
            channelId,
            schedule: { at: schedTime },
            smallIcon: 'ic_stat_daymark',
            iconColor: '#DC8064'
          });
        }
      });
    });

    if (notificationsToSchedule.length > 0) {
      await LocalNotifications.schedule({ notifications: notificationsToSchedule });
      logSecurityEvent(
        'Capacitor LocalNotifications Scheduled',
        `Scheduled ${notificationsToSchedule.length} native reminders`,
        'info'
      );
    }
  } catch (err) {
    console.warn('Capacitor native scheduling warning:', err);
  }
}

/**
 * Proactively evaluate tasks:
 * - Completed tasks: never notified.
 * - Past due date + still Pending/In Progress: emits a "Missed Task" notification (does NOT emit a "Due" notification).
 * - Due today/tomorrow: emits Due reminder.
 */
export function checkAndNotifyDueTasks(tasks: Task[]) {
  const settings = getNotificationSettings();
  if (!settings.enabled || !settings.dueDateReminders) return;

  try {
    const rawNotified = localStorage.getItem(NOTIFIED_TASKS_KEY);
    const notifiedMap: Record<string, string> = rawNotified ? JSON.parse(rawNotified) : {};

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = getLocalDateString(today);

    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = getLocalDateString(tomorrow);

    const currentSlot = getCurrentTimeSlot();

    tasks.forEach((task) => {
      const status = normalizeTaskStatus(task.status);
      if (status === 'complete' || !task.dueDate) return;

      const statusLabel = status === 'progress' ? 'In Progress' : 'Pending';
      const missed = isTaskMissed(task, todayStr);
      const isDueToday = task.dueDate === todayStr;
      const isDueTomorrow = task.dueDate === tomorrowStr;
      const isHighPri = (task.priority || '').toLowerCase() === 'high';

      if (missed) {
        const missedKey = `missed_${task.id}_${todayStr}_${currentSlot}`;
        if (!notifiedMap[missedKey]) {
          const title = `Missed Task: "${task.title}"`;
          const body = `Due date (${task.dueDate}) passed — still ${statusLabel}. Priority: ${task.priority.toUpperCase()}.`;
          sendNativeNotification(title, body, `missed_${task.id}`, CHANNEL_MISSED);
          notifiedMap[missedKey] = new Date().toISOString();
          logSecurityEvent(
            'Missed Task Notification Fired',
            `Task: ${task.title} (Status: ${statusLabel}, Due: ${task.dueDate})`,
            'warn'
          );
        }
        return; // Strictly do NOT send a "Due" notification for missed tasks
      }

      const slotKey = `notif_${task.id}_${todayStr}_${currentSlot}`;
      if ((isDueToday || isDueTomorrow) && !notifiedMap[slotKey]) {
        const title = isDueToday ? `Due Today: "${task.title}"` : `Due Tomorrow: "${task.title}"`;
        const body = isDueToday
          ? `Reminder: "${task.title}" is due today (${task.dueDate})! Priority: ${task.priority.toUpperCase()} · Status: ${statusLabel}.`
          : `Upcoming Task: "${task.title}" is due tomorrow (${task.dueDate}). Priority: ${task.priority.toUpperCase()}.`;

        sendNativeNotification(title, body, `task_${task.id}`, CHANNEL_DUE);
        notifiedMap[slotKey] = new Date().toISOString();
        logSecurityEvent(
          'Due Date Notification Fired',
          `Task: ${task.title} (Slot: ${currentSlot}, Due: ${task.dueDate})`,
          'info'
        );
      }

      const highPriSlotKey = `highpri_${task.id}_${todayStr}_${currentSlot}`;
      if (isHighPri && isDueToday && !notifiedMap[highPriSlotKey]) {
        const title = `[High Priority] Due Today: "${task.title}"`;
        const body = `Urgent: "${task.title}" is HIGH priority and still ${statusLabel}.`;

        sendNativeNotification(title, body, `highpri_${task.id}`, CHANNEL_DUE);
        notifiedMap[highPriSlotKey] = new Date().toISOString();
        logSecurityEvent('High Priority Notification Fired', `Task: ${task.title}`, 'info');
      }
    });

    localStorage.setItem(NOTIFIED_TASKS_KEY, JSON.stringify(notifiedMap));
    void scheduleCapacitorNativeReminders(tasks);
  } catch (err) {
    console.warn('Error evaluating task due/missed notifications:', err);
  }
}

/**
 * Notify when focus timer hits 1 minute (60 seconds remaining)
 */
export function notifyFocusSprintWarning(mainFocus: string) {
  const settings = getNotificationSettings();
  if (!settings.enabled || !settings.focusSprintAlerts) return;

  const title = `1 Minute Remaining — Focus Sprint`;
  const body = `Your focus session for "${mainFocus || 'Primary Deliverable'}" completes in 60 seconds!`;

  sendNativeNotification(title, body, 'focus_warning', CHANNEL_FOCUS);
  logSecurityEvent('Focus Sprint Alert', '1 minute remaining alert sent', 'info');
}

function formatClockTime(timestampMs: number): string {
  try {
    return new Date(timestampMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatRemainingReadable(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/**
 * Displays a persistent ongoing notification in Android Notification Bar
 * AND schedules exact background completion / 1-min warning alerts via AlarmManager
 * so the timer finishes reliably even when Daymark is backgrounded or user is in another app.
 */
export async function startFocusBackgroundNotifications(
  mainFocus: string,
  endTimeMs: number,
  remainingSec: number
) {
  try {
    if (typeof window === 'undefined' || !(window as any).Capacitor?.isNativePlatform?.()) return;

    await ensureCapacitorChannels();
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const perm = await LocalNotifications.checkPermissions().catch(() => null);
    if (perm && perm.display !== 'granted') {
      await LocalNotifications.requestPermissions().catch(() => {});
    }

    const focusTitle = mainFocus?.trim() || 'Daily Main Focus';
    const endsAtLabel = formatClockTime(endTimeMs);

    const toSchedule: any[] = [
      {
        id: FOCUS_ONGOING_ID,
        title: `Focus Running · ${formatRemainingReadable(remainingSec)} left`,
        body: `${focusTitle} · Ends at ${endsAtLabel}`,
        channelId: CHANNEL_FOCUS_RUNNING,
        ongoing: true,
        autoCancel: false,
        smallIcon: 'ic_stat_daymark',
        iconColor: '#DC8064',
        schedule: { at: new Date(Date.now() + 80) }
      },
      {
        id: FOCUS_COMPLETE_ID,
        title: 'Focus Sprint Complete!',
        body: `Time is up for "${focusTitle}". Tap to return to Daymark.`,
        channelId: CHANNEL_FOCUS,
        smallIcon: 'ic_stat_daymark',
        iconColor: '#4D8C65',
        schedule: { at: new Date(endTimeMs), allowWhileIdle: true }
      }
    ];

    if (remainingSec > 75) {
      toSchedule.push({
        id: FOCUS_WARNING_ID,
        title: '1 Minute Remaining — Focus Sprint',
        body: `"${focusTitle}" finishes in 60 seconds.`,
        channelId: CHANNEL_FOCUS,
        smallIcon: 'ic_stat_daymark',
        iconColor: '#D99B26',
        schedule: { at: new Date(endTimeMs - 60000), allowWhileIdle: true }
      });
    }

    await LocalNotifications.schedule({ notifications: toSchedule });
  } catch (err) {
    console.warn('Focus background notification start warning:', err);
  }
}

export async function updateFocusOngoingNotification(
  mainFocus: string,
  endTimeMs: number,
  remainingSec: number
) {
  try {
    if (typeof window === 'undefined' || !(window as any).Capacitor?.isNativePlatform?.()) return;
    await ensureCapacitorChannels();
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const focusTitle = mainFocus?.trim() || 'Daily Main Focus';
    const endsAtLabel = formatClockTime(endTimeMs);

    await LocalNotifications.schedule({
      notifications: [
        {
          id: FOCUS_ONGOING_ID,
          title: `Focus Running · ${formatRemainingReadable(remainingSec)} left`,
          body: `${focusTitle} · Ends at ${endsAtLabel}`,
          channelId: CHANNEL_FOCUS_RUNNING,
          ongoing: true,
          autoCancel: false,
          smallIcon: 'ic_stat_daymark',
          iconColor: '#DC8064',
          schedule: { at: new Date(Date.now() + 50) }
        }
      ]
    });
  } catch {}
}

export async function stopFocusBackgroundNotifications(clearCompleteToo = false) {
  try {
    if (typeof window === 'undefined' || !(window as any).Capacitor?.isNativePlatform?.()) return;
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const ids = [FOCUS_ONGOING_ID, FOCUS_WARNING_ID, FOCUS_COMPLETE_ID];
    await LocalNotifications.cancel({
      notifications: ids.map((id) => ({ id }))
    }).catch(() => {});

    const removeIds = clearCompleteToo
      ? [FOCUS_ONGOING_ID, FOCUS_WARNING_ID, FOCUS_COMPLETE_ID]
      : [FOCUS_ONGOING_ID, FOCUS_WARNING_ID];
    await LocalNotifications.removeDeliveredNotificationsById({ ids: removeIds }).catch(() => {});
  } catch {}
}

export function notifyFocusCompleted(mainFocus: string) {
  const title = 'Focus Sprint Complete!';
  const body = `Time is up for "${mainFocus || 'Daily Main Focus'}".`;
  // Web / Desktop browser notification fallback; Android uses scheduled AlarmManager FOCUS_COMPLETE_ID
  if (typeof window !== 'undefined' && !(window as any).Capacitor?.isNativePlatform?.()) {
    sendNativeNotification(title, body, 'focus_complete', CHANNEL_FOCUS);
  }
  logSecurityEvent('Focus Sprint Completed', `Completed sprint for: ${mainFocus}`, 'info');
}
