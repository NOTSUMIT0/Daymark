import { useState, useMemo } from 'react';
import { Task, RoadmapMap, Note, FileItem } from '../types';
import { getLocalDateString } from '../utils/notificationService';
import { AppExportModal } from '../components/AppExportModal';

import { getActivityLedger } from '../utils/activityLedger';
import {
  buildReportPdfDataUrl,
  buildReportTextSummary,
  type ReportSummaryPayload,
} from '../utils/reportExport';
import {
  getLocalDateString as getReportLocalDateStr,
  isTaskMissed as checkReportTaskMissed,
} from '../utils/notificationService';
import { platformDownloadFile } from '../platform/downloadBridge';
import { showCautionToast as showReportToast } from '../utils/toast';

interface ReportsPageProps {
  tasks: Task[];
  roadmaps: RoadmapMap[];
  notes: Note[];
  files?: FileItem[];
  isMobile?: boolean;
}

type TimeHorizon = 'weekly' | 'monthly' | 'all-time';

function toLocalYmdFromIso(isoOrYmd?: string): string | null {
  if (!isoOrYmd) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrYmd)) return isoOrYmd;
  const parsed = new Date(isoOrYmd);
  if (Number.isNaN(parsed.getTime())) {
    const slice = isoOrYmd.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(slice) ? slice : null;
  }
  return getReportLocalDateStr(parsed);
}

function addDaysLocal(base: Date, deltaDays: number): Date {
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  next.setDate(next.getDate() + deltaDays);
  return next;
}

function formatShortDateDisplay(ymd: string): string {
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return ymd;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatReportBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function parseReadableSizeToBytes(sizeLabel?: string): number {
  if (!sizeLabel) return 0;
  const m = sizeLabel.trim().match(/^([\d.]+)\s*(B|KB|MB|GB)$/i);
  if (!m) return 0;
  const num = parseFloat(m[1]);
  if (Number.isNaN(num)) return 0;
  const unit = m[2].toUpperCase();
  if (unit === 'GB') return num * 1024 * 1024 * 1024;
  if (unit === 'MB') return num * 1024 * 1024;
  if (unit === 'KB') return num * 1024;
  return num;
}

function classifyReportFileType(file: FileItem): string {
  const ext = (file.extension || file.name.split('.').pop() || '').toLowerCase();
  const mime = (file.type || '').toLowerCase();
  if (ext === 'pdf' || mime.includes('pdf')) return 'PDF';
  if (['xlsx', 'xls', 'csv', 'ods'].includes(ext) || mime.includes('sheet') || mime.includes('excel')) return 'Excel';
  if (['docx', 'doc', 'rtf', 'odt'].includes(ext) || mime.includes('word') || mime.includes('document')) return 'Word';
  if (['pptx', 'ppt', 'odp'].includes(ext) || mime.includes('presentation') || mime.includes('powerpoint')) return 'PowerPoint';
  if (['txt', 'md', 'json', 'log'].includes(ext) || mime.startsWith('text/')) return 'Text';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext) || mime.startsWith('image/')) return 'Images';
  return 'Other';
}

export function ReportsPage(props: ReportsPageProps) {
  if (props.isMobile) {
    return (
      <MobileReportsView
        tasks={props.tasks}
        roadmaps={props.roadmaps}
        notes={props.notes}
        files={props.files}
      />
    );
  }
  return <DesktopReportsView {...props} />;
}

function MobileReportsView({
  tasks,
  roadmaps,
  notes,
  files = [],
}: Omit<ReportsPageProps, 'isMobile'>) {
  const [horizon, setHorizon] = useState<TimeHorizon>('monthly');
  const [exportingType, setExportingType] = useState<'txt' | 'pdf' | null>(null);
  const [lastSavedPath, setLastSavedPath] = useState<string | null>(null);

  const reportData = useMemo(() => {
    const now = new Date();
    const todayStr = getReportLocalDateStr(now);
    const startStr =
      horizon === 'weekly'
        ? getReportLocalDateStr(addDaysLocal(now, -6))
        : horizon === 'monthly'
        ? getReportLocalDateStr(addDaysLocal(now, -29))
        : null;

    const isYmdInPeriod = (ymd: string | null): boolean => {
      if (!ymd) return horizon === 'all-time';
      if (!startStr) return true;
      return ymd >= startStr && ymd <= todayStr;
    };

    const ledger = getActivityLedger();
    const periodLedger = ledger.filter((ev) => isYmdInPeriod(ev.date));

    // Reconcile append-only ledger with live records so deleted tasks/files stay counted.
    const addedIds = new Set<string>(
      periodLedger.filter((e) => e.type === 'task_added').map((e) => e.entityId)
    );
    const completedIds = new Set<string>(
      periodLedger.filter((e) => e.type === 'task_completed').map((e) => e.entityId)
    );
    const deletedIds = new Set<string>(
      periodLedger.filter((e) => e.type === 'task_deleted').map((e) => e.entityId)
    );

    const ledgerCompletedIdSet = new Set<string>(
      ledger.filter((e) => e.type === 'task_completed').map((e) => e.entityId)
    );

    tasks.forEach((task) => {
      const createdYmd = toLocalYmdFromIso(task.createdAt);
      if (isYmdInPeriod(createdYmd)) {
        addedIds.add(task.id);
      }
      if (task.status === 'complete' && !ledgerCompletedIdSet.has(task.id)) {
        const doneYmd = toLocalYmdFromIso(task.createdAt);
        if (isYmdInPeriod(doneYmd)) {
          completedIds.add(task.id);
        }
      }
    });

    const tasksAdded = addedIds.size;
    const tasksCompleted = completedIds.size;
    const tasksDeleted = deletedIds.size;

    const liveActiveTasks = tasks.filter((t) => t.status !== 'complete');
    const missedTasksList = liveActiveTasks
      .filter((t) => checkReportTaskMissed(t, todayStr))
      .sort((a, b) => (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31'));

    const missedIdSet = new Set(missedTasksList.map((t) => t.id));
    const onTrackInProgress = liveActiveTasks.filter(
      (t) => t.status === 'progress' && !missedIdSet.has(t.id)
    ).length;
    const onTrackPending = liveActiveTasks.filter(
      (t) => t.status === 'pending' && !missedIdSet.has(t.id)
    ).length;

    const tasksInProgress = liveActiveTasks.filter((t) => t.status === 'progress').length;
    const tasksPending = liveActiveTasks.filter((t) => t.status === 'pending').length;
    const tasksMissed = missedTasksList.length;

    const denominator = Math.max(tasksAdded, tasksCompleted);
    const completionRate =
      denominator > 0 ? Math.min(100, Math.round((tasksCompleted / denominator) * 100)) : 0;

    // High-priority live tasks within period (plus missed high priority)
    const highPriLive = tasks.filter((t) => {
      if (t.priority !== 'high') return false;
      if (horizon === 'all-time') return true;
      const relevantYmd = toLocalYmdFromIso(t.dueDate || t.createdAt);
      return isYmdInPeriod(relevantYmd) || checkReportTaskMissed(t, todayStr);
    });
    const highPriDone = highPriLive.filter((t) => t.status === 'complete').length;
    const highPriTotal = highPriLive.length;

    // Important tasks list: Missed first, then active High priority
    const importantSeen = new Set<string>();
    const importantTasks: ReportSummaryPayload['importantTasks'] = [];
    for (const t of missedTasksList) {
      importantSeen.add(t.id);
      importantTasks.push({
        title: t.title,
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate,
        isMissed: true,
      });
    }
    for (const t of liveActiveTasks) {
      if (importantSeen.has(t.id)) continue;
      if (t.priority === 'high') {
        importantSeen.add(t.id);
        importantTasks.push({
          title: t.title,
          status: t.status,
          priority: t.priority,
          dueDate: t.dueDate,
          isMissed: false,
        });
      }
    }

    // Roadmaps analytics
    const roadmapItems = roadmaps.map((rm) => {
      const total = rm.nodes.length;
      const done = rm.nodes.filter((n) => n.state === 'complete').length;
      return {
        id: rm.id,
        title: rm.title || 'Untitled Roadmap',
        done,
        total,
        pct: total > 0 ? Math.round((done / total) * 100) : 0,
      };
    });
    const roadmapNodesTotal = roadmapItems.reduce((sum, r) => sum + r.total, 0);
    const roadmapNodesDone = roadmapItems.reduce((sum, r) => sum + r.done, 0);
    const roadmapRate =
      roadmapNodesTotal > 0 ? Math.round((roadmapNodesDone / roadmapNodesTotal) * 100) : 0;
    const roadmapNodesDoneInPeriod = new Set(
      periodLedger.filter((e) => e.type === 'roadmap_node_completed').map((e) => e.entityId)
    ).size;

    // Files analytics (tracks uploaded files even after deletion + live storage summary)
    const uploadedFileIds = new Set<string>(
      periodLedger.filter((e) => e.type === 'file_uploaded').map((e) => e.entityId)
    );
    const deletedFileIds = new Set<string>(
      periodLedger.filter((e) => e.type === 'file_deleted').map((e) => e.entityId)
    );
    files.forEach((f) => {
      const uploadedYmd = toLocalYmdFromIso(f.uploadedAt);
      if (horizon === 'all-time' || isYmdInPeriod(uploadedYmd)) {
        uploadedFileIds.add(f.id);
      }
    });
    const totalBytes = files.reduce(
      (sum, f) => sum + (typeof f.sizeBytes === 'number' ? f.sizeBytes : parseReadableSizeToBytes(f.size)),
      0
    );
    const typeCounts = new Map<string, number>();
    files.forEach((f) => {
      const label = classifyReportFileType(f);
      typeCounts.set(label, (typeCounts.get(label) || 0) + 1);
    });
    const fileTypeBreakdown = Array.from(typeCounts.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);

    // Trend chart buckets (Added vs Completed)
    const trendBuckets: { label: string; added: number; completed: number }[] = [];
    const addedDateMap = new Map<string, Set<string>>();
    const doneDateMap = new Map<string, Set<string>>();

    const addBucketItem = (map: Map<string, Set<string>>, ymd: string | null, id: string) => {
      if (!ymd) return;
      const set = map.get(ymd) || new Set<string>();
      set.add(id);
      map.set(ymd, set);
    };

    ledger.forEach((ev) => {
      if (ev.type === 'task_added') addBucketItem(addedDateMap, ev.date, ev.entityId);
      if (ev.type === 'task_completed') addBucketItem(doneDateMap, ev.date, ev.entityId);
    });
    tasks.forEach((t) => {
      addBucketItem(addedDateMap, toLocalYmdFromIso(t.createdAt), t.id);
      if (t.status === 'complete' && !ledgerCompletedIdSet.has(t.id)) {
        addBucketItem(doneDateMap, toLocalYmdFromIso(t.createdAt), t.id);
      }
    });

    if (horizon === 'weekly') {
      for (let offset = -6; offset <= 0; offset += 1) {
        const d = addDaysLocal(now, offset);
        const ymd = getReportLocalDateStr(d);
        trendBuckets.push({
          label: d.toLocaleDateString('en-US', { weekday: 'short' }),
          added: addedDateMap.get(ymd)?.size || 0,
          completed: doneDateMap.get(ymd)?.size || 0,
        });
      }
    } else if (horizon === 'monthly') {
      // 4 rolling 7-8 day buckets across last 30 days
      const spans = [
        { label: 'Wk 1', from: -29, to: -23 },
        { label: 'Wk 2', from: -22, to: -15 },
        { label: 'Wk 3', from: -14, to: -7 },
        { label: 'Wk 4', from: -6, to: 0 },
      ];
      spans.forEach((span) => {
        const addedSet = new Set<string>();
        const doneSet = new Set<string>();
        for (let offset = span.from; offset <= span.to; offset += 1) {
          const ymd = getReportLocalDateStr(addDaysLocal(now, offset));
          addedDateMap.get(ymd)?.forEach((id) => addedSet.add(id));
          doneDateMap.get(ymd)?.forEach((id) => doneSet.add(id));
        }
        trendBuckets.push({
          label: span.label,
          added: addedSet.size,
          completed: doneSet.size,
        });
      });
    } else {
      // Last 6 months for All-Time overview
      for (let mOffset = -5; mOffset <= 0; mOffset += 1) {
        const mDate = new Date(now.getFullYear(), now.getMonth() + mOffset, 1);
        const ymPrefix = `${mDate.getFullYear()}-${String(mDate.getMonth() + 1).padStart(2, '0')}`;
        const addedSet = new Set<string>();
        const doneSet = new Set<string>();
        addedDateMap.forEach((ids, ymd) => {
          if (ymd.startsWith(ymPrefix)) ids.forEach((id) => addedSet.add(id));
        });
        doneDateMap.forEach((ids, ymd) => {
          if (ymd.startsWith(ymPrefix)) ids.forEach((id) => doneSet.add(id));
        });
        trendBuckets.push({
          label: mDate.toLocaleDateString('en-US', { month: 'short' }),
          added: addedSet.size,
          completed: doneSet.size,
        });
      }
    }

    const scopeLabel =
      horizon === 'weekly'
        ? 'Weekly Report (Last 7 Days)'
        : horizon === 'monthly'
        ? 'Monthly Report (Last 30 Days)'
        : 'All-Time Performance Report';

    const dateRange =
      startStr === null
        ? `All records through ${formatShortDateDisplay(todayStr)}`
        : `${formatShortDateDisplay(startStr)} – ${formatShortDateDisplay(todayStr)}`;

    const payload: ReportSummaryPayload = {
      scopeLabel,
      dateRange,
      generatedAt: now.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }),
      tasksAdded,
      tasksCompleted,
      tasksDeleted,
      tasksInProgress,
      tasksPending,
      tasksMissed,
      completionRate,
      highPriDone,
      highPriTotal,
      roadmapTotal: roadmaps.length,
      roadmapNodesDone,
      roadmapNodesTotal,
      roadmapRate,
      roadmapItems: roadmapItems.map(({ title, done, total, pct }) => ({
        title,
        done,
        total,
        pct,
      })),
      filesUploadedInPeriod: uploadedFileIds.size,
      filesStoredTotal: files.length,
      totalStorageFormatted: formatReportBytes(totalBytes),
      fileTypeBreakdown,
      notesTotal: notes.length,
      importantTasks: importantTasks.slice(0, 12),
    };

    const pieSlices = [
      { key: 'completed', label: 'Completed', value: tasksCompleted, color: '#3ea872' },
      { key: 'in_progress', label: 'In Progress', value: onTrackInProgress, color: '#4a89dc' },
      { key: 'pending', label: 'Pending', value: onTrackPending, color: '#d99b26' },
      { key: 'missed', label: 'Missed', value: tasksMissed, color: '#e05252' },
    ];
    const pieTotal = pieSlices.reduce((s, item) => s + item.value, 0);

    return {
      todayStr,
      payload,
      roadmapItems,
      roadmapNodesDoneInPeriod,
      filesDeletedInPeriod: deletedFileIds.size,
      pieSlices,
      pieTotal,
      trendBuckets,
    };
  }, [tasks, roadmaps, notes, files, horizon]);

  const handleDownloadTxt = async () => {
    if (exportingType) return;
    setExportingType('txt');
    try {
      const content = buildReportTextSummary(reportData.payload);
      const filename = `daymark_${horizon}_report_${reportData.todayStr}.txt`;
      const result = await platformDownloadFile(filename, content, 'text/plain');
      if (result.success) {
        const dest = result.savedPath || filename;
        setLastSavedPath(dest);
        showReportToast(`TXT report saved: ${dest}`, 'success');
      } else {
        showReportToast(result.error || 'Could not save TXT report', 'error');
      }
    } finally {
      setExportingType(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (exportingType) return;
    setExportingType('pdf');
    try {
      const pdfUrl = buildReportPdfDataUrl(reportData.payload);
      const filename = `daymark_${horizon}_report_${reportData.todayStr}.pdf`;
      const result = await platformDownloadFile(filename, pdfUrl, 'application/pdf');
      if (result.success) {
        const dest = result.savedPath || filename;
        setLastSavedPath(dest);
        showReportToast(`PDF report saved: ${dest}`, 'success');
      } else {
        showReportToast(result.error || 'Could not save PDF report', 'error');
      }
    } finally {
      setExportingType(null);
    }
  };

  // SVG Donut Geometry
  const pieRadius = 46;
  const pieCircumference = 2 * Math.PI * pieRadius;
  let cumulativeArc = 0;

  // SVG Bar Chart Geometry
  const maxTrendVal = Math.max(
    1,
    ...reportData.trendBuckets.map((b) => Math.max(b.added, b.completed))
  );

  return (
    <div className="mobile-reports-view">
      {/* Period Selector & Range */}
      <div className="mob-rep-period-bar" role="tablist" aria-label="Report period" data-tour="reports-period">
        {(['weekly', 'monthly', 'all-time'] as const).map((period) => (
          <button
            key={period}
            type="button"
            role="tab"
            aria-selected={horizon === period}
            className={`mob-rep-period-btn ${horizon === period ? 'active' : ''}`}
            onClick={() => setHorizon(period)}
          >
            {period === 'weekly' ? 'Weekly' : period === 'monthly' ? 'Monthly' : 'All Time'}
          </button>
        ))}
      </div>

      <div className="mob-rep-scope-row">
        <div>
          <span className="mob-rep-scope-label">{reportData.payload.scopeLabel}</span>
          <span className="mob-rep-scope-dates">{reportData.payload.dateRange}</span>
        </div>
        <span className="mob-rep-rate-pill">{reportData.payload.completionRate}% Done</span>
      </div>

      {/* Export Summary Bar */}
      <div className="mob-rep-export-row" data-tour="reports-export">
        <button
          type="button"
          className="mob-rep-export-btn"
          onClick={handleDownloadTxt}
          disabled={exportingType !== null}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="12" y1="18" x2="12" y2="12" />
            <polyline points="9 15 12 18 15 15" />
          </svg>
          <span>{exportingType === 'txt' ? 'Saving...' : 'Export .TXT'}</span>
        </button>

        <button
          type="button"
          className="mob-rep-export-btn primary"
          onClick={handleDownloadPdf}
          disabled={exportingType !== null}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>{exportingType === 'pdf' ? 'Generating...' : 'Save .PDF'}</span>
        </button>
      </div>

      {lastSavedPath && (
        <div className="mob-rep-saved-banner">
          Saved to device storage: <strong>{lastSavedPath}</strong>
        </div>
      )}

      {/* 2x2 KPI Bento */}
      <div className="mob-rep-kpi-grid">
        <div className="mob-rep-kpi-card">
          <span className="mob-rep-kpi-label">TASKS COMPLETED</span>
          <div className="mob-rep-kpi-val">
            {reportData.payload.tasksCompleted}
            <span className="mob-rep-kpi-unit">/ {reportData.payload.tasksAdded} added</span>
          </div>
          <span className="mob-rep-kpi-sub">
            {reportData.payload.tasksDeleted > 0
              ? `Includes deleted · ${reportData.payload.tasksDeleted} removed`
              : 'Synced across active & deleted'}
          </span>
        </div>

        <div className={`mob-rep-kpi-card ${reportData.payload.tasksMissed > 0 ? 'alert' : ''}`}>
          <span className="mob-rep-kpi-label">MISSED TASKS</span>
          <div className="mob-rep-kpi-val">
            {reportData.payload.tasksMissed}
            <span className="mob-rep-kpi-unit">overdue</span>
          </div>
          <span className="mob-rep-kpi-sub">
            {reportData.payload.tasksInProgress} in progress · {reportData.payload.tasksPending} pending
          </span>
        </div>

        <div className="mob-rep-kpi-card">
          <span className="mob-rep-kpi-label">ROADMAPS</span>
          <div className="mob-rep-kpi-val">
            {reportData.payload.roadmapRate}%
            <span className="mob-rep-kpi-unit">
              {reportData.payload.roadmapNodesDone}/{reportData.payload.roadmapNodesTotal}
            </span>
          </div>
          <span className="mob-rep-kpi-sub">
            {reportData.payload.roadmapTotal} blueprints
            {reportData.roadmapNodesDoneInPeriod > 0
              ? ` · +${reportData.roadmapNodesDoneInPeriod} done`
              : ''}
          </span>
        </div>

        <div className="mob-rep-kpi-card">
          <span className="mob-rep-kpi-label">FILES & STORAGE</span>
          <div className="mob-rep-kpi-val">
            {reportData.payload.filesUploadedInPeriod}
            <span className="mob-rep-kpi-unit">uploaded</span>
          </div>
          <span className="mob-rep-kpi-sub">
            {reportData.payload.filesStoredTotal} stored · {reportData.payload.totalStorageFormatted}
          </span>
        </div>
      </div>

      {/* Pie / Donut Chart: Task Execution Distribution */}
      <section className="mob-rep-card" data-tour="reports-charts">
        <div className="mob-rep-card-head">
          <div>
            <h3 className="mob-rep-card-title">Task Breakdown</h3>
            <p className="mob-rep-card-sub">Completed (incl. deleted) & current queue status</p>
          </div>
        </div>

        <div className="mob-rep-pie-wrap">
          <div className="mob-rep-pie-svg-box">
            <svg width="118" height="118" viewBox="0 0 118 118" aria-label="Task breakdown pie chart">
              <circle
                cx="59"
                cy="59"
                r={pieRadius}
                fill="none"
                stroke="var(--line, rgba(255,255,255,0.08))"
                strokeWidth="14"
              />
              {reportData.pieTotal > 0 &&
                reportData.pieSlices.map((slice) => {
                  if (slice.value <= 0) return null;
                  const segLength = (slice.value / reportData.pieTotal) * pieCircumference;
                  const dashOffset = -cumulativeArc;
                  cumulativeArc += segLength;
                  return (
                    <circle
                      key={slice.key}
                      cx="59"
                      cy="59"
                      r={pieRadius}
                      fill="none"
                      stroke={slice.color}
                      strokeWidth="14"
                      strokeDasharray={`${Math.max(2, segLength - 2)} ${pieCircumference}`}
                      strokeDashoffset={dashOffset}
                      transform="rotate(-90 59 59)"
                    />
                  );
                })}
            </svg>
            <div className="mob-rep-pie-center">
              <strong>{reportData.payload.completionRate}%</strong>
              <span>DONE</span>
            </div>
          </div>

          <div className="mob-rep-pie-legend">
            {reportData.pieSlices.map((slice) => {
              const pct =
                reportData.pieTotal > 0 ? Math.round((slice.value / reportData.pieTotal) * 100) : 0;
              return (
                <div key={slice.key} className="mob-rep-legend-item">
                  <span className="mob-rep-legend-dot" style={{ backgroundColor: slice.color }} />
                  <span className="mob-rep-legend-name">{slice.label}</span>
                  <span className="mob-rep-legend-val">
                    {slice.value} <small>({pct}%)</small>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bar Chart: Added vs Completed Velocity */}
      <section className="mob-rep-card">
        <div className="mob-rep-card-head">
          <div>
            <h3 className="mob-rep-card-title">Added vs Completed</h3>
            <p className="mob-rep-card-sub">
              {horizon === 'weekly'
                ? 'Daily task flow over the past 7 days'
                : horizon === 'monthly'
                ? 'Weekly task flow over the past 30 days'
                : 'Monthly task flow across the last 6 months'}
            </p>
          </div>
          <div className="mob-rep-bar-legend">
            <span><i style={{ backgroundColor: '#df7a5e' }} /> Added</span>
            <span><i style={{ backgroundColor: '#3ea872' }} /> Done</span>
          </div>
        </div>

        <div className="mob-rep-bar-chart">
          <svg
            width="100%"
            height="148"
            viewBox={`0 0 ${Math.max(280, reportData.trendBuckets.length * 46)} 148`}
            preserveAspectRatio="none"
          >
            {[0.25, 0.5, 0.75, 1].map((step) => {
              const y = 114 - step * 94;
              return (
                <line
                  key={step}
                  x1="4"
                  y1={y}
                  x2={Math.max(276, reportData.trendBuckets.length * 46 - 4)}
                  y2={y}
                  stroke="var(--line, rgba(255,255,255,0.07))"
                  strokeDasharray="3 3"
                />
              );
            })}
            {reportData.trendBuckets.map((bucket, idx) => {
              const slotW = Math.max(280, reportData.trendBuckets.length * 46) / reportData.trendBuckets.length;
              const centerX = idx * slotW + slotW / 2;
              const barW = Math.min(12, Math.max(8, slotW * 0.24));
              const addH = bucket.added > 0 ? Math.max(4, (bucket.added / maxTrendVal) * 90) : 2;
              const doneH = bucket.completed > 0 ? Math.max(4, (bucket.completed / maxTrendVal) * 90) : 2;
              return (
                <g key={bucket.label}>
                  <rect
                    x={centerX - barW - 2}
                    y={114 - addH}
                    width={barW}
                    height={addH}
                    rx="3"
                    fill="#df7a5e"
                    opacity={bucket.added > 0 ? 0.95 : 0.2}
                  />
                  <rect
                    x={centerX + 2}
                    y={114 - doneH}
                    width={barW}
                    height={doneH}
                    rx="3"
                    fill="#3ea872"
                    opacity={bucket.completed > 0 ? 0.95 : 0.2}
                  />
                  {(bucket.added > 0 || bucket.completed > 0) && (
                    <text
                      x={centerX}
                      y={Math.min(114 - addH, 114 - doneH) - 5}
                      textAnchor="middle"
                      fill="#b8afa6"
                      fontSize="9"
                      fontFamily="monospace"
                    >
                      {bucket.added}/{bucket.completed}
                    </text>
                  )}
                  <text
                    x={centerX}
                    y="134"
                    textAnchor="middle"
                    fill="#8e867c"
                    fontSize="10"
                    fontFamily="sans-serif"
                  >
                    {bucket.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* Missed & Important Priority Tasks */}
      <section className="mob-rep-card">
        <div className="mob-rep-card-head">
          <div>
            <h3 className="mob-rep-card-title">Missed & Priority Tasks</h3>
            <p className="mob-rep-card-sub">
              High priority win rate: {reportData.payload.highPriDone}/{reportData.payload.highPriTotal}
            </p>
          </div>
          {reportData.payload.tasksMissed > 0 && (
            <span className="mob-rep-count-badge danger">
              {reportData.payload.tasksMissed} Missed
            </span>
          )}
        </div>

        {reportData.payload.importantTasks.length === 0 ? (
          <div className="mob-rep-empty">
            No missed or urgent pending tasks right now.
          </div>
        ) : (
          <div className="mob-rep-list">
            {reportData.payload.importantTasks.slice(0, 7).map((item, idx) => (
              <div key={`${item.title}-${idx}`} className="mob-rep-task-row">
                <div className="mob-rep-task-main">
                  <span className="mob-rep-task-title">{item.title}</span>
                  <span className="mob-rep-task-meta">
                    {item.dueDate ? `Due ${item.dueDate}` : 'No due date'} ·{' '}
                    {item.status === 'progress'
                      ? 'In Progress'
                      : item.status === 'complete'
                      ? 'Completed'
                      : 'Pending'}
                  </span>
                </div>
                <span className={`mob-rep-tag ${item.isMissed ? 'missed' : 'high'}`}>
                  {item.isMissed ? 'MISSED' : 'HIGH'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Roadmaps Progress */}
      <section className="mob-rep-card">
        <div className="mob-rep-card-head">
          <div>
            <h3 className="mob-rep-card-title">Roadmap Progress</h3>
            <p className="mob-rep-card-sub">
              {reportData.payload.roadmapNodesDone} of {reportData.payload.roadmapNodesTotal} milestones completed
            </p>
          </div>
          <span className="mob-rep-count-badge">{reportData.payload.roadmapTotal} maps</span>
        </div>

        {reportData.roadmapItems.length === 0 ? (
          <div className="mob-rep-empty">No roadmaps created yet.</div>
        ) : (
          <div className="mob-rep-list">
            {reportData.roadmapItems.map((rm) => (
              <div key={rm.id} className="mob-rep-roadmap-row">
                <div className="mob-rep-roadmap-top">
                  <span className="mob-rep-roadmap-name">{rm.title}</span>
                  <span className="mob-rep-roadmap-pct">
                    {rm.done}/{rm.total} ({rm.pct}%)
                  </span>
                </div>
                <div className="mob-rep-progress-track">
                  <div className="mob-rep-progress-fill" style={{ width: `${rm.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Files & Storage Report */}
      <section className="mob-rep-card">
        <div className="mob-rep-card-head">
          <div>
            <h3 className="mob-rep-card-title">Files & Documents Report</h3>
            <p className="mob-rep-card-sub">Local device vault activity & storage footprint</p>
          </div>
          <span className="mob-rep-count-badge">{reportData.payload.totalStorageFormatted}</span>
        </div>

        <div className="mob-rep-file-stats">
          <div>
            <span>Uploaded ({horizon === 'all-time' ? 'Total' : horizon})</span>
            <strong>{reportData.payload.filesUploadedInPeriod}</strong>
          </div>
          <div>
            <span>Stored Now</span>
            <strong>{reportData.payload.filesStoredTotal}</strong>
          </div>
          <div>
            <span>Removed</span>
            <strong>{reportData.filesDeletedInPeriod}</strong>
          </div>
        </div>

        {reportData.payload.fileTypeBreakdown.length > 0 ? (
          <div className="mob-rep-chip-row">
            {reportData.payload.fileTypeBreakdown.map((ft) => (
              <span key={ft.label} className="mob-rep-file-chip">
                {ft.label} <strong>{ft.count}</strong>
              </span>
            ))}
          </div>
        ) : (
          <div className="mob-rep-empty">No files currently stored on device.</div>
        )}
      </section>
    </div>
  );
}

function DesktopReportsView({ tasks, roadmaps, notes, files = [] }: ReportsPageProps) {
  const [horizon, setHorizon] = useState<TimeHorizon>('weekly');
  const [exportModal, setExportModal] = useState<{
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

  // Filter tasks based on selected time horizon
  const filteredTasks = useMemo(() => {
    if (horizon === 'all-time') return tasks;

    const now = new Date();
    const cutoff = new Date();
    if (horizon === 'weekly') {
      cutoff.setDate(now.getDate() - 7);
    } else {
      cutoff.setDate(now.getDate() - 30);
    }

    return tasks.filter((t) => {
      const taskDate = t.createdAt ? new Date(t.createdAt) : new Date();
      return taskDate >= cutoff;
    });
  }, [tasks, horizon]);

  // General Metrics Calculation
  const totalTasks = filteredTasks.length;
  const completedTasks = filteredTasks.filter((t) => t.status === 'complete').length;
  const inProgressTasks = filteredTasks.filter((t) => t.status === 'progress').length;
  const pendingTasks = filteredTasks.filter((t) => t.status === 'pending').length;

  const taskCompletionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  // Overdue / Missed Tasks Calculation (local calendar date)
  const todayStr = getLocalDateString();
  const overdueTasks = filteredTasks.filter(
    (t) => t.status !== 'complete' && t.dueDate && t.dueDate < todayStr
  );

  // Priority Metrics
  const highPriorityTotal = filteredTasks.filter((t) => t.priority === 'high').length;
  const highPriorityDone = filteredTasks.filter(
    (t) => t.priority === 'high' && t.status === 'complete'
  ).length;
  const highPriorityRate =
    highPriorityTotal > 0 ? Math.round((highPriorityDone / highPriorityTotal) * 100) : 0;

  // Roadmap Metrics
  const allNodes = roadmaps.flatMap((r) => r.nodes);
  const totalNodes = allNodes.length;
  const completedNodes = allNodes.filter((n) => n.state === 'complete').length;
  const roadmapCompletionRate =
    totalNodes > 0 ? Math.round((completedNodes / totalNodes) * 100) : 0;

  // Period Scope Date Range & Velocity Metadata
  const periodInfo = useMemo(() => {
    const now = new Date();
    const formatDate = (d: Date) =>
      d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

    if (horizon === 'weekly') {
      const past = new Date();
      past.setDate(now.getDate() - 7);
      const velocity = (completedTasks / 7).toFixed(1);
      return {
        label: 'Weekly Report (Last 7 Days)',
        range: `${formatDate(past)} – ${formatDate(now)}`,
        velocity: `${velocity} tasks / day`
      };
    } else if (horizon === 'monthly') {
      const past = new Date();
      past.setDate(now.getDate() - 30);
      const velocity = (completedTasks / 4.3).toFixed(1);
      return {
        label: 'Monthly Analysis (Last 30 Days)',
        range: `${formatDate(past)} – ${formatDate(now)}`,
        velocity: `${velocity} tasks / week`
      };
    }
    return {
      label: 'All-Time Workspace Overview',
      range: `Full Workspace Lifespan (${tasks.length} total tasks logged)`,
      velocity: `${completedTasks} total completed tasks`
    };
  }, [horizon, completedTasks, tasks.length]);

  // Overall Algorithmic Productivity Score (0 - 100)
  const productivityScore = useMemo(() => {
    if (totalTasks === 0 && totalNodes === 0) return 0;
    const taskWeight = totalTasks > 0 ? (completedTasks / totalTasks) * 40 : 20;
    const highPriWeight = highPriorityTotal > 0 ? (highPriorityDone / highPriorityTotal) * 30 : 15;
    const roadmapWeight = totalNodes > 0 ? (completedNodes / totalNodes) * 20 : 10;
    const notesWeight = Math.min(10, notes.length * 2);
    const overduePenalty = overdueTasks.length * 5;

    const raw = Math.round(taskWeight + highPriWeight + roadmapWeight + notesWeight - overduePenalty);
    return Math.max(0, Math.min(100, raw));
  }, [
    totalTasks,
    completedTasks,
    highPriorityTotal,
    highPriorityDone,
    totalNodes,
    completedNodes,
    notes.length,
    overdueTasks.length
  ]);

  // Score Status Tag
  const getScoreTag = (score: number) => {
    if (score >= 80) return { label: 'OPTIMAL VELOCITY', type: 'optimal', color: 'var(--status-complete)' };
    if (score >= 50) return { label: 'BALANCED EXECUTION', type: 'balanced', color: 'var(--status-progress)' };
    return { label: 'ATTENTION NEEDED', type: 'attention', color: 'var(--accent)' };
  };
  const scoreTag = getScoreTag(productivityScore);

  // Category Distribution for Donut Chart
  const categoryStats = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredTasks.forEach((t) => {
      const cat = t.category || 'General';
      counts[cat] = (counts[cat] || 0) + 1;
    });
    const total = filteredTasks.length || 1;
    const colors = ['#e63946', '#2a9d8f', '#e76f51', '#f4a261', '#457b9d', '#9d4edd'];
    return Object.entries(counts).map(([name, count], idx) => ({
      name,
      count,
      percentage: Math.round((count / total) * 100),
      color: colors[idx % colors.length]
    }));
  }, [filteredTasks]);

  // AI-Style Bottleneck & "Where User is Lacking" Analysis
  const bottlenecks = useMemo(() => {
    const list: string[] = [];
    if (overdueTasks.length > 0) {
      list.push(
        `Overdue Tasks Alert: You have ${overdueTasks.length} task(s) past due dates (e.g., "${overdueTasks[0].title}").`
      );
    }
    if (pendingTasks > completedTasks && totalTasks > 2) {
      list.push(
        `Task Accumulation: Pending tasks (${pendingTasks}) exceed completed tasks (${completedTasks}). Consider clearing small items first.`
      );
    }
    if (highPriorityTotal > 0 && highPriorityDone === 0) {
      list.push(
        `Priority Gap: None of your ${highPriorityTotal} High-Priority task(s) have been completed yet.`
      );
    }
    const stalledRoadmap = roadmaps.find(
      (r) => r.nodes.length > 0 && r.nodes.every((n) => n.state !== 'complete')
    );
    if (stalledRoadmap) {
      list.push(
        `Stalled Blueprint: Roadmap "${stalledRoadmap.title}" has 0 completed milestones.`
      );
    }
    if (notes.length === 0) {
      list.push(`Zero Documentation: No daily work log notes recorded in system.`);
    }
    if (list.length === 0) {
      list.push(`Excellent Work! No critical execution bottlenecks identified.`);
    }
    return list;
  }, [overdueTasks, pendingTasks, completedTasks, totalTasks, highPriorityTotal, highPriorityDone, roadmaps, notes.length]);

  // Accomplishments Summary
  const accomplishments = useMemo(() => {
    const list: string[] = [];
    if (completedTasks > 0) {
      list.push(`Successfully completed ${completedTasks} task(s) during this period.`);
    }
    if (highPriorityDone > 0) {
      list.push(`Resolved ${highPriorityDone} High-Priority core objective(s).`);
    }
    if (completedNodes > 0) {
      list.push(`Advanced ${completedNodes} roadmap milestone node(s) to completion.`);
    }
    if (notes.length > 0) {
      list.push(`Logged ${notes.length} workspace note(s) & documentation journal(s).`);
    }
    if (files.length > 0) {
      list.push(`Uploaded and indexed ${files.length} attachment file record(s).`);
    }
    if (list.length === 0) {
      list.push('No completed activities logged yet. Select or complete tasks in Tasks tab.');
    }
    return list;
  }, [completedTasks, highPriorityDone, completedNodes, notes.length, files.length]);

  // Actionable AI Recommendations
  const recommendations = useMemo(() => {
    const recs: { title: string; desc: string; type: 'urgent' | 'roadmap' | 'doc' }[] = [];
    if (overdueTasks.length > 0) {
      recs.push({
        title: 'Clear Overdue Items',
        desc: `Resolve ${overdueTasks.length} overdue task(s) immediately to recover productivity score momentum.`,
        type: 'urgent'
      });
    }
    if (highPriorityTotal - highPriorityDone > 0) {
      recs.push({
        title: 'Focus High Priority',
        desc: `Shift focus to ${highPriorityTotal - highPriorityDone} remaining High-Priority task(s) before starting new low-priority items.`,
        type: 'urgent'
      });
    }
    if (roadmapCompletionRate < 100 && totalNodes > 0) {
      recs.push({
        title: 'Advance Blueprint Nodes',
        desc: `Move ${totalNodes - completedNodes} pending roadmap node(s) forward to maintain delivery milestone pace.`,
        type: 'roadmap'
      });
    }
    if (notes.length < 3) {
      recs.push({
        title: 'Record Work Logs',
        desc: 'Create daily work notes to capture technical knowledge and design decisions.',
        type: 'doc'
      });
    }
    return recs;
  }, [overdueTasks.length, highPriorityTotal, highPriorityDone, roadmapCompletionRate, totalNodes, completedNodes, notes.length]);

  // Export Summary Function
  const handleExportSummary = () => {
    const summaryText = `
================================================================================
DAYMARK ECOSYSTEM — EXECUTIVE WORKPLACE & ANALYTICS REPORT
================================================================================
Report Scope: ${periodInfo.label.toUpperCase()}
Date Range: ${periodInfo.range}
Execution Velocity: ${periodInfo.velocity}
Generated On: ${new Date().toLocaleString()}
Productivity Score: ${productivityScore}% [${scoreTag.label}]

1. TASK EXECUTION METRICS:
   - Total Tasks Logged: ${totalTasks}
   - Completed Tasks: ${completedTasks} (${taskCompletionRate}%)
   - In Progress: ${inProgressTasks}
   - Pending: ${pendingTasks}
   - Overdue Tasks: ${overdueTasks.length}
   - High Priority Completion: ${highPriorityDone} / ${highPriorityTotal} (${highPriorityRate}%)

2. ROADMAP BLUEPRINT PROGRESS:
   - Total Roadmap Blueprints: ${roadmaps.length}
   - Total Milestone Nodes: ${totalNodes}
   - Completed Milestones: ${completedNodes} (${roadmapCompletionRate}%)

3. KNOWLEDGE & FILE REPOSITORY:
   - Total Notes & Journals: ${notes.length}
   - Total File Attachments: ${files.length}

4. IDENTIFIED BOTTLENECKS & AREAS FOR IMPROVEMENT ("WHERE LACKING"):
${bottlenecks.map((b) => `   * ${b}`).join('\n')}

5. ACCOMPLISHMENTS SUMMARY:
${accomplishments.map((a) => `   * ${a}`).join('\n')}

6. ACTIONABLE STRATEGIC RECOMMENDATIONS:
${recommendations.map((r) => `   * [${r.title}] ${r.desc}`).join('\n')}
================================================================================
    `.trim();

    const filename = `Daymark_${horizon.toUpperCase()}_Report_${new Date().toISOString().split('T')[0]}.txt`;
    setExportModal({
      isOpen: true,
      title: 'Executive Workplace Analytics Report',
      filename,
      content: summaryText,
      mimeType: 'text/plain'
    });
  };

  const handlePrintPdf = () => {
    const summaryText = `
================================================================================
DAYMARK ECOSYSTEM — EXECUTIVE WORKPLACE & ANALYTICS REPORT
================================================================================
Report Scope: ${periodInfo.label.toUpperCase()}
Date Range: ${periodInfo.range}
Execution Velocity: ${periodInfo.velocity}
Generated On: ${new Date().toLocaleString()}
Productivity Score: ${productivityScore}% [${scoreTag.label}]

1. TASK EXECUTION METRICS:
   - Total Tasks Logged: ${totalTasks}
   - Completed Tasks: ${completedTasks} (${taskCompletionRate}%)
   - In Progress: ${inProgressTasks}
   - Pending: ${pendingTasks}
   - Overdue Tasks: ${overdueTasks.length}
   - High Priority Completion: ${highPriorityDone} / ${highPriorityTotal} (${highPriorityRate}%)

2. ROADMAP BLUEPRINT PROGRESS:
   - Total Roadmap Blueprints: ${roadmaps.length}
   - Total Milestone Nodes: ${totalNodes}
   - Completed Milestones: ${completedNodes} (${roadmapCompletionRate}%)

3. KNOWLEDGE & FILE REPOSITORY:
   - Total Notes & Journals: ${notes.length}
   - Total File Attachments: ${files.length}

4. ACCOMPLISHMENTS SUMMARY:
${accomplishments.map((a) => `   * ${a}`).join('\n')}

5. ACTIONABLE STRATEGIC RECOMMENDATIONS:
${recommendations.map((r) => `   * [${r.title}] ${r.desc}`).join('\n')}
================================================================================
    `.trim();

    setExportModal({
      isOpen: true,
      title: 'Print / Export PDF Summary',
      filename: `Daymark_${horizon.toUpperCase()}_Report_${new Date().toISOString().split('T')[0]}.txt`,
      content: summaryText,
      mimeType: 'text/plain'
    });

    try {
      window.print();
    } catch (err) {
      console.warn('PDF Print triggers unavailable in this view:', err);
    }
  };

  return (
    <section className="page reports-page">
      {/* Top Header Controls Bar */}
      <div className="reports-toolbar">
        <div className="reports-toolbar-left">
          <p className="eyebrow">AUTOMATED WORKPLACE ANALYTICS & INTELLIGENCE</p>
          <div className="horizon-tabs-group">
            <button
              type="button"
              className={`horizon-btn ${horizon === 'weekly' ? 'active' : ''}`}
              onClick={() => setHorizon('weekly')}
            >
              Weekly Report
            </button>
            <button
              type="button"
              className={`horizon-btn ${horizon === 'monthly' ? 'active' : ''}`}
              onClick={() => setHorizon('monthly')}
            >
              Monthly Analysis
            </button>
            <button
              type="button"
              className={`horizon-btn ${horizon === 'all-time' ? 'active' : ''}`}
              onClick={() => setHorizon('all-time')}
            >
              All-Time Overview
            </button>
          </div>
        </div>

        <div className="reports-actions">
          <button type="button" className="quiet-button sm-btn" onClick={handlePrintPdf}>
            Print / Save PDF
          </button>
          <button type="button" className="primary-button sm-btn" onClick={handleExportSummary}>
            Download Summary (.txt)
          </button>
        </div>
      </div>

      {/* Scope Date Range & Velocity Banner */}
      <div className="period-scope-banner">
        <span>Scope: <strong>{periodInfo.label}</strong></span>
        <span>Date Range: <strong>{periodInfo.range}</strong></span>
        <span>Velocity Rate: <strong>{periodInfo.velocity}</strong></span>
      </div>

      {/* Executive Productivity Score & Core KPI Grid */}
      <div className="reports-top-grid">
        {/* Productivity Score Circular Card */}
        <div className="productivity-score-card">
          <p className="eyebrow">OVERALL PRODUCTIVITY SCORE</p>
          <div className="score-ring-wrapper">
            <svg width="120" height="120" viewBox="0 0 120 120" className="score-circle-svg">
              <circle cx="60" cy="60" r="50" className="score-circle-bg" />
              <circle
                cx="60"
                cy="60"
                r="50"
                className="score-circle-fill"
                style={{
                  stroke: scoreTag.color,
                  strokeDasharray: 314,
                  strokeDashoffset: 314 - (314 * productivityScore) / 100
                }}
              />
            </svg>
            <div className="score-value-text">
              <strong>{productivityScore}%</strong>
              <span>SCORE</span>
            </div>
          </div>
          <div className={`score-status-badge ${scoreTag.type}`}>
            {scoreTag.label}
          </div>
        </div>

        {/* Key KPI Cards Grid */}
        <div className="kpi-cards-grid">
          <div className="report-card kpi-card">
            <p className="eyebrow">TASK COMPLETION</p>
            <strong>{taskCompletionRate}%</strong>
            <span>{completedTasks} of {totalTasks} tasks completed</span>
            <div className="mini-progress-bar">
              <div className="fill" style={{ width: `${taskCompletionRate}%` }} />
            </div>
          </div>

          <div className="report-card kpi-card">
            <p className="eyebrow">ROADMAP VELOCITY</p>
            <strong>{roadmapCompletionRate}%</strong>
            <span>{completedNodes} of {totalNodes} blueprint milestones</span>
            <div className="mini-progress-bar">
              <div className="fill accent" style={{ width: `${roadmapCompletionRate}%` }} />
            </div>
          </div>

          <div className="report-card kpi-card">
            <p className="eyebrow">HIGH-PRIORITY WIN RATE</p>
            <strong>{highPriorityRate}%</strong>
            <span>{highPriorityDone} of {highPriorityTotal} high priority tasks</span>
            <div className="mini-progress-bar">
              <div className="fill" style={{ width: `${highPriorityRate}%`, backgroundColor: 'var(--accent)' }} />
            </div>
          </div>

          <div className="report-card kpi-card">
            <p className="eyebrow">REPOSITORY RECS</p>
            <strong>{notes.length + files.length}</strong>
            <span>{notes.length} notes · {files.length} file attachments</span>
          </div>
        </div>
      </div>

      {/* Visual SVG Charts Section */}
      <div className="charts-section-grid">
        {/* SVG Task Status Velocity Bar Chart */}
        <div className="panel chart-panel">
          <div className="panel-header">
            <div>
              <h3>Workplace Execution Breakdown</h3>
              <p className="sub-text">Distribution of completed, in-progress, and pending tasks</p>
            </div>
          </div>

          <div className="status-bars-container">
            <div className="status-bar-row">
              <div className="bar-label">
                <span>Completed Tasks</span>
                <strong>{completedTasks} ({taskCompletionRate}%)</strong>
              </div>
              <div className="bar-track">
                <div className="bar-fill green" style={{ width: `${taskCompletionRate}%` }} />
              </div>
            </div>

            <div className="status-bar-row">
              <div className="bar-label">
                <span>In Progress Tasks</span>
                <strong>
                  {inProgressTasks} ({totalTasks > 0 ? Math.round((inProgressTasks / totalTasks) * 100) : 0}%)
                </strong>
              </div>
              <div className="bar-track">
                <div
                  className="bar-fill yellow"
                  style={{
                    width: `${totalTasks > 0 ? (inProgressTasks / totalTasks) * 100 : 0}%`
                  }}
                />
              </div>
            </div>

            <div className="status-bar-row">
              <div className="bar-label">
                <span>Pending Tasks</span>
                <strong>
                  {pendingTasks} ({totalTasks > 0 ? Math.round((pendingTasks / totalTasks) * 100) : 0}%)
                </strong>
              </div>
              <div className="bar-track">
                <div
                  className="bar-fill red"
                  style={{
                    width: `${totalTasks > 0 ? (pendingTasks / totalTasks) * 100 : 0}%`
                  }}
                />
              </div>
            </div>

            {overdueTasks.length > 0 && (
              <div className="status-bar-row overdue-row">
                <div className="bar-label">
                  <span>Overdue Tasks (Risk)</span>
                  <strong style={{ color: 'var(--accent)' }}>{overdueTasks.length} Overdue</strong>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill alert"
                    style={{
                      width: `${Math.min(100, (overdueTasks.length / (totalTasks || 1)) * 100)}%`
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* SVG Donut Chart Category Work Breakdown */}
        <div className="panel chart-panel">
          <div className="panel-header">
            <div>
              <h3>Work Distribution by Category</h3>
              <p className="sub-text">Workload emphasis across system categories</p>
            </div>
          </div>

          <div className="donut-chart-container">
            {categoryStats.length > 0 ? (
              <div className="donut-content-flex">
                <div className="donut-svg-wrapper">
                  <svg width="140" height="140" viewBox="0 0 140 140" className="donut-svg">
                    <circle cx="70" cy="70" r="50" fill="none" stroke="#25221e" strokeWidth="20" />
                    {(() => {
                      let accumulatedDegree = 0;
                      return categoryStats.map((cat, i) => {
                        const strokeDash = (cat.percentage / 100) * 314;
                        const strokeOffset = 314 - strokeDash;
                        const rotateAngle = (accumulatedDegree / 100) * 360 - 90;
                        accumulatedDegree += cat.percentage;
                        return (
                          <circle
                            key={i}
                            cx="70"
                            cy="70"
                            r="50"
                            fill="none"
                            stroke={cat.color}
                            strokeWidth="20"
                            strokeDasharray="314"
                            strokeDashoffset={strokeOffset}
                            transform={`rotate(${rotateAngle} 70 70)`}
                          />
                        );
                      });
                    })()}
                  </svg>
                  <div className="donut-center-text">
                    <strong>{categoryStats.length}</strong>
                    <span>Categories</span>
                  </div>
                </div>

                <div className="donut-legend-list">
                  {categoryStats.map((cat, idx) => (
                    <div key={idx} className="legend-item">
                      <span className="legend-dot" style={{ backgroundColor: cat.color }} />
                      <span className="legend-name">{cat.name}</span>
                      <span className="legend-val">{cat.count} ({cat.percentage}%)</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="empty-text">No category task data logged for this period.</p>
            )}
          </div>
        </div>
      </div>

      {/* AI Intelligence & Bottleneck Evaluation ("Where User is Lacking") */}
      <section className="panel ai-intelligence-panel">
        <div className="panel-header">
          <div>
            <span className="eyebrow">ALGORITHMIC WORKPLACE EVALUATION</span>
            <h2>Bottleneck & Performance Intelligence</h2>
          </div>
          <span className="ai-engine-badge">DAYMARK LOCAL AI ENGINE</span>
        </div>

        <div className="intelligence-grid">
          {/* Identified Bottlenecks ("Where User is Lacking") */}
          <div className="insight-card lacking-card">
            <div className="insight-card-header">
              <h3>Areas For Improvement ("Where You Are Lacking")</h3>
              <span className="count-tag alert">{bottlenecks.length} Identified</span>
            </div>
            <p className="insight-sub">
              Automated detection of overdue items, stalled roadmaps, or workload imbalances:
            </p>
            <ul className="insight-list">
              {bottlenecks.map((item, idx) => (
                <li key={idx} className="insight-item lacking">
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* Accomplishments & Strengths */}
          <div className="insight-card strength-card">
            <div className="insight-card-header">
              <h3>Accomplishments & Key Wins</h3>
              <span className="count-tag success">{accomplishments.length} Highlights</span>
            </div>
            <p className="insight-sub">
              Summary of completed milestones, notes recorded, and execution speed:
            </p>
            <ul className="insight-list">
              {accomplishments.map((item, idx) => (
                <li key={idx} className="insight-item strength">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Actionable Strategy Recommendations */}
        <div className="recommendations-section">
          <h3>Strategic Action Plan & Recommendations</h3>
          <div className="recommendations-grid">
            {recommendations.length > 0 ? (
              recommendations.map((rec, idx) => (
                <div key={idx} className={`rec-card ${rec.type}`}>
                  <div className="rec-card-header">
                    <h4>{rec.title}</h4>
                    <span className={`rec-type-badge ${rec.type}`}>{rec.type.toUpperCase()}</span>
                  </div>
                  <p>{rec.desc}</p>
                </div>
              ))
            ) : (
              <p className="empty-text">No pending strategic recommendations. Workload is optimal.</p>
            )}
          </div>
        </div>
      </section>

      {/* Monthly & Blueprint Execution Audit Table */}
      <section className="panel monthly-audit-panel">
        <div className="panel-header">
          <div>
            <span className="eyebrow">DETAILED ACTIVITY AUDIT</span>
            <h2>Task Execution & Blueprint Status</h2>
          </div>
        </div>

        <div className="breakdown-grid">
          {/* Action Items List */}
          <div className="breakdown-item">
            <h3>Logged Action Items ({filteredTasks.length})</h3>
            <div className="audit-tasks-list">
              {filteredTasks.map((t) => (
                <div key={t.id} className="audit-task-row">
                  <div className="audit-task-main">
                    <span className={`status-dot ${t.status === 'complete' ? 'green' : t.status === 'progress' ? 'yellow' : 'red'}`} />
                    <strong>{t.title}</strong>
                  </div>
                  <div className="audit-task-meta">
                    <span className="cat-chip">{t.category || 'General'}</span>
                    <span className={`pri-chip ${t.priority}`}>{t.priority.toUpperCase()}</span>
                    <span className="status-label">{t.status.toUpperCase()}</span>
                  </div>
                </div>
              ))}
              {filteredTasks.length === 0 && <p className="empty-text">No task records found.</p>}
            </div>
          </div>

          {/* Roadmap Blueprints Progress */}
          <div className="breakdown-item">
            <h3>Active Roadmap Blueprints ({roadmaps.length})</h3>
            <div className="audit-blueprints-list">
              {roadmaps.map((r) => {
                const rComplete = r.nodes.filter((n) => n.state === 'complete').length;
                const rTotal = r.nodes.length;
                const pct = rTotal > 0 ? Math.round((rComplete / rTotal) * 100) : 0;
                return (
                  <div key={r.id} className="audit-blueprint-card">
                    <div className="blueprint-card-top">
                      <strong>{r.title}</strong>
                      <span className="blueprint-pct">{pct}% Done</span>
                    </div>
                    <p className="blueprint-desc">{r.description}</p>
                    <div className="mini-progress-bar">
                      <div className="fill accent" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="nodes-tag-row">
                      <span>Milestones: {rComplete} / {rTotal} completed</span>
                    </div>
                  </div>
                );
              })}
              {roadmaps.length === 0 && <p className="empty-text">No active roadmap blueprints.</p>}
            </div>
          </div>
        </div>
      </section>

      <AppExportModal
        isOpen={exportModal.isOpen}
        title={exportModal.title}
        filename={exportModal.filename}
        content={exportModal.content}
        mimeType={exportModal.mimeType}
        onClose={() => setExportModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </section>
  );
}
