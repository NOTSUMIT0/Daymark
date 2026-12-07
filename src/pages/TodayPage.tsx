import { useState, useEffect } from 'react';
import { Task, Note, RoadmapMap, NodeStatus } from '../types';
import { CustomSelect } from '../components/CustomSelect';
import { DialogOptions } from '../components/AppDialogModal';
import { showCautionToast } from '../utils/toast';
import { getLocalDateString, isTaskMissed } from '../utils/notificationService';

interface TodayPageProps {
  tasks: Task[];
  onUpdateTaskStatus: (taskId: string, status: NodeStatus) => void;
  onAddTask?: (newTask: Omit<Task, 'id' | 'createdAt'>) => void;
  notes: Note[];
  onSaveNote: (title: string, content: string) => void;
  roadmaps: RoadmapMap[];
  onNavigate: (page: string) => void;
  onShowDialog?: (opts: Omit<DialogOptions, 'isOpen'>) => void;

  // Global Focus Timer Props
  mainFocus: string;
  setMainFocus: React.Dispatch<React.SetStateAction<string>>;
  focusDone: boolean;
  setFocusDone: React.Dispatch<React.SetStateAction<boolean>>;
  customMinutes: number;
  setCustomMinutes: React.Dispatch<React.SetStateAction<number>>;
  timerSeconds: number;
  setTimerSeconds: React.Dispatch<React.SetStateAction<number>>;
  isTimerActive: boolean;
  setIsTimerActive: React.Dispatch<React.SetStateAction<boolean>>;
  isMiniPlayerOpen: boolean;
  setIsMiniPlayerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isMobile?: boolean;
}

// Helpers for data normalization
function normalizeStatus(status: string): NodeStatus {
  const s = (status || '').toLowerCase().trim();
  if (s === 'complete' || s === 'completed' || s === 'done') return 'complete';
  if (s === 'progress' || s === 'in-progress' || s === 'in progress' || s === 'in_progress' || s === 'doing') {
    return 'progress';
  }
  return 'pending';
}

function normalizePriority(priority: string): 'high' | 'med' | 'low' {
  const p = (priority || '').toLowerCase().trim();
  if (p === 'high' || p === 'urgent') return 'high';
  if (p === 'med' || p === 'medium' || p === 'normal') return 'med';
  return 'low';
}

export interface RoutineItem {
  id: string;
  label: string;
  category: string;
}

const DEFAULT_ROUTINES: RoutineItem[] = [
  { id: 'r1', label: 'Morning Prep: Triaging priorities & clear calendar', category: 'Morning' },
  { id: 'r2', label: 'Deep Work Sprint: 90-min uninterrupted execution block', category: 'Focus' },
  { id: 'r3', label: 'Midday Sync: Review roadmap milestones & unblock team', category: 'Review' },
  { id: 'r4', label: 'EOD Log: Update daily work log & stage tomorrow’s deck', category: 'Shutdown' }
];

export function TodayPage({
  tasks,
  onUpdateTaskStatus,
  onAddTask,
  notes,
  onSaveNote,
  roadmaps,
  onNavigate,
  onShowDialog,
  mainFocus,
  setMainFocus,
  focusDone,
  setFocusDone,
  customMinutes,
  setCustomMinutes,
  timerSeconds,
  setTimerSeconds,
  isTimerActive,
  setIsTimerActive,
  isMiniPlayerOpen: _isMiniPlayerOpen,
  setIsMiniPlayerOpen,
  isMobile = false
}: TodayPageProps) {
  const d = new Date();
  const dayName = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(d);
  const monthYear = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(d);
  const todayStr = getLocalDateString(d);

  const [isEditingFocus, setIsEditingFocus] = useState(false);
  const [isEditingTimer, setIsEditingTimer] = useState(false);
  const [tempMinutesInput, setTempMinutesInput] = useState(String(customMinutes));

  const formatTimer = (sec: number) => {
    const safeSec = Math.max(0, sec);
    const mins = Math.floor(safeSec / 60);
    const remainder = safeSec % 60;
    return `${mins.toString().padStart(2, '0')}:${remainder.toString().padStart(2, '0')}`;
  };

  const handleSaveTimerDuration = (mins?: number) => {
    const val = mins !== undefined ? mins : parseInt(tempMinutesInput, 10) || 25;
    const clamped = Math.max(1, Math.min(180, val));
    setCustomMinutes(clamped);
    setTimerSeconds(clamped * 60);
    setIsTimerActive(false);
    setIsEditingTimer(false);
    localStorage.setItem('daymark.focusTimerMinutes', String(clamped));
  };

  // Executive Rituals / Routines List State (Fully Editable)
  const [routinesList, setRoutinesList] = useState<RoutineItem[]>(() => {
    try {
      const stored = localStorage.getItem('daymark.routinesList');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_ROUTINES;
  });

  const [editingRoutineId, setEditingRoutineId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [editingCategory, setEditingCategory] = useState('');

  const [newRoutineLabel, setNewRoutineLabel] = useState('');
  const [newRoutineCategory, setNewRoutineCategory] = useState('Focus');
  const [isAddingRoutine, setIsAddingRoutine] = useState(false);

  // Daily Routine Checkpoints Completion State
  const [routineDone, setRoutineDone] = useState<Record<string, boolean>>(() => {
    try {
      const stored = localStorage.getItem(`daymark.routines.${todayStr}`);
      return stored ? JSON.parse(stored) : {};
    } catch {
      return {};
    }
  });

  // Agenda Quick Capture State
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<'high' | 'med' | 'low'>('high');

  // Work Log state (Desktop PC only)
  const latestNote = notes[0] || { title: '', content: '' };
  const [logTitle, setLogTitle] = useState(latestNote.title || `Work Log — ${dayName}`);
  const [logContent, setLogContent] = useState(latestNote.content || '');
  const [savedFeedback, setSavedFeedback] = useState(false);

  // Persistence Effects
  useEffect(() => {
    localStorage.setItem('daymark.todayFocus', mainFocus);
  }, [mainFocus]);

  useEffect(() => {
    localStorage.setItem('daymark.todayFocusDone', String(focusDone));
  }, [focusDone]);

  useEffect(() => {
    localStorage.setItem('daymark.routinesList', JSON.stringify(routinesList));
  }, [routinesList]);

  useEffect(() => {
    localStorage.setItem(`daymark.routines.${todayStr}`, JSON.stringify(routineDone));
  }, [routineDone, todayStr]);

  // Routine Actions
  const handleToggleRoutine = (id: string) => {
    setRoutineDone((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleStartEditRoutine = (r: RoutineItem) => {
    setIsAddingRoutine(false);
    setEditingRoutineId(r.id);
    setEditingLabel(r.label);
    setEditingCategory(r.category);
  };

  const handleSaveEditRoutine = (id: string) => {
    if (!editingLabel.trim()) {
      showCautionToast('Routine label cannot be empty');
      return;
    }
    setRoutinesList((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, label: editingLabel.trim(), category: editingCategory.trim() || 'General' }
          : item
      )
    );
    setEditingRoutineId(null);
  };

  const handleDeleteRoutine = (id: string) => {
    const routine = routinesList.find((r) => r.id === id);
    const label = routine ? routine.label : 'this ritual';
    if (onShowDialog) {
      onShowDialog({
        title: 'Delete Daily Ritual',
        message: `Are you sure you want to delete "${label}"?`,
        type: 'danger',
        confirmLabel: 'Delete Ritual',
        cancelLabel: 'Cancel',
        onConfirm: () => {
          setRoutinesList((prev) => prev.filter((item) => item.id !== id));
        }
      });
    } else {
      setRoutinesList((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const handleAddRoutine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoutineLabel.trim()) {
      showCautionToast('Please enter a routine label');
      return;
    }
    const newItem: RoutineItem = {
      id: `r_${Date.now()}`,
      label: newRoutineLabel.trim(),
      category: newRoutineCategory.trim() || 'Focus'
    };
    setRoutinesList((prev) => [...prev, newItem]);
    setNewRoutineLabel('');
    setIsAddingRoutine(false);
  };

  // Agenda Quick Add Handler
  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) {
      showCautionToast('Please enter a task title');
      return;
    }
    if (onAddTask) {
      onAddTask({
        title: quickTitle.trim(),
        detail: '',
        priority: quickPriority,
        status: 'pending',
        dueDate: todayStr,
        category: 'Focus'
      });
    }
    setQuickTitle('');
    if (isMobile) {
      showCautionToast('Added to Today’s Queue', 'success');
    }
  };

  const handleSaveLog = () => {
    if (!logTitle.trim() && !logContent.trim()) {
      showCautionToast('Please enter a work log title or note');
      return;
    }
    onSaveNote(logTitle, logContent);
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2000);
  };

  // Normalized task calculations
  const completedTasksCount = tasks.filter((t) => normalizeStatus(t.status) === 'complete').length;
  const activeTasksAll = tasks.filter((t) => normalizeStatus(t.status) !== 'complete');

  // For Mobile: strictly pending & in-progress tasks sorted by urgency (Missed/High/In Progress first), capped to top 3
  const priorityWeight: Record<'high' | 'med' | 'low', number> = { high: 0, med: 1, low: 2 };
  const mobileActiveQueue = [...activeTasksAll]
    .sort((a, b) => {
      const aMissed = isTaskMissed(a, todayStr) ? 0 : 1;
      const bMissed = isTaskMissed(b, todayStr) ? 0 : 1;
      if (aMissed !== bMissed) return aMissed - bMissed;
      const pDiff =
        priorityWeight[normalizePriority(a.priority)] - priorityWeight[normalizePriority(b.priority)];
      if (pDiff !== 0) return pDiff;
      const aProg = normalizeStatus(a.status) === 'progress' ? 0 : 1;
      const bProg = normalizeStatus(b.status) === 'progress' ? 0 : 1;
      return aProg - bProg;
    })
    .slice(0, 3);

  const todayTasks = tasks.slice(0, 5);

  const activeRoadmap = roadmaps[0];
  const completedNodes =
    activeRoadmap?.nodes.filter((n) => normalizeStatus(n.state) === 'complete').length || 0;
  const totalNodes = activeRoadmap?.nodes.length || 0;
  const roadmapPct = totalNodes > 0 ? Math.round((completedNodes / totalNodes) * 100) : 0;

  const routineCompletedCount = routinesList.filter((r) => routineDone[r.id]).length;

  const handleToggleStartSprint = () => {
    if (!isTimerActive && timerSeconds <= 0) {
      setTimerSeconds(customMinutes * 60);
    }
    setIsTimerActive((prev) => !prev);
  };

  // =========================================================================
  // DEDICATED MOBILE TODAY VIEW (NO JOURNAL & RECORD, ACTIVE-ONLY QUEUE)
  // =========================================================================
  if (isMobile) {
    return (
      <section className="page today-page mobile-today-view">
        {/* Clean Mobile Date Hero (Preserves Georgia Serif Day & Date) */}
        <div className="date-hero mob-today-hero">
          <div className="mob-today-date-col">
            <p className="day-name">{dayName}</p>
            <strong className="day-number">{d.getDate()}</strong>
            <span className="month-year">{monthYear}</span>
          </div>
          <div className="hero-stats mob-today-stats">
            <b>
              {completedTasksCount} / {tasks.length} Tasks Done
            </b>
            <small>Daily Focus Progress</small>
          </div>
        </div>

        {/* Daily Main Focus + Background Notification Timer */}
        <section className="mob-today-card mob-focus-card">
          <div className="mob-focus-head">
            <button
              type="button"
              className={`mob-check-btn ${focusDone ? 'checked' : ''}`}
              onClick={() => setFocusDone((prev) => !prev)}
              aria-label="Toggle Daily Main Focus complete"
            >
              {focusDone && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
            </button>

            <div className="mob-focus-meta">
              <span className="focus-tag">DAILY MAIN FOCUS</span>
              <span
                className={`focus-status-pill ${
                  focusDone ? 'completed' : isTimerActive ? 'active' : 'idle'
                }`}
              >
                {focusDone ? 'COMPLETED' : isTimerActive ? 'ACTIVE IN BAR' : 'READY'}
              </span>
            </div>

            <button
              type="button"
              className="mob-today-icon-btn"
              onClick={() => setIsEditingFocus((prev) => !prev)}
              aria-label="Edit Daily Main Focus"
              title="Edit Focus"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
            </button>
          </div>

          {isEditingFocus ? (
            <div className="mob-focus-edit-row">
              <input
                type="text"
                className="mob-focus-edit-input"
                value={mainFocus}
                onChange={(e) => setMainFocus(e.target.value)}
                placeholder="What is your #1 priority today?"
              />
              <button
                type="button"
                className="primary-button mob-focus-save-btn"
                onClick={() => {
                  if (!mainFocus.trim()) {
                    showCautionToast('Please enter a main focus objective');
                    return;
                  }
                  setIsEditingFocus(false);
                }}
              >
                Save
              </button>
            </div>
          ) : (
            <h3
              className={`mob-focus-title ${focusDone ? 'completed' : ''}`}
              onClick={() => setIsEditingFocus(true)}
            >
              {mainFocus}
            </h3>
          )}

          {/* Sprint Timer Box */}
          <div className="mob-focus-timer-box">
            {isEditingTimer ? (
              <div className="mob-timer-editor">
                <div className="mob-timer-input-row">
                  <input
                    type="number"
                    min="1"
                    max="180"
                    className="mob-timer-num-input"
                    value={tempMinutesInput}
                    onChange={(e) => setTempMinutesInput(e.target.value)}
                  />
                  <span className="mob-timer-unit">MIN</span>
                  <div className="mob-timer-presets">
                    {[15, 25, 45, 60].map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`mob-timer-preset-pill ${customMinutes === m ? 'active' : ''}`}
                        onClick={() => {
                          setTempMinutesInput(String(m));
                          handleSaveTimerDuration(m);
                        }}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mob-timer-edit-actions">
                  <button
                    type="button"
                    className="quiet-button mob-timer-action-btn"
                    onClick={() => setIsEditingTimer(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="primary-button mob-timer-action-btn"
                    onClick={() => handleSaveTimerDuration()}
                  >
                    Set Time
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="mob-timer-clock-btn"
                  onClick={() => {
                    setTempMinutesInput(String(customMinutes));
                    setIsEditingTimer(true);
                  }}
                >
                  <span className="mob-timer-digits">{formatTimer(timerSeconds)}</span>
                  <span className="mob-timer-sub">
                    {isTimerActive
                      ? 'Counting in notification bar · 4s alarm on end'
                      : `${customMinutes}m Sprint · Tap digits to edit duration`}
                  </span>
                </button>

                <div className="mob-timer-controls-row">
                  <button
                    type="button"
                    className={`mob-timer-primary-btn ${isTimerActive ? 'running' : ''}`}
                    onClick={handleToggleStartSprint}
                  >
                    {isTimerActive ? (
                      <>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                          <rect x="6" y="4" width="4" height="16" rx="1" />
                          <rect x="14" y="4" width="4" height="16" rx="1" />
                        </svg>
                        <span>Pause Sprint</span>
                      </>
                    ) : (
                      <>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                          <polygon points="5 3 19 12 5 21 5 3" />
                        </svg>
                        <span>Start Sprint</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    className="mob-timer-secondary-btn"
                    onClick={() => {
                      setIsTimerActive(false);
                      setTimerSeconds(customMinutes * 60);
                    }}
                  >
                    Reset
                  </button>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Up Next Today — Strictly Pending & In Progress Queue */}
        <section className="mob-today-card mob-today-agenda">
          <div className="mob-section-head">
            <div>
              <p className="eyebrow">UP NEXT TODAY</p>
              <h2>Active Focus Queue</h2>
            </div>
            <button
              type="button"
              className="mob-section-link-btn"
              onClick={() => onNavigate('Tasks')}
            >
              All Tasks ({activeTasksAll.length}) →
            </button>
          </div>

          {/* Sleek Quick Capture Row */}
          <form className="mob-quick-capture" onSubmit={handleQuickAdd}>
            <input
              type="text"
              className="mob-quick-input"
              placeholder="Quick task for today..."
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
            />
            <CustomSelect
              className="mob-quick-priority"
              value={quickPriority}
              options={[
                { value: 'high', label: 'High' },
                { value: 'med', label: 'Med' },
                { value: 'low', label: 'Low' }
              ]}
              onChange={(val) => setQuickPriority(val as 'high' | 'med' | 'low')}
            />
            <button type="submit" className="primary-button mob-quick-add-btn" aria-label="Add quick task">
              +
            </button>
          </form>

          {/* Active Task Queue (Matches TasksPage Status Pill; Completed Tasks Disappear) */}
          <div className="mob-today-queue-list">
            {mobileActiveQueue.length === 0 ? (
              <div className="mob-today-queue-empty">
                <p>No pending or in-progress tasks left today.</p>
                <span>Quick add one above or open Tasks to review completed items.</span>
              </div>
            ) : (
              mobileActiveQueue.map((t) => {
                const normStatus = normalizeStatus(t.status);
                const normPriority = normalizePriority(t.priority);
                const missed = isTaskMissed(t, todayStr);

                return (
                  <article key={t.id} className="mob-today-task-card">
                    <div className="mob-task-top">
                      <button
                        type="button"
                        className={`status-toggle-btn ${normStatus}`}
                        onClick={() => {
                          const nextStatus: NodeStatus =
                            normStatus === 'pending' ? 'progress' : 'complete';
                          onUpdateTaskStatus(t.id, nextStatus);
                          if (nextStatus === 'complete') {
                            showCautionToast('Task completed! Cleared from Today’s queue', 'success');
                          }
                        }}
                      >
                        <span className="dot" />
                        <span>{normStatus === 'progress' ? 'IN PROGRESS' : 'PENDING'}</span>
                      </button>

                      <div className="mob-task-right-tags">
                        {missed && <span className="mob-missed-tag">MISSED</span>}
                        <span className={`priority-tag ${normPriority}`}>
                          {normPriority === 'high' ? 'HIGH' : normPriority === 'low' ? 'LOW' : 'MEDIUM'}
                        </span>
                      </div>
                    </div>

                    <h3 className="mob-today-task-title">{t.title}</h3>

                    {(t.detail || t.dueDate || t.resourceUrl) && (
                      <div className="mob-today-task-meta">
                        {t.dueDate && (
                          <span className={`mob-due-pill ${missed ? 'missed' : ''}`}>
                            {t.dueDate}
                          </span>
                        )}
                        {t.resourceUrl && (
                          <a
                            href={t.resourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="resource-chip"
                            onClick={(e) => e.stopPropagation()}
                          >
                            🔗 {t.resourceLabel || 'Link'}
                          </a>
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </section>

        {/* Daily Routine Checkpoints (Redesigned Clean Checklist) */}
        <section className="mob-today-card mob-routines-card">
          <div className="mob-section-head">
            <div>
              <p className="eyebrow">DAILY RITUALS</p>
              <h2>Routine Checkpoints</h2>
            </div>
            <div className="mob-routine-head-right">
              <span className="mob-routine-pill">
                {routineCompletedCount}/{routinesList.length}
              </span>
              <button
                type="button"
                className="mob-today-icon-btn"
                onClick={() => {
                  setEditingRoutineId(null);
                  setIsAddingRoutine((prev) => !prev);
                }}
                aria-label="Add daily routine checkpoint"
                title="Add Routine"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </button>
            </div>
          </div>

          {isAddingRoutine && (
            <form className="mob-routine-form" onSubmit={handleAddRoutine}>
              <input
                type="text"
                className="mob-routine-form-input"
                placeholder="Ritual name (e.g. Deep Work Block)..."
                value={newRoutineLabel}
                onChange={(e) => setNewRoutineLabel(e.target.value)}
              />
              <div className="mob-routine-form-row">
                <input
                  type="text"
                  className="mob-routine-form-cat"
                  placeholder="Tag (e.g. Focus)"
                  value={newRoutineCategory}
                  onChange={(e) => setNewRoutineCategory(e.target.value)}
                />
                <button
                  type="button"
                  className="quiet-button mob-routine-form-btn"
                  onClick={() => setIsAddingRoutine(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-button mob-routine-form-btn">
                  Add
                </button>
              </div>
            </form>
          )}

          <div className="mob-routines-list">
            {routinesList.length === 0 ? (
              <p className="mob-today-empty-sub">No routine checkpoints yet. Tap + to create one.</p>
            ) : (
              routinesList.map((r) => {
                const isDone = Boolean(routineDone[r.id]);
                const isEditing = editingRoutineId === r.id;

                if (isEditing) {
                  return (
                    <div key={r.id} className="mob-routine-form">
                      <input
                        type="text"
                        className="mob-routine-form-input"
                        value={editingLabel}
                        onChange={(e) => setEditingLabel(e.target.value)}
                      />
                      <div className="mob-routine-form-row">
                        <input
                          type="text"
                          className="mob-routine-form-cat"
                          value={editingCategory}
                          onChange={(e) => setEditingCategory(e.target.value)}
                          placeholder="Tag"
                        />
                        <button
                          type="button"
                          className="quiet-button mob-routine-form-btn"
                          onClick={() => setEditingRoutineId(null)}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="primary-button mob-routine-form-btn"
                          onClick={() => handleSaveEditRoutine(r.id)}
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={r.id} className={`mob-routine-row ${isDone ? 'done' : ''}`}>
                    <button
                      type="button"
                      className={`mob-check-btn sm ${isDone ? 'checked' : ''}`}
                      onClick={() => handleToggleRoutine(r.id)}
                      aria-label={`Mark ${r.label} ${isDone ? 'undone' : 'done'}`}
                    >
                      {isDone && (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                    </button>

                    <div className="mob-routine-text" onClick={() => handleToggleRoutine(r.id)}>
                      <span className="mob-routine-label">{r.label}</span>
                      <span className="mob-routine-cat">{r.category.toUpperCase()}</span>
                    </div>

                    <div className="mob-routine-icons">
                      <button
                        type="button"
                        className="mob-today-icon-btn sm"
                        onClick={() => handleStartEditRoutine(r)}
                        aria-label="Edit ritual"
                        title="Edit"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="mob-today-icon-btn sm danger"
                        onClick={() => handleDeleteRoutine(r.id)}
                        aria-label="Delete ritual"
                        title="Delete"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Active Roadmap Tracker */}
        {activeRoadmap && (
          <section className="mob-today-card mob-today-roadmap">
            <div className="mob-section-head">
              <div>
                <p className="eyebrow">ACTIVE ROADMAP</p>
                <h2>{activeRoadmap.title}</h2>
              </div>
              <button
                type="button"
                className="mob-section-link-btn"
                onClick={() => onNavigate('Roadmaps')}
              >
                Open Canvas →
              </button>
            </div>
            {activeRoadmap.description && (
              <p className="mob-today-roadmap-desc">{activeRoadmap.description}</p>
            )}
            <div className="roadmap-progress-bar">
              <div className="progress-fill" style={{ width: `${roadmapPct}%` }} />
            </div>
            <small className="progress-label">
              {completedNodes} of {totalNodes} milestone nodes completed ({roadmapPct}%)
            </small>
          </section>
        )}
      </section>
    );
  }

  // =========================================================================
  // DESKTOP PC TODAY VIEW (UNCHANGED)
  // =========================================================================
  return (
    <section className="page today-page">
      {/* Date Hero — Large Typography */}
      <div className="date-hero">
        <p className="day-name">{dayName}</p>
        <strong className="day-number">{d.getDate()}</strong>
        <span className="month-year">{monthYear}</span>
        <div className="hero-stats">
          <b>
            {completedTasksCount} / {tasks.length} Tasks Done
          </b>
          <small>Daily Focus Progress</small>
        </div>
      </div>

      {/* Main Focus / Focus Mode Banner — Executive Clean, Emoji-Free, Sprint Timer */}
      <section className="panel focus-banner-panel">
        <div className="focus-banner-content">
          <div className="focus-left">
            <input
              type="checkbox"
              id="focus-checkbox"
              className="focus-checkbox"
              checked={focusDone}
              onChange={(e) => setFocusDone(e.target.checked)}
              title="Mark Main Focus as Completed"
            />
            <div className="focus-text-group">
              <div className="focus-meta-row">
                <span className="focus-tag">DAILY MAIN FOCUS</span>
                <span className={`focus-status-pill ${focusDone ? 'completed' : isTimerActive ? 'active' : 'idle'}`}>
                  {focusDone ? 'COMPLETED' : isTimerActive ? 'FOCUS SPRINT ACTIVE' : 'FOCUS LOCKED'}
                </span>
              </div>

              {isEditingFocus ? (
                <div className="focus-edit-box">
                  <input
                    type="text"
                    className="focus-input-edit"
                    value={mainFocus}
                    onChange={(e) => setMainFocus(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') setIsEditingFocus(false);
                    }}
                    autoFocus
                  />
                  <button
                    type="button"
                    className="primary-button sm-btn"
                    onClick={() => setIsEditingFocus(false)}
                  >
                    Save Focus
                  </button>
                </div>
              ) : (
                <h3
                  className={`focus-heading ${focusDone ? 'completed' : ''}`}
                  onClick={() => setIsEditingFocus(true)}
                  title="Click to edit focus objective"
                >
                  {mainFocus}
                </h3>
              )}
            </div>
          </div>

          {/* Focus Sprint Timer Controls (Editable Duration) */}
          <div className="focus-timer-widget">
            {isEditingTimer ? (
              <div className="timer-edit-box">
                <span className="edit-timer-label">SET TIMER DURATION:</span>
                <div className="timer-edit-input-group">
                  <input
                    type="number"
                    min="1"
                    max="180"
                    className="timer-minutes-input"
                    value={tempMinutesInput}
                    onChange={(e) => setTempMinutesInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveTimerDuration();
                    }}
                    autoFocus
                  />
                  <span className="unit-label">MINUTES</span>
                </div>
                <div className="timer-presets-row">
                  {[15, 25, 45, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      className="preset-chip"
                      onClick={() => {
                        setTempMinutesInput(String(m));
                        handleSaveTimerDuration(m);
                      }}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
                <div className="timer-edit-actions">
                  <button
                    type="button"
                    className="primary-button sm-btn"
                    onClick={() => handleSaveTimerDuration()}
                  >
                    Save Duration
                  </button>
                  <button
                    type="button"
                    className="quiet-button sm-btn"
                    onClick={() => setIsEditingTimer(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div
                  className="timer-display clickable"
                  onClick={() => {
                    setTempMinutesInput(String(customMinutes));
                    setIsEditingTimer(true);
                  }}
                  title="Click to edit timer duration"
                >
                  <span className="timer-digits">{formatTimer(timerSeconds)}</span>
                  <small className="timer-label">{customMinutes}m Sprint • Click to edit</small>
                </div>
                <div className="timer-controls">
                  <button
                    type="button"
                    className={`quiet-button sm-btn ${isTimerActive ? 'active-timer-btn' : ''}`}
                    onClick={handleToggleStartSprint}
                  >
                    {isTimerActive ? 'Pause Sprint' : 'Start Sprint'}
                  </button>
                  <button
                    type="button"
                    className="quiet-button sm-btn"
                    onClick={() => {
                      setIsTimerActive(false);
                      setTimerSeconds(customMinutes * 60);
                    }}
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    className="quiet-button sm-btn"
                    onClick={() => {
                      setTempMinutesInput(String(customMinutes));
                      setIsEditingTimer(true);
                    }}
                  >
                    Edit Time
                  </button>
                  {!isEditingFocus && (
                    <button
                      type="button"
                      className="quiet-button sm-btn"
                      onClick={() => setIsEditingFocus(true)}
                    >
                      Edit Focus
                    </button>
                  )}
                  <button
                    type="button"
                    className="quiet-button sm-btn popout-trigger-btn"
                    onClick={() => setIsMiniPlayerOpen(true)}
                    title="Open Floating Apple Music / Spotify style Focus Mini-Player"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                      <polyline points="15 3 21 3 21 9" />
                      <line x1="10" y1="14" x2="21" y2="3" />
                    </svg>
                    <span>Pop Out Mini-Player</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Dashboard Grid */}
      <div className="dashboard-grid">
        {/* Today's Agenda Panel */}
        <section className="panel agenda-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">PRIORITY ACTION ITEMS</p>
              <h2>Today’s Agenda</h2>
            </div>
            <button className="quiet-button" onClick={() => onNavigate('Tasks')}>
              Manage Tasks →
            </button>
          </div>

          {/* Quick Capture Input Bar */}
          <form className="quick-capture-form" onSubmit={handleQuickAdd}>
            <input
              type="text"
              className="quick-capture-input"
              placeholder="+ Quick capture task or idea for today..."
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
            />
            <CustomSelect
              className="quick-priority-select"
              value={quickPriority}
              options={[
                { value: 'high', label: 'High Priority' },
                { value: 'med', label: 'Normal Priority' },
                { value: 'low', label: 'Low Priority' }
              ]}
              onChange={(val) => setQuickPriority(val as 'high' | 'med' | 'low')}
            />
            <button type="submit" className="primary-button quick-add-btn">
              Add
            </button>
          </form>

          <div className="task-list">
            {todayTasks.length === 0 ? (
              <p className="empty-text">No active tasks scheduled for today. Quick capture one above!</p>
            ) : (
              todayTasks.map((t) => {
                const normStatus = normalizeStatus(t.status);
                const normPriority = normalizePriority(t.priority);
                return (
                  <div key={t.id} className="task-row">
                    <button
                      type="button"
                      className={`status-dot ${normStatus}`}
                      title={`Current Status: ${normStatus}. Click to toggle.`}
                      onClick={() =>
                        onUpdateTaskStatus(
                          t.id,
                          normStatus === 'complete'
                            ? 'pending'
                            : normStatus === 'pending'
                            ? 'progress'
                            : 'complete'
                        )
                      }
                    />
                    <div className="task-info">
                      <strong className={normStatus === 'complete' ? 'completed-text' : ''}>
                        {t.title}
                      </strong>
                      {t.detail && <p>{t.detail}</p>}
                      {t.resourceUrl && (
                        <a
                          href={t.resourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="today-link-chip"
                          onClick={(e) => e.stopPropagation()}
                        >
                          [Link] {t.resourceLabel || 'Resource Link'}
                        </a>
                      )}
                    </div>
                    <span className={`priority-badge ${normPriority}`}>
                      {normPriority.toUpperCase()}
                    </span>
                    {t.dueDate && <span className="due-date">{t.dueDate}</span>}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Daily Routine Checkpoints Panel */}
        <section className="panel routine-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">EXECUTIVE RITUALS</p>
              <h2>Daily Routine Checkpoints</h2>
            </div>
            <div className="routine-head-actions">
              <span className="routine-count-badge">
                {routineCompletedCount} / {routinesList.length} Done
              </span>
              <button
                type="button"
                className="quiet-button sm-btn"
                onClick={() => setIsAddingRoutine((prev) => !prev)}
              >
                {isAddingRoutine ? 'Cancel' : '+ Add Ritual'}
              </button>
            </div>
          </div>

          {isAddingRoutine && (
            <form className="add-routine-form" onSubmit={handleAddRoutine}>
              <input
                type="text"
                className="routine-input"
                placeholder="Ritual title (e.g., Code Review Block)..."
                value={newRoutineLabel}
                onChange={(e) => setNewRoutineLabel(e.target.value)}
                autoFocus
              />
              <input
                type="text"
                className="routine-category-input"
                placeholder="Category (e.g., Focus)"
                value={newRoutineCategory}
                onChange={(e) => setNewRoutineCategory(e.target.value)}
              />
              <button type="submit" className="primary-button sm-btn">
                Save Ritual
              </button>
            </form>
          )}

          <div className="routine-list">
            {routinesList.length === 0 ? (
              <p className="empty-text">No routine checkpoints defined. Click "+ Add Ritual" to create one.</p>
            ) : (
              routinesList.map((r) => {
                const isDone = Boolean(routineDone[r.id]);
                const isEditing = editingRoutineId === r.id;

                if (isEditing) {
                  return (
                    <div key={r.id} className="routine-item editing">
                      <input
                        type="text"
                        className="routine-input"
                        value={editingLabel}
                        onChange={(e) => setEditingLabel(e.target.value)}
                        autoFocus
                      />
                      <input
                        type="text"
                        className="routine-category-input"
                        value={editingCategory}
                        onChange={(e) => setEditingCategory(e.target.value)}
                        placeholder="Category"
                      />
                      <button
                        type="button"
                        className="primary-button sm-btn"
                        onClick={() => handleSaveEditRoutine(r.id)}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="quiet-button sm-btn"
                        onClick={() => setEditingRoutineId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  );
                }

                return (
                  <div key={r.id} className={`routine-item ${isDone ? 'routine-done' : ''}`}>
                    <input
                      type="checkbox"
                      checked={isDone}
                      onChange={() => handleToggleRoutine(r.id)}
                      className="routine-checkbox"
                    />
                    <div className="routine-info" onClick={() => handleToggleRoutine(r.id)}>
                      <strong>{r.label}</strong>
                      <small className="category-pill">{r.category.toUpperCase()}</small>
                    </div>
                    <div className="routine-actions">
                      <button
                        type="button"
                        className="icon-action-btn"
                        title="Edit Ritual"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleStartEditRoutine(r);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="icon-action-btn danger-text"
                        title="Delete Ritual"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteRoutine(r.id);
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Daily Work Log Journal Sub-Panel */}
          <div className="log-subpanel">
            <div className="panel-head subhead">
              <div>
                <p className="eyebrow">JOURNAL & RECORD</p>
                <h3>Today’s Work Log</h3>
              </div>
              {savedFeedback && <span className="save-toast">Saved ✓</span>}
            </div>

            <div className="log-editor">
              <input
                type="text"
                className="log-title-input"
                value={logTitle}
                onChange={(e) => setLogTitle(e.target.value)}
                placeholder="Log Title..."
              />
              <textarea
                className="log-content-input"
                value={logContent}
                onChange={(e) => setLogContent(e.target.value)}
                placeholder="Capture what was completed today, blockages, and next concrete actions..."
              />
              <div className="log-actions">
                <button type="button" className="primary-button" onClick={handleSaveLog}>
                  Save Work Log Entry
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Active Roadmap Snapshot */}
      {activeRoadmap && (
        <section className="panel roadmap-snapshot-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">ACTIVE ROADMAP TRACKER</p>
              <h2>{activeRoadmap.title}</h2>
            </div>
            <button className="quiet-button" onClick={() => onNavigate('Roadmaps')}>
              Open Full Blueprint Canvas →
            </button>
          </div>
          <p className="snapshot-desc">{activeRoadmap.description}</p>
          <div className="roadmap-progress-bar">
            <div
              className="progress-fill"
              style={{
                width: totalNodes > 0 ? `${(completedNodes / totalNodes) * 100}%` : '0%'
              }}
            />
          </div>
          <small className="progress-label">
            {completedNodes} of {totalNodes} milestone nodes completed ({roadmapPct}%)
          </small>
        </section>
      )}
    </section>
  );
}
