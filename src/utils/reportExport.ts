import { canvasToPdfDataUrl } from './roadmapExport';

export interface ReportSummaryPayload {
  scopeLabel: string;
  dateRange: string;
  generatedAt: string;
  tasksAdded: number;
  tasksCompleted: number;
  tasksDeleted: number;
  tasksInProgress: number;
  tasksPending: number;
  tasksMissed: number;
  completionRate: number;
  highPriDone: number;
  highPriTotal: number;
  roadmapTotal: number;
  roadmapNodesDone: number;
  roadmapNodesTotal: number;
  roadmapRate: number;
  roadmapItems: { title: string; done: number; total: number; pct: number }[];
  filesUploadedInPeriod: number;
  filesStoredTotal: number;
  totalStorageFormatted: string;
  fileTypeBreakdown: { label: string; count: number }[];
  notesTotal: number;
  importantTasks: { title: string; status: string; priority: string; dueDate?: string; isMissed: boolean }[];
}

export function buildReportTextSummary(data: ReportSummaryPayload): string {
  const roadmapsLines =
    data.roadmapItems.length > 0
      ? data.roadmapItems
          .map((r) => `   - ${r.title}: ${r.done}/${r.total} milestones (${r.pct}%)`)
          .join('\n')
      : '   - No roadmaps created';

  const fileTypeLines =
    data.fileTypeBreakdown.length > 0
      ? data.fileTypeBreakdown.map((f) => `${f.label}: ${f.count}`).join(' | ')
      : 'None';

  const taskLines =
    data.importantTasks.length > 0
      ? data.importantTasks
          .map(
            (t) =>
              `   - [${t.isMissed ? 'MISSED' : t.status.toUpperCase()}] (${t.priority.toUpperCase()}) ${t.title}${
                t.dueDate ? ` — Due: ${t.dueDate}` : ''
              }`
          )
          .join('\n')
      : '   - No missed or pending priority tasks';

  return `
================================================================================
DAYMARK — ACTIVITY & PROGRESS REPORT
================================================================================
Period:        ${data.scopeLabel}
Date Range:    ${data.dateRange}
Generated On:  ${data.generatedAt}

1. TASKS SUMMARY (Includes Deleted History)
   - Tasks Added:       ${data.tasksAdded}
   - Tasks Completed:   ${data.tasksCompleted} (${data.completionRate}%)
   - Tasks Deleted:     ${data.tasksDeleted}
   - Active In Progress:${' '}${data.tasksInProgress}
   - Active Pending:    ${data.tasksPending}
   - Missed (Overdue):  ${data.tasksMissed}
   - High Priority Done:${' '}${data.highPriDone} / ${data.highPriTotal}

2. ROADMAPS PROGRESS (${data.roadmapNodesDone}/${data.roadmapNodesTotal} Milestones · ${data.roadmapRate}%)
${roadmapsLines}

3. FILES & KNOWLEDGE STORAGE
   - Files Uploaded (Period): ${data.filesUploadedInPeriod}
   - Files Stored on Device:  ${data.filesStoredTotal} (${data.totalStorageFormatted})
   - Document Types:          ${fileTypeLines}
   - Notes Count:             ${data.notesTotal}

4. MISSED & IMPORTANT ACTIVE TASKS
${taskLines}
================================================================================
`.trim();
}

function drawBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pct: number,
  fill: string
) {
  ctx.fillStyle = '#e7e1d6';
  ctx.fillRect(x, y, w, h);
  const clamped = Math.max(0, Math.min(100, pct));
  if (clamped > 0) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, (w * clamped) / 100, h);
  }
}

/**
 * Renders a crisp high-resolution single-page visual PDF of the full Report
 * ready to be saved cleanly to mobile device storage.
 */
export function buildReportPdfDataUrl(data: ReportSummaryPayload): string {
  const width = 1240;
  const extraRoadmapH = Math.max(0, data.roadmapItems.length - 2) * 58;
  const extraTaskH = Math.max(0, data.importantTasks.length - 3) * 44;
  const height = Math.max(1620, 1520 + extraRoadmapH + extraTaskH);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Clean white printable sheet
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  const pad = 64;
  let y = 58;

  // Top Header
  ctx.fillStyle = '#933e2d';
  ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('DAYMARK ANALYTICS REPORT', pad, y);
  y += 34;

  ctx.fillStyle = '#1b1815';
  ctx.font = '700 40px Georgia, serif';
  ctx.fillText(data.scopeLabel, pad, y);
  y += 46;

  ctx.fillStyle = '#6c655c';
  ctx.font = '400 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(`${data.dateRange}   ·   Generated ${data.generatedAt}`, pad, y);
  y += 28;

  ctx.strokeStyle = '#dfd8ca';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();
  y += 36;

  // 4 KPI Cards Row
  const kpis = [
    { label: 'TASKS ADDED', val: String(data.tasksAdded), sub: `${data.tasksDeleted} deleted`, color: '#1b1815' },
    { label: 'COMPLETED', val: `${data.tasksCompleted} (${data.completionRate}%)`, sub: `High Pri: ${data.highPriDone}/${data.highPriTotal}`, color: '#2f855a' },
    { label: 'MISSED', val: String(data.tasksMissed), sub: `${data.tasksPending + data.tasksInProgress} active left`, color: data.tasksMissed > 0 ? '#d9534f' : '#2f855a' },
    { label: 'ROADMAPS & FILES', val: `${data.roadmapRate}%`, sub: `${data.filesStoredTotal} files · ${data.totalStorageFormatted}`, color: '#933e2d' }
  ];

  const cardGap = 18;
  const cardW = (width - pad * 2 - cardGap * 3) / 4;
  const cardH = 148;

  kpis.forEach((k, idx) => {
    const cx = pad + idx * (cardW + cardGap);
    ctx.fillStyle = '#faf8f3';
    ctx.strokeStyle = '#e0d9cb';
    ctx.lineWidth = 1.5;
    ctx.fillRect(cx, y, cardW, cardH);
    ctx.strokeRect(cx, y, cardW, cardH);

    ctx.fillStyle = '#6c655c';
    ctx.font = '700 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(k.label, cx + 20, y + 34);

    ctx.fillStyle = k.color;
    ctx.font = '700 34px Georgia, serif';
    ctx.fillText(k.val, cx + 20, y + 84);

    ctx.fillStyle = '#6c655c';
    ctx.font = '400 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(k.sub, cx + 20, y + 122);
  });
  y += cardH + 46;

  // Task Status Breakdown Section
  ctx.fillStyle = '#1b1815';
  ctx.font = '700 26px Georgia, serif';
  ctx.fillText('Task Execution Breakdown', pad, y);
  y += 34;

  const totalBarDenom = Math.max(1, data.tasksAdded, data.tasksCompleted + data.tasksInProgress + data.tasksPending);
  const bars = [
    { label: `Completed Tasks (${data.tasksCompleted})`, pct: Math.round((data.tasksCompleted / totalBarDenom) * 100), color: '#4d8c65' },
    { label: `In Progress (${data.tasksInProgress})`, pct: Math.round((data.tasksInProgress / totalBarDenom) * 100), color: '#d99b26' },
    { label: `Pending (${data.tasksPending})`, pct: Math.round((data.tasksPending / totalBarDenom) * 100), color: '#8a8075' },
    { label: `Missed / Overdue (${data.tasksMissed})`, pct: Math.round((data.tasksMissed / totalBarDenom) * 100), color: '#d9534f' }
  ];

  bars.forEach((b) => {
    ctx.fillStyle = '#1b1815';
    ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(b.label, pad, y + 6);
    drawBar(ctx, pad, y + 16, width - pad * 2, 16, b.pct, b.color);
    y += 50;
  });

  y += 28;

  // Roadmaps Section
  ctx.fillStyle = '#1b1815';
  ctx.font = '700 26px Georgia, serif';
  ctx.fillText(`Roadmap Progress (${data.roadmapNodesDone}/${data.roadmapNodesTotal} Milestones)`, pad, y);
  y += 34;

  if (data.roadmapItems.length === 0) {
    ctx.fillStyle = '#6c655c';
    ctx.font = '400 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('No roadmaps available.', pad, y);
    y += 36;
  } else {
    data.roadmapItems.forEach((r) => {
      ctx.fillStyle = '#1b1815';
      ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(`${r.title} — ${r.done}/${r.total} nodes (${r.pct}%)`, pad, y + 6);
      drawBar(ctx, pad, y + 16, width - pad * 2, 14, r.pct, '#933e2d');
      y += 50;
    });
  }

  y += 28;

  // Files & Storage Section
  ctx.fillStyle = '#1b1815';
  ctx.font = '700 26px Georgia, serif';
  ctx.fillText('Files & Knowledge Summary', pad, y);
  y += 32;

  ctx.fillStyle = '#4c4640';
  ctx.font = '400 19px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const fileSummaryLine = `Uploaded in Period: ${data.filesUploadedInPeriod}   ·   Stored on Device: ${data.filesStoredTotal} (${data.totalStorageFormatted})   ·   Notes: ${data.notesTotal}`;
  ctx.fillText(fileSummaryLine, pad, y);
  y += 30;

  if (data.fileTypeBreakdown.length > 0) {
    ctx.fillStyle = '#6c655c';
    ctx.font = '600 17px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`Types: ${data.fileTypeBreakdown.map((f) => `${f.label} (${f.count})`).join('  ·  ')}`, pad, y);
    y += 34;
  } else {
    y += 14;
  }

  y += 24;

  // Missed & Important Tasks Section
  ctx.fillStyle = '#1b1815';
  ctx.font = '700 26px Georgia, serif';
  ctx.fillText('Missed & Important Priority Tasks', pad, y);
  y += 34;

  if (data.importantTasks.length === 0) {
    ctx.fillStyle = '#2f855a';
    ctx.font = '600 19px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('All clear — no missed or pending priority tasks.', pad, y);
  } else {
    data.importantTasks.forEach((t) => {
      const badgeText = t.isMissed ? 'MISSED' : t.priority.toUpperCase();
      ctx.fillStyle = t.isMissed ? '#d9534f' : '#933e2d';
      ctx.font = '700 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(`[${badgeText}]`, pad, y);

      ctx.fillStyle = '#1b1815';
      ctx.font = '500 19px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const dueStr = t.dueDate ? ` (Due: ${t.dueDate})` : '';
      ctx.fillText(`${t.title}${dueStr}`.slice(0, 74), pad + 125, y);
      y += 38;
    });
  }

  return canvasToPdfDataUrl(canvas);
}
