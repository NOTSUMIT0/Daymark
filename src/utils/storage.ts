import { RoadmapMap, Task, Note, FileItem } from '../types';
import { platformDownloadFile } from '../platform/downloadBridge';

export const INITIAL_ROADMAPS: RoadmapMap[] = [];

export const INITIAL_TASKS: Task[] = [];

export const INITIAL_NOTES: Note[] = [];

// Sample SVG Document Data URL for mock PDF viewer
const SAMPLE_PDF_SVG = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000">
  <rect width="800" height="1000" fill="%231a1917"/>
  <rect x="40" y="40" width="720" height="920" fill="%2324221f" rx="12" stroke="%233e3a35" stroke-width="2"/>
  
  <!-- Header Banner -->
  <rect x="70" y="70" width="660" height="100" fill="%232e2b26" rx="8" stroke="%234a453f"/>
  <text x="100" y="115" font-family="Georgia, serif" font-size="28" font-weight="bold" fill="%23f5efeb">Daymark System Architecture Blueprint v1.0</text>
  <text x="100" y="145" font-family="sans-serif" font-size="14" fill="%23b8ad9e">Document ID: ARCH-2026-902 | Classification: Confidential</text>
  
  <!-- Section 1: Overview -->
  <text x="70" y="210" font-family="Georgia, serif" font-size="20" font-weight="bold" fill="%23e63946">1. Executive Overview & Data Flow</text>
  <text x="70" y="240" font-family="sans-serif" font-size="14" fill="%23d0c5b6">Daymark operates as a local-first offline workspace with browser local storage and IndexedDB.</text>
  <text x="70" y="265" font-family="sans-serif" font-size="14" fill="%23d0c5b6">All user documents, task graphs, notes, and file attachments persist across client sessions.</text>
  
  <!-- Architecture Diagram Blocks -->
  <rect x="70" y="300" width="180" height="90" fill="%2336322c" rx="8" stroke="%23e63946" stroke-width="2"/>
  <text x="100" y="340" font-family="sans-serif" font-size="16" font-weight="bold" fill="%23ffffff">React Client Shell</text>
  <text x="95" y="365" font-family="sans-serif" font-size="12" fill="%23b8ad9e">UI Components & State</text>
  
  <line x1="250" y1="345" x2="310" y2="345" stroke="%23e63946" stroke-width="3" stroke-dasharray="5,5"/>
  
  <rect x="310" y="300" width="180" height="90" fill="%2336322c" rx="8" stroke="%232a9d8f" stroke-width="2"/>
  <text x="345" y="340" font-family="sans-serif" font-size="16" font-weight="bold" fill="%23ffffff">Storage Layer</text>
  <text x="330" y="365" font-family="sans-serif" font-size="12" fill="%23b8ad9e">IndexedDB & Storage API</text>
  
  <line x1="490" y1="345" x2="550" y2="345" stroke="%232a9d8f" stroke-width="3" stroke-dasharray="5,5"/>
  
  <rect x="550" y="300" width="180" height="90" fill="%2336322c" rx="8" stroke="%23e76f51" stroke-width="2"/>
  <text x="585" y="340" font-family="sans-serif" font-size="16" font-weight="bold" fill="%23ffffff">File Annotator</text>
  <text x="575" y="365" font-family="sans-serif" font-size="12" fill="%23b8ad9e">Canvas Markup Engine</text>

  <!-- Section 2: Key Requirements -->
  <text x="70" y="440" font-family="Georgia, serif" font-size="20" font-weight="bold" fill="%23e63946">2. Security & Compliance Requirements</text>
  <circle cx="85" cy="480" r="5" fill="%232a9d8f"/>
  <text x="105" y="485" font-family="sans-serif" font-size="15" fill="%23f5efeb">Zero telemetry: All user data remains entirely client-side on local machine storage.</text>
  
  <circle cx="85" cy="520" r="5" fill="%232a9d8f"/>
  <text x="105" y="525" font-family="sans-serif" font-size="15" fill="%23f5efeb">Data URL Blob parsing for instant, lag-free file attachment rendering.</text>
  
  <circle cx="85" cy="560" r="5" fill="%232a9d8f"/>
  <text x="105" y="565" font-family="sans-serif" font-size="15" fill="%23f5efeb">Interactive canvas markup studio with marker, pen, eraser, and text notes.</text>

  <!-- Section 3: Notes & Annotations Space -->
  <rect x="70" y="610" width="660" height="280" fill="%231e1c19" rx="8" stroke="%233e3a35" stroke-dasharray="4,4"/>
  <text x="90" y="645" font-family="sans-serif" font-size="14" font-weight="bold" fill="%238a8075">[ ANNOTATION & MARKUP ZONE — USE HIGHLIGHTER / PEN TOOL ABOVE TO WRITE OR UNDERLINE ]</text>
</svg>`;

export const INITIAL_FILES: FileItem[] = [];

import { daymarkDB } from './indexedDB';

export function getStoredFiles(): FileItem[] {
  try {
    const raw = localStorage.getItem('daymark.files');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((f) => f && !f.dataUrl?.includes('Daymark System Architecture Blueprint'));
    }
    return [];
  } catch {
    return [];
  }
}

export function saveStoredFiles(files: FileItem[]) {
  try {
    // Strip heavy base64 binary streams from localStorage to prevent QuotaExceededError (50MB - 100MB PDF safety)
    const lightweightFiles = files.map((f) => {
      if (f.dataUrl && f.dataUrl.length > 50000) {
        // Retain metadata, strip heavy base64 string from localStorage (IndexedDB retains full data)
        const { dataUrl, ...meta } = f;
        return meta as FileItem;
      }
      return f;
    });
    localStorage.setItem('daymark.files', JSON.stringify(lightweightFiles));
  } catch (err) {
    console.warn('localStorage quota reached — safely storing in IndexedDB:', err);
  }

  // Full heavy files (including 50MB - 100MB+ PDFs) stored directly in mobile device disk via IndexedDB
  daymarkDB.setAll('files', files).catch((err) => console.warn('IndexedDB file sync warning:', err));
}

export function getStoredRoadmaps(): RoadmapMap[] {
  try {
    const raw = localStorage.getItem('daymark.roadmaps');
    if (!raw) return INITIAL_ROADMAPS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return INITIAL_ROADMAPS;
    return parsed;
  } catch {
    return INITIAL_ROADMAPS;
  }
}

export function saveStoredRoadmaps(roadmaps: RoadmapMap[]) {
  try {
    localStorage.setItem('daymark.roadmaps', JSON.stringify(roadmaps));
  } catch (err) {
    console.warn('localStorage quota warning for roadmaps:', err);
  }
  daymarkDB.setAll('roadmaps', roadmaps).catch((err) => console.warn('IndexedDB roadmap sync warning:', err));
}

export function getStoredTasks(): Task[] {
  try {
    const raw = localStorage.getItem('daymark.tasks');
    if (!raw) return INITIAL_TASKS;
    return JSON.parse(raw);
  } catch {
    return INITIAL_TASKS;
  }
}

export function saveStoredTasks(tasks: Task[]) {
  try {
    localStorage.setItem('daymark.tasks', JSON.stringify(tasks));
  } catch (err) {
    console.warn('localStorage quota warning for tasks:', err);
  }
  daymarkDB.setAll('tasks', tasks).catch((err) => console.warn('IndexedDB task sync warning:', err));
}

export function getStoredNotes(): Note[] {
  try {
    const raw = localStorage.getItem('daymark.notes');
    if (!raw) return INITIAL_NOTES;
    return JSON.parse(raw);
  } catch {
    return INITIAL_NOTES;
  }
}

export function saveStoredNotes(notes: Note[]) {
  try {
    localStorage.setItem('daymark.notes', JSON.stringify(notes));
  } catch (err) {
    console.warn('localStorage quota warning for notes:', err);
  }
  daymarkDB.setAll('notes', notes).catch((err) => console.warn('IndexedDB note sync warning:', err));
}

/**
 * Robust cross-platform file download utility (Desktop, Tauri, Android Capacitor)
 */
export function downloadFile(filename: string, content: string, mimeType: string) {
  void platformDownloadFile(filename, content, mimeType);
}

/**
 * Advanced cross-platform file export & save bridge.
 * On Android: saves via @capacitor/filesystem and opens native Share / Save Sheet via @capacitor/share.
 * On Desktop: uses Save Picker or Blob download.
 */
export async function downloadFileWithLocationPicker(
  filename: string,
  contentOrDataUrl: string,
  mimeType: string
): Promise<boolean> {
  const result = await platformDownloadFile(filename, contentOrDataUrl, mimeType);
  return result.success;
}

/**
 * Export tasks as a downloadable CSV spreadsheet
 */
export function exportTasksToCSV(tasks: Task[]) {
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
  downloadFile(`Daymark_Tasks_${new Date().toISOString().split('T')[0]}.csv`, csvContent, 'text/csv;charset=utf-8;');
}

/**
 * Export notes as a formatted text summary file
 */
export function exportNotesToText(notes: Note[]) {
  const content = notes
    .map(
      (n) =>
        `==================================================\nTITLE: ${n.title}\nUPDATED: ${n.updatedAt}\n==================================================\n${n.content}\n\n`
    )
    .join('\n');

  downloadFile(`Daymark_Notes_${new Date().toISOString().split('T')[0]}.txt`, content, 'text/plain;charset=utf-8;');
}

