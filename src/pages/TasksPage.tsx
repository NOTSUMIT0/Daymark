import { useState, useRef, useEffect } from 'react';
import { Task, TaskPriority, NodeStatus } from '../types';
import { CustomSelect } from '../components/CustomSelect';
import { DialogOptions } from '../components/AppDialogModal';
import { showCautionToast } from '../utils/toast';
import { isTaskMissed } from '../utils/notificationService';

interface TasksPageProps {
  tasks: Task[];
  onAddTask: (task: Omit<Task, 'id' | 'createdAt'>) => void;
  onUpdateTask: (task: Task) => void;
  onDeleteTask: (id: string) => void;
  onShowDialog?: (opts: Omit<DialogOptions, 'isOpen'>) => void;
  isMobile?: boolean;
}

export function TasksPage({
  tasks,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onShowDialog,
  isMobile = false
}: TasksPageProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | NodeStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  // Form State
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('med');
  const [status, setStatus] = useState<NodeStatus>('pending');
  const [category, setCategory] = useState('Development');
  const [resourceUrl, setResourceUrl] = useState('');
  const [resourceLabel, setResourceLabel] = useState('');
  const [dueDate, setDueDate] = useState(new Date().toISOString().split('T')[0]);

  // Custom Dropdown State
  const [isCatDropdownOpen, setIsCatDropdownOpen] = useState(false);
  const catDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: globalThis.MouseEvent) => {
      if (catDropdownRef.current && !catDropdownRef.current.contains(e.target as Node)) {
        setIsCatDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const categories = ['all', 'Development', 'Design', 'Architecture', 'Security', 'Planning', 'General'];

  const normalizeStatus = (s: string): NodeStatus => {
    const lower = (s || '').toLowerCase().trim();
    if (lower === 'complete' || lower === 'completed' || lower === 'done') return 'complete';
    if (lower === 'progress' || lower === 'in-progress' || lower === 'in progress' || lower === 'in_progress') {
      return 'progress';
    }
    return 'pending';
  };

  const isHighPriority = (p: string) => (p || '').toLowerCase() === 'high';
  const getPriorityClass = (p: string) => {
    const lower = (p || '').toLowerCase();
    if (lower === 'high') return 'high';
    if (lower === 'low') return 'low';
    return 'med';
  };
  const formatPriorityText = (p: string) => {
    const lower = (p || '').toLowerCase();
    if (lower === 'high') return 'HIGH';
    if (lower === 'low') return 'LOW';
    return 'MEDIUM';
  };

  const formatDueDateDisplay = (dateStr?: string) => {
    if (!dateStr || !dateStr.trim()) return 'No due date';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  const searchTokens = searchTerm
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const filteredTasks = tasks.filter((t) => {
    const normStatus = normalizeStatus(t.status);
    const matchesStatus = statusFilter === 'all' ? true : normStatus === statusFilter;
    const matchesCategory =
      categoryFilter === 'all'
        ? true
        : (t.category || 'General').toLowerCase() === categoryFilter.toLowerCase();

    if (!matchesStatus || !matchesCategory) return false;
    if (searchTokens.length === 0) return true;

    const statusLabel =
      normStatus === 'progress' ? 'in progress' : normStatus === 'complete' ? 'completed done' : 'pending';
    const priorityLabel = formatPriorityText(t.priority).toLowerCase();
    const missedLabel = isTaskMissed(t) ? 'missed overdue' : '';
    const searchable = [
      t.title,
      t.detail,
      t.category || 'General',
      t.priority,
      priorityLabel,
      t.status,
      statusLabel,
      missedLabel,
      t.dueDate,
      formatDueDateDisplay(t.dueDate),
      t.resourceLabel || ''
    ]
      .join(' ')
      .toLowerCase();

    return searchTokens.every((token) => searchable.includes(token));
  });

  const pendingCount = tasks.filter((t) => normalizeStatus(t.status) === 'pending').length;
  const progressCount = tasks.filter((t) => normalizeStatus(t.status) === 'progress').length;
  const completedCount = tasks.filter((t) => normalizeStatus(t.status) === 'complete').length;
  const highPriorityCount = tasks.filter(
    (t) => isHighPriority(t.priority) && normalizeStatus(t.status) !== 'complete'
  ).length;
  const completionPercentage = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  const openCreateModal = () => {
    setEditingTask(null);
    setTitle('');
    setDetail('');
    setPriority('med');
    setStatus('pending');
    setCategory('Development');
    setResourceUrl('');
    setResourceLabel('');
    setDueDate(new Date().toISOString().split('T')[0]);
    setShowModal(true);
  };

  useEffect(() => {
    if (!isMobile) return;
    const handleFabAdd = (e: Event) => {
      const detail = (e as CustomEvent<{ page?: string }>).detail;
      if (detail?.page === 'Tasks') {
        openCreateModal();
      }
    };
    window.addEventListener('daymark:mobile-fab-add', handleFabAdd);
    return () => window.removeEventListener('daymark:mobile-fab-add', handleFabAdd);
  }, [isMobile]);

  const openEditModal = (t: Task) => {
    setEditingTask(t);
    setTitle(t.title);
    setDetail(t.detail);
    setPriority(getPriorityClass(t.priority) as TaskPriority);
    setStatus(normalizeStatus(t.status));
    setCategory(t.category || 'Development');
    setResourceUrl(t.resourceUrl || '');
    setResourceLabel(t.resourceLabel || '');
    setDueDate(t.dueDate || new Date().toISOString().split('T')[0]);
    setShowModal(true);
  };

  const handleSave = () => {
    if (!title.trim()) {
      showCautionToast('Please enter a task title');
      return;
    }

    if (editingTask) {
      onUpdateTask({
        ...editingTask,
        title: title.trim(),
        detail: detail.trim(),
        priority,
        status,
        category: isMobile ? editingTask.category : category,
        resourceUrl: resourceUrl.trim() || undefined,
        resourceLabel: resourceLabel.trim() || undefined,
        dueDate: dueDate || new Date().toISOString().split('T')[0]
      });
    } else {
      onAddTask({
        title: title.trim(),
        detail: detail.trim(),
        priority,
        status,
        category: isMobile ? undefined : category,
        resourceUrl: resourceUrl.trim() || undefined,
        resourceLabel: resourceLabel.trim() || undefined,
        dueDate: dueDate || new Date().toISOString().split('T')[0]
      });
    }

    setShowModal(false);
  };

  const renderTaskModal = () =>
    showModal ? (
      <div className="modal-overlay obs-modal-overlay" onClick={() => setShowModal(false)}>
        <div className="modal-card task-modal-card obs-task-modal" onClick={(e) => e.stopPropagation()}>
          <div className="modal-header obs-task-modal-header">
            <div>
              <p className="eyebrow">{editingTask ? 'EDIT TASK ENTRY' : 'NEW TASK ENTRY'}</p>
              <h3>{editingTask ? 'Update Task Details' : 'Create New Task'}</h3>
            </div>
            <button type="button" className="obs-modal-close" onClick={() => setShowModal(false)} aria-label="Close">
              ✕
            </button>
          </div>

          <div className="task-form-body obs-task-modal-body">
            <label className="form-label">
              Task Title
              <input
                type="text"
                className="form-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Audit database query execution plan"
                autoFocus
              />
            </label>

            <label className="form-label">
              Description &amp; Action Steps
              <textarea
                className="form-textarea"
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                placeholder="Describe next concrete actions, requirements, and deliverables..."
              />
            </label>

            <div className="form-row-2col obs-task-pair-row">
              <label className="form-label">
                Priority Level
                <CustomSelect
                  value={priority}
                  options={[
                    { value: 'high', label: 'High Priority' },
                    { value: 'med', label: 'Medium Priority' },
                    { value: 'low', label: 'Low Priority' }
                  ]}
                  onChange={(val) => setPriority(val as TaskPriority)}
                />
              </label>

              <label className="form-label">
                Status
                <CustomSelect
                  value={status}
                  options={[
                    { value: 'pending', label: 'Pending' },
                    { value: 'progress', label: 'In Progress' },
                    { value: 'complete', label: 'Completed' }
                  ]}
                  onChange={(val) => setStatus(val as NodeStatus)}
                />
              </label>
            </div>

            {isMobile ? (
              <label className="form-label">
                Due Date
                <input
                  type="date"
                  className="form-input"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </label>
            ) : (
              <div className="form-row-2col obs-task-pair-row">
                <label className="form-label">
                  Category
                  <CustomSelect
                    value={category}
                    options={['Development', 'Design', 'Architecture', 'Security', 'Planning', 'General']}
                    onChange={(val) => setCategory(val)}
                  />
                </label>

                <label className="form-label">
                  Due Date
                  <input
                    type="date"
                    className="form-input"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </label>
              </div>
            )}

            <div className="form-row-2col obs-task-pair-row">
              <label className="form-label">
                Resource Link URL
                <input
                  type="url"
                  className="form-input"
                  value={resourceUrl}
                  onChange={(e) => setResourceUrl(e.target.value)}
                  placeholder="https://..."
                />
              </label>

              <label className="form-label">
                Link Label
                <input
                  type="text"
                  className="form-input"
                  value={resourceLabel}
                  onChange={(e) => setResourceLabel(e.target.value)}
                  placeholder="e.g. Figma Spec"
                />
              </label>
            </div>
          </div>

          <div className="modal-actions obs-task-modal-footer">
            <button type="button" className="quiet-button obs-modal-btn-cancel" onClick={() => setShowModal(false)}>
              Cancel
            </button>
            <button type="button" className="primary-button obs-modal-btn-submit" onClick={handleSave}>
              {editingTask ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </div>
      </div>
    ) : null;

  // Mobile-Dedicated Sleek Tasks Experience (PC Layout Unchanged)
  if (isMobile) {
    return (
      <section className="page tasks-page mobile-tasks-view">
        {/* Compact 3-Column Bento Summary Strip */}
        <div className="mob-tasks-bento" data-tour="tasks-summary">
          <div className="mob-bento-stat">
            <span className="mob-bento-label">TOTAL</span>
            <strong>{tasks.length}</strong>
          </div>
          <div className="mob-bento-stat">
            <span className="mob-bento-label">DONE</span>
            <strong>{completionPercentage}%</strong>
            <div className="mob-bento-bar">
              <div className="fill" style={{ width: `${completionPercentage}%` }} />
            </div>
          </div>
          <div className="mob-bento-stat">
            <span className="mob-bento-label">HIGH PRIORITY</span>
            <strong className="text-danger">{highPriorityCount}</strong>
          </div>
        </div>

        {/* Full-Width Search Row */}
        <div className="mob-tasks-search-row">
          <div className="obs-search-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search tasks, priority, status..."
              aria-label="Search tasks"
            />
            {searchTerm && (
              <button
                type="button"
                className="obs-search-clear"
                onClick={() => setSearchTerm('')}
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {/* Single-Row Scrollable Status Filter Strip */}
        <div className="obs-folder-strip mob-status-strip" role="tablist" aria-label="Task status filter">
          <button
            type="button"
            className={`obs-strip-chip ${statusFilter === 'all' ? 'active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            All <span>{tasks.length}</span>
          </button>
          <button
            type="button"
            className={`obs-strip-chip ${statusFilter === 'pending' ? 'active' : ''}`}
            onClick={() => setStatusFilter('pending')}
          >
            Pending <span>{pendingCount}</span>
          </button>
          <button
            type="button"
            className={`obs-strip-chip ${statusFilter === 'progress' ? 'active' : ''}`}
            onClick={() => setStatusFilter('progress')}
          >
            In Progress <span>{progressCount}</span>
          </button>
          <button
            type="button"
            className={`obs-strip-chip ${statusFilter === 'complete' ? 'active' : ''}`}
            onClick={() => setStatusFilter('complete')}
          >
            Completed <span>{completedCount}</span>
          </button>
        </div>

        {/* Borderless Task Feed */}
        <div className="mob-tasks-feed" data-tour="tasks-list">
          {filteredTasks.length === 0 ? (
            <div className="obs-empty-state">
              <p>
                {tasks.length === 0
                  ? 'No tasks yet. Tap + below to create your first task.'
                  : 'No tasks match the current filter.'}
              </p>
              {(statusFilter !== 'all' || categoryFilter !== 'all' || searchTerm) && (
                <button
                  type="button"
                  className="quiet-button sm-btn"
                  onClick={() => {
                    setStatusFilter('all');
                    setCategoryFilter('all');
                    setSearchTerm('');
                  }}
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            filteredTasks.map((t) => {
              const currentNormStatus = normalizeStatus(t.status);
              const normPriority = getPriorityClass(t.priority);
              const missed = isTaskMissed(t);
              return (
                <article key={t.id} className={`mob-task-card status-${currentNormStatus}`}>
                  <div className="mob-task-top">
                    <div className="mob-task-badges">
                      <button
                        type="button"
                        className={`status-toggle-btn ${currentNormStatus}`}
                        onClick={() => {
                          const nextStatus: NodeStatus =
                            currentNormStatus === 'pending'
                              ? 'progress'
                              : currentNormStatus === 'progress'
                              ? 'complete'
                              : 'pending';
                          onUpdateTask({ ...t, status: nextStatus });
                        }}
                      >
                        <span className="dot" />
                        <span>
                          {currentNormStatus === 'progress'
                            ? 'IN PROGRESS'
                            : currentNormStatus === 'complete'
                            ? 'COMPLETE'
                            : 'PENDING'}
                        </span>
                      </button>
                    </div>
                    <div className="mob-task-right-tags">
                      {missed && <span className="mob-missed-tag">MISSED</span>}
                      <span className={`priority-tag ${normPriority}`}>{formatPriorityText(t.priority)}</span>
                    </div>
                  </div>

                  <h3 className={`mob-task-title ${currentNormStatus === 'complete' ? 'completed-text' : ''}`}>
                    {t.title}
                  </h3>

                  {t.detail && <p className="mob-task-detail">{t.detail}</p>}

                  <div className="mob-task-footer">
                    <div className="mob-task-meta">
                      {t.dueDate && (
                        <span className={`mob-due-pill ${missed ? 'missed' : ''}`}>
                          {formatDueDateDisplay(t.dueDate)}
                        </span>
                      )}
                      {t.resourceUrl && (
                        <a
                          href={t.resourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="resource-chip"
                        >
                          🔗 {t.resourceLabel || 'Link'}
                        </a>
                      )}
                    </div>

                    <div className="mob-task-actions">
                      <button
                        type="button"
                        className="mob-task-action-btn"
                        onClick={() => openEditModal(t)}
                        aria-label="Edit task"
                        title="Edit task"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="mob-task-action-btn danger"
                        aria-label="Delete task"
                        title="Delete task"
                        onClick={() => {
                          if (onShowDialog) {
                            onShowDialog({
                              title: 'Delete Task Entry',
                              message: `Are you sure you want to delete "${t.title}"? This action cannot be undone.`,
                              type: 'danger',
                              confirmLabel: 'Delete Task',
                              cancelLabel: 'Cancel',
                              onConfirm: () => onDeleteTask(t.id)
                            });
                          } else {
                            onDeleteTask(t.id);
                          }
                        }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {renderTaskModal()}
      </section>
    );
  }

  return (
    <section className="page tasks-page">
      {/* Task Summary Metrics Bar */}
      <div className="tasks-summary-bar">
        <div className="summary-card">
          <span className="eyebrow">TOTAL TASKS</span>
          <strong>{tasks.length}</strong>
        </div>
        <div className="summary-card">
          <span className="eyebrow">COMPLETED RATE</span>
          <strong>{completionPercentage}%</strong>
          <div className="mini-progress-bar">
            <div className="fill" style={{ width: `${completionPercentage}%` }} />
          </div>
        </div>
        <div className="summary-card">
          <span className="eyebrow">HIGH PRIORITY PENDING</span>
          <strong className="text-danger">{highPriorityCount}</strong>
        </div>
      </div>

      {/* Main Responsive Toolbar */}
      <div className="tasks-toolbar">
        <div className="filter-group">
          <button
            type="button"
            className={`filter-btn ${statusFilter === 'all' ? 'active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            All ({tasks.length})
          </button>
          <button
            type="button"
            className={`filter-btn ${statusFilter === 'pending' ? 'active' : ''}`}
            onClick={() => setStatusFilter('pending')}
          >
            Pending ({pendingCount})
          </button>
          <button
            type="button"
            className={`filter-btn ${statusFilter === 'progress' ? 'active' : ''}`}
            onClick={() => setStatusFilter('progress')}
          >
            In Progress ({progressCount})
          </button>
          <button
            type="button"
            className={`filter-btn ${statusFilter === 'complete' ? 'active' : ''}`}
            onClick={() => setStatusFilter('complete')}
          >
            Completed ({completedCount})
          </button>
        </div>

        <div className="custom-roadmap-dropdown category-dropdown-wrapper" ref={catDropdownRef}>
          <button
            type="button"
            className={`roadmap-dropdown-trigger ${isCatDropdownOpen ? 'open' : ''}`}
            onClick={() => setIsCatDropdownOpen((prev) => !prev)}
          >
            <span>
              {categoryFilter === 'all' ? 'All Categories' : `Category: ${categoryFilter}`}
            </span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          {isCatDropdownOpen && (
            <div className="roadmap-dropdown-menu">
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`roadmap-dropdown-item ${categoryFilter === c ? 'active' : ''}`}
                  onClick={() => {
                    setCategoryFilter(c);
                    setIsCatDropdownOpen(false);
                  }}
                >
                  <span>{c === 'all' ? 'All Categories' : c}</span>
                  {categoryFilter === c && <span className="check-icon">✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        <input
          type="text"
          className="search-input task-search"
          placeholder="Search tasks or tags..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />

        <button type="button" className="primary-button" onClick={openCreateModal}>
          + Create Task
        </button>
      </div>

      {/* Tasks Grid List */}
      <section className="panel tasks-panel">
        {filteredTasks.length === 0 ? (
          <div className="empty-tasks-container">
            <div className="empty-icon">📋</div>
            <h3>No Tasks Found</h3>
            <p>
              No tasks match the current status filter ({statusFilter.toUpperCase()}) or category search.
            </p>
            <div className="empty-actions">
              <button
                type="button"
                className="quiet-button"
                onClick={() => {
                  setStatusFilter('all');
                  setCategoryFilter('all');
                  setSearchTerm('');
                }}
              >
                Reset Filters
              </button>
              <button type="button" className="primary-button" onClick={openCreateModal}>
                + Create Task
              </button>
            </div>
          </div>
        ) : (
          <div className="task-cards-grid">
            {filteredTasks.map((t) => {
              const currentNormStatus = normalizeStatus(t.status);
              const normPriority = getPriorityClass(t.priority);
              return (
                <div
                  key={t.id}
                  className={`task-card-item status-${currentNormStatus} priority-${normPriority}`}
                >
                  <div className="task-card-top">
                    <div className="status-badge-group">
                      <button
                        type="button"
                        className={`status-toggle-btn ${currentNormStatus}`}
                        title="Click to advance status"
                        onClick={() => {
                          const nextStatus: NodeStatus =
                            currentNormStatus === 'pending'
                              ? 'progress'
                              : currentNormStatus === 'progress'
                              ? 'complete'
                              : 'pending';
                          onUpdateTask({ ...t, status: nextStatus });
                        }}
                      >
                        <span className="dot" />
                        <span>{currentNormStatus.toUpperCase()}</span>
                      </button>
                      {t.category && <span className="category-chip">{t.category}</span>}
                    </div>
                    <span className={`priority-tag ${normPriority}`}>
                      {formatPriorityText(t.priority)}
                    </span>
                  </div>

                  <h3 className={`task-card-title ${currentNormStatus === 'complete' ? 'completed-text' : ''}`}>
                    {t.title}
                  </h3>

                  {t.detail && <p className="task-card-detail">{t.detail}</p>}

                  <div className="task-card-bottom">
                    <div className="meta-tags-row">
                      {t.dueDate && (
                        <span className="due-date-chip">
                          📅 {formatDueDateDisplay(t.dueDate)}
                        </span>
                      )}
                      {t.resourceUrl && (
                        <a
                          href={t.resourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="resource-chip"
                        >
                          🔗 {t.resourceLabel || 'Resource Link'}
                        </a>
                      )}
                    </div>

                    <div className="task-actions-row">
                      <button
                        type="button"
                        className="quiet-button sm-btn"
                        onClick={() => openEditModal(t)}
                      >
                        Edit ✎
                      </button>
                      <button
                        type="button"
                        className="quiet-button danger-sm"
                        onClick={() => {
                          if (onShowDialog) {
                            onShowDialog({
                              title: 'Delete Task Entry',
                              message: `Are you sure you want to delete "${t.title}"? This action cannot be undone.`,
                              type: 'danger',
                              confirmLabel: 'Delete Task',
                              cancelLabel: 'Cancel',
                              onConfirm: () => onDeleteTask(t.id)
                            });
                          } else {
                            onDeleteTask(t.id);
                          }
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Task Creation & Editing Modal */}
      {renderTaskModal()}
    </section>
  );
}
