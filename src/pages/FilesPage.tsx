import { useState, useEffect, useRef, useMemo } from 'react';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { FileItem } from '../types';
import { CustomSelect } from '../components/CustomSelect';
import { DialogOptions } from '../components/AppDialogModal';
import { downloadFileWithLocationPicker } from '../utils/storage';
import { showCautionToast } from '../utils/toast';

interface FilesPageProps {
  files: FileItem[];
  onAddFile: (file: Omit<FileItem, 'id' | 'uploadedAt'>) => void;
  onUpdateFile?: (file: FileItem) => void;
  onDeleteFile: (id: string) => void;
  onShowDialog?: (opts: Omit<DialogOptions, 'isOpen'>) => void;
  isMobile?: boolean;
}

const DEFAULT_CATEGORIES = ['Architecture', 'Design', 'Security', 'General'];

const TEXT_EXTENSIONS = [
  'md',
  'txt',
  'json',
  'js',
  'ts',
  'jsx',
  'tsx',
  'css',
  'html',
  'py',
  'java',
  'c',
  'cpp',
  'sql',
  'yaml',
  'yml',
  'xml',
  'log'
];

function inferExtension(filename: string, mime: string): string {
  const fromName = filename.includes('.') ? filename.split('.').pop()?.toLowerCase() || '' : '';
  if (fromName) return fromName;
  const m = (mime || '').toLowerCase();
  if (m.includes('pdf')) return 'pdf';
  if (m.includes('spreadsheetml') || m.includes('excel')) return 'xlsx';
  if (m.includes('csv')) return 'csv';
  if (m.includes('wordprocessingml')) return 'docx';
  if (m.includes('msword')) return 'doc';
  if (m.includes('presentationml')) return 'pptx';
  if (m.includes('powerpoint')) return 'ppt';
  if (m.startsWith('text/plain')) return 'txt';
  if (m.startsWith('image/png')) return 'png';
  if (m.startsWith('image/jpeg')) return 'jpg';
  if (m.startsWith('image/webp')) return 'webp';
  return '';
}

export function FilesPage({
  files,
  onAddFile,
  onUpdateFile,
  onDeleteFile,
  onShowDialog,
  isMobile = false
}: FilesPageProps) {
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name' | 'size'>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(isMobile ? 'list' : 'grid');

  // Custom User Categories / Folders State
  // Mobile starts completely clean ([]) so the user creates only their own folders.
  const folderStorageKey = isMobile ? 'daymark.mobileFileFolders' : 'daymark.fileCategories';
  const [categories, setCategories] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(folderStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return isMobile ? parsed : parsed.length > 0 ? parsed : DEFAULT_CATEGORIES;
        }
      }
    } catch {}
    return isMobile ? [] : DEFAULT_CATEGORIES;
  });

  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  // Inline Folder Creator inside Mobile Upload Modal
  const [showInlineFolderInput, setShowInlineFolderInput] = useState(false);
  const [inlineFolderName, setInlineFolderName] = useState('');

  // Upload Modal & File State
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState(() => (isMobile ? '' : 'General'));
  const dropzoneInputRef = useRef<HTMLInputElement>(null);

  // Document Viewer & Canvas Annotator Modal State
  const [viewerFile, setViewerFile] = useState<FileItem | null>(null);

  // Sync Categories / Folders to localStorage
  useEffect(() => {
    localStorage.setItem(folderStorageKey, JSON.stringify(categories));
  }, [categories, folderStorageKey]);

  const openUploadModalRef = useRef<() => void>(() => {});
  openUploadModalRef.current = () => {
    if (isMobile) {
      const preferred =
        categoryFilter !== 'All' && categories.includes(categoryFilter)
          ? categoryFilter
          : categories[0] || '';
      setSelectedCategory(preferred);
      setShowInlineFolderInput(categories.length === 0);
      setInlineFolderName('');
    } else if (categoryFilter !== 'All') {
      setSelectedCategory(categoryFilter);
    }
    setShowUploadModal(true);
  };

  useEffect(() => {
    if (!isMobile) return;
    const handleFabAdd = (e: Event) => {
      const detail = (e as CustomEvent<{ page?: string }>).detail;
      if (detail?.page === 'Files') {
        openUploadModalRef.current();
      }
    };
    window.addEventListener('daymark:mobile-fab-add', handleFabAdd);
    return () => window.removeEventListener('daymark:mobile-fab-add', handleFabAdd);
  }, [isMobile]);

  // Handle Category / Folder Creation
  const handleAddCategory = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed) {
      showCautionToast('Please enter a folder name');
      return;
    }
    const existing = categories.find((c) => c.toLowerCase() === trimmed.toLowerCase());
    const finalName = existing || trimmed;
    if (!existing) {
      setCategories((prev) => [...prev, trimmed]);
    }
    setNewCatName('');
    setIsCreatingCategory(false);
    setCategoryFilter(finalName);
    setSelectedCategory(finalName);
  };

  const handleAddInlineFolder = () => {
    const trimmed = inlineFolderName.trim();
    if (!trimmed) {
      showCautionToast('Please enter a folder name');
      return;
    }
    const existing = categories.find((c) => c.toLowerCase() === trimmed.toLowerCase());
    const finalName = existing || trimmed;
    if (!existing) {
      setCategories((prev) => [...prev, trimmed]);
    }
    setSelectedCategory(finalName);
    setInlineFolderName('');
    setShowInlineFolderInput(false);
  };

  const handleMobilePickAttempt = () => {
    if (!selectedCategory || !categories.includes(selectedCategory)) {
      showCautionToast('Please create and select a folder first');
      setShowInlineFolderInput(true);
      return;
    }
    dropzoneInputRef.current?.click();
  };

  const handleDeleteCategory = (catToDelete: string) => {
    if (!isMobile && DEFAULT_CATEGORIES.includes(catToDelete)) return;
    const executeDelete = () => {
      const remaining = categories.filter((c) => c !== catToDelete);
      setCategories(remaining);
      if (categoryFilter === catToDelete) setCategoryFilter('All');
      if (selectedCategory === catToDelete) setSelectedCategory(remaining[0] || '');
    };
    if (onShowDialog) {
      onShowDialog({
        title: 'Delete Folder',
        message: `Are you sure you want to delete folder "${catToDelete}"?`,
        type: 'danger',
        confirmLabel: 'Delete Folder',
        cancelLabel: 'Cancel',
        onConfirm: executeDelete
      });
    } else {
      executeDelete();
    }
  };

  // Format File Size Helper
  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  // Upload Handler with Automatic Metadata Extraction & Offline Local Storage
  const processUploadedFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    let completed = 0;
    const total = incoming.length;

    incoming.forEach((file) => {
      const ext = inferExtension(file.name, file.type);
      const formattedSize = formatBytes(file.size);
      const isText = file.type.startsWith('text/') || TEXT_EXTENSIONS.includes(ext);

      const reader = new FileReader();

      reader.onerror = () => {
        showCautionToast(`Could not read "${file.name}" from device storage`, 'error');
      };

      if (isText) {
        reader.onload = (event) => {
          const text = (event.target?.result as string) || '';
          onAddFile({
            name: file.name,
            size: formattedSize,
            sizeBytes: file.size,
            category: selectedCategory,
            type: file.type || 'text/plain',
            extension: ext,
            textContent: text,
            dataUrl: undefined
          });
          completed += 1;
          if (completed === total && isMobile) {
            showCautionToast(
              total === 1 ? `Saved "${file.name}" to device` : `Saved ${total} files to device`,
              'success'
            );
          }
        };
        reader.readAsText(file);
      } else {
        reader.onload = (event) => {
          const dataUrl = event.target?.result as string;
          onAddFile({
            name: file.name,
            size: formattedSize,
            sizeBytes: file.size,
            category: selectedCategory,
            type: file.type || 'application/octet-stream',
            extension: ext,
            dataUrl
          });
          completed += 1;
          if (completed === total && isMobile) {
            showCautionToast(
              total === 1 ? `Saved "${file.name}" to device` : `Saved ${total} files to device`,
              'success'
            );
          }
        };
        reader.readAsDataURL(file);
      }
    });

    setShowUploadModal(false);
  };

  // Trigger Native Mobile File Download / Location Picker
  const downloadFileItem = (item: FileItem) => {
    const payload = item.dataUrl || item.textContent || '';
    const mime =
      item.type || (item.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');
    downloadFileWithLocationPicker(item.name, payload, mime);
  };

  // Update File Category
  const handleFileCategoryChange = (file: FileItem, newCat: string) => {
    if (onUpdateFile) {
      onUpdateFile({ ...file, category: newCat });
    }
  };

  // Extension Badge & Document Type Metadata Helper
  const getFileBadgeIcon = (ext?: string, type?: string) => {
    const cleanExt = (ext || '').toLowerCase();
    const mime = (type || '').toLowerCase();
    if (cleanExt === 'pdf' || mime.includes('pdf')) {
      return { label: 'PDF', typeName: 'PDF Document', color: '#e63946' };
    }
    if (['xlsx', 'xls', 'ods'].includes(cleanExt) || mime.includes('excel') || mime.includes('spreadsheetml')) {
      return {
        label: cleanExt === 'xls' ? 'XLS' : 'XLSX',
        typeName: 'Excel Sheet',
        color: '#2f855a'
      };
    }
    if (['csv', 'tsv'].includes(cleanExt) || mime.includes('csv')) {
      return { label: 'CSV', typeName: 'CSV Sheet', color: '#2f855a' };
    }
    if (['docx', 'doc', 'rtf'].includes(cleanExt) || mime.includes('word')) {
      return {
        label: cleanExt === 'doc' ? 'DOC' : 'DOCX',
        typeName: 'Word Document',
        color: '#3b82f6'
      };
    }
    if (['pptx', 'ppt', 'odp'].includes(cleanExt) || mime.includes('presentation') || mime.includes('powerpoint')) {
      return {
        label: cleanExt === 'ppt' ? 'PPT' : 'PPTX',
        typeName: 'PowerPoint Slides',
        color: '#d97706'
      };
    }
    if (['png', 'jpg', 'jpeg', 'svg', 'gif', 'webp', 'bmp'].includes(cleanExt) || mime.startsWith('image/')) {
      return {
        label: cleanExt ? cleanExt.toUpperCase().slice(0, 4) : 'IMG',
        typeName: 'Image',
        color: '#0d9488'
      };
    }
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(cleanExt)) {
      return { label: 'ZIP', typeName: 'Archive', color: '#d97757' };
    }
    if (['md'].includes(cleanExt)) {
      return { label: 'MD', typeName: 'Markdown Doc', color: '#8b5cf6' };
    }
    if (['txt', 'log'].includes(cleanExt) || mime === 'text/plain') {
      return { label: 'TXT', typeName: 'Text File', color: '#6b7280' };
    }
    if (['js', 'ts', 'jsx', 'tsx', 'json', 'py', 'html', 'css', 'java', 'c', 'cpp', 'sql', 'yaml', 'yml', 'xml'].includes(cleanExt)) {
      return { label: cleanExt.toUpperCase().slice(0, 4), typeName: 'Code / Data', color: '#e76f51' };
    }
    return {
      label: cleanExt ? cleanExt.toUpperCase().slice(0, 4) : 'FILE',
      typeName: 'Document',
      color: '#8a8075'
    };
  };

  // Filtered & Sorted Files (Multi-token Search across name, extension, document type, folder)
  const searchTokens = searchTerm.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filteredFiles = files.filter((f) => {
    const matchesCat = categoryFilter === 'All' || f.category.toLowerCase() === categoryFilter.toLowerCase();
    if (!matchesCat) return false;
    if (searchTokens.length === 0) return true;
    const meta = getFileBadgeIcon(f.extension, f.type);
    const haystack = `${f.name} ${f.extension || ''} ${meta.label} ${meta.typeName} ${f.category}`.toLowerCase();
    return searchTokens.every((tok) => haystack.includes(tok));
  });

  const sortedFiles = [...filteredFiles].sort((a, b) => {
    if (sortBy === 'newest') return new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime();
    if (sortBy === 'oldest') return new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime();
    if (sortBy === 'name') return a.name.localeCompare(b.name);
    if (sortBy === 'size') return (b.sizeBytes || 0) - (a.sizeBytes || 0);
    return 0;
  });

  // Parse size in bytes even if legacy file size string is stored
  const parseSizeBytes = (f: FileItem): number => {
    if (f.sizeBytes && f.sizeBytes > 0) return f.sizeBytes;
    if (!f.size) return 0;
    const num = parseFloat(f.size);
    if (isNaN(num)) return 0;
    if (f.size.toLowerCase().includes('gb')) return num * 1024 * 1024 * 1024;
    if (f.size.toLowerCase().includes('mb')) return num * 1024 * 1024;
    if (f.size.toLowerCase().includes('kb')) return num * 1024;
    return num;
  };

  const totalSizeBytes = files.reduce((acc, f) => acc + parseSizeBytes(f), 0);
  const totalStorageFormatted = formatBytes(totalSizeBytes);

  const confirmDeleteFile = (f: FileItem) => {
    if (onShowDialog) {
      onShowDialog({
        title: 'Delete File',
        message: `Remove "${f.name}" from local device storage?`,
        type: 'danger',
        confirmLabel: 'Delete File',
        cancelLabel: 'Cancel',
        onConfirm: () => onDeleteFile(f.id)
      });
    } else {
      onDeleteFile(f.id);
    }
  };

  // =========================================================================
  // DEDICATED MOBILE FILES ("FOLDER") UI
  // =========================================================================
  if (isMobile) {
    return (
      <section className="page files-page mobile-files-view">
        {/* Compact Bento Overview Strip */}
        <div className="mob-files-bento">
          <div className="mob-files-stat-card">
            <span className="mob-files-stat-label">DOCUMENTS</span>
            <strong className="mob-files-stat-value">{files.length}</strong>
            <span className="mob-files-stat-sub">Stored offline</span>
          </div>
          <div className="mob-files-stat-card">
            <span className="mob-files-stat-label">DEVICE STORAGE</span>
            <strong className="mob-files-stat-value">{totalStorageFormatted}</strong>
            <span className="mob-files-stat-sub">{categories.length} folders</span>
          </div>
        </div>

        {/* Full-Width Search Pill */}
        <div className="obs-search-pill">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            className="obs-search-input"
            placeholder="Search PDF, Excel, Word, PowerPoint, text..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button
              type="button"
              className="obs-search-clear"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        {/* Wrapped Folder Pills Strip + Add Folder Icon Button */}
        <div className="mob-files-folder-bar" data-tour="files-folders">
          <div className="mob-files-folder-strip">
            <button
              type="button"
              className={`mob-folder-chip ${categoryFilter === 'All' ? 'active' : ''}`}
              onClick={() => setCategoryFilter('All')}
            >
              All ({files.length})
            </button>
            {categories.map((cat) => {
              const count = files.filter((f) => f.category.toLowerCase() === cat.toLowerCase()).length;
              const isActive = categoryFilter === cat;
              return (
                <div key={cat} className={`mob-folder-chip-wrap ${isActive ? 'active' : ''}`}>
                  <button
                    type="button"
                    className={`mob-folder-chip ${isActive ? 'active' : ''}`}
                    onClick={() => setCategoryFilter(cat)}
                  >
                    {cat} ({count})
                  </button>
                  <button
                    type="button"
                    className="mob-folder-chip-del"
                    onClick={() => handleDeleteCategory(cat)}
                    aria-label={`Delete folder ${cat}`}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            className="mob-folder-add-icon-btn"
            onClick={() => {
              setNewCatName('');
              setIsCreatingCategory(true);
            }}
            aria-label="Create new folder"
            title="New Folder"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              <line x1="12" y1="11" x2="12" y2="17" />
              <line x1="9" y1="14" x2="15" y2="14" />
            </svg>
          </button>
        </div>

        {/* Sort & View Mode Toolbar */}
        <div className="mob-files-sort-row">
          <div className="mob-files-sort-select-wrap">
            <CustomSelect
              className="sort-select-custom mob-files-sort-select"
              value={sortBy}
              options={[
                { value: 'newest', label: 'Newest First' },
                { value: 'oldest', label: 'Oldest First' },
                { value: 'name', label: 'Name (A–Z)' },
                { value: 'size', label: 'Size (Largest)' }
              ]}
              onChange={(val) => setSortBy(val as any)}
            />
          </div>

          <div className="mob-files-view-toggle">
            <button
              type="button"
              className={`mob-view-btn ${viewMode === 'list' ? 'active' : ''}`}
              onClick={() => setViewMode('list')}
              aria-label="List view"
              title="List view"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <line x1="8" y1="6" x2="21" y2="6" />
                <line x1="8" y1="12" x2="21" y2="12" />
                <line x1="8" y1="18" x2="21" y2="18" />
                <circle cx="4" cy="6" r="1" fill="currentColor" />
                <circle cx="4" cy="12" r="1" fill="currentColor" />
                <circle cx="4" cy="18" r="1" fill="currentColor" />
              </svg>
              <span>List</span>
            </button>
            <button
              type="button"
              className={`mob-view-btn ${viewMode === 'grid' ? 'active' : ''}`}
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              title="Grid view"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1.5" />
              </svg>
              <span>Grid</span>
            </button>
          </div>
        </div>

        {/* File Feed */}
        <div data-tour="files-list">
        {sortedFiles.length === 0 ? (
          <div className="mob-files-empty">
            <div className="mob-files-empty-icon">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
            </div>
            <h4>{files.length === 0 ? 'No files stored yet' : 'No matching files'}</h4>
            <p>
              Upload PDF, Excel, Word, PowerPoint, Text, or Images. Everything stays privately in mobile storage with no server.
            </p>
            <button
              type="button"
              className="primary-button mob-files-upload-cta"
              onClick={() => openUploadModalRef.current()}
            >
              Upload Document
            </button>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="mob-files-grid">
            {sortedFiles.map((f) => {
              const badge = getFileBadgeIcon(f.extension, f.type);
              return (
                <article
                  key={f.id}
                  className="mob-file-grid-card"
                  onClick={() => setViewerFile(f)}
                >
                  <div className="mob-file-card-top">
                    <span className="mob-file-ext-badge" style={{ backgroundColor: badge.color }}>
                      {badge.label}
                    </span>
                    <span className="mob-file-folder-pill">{f.category}</span>
                  </div>

                  <div className="mob-file-card-main">
                    <h4 className="mob-file-name">{f.name}</h4>
                    <span className="mob-file-type-label">{badge.typeName}</span>
                  </div>

                  <div className="mob-file-card-foot">
                    <span className="mob-file-size">{f.size}</span>
                    <div className="mob-file-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="mob-file-icon-btn"
                        onClick={() => downloadFileItem(f)}
                        aria-label={`Save or share ${f.name}`}
                        title="Save / Share"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="7 10 12 15 17 10" />
                          <line x1="12" y1="15" x2="12" y2="3" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="mob-file-icon-btn danger"
                        onClick={() => confirmDeleteFile(f)}
                        aria-label={`Delete ${f.name}`}
                        title="Delete"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="mob-files-list">
            {sortedFiles.map((f) => {
              const badge = getFileBadgeIcon(f.extension, f.type);
              return (
                <article
                  key={f.id}
                  className="mob-file-list-row"
                  onClick={() => setViewerFile(f)}
                >
                  <span className="mob-file-ext-badge lg" style={{ backgroundColor: badge.color }}>
                    {badge.label}
                  </span>

                  <div className="mob-file-row-info">
                    <h4 className="mob-file-name">{f.name}</h4>
                    <div className="mob-file-row-meta">
                      <span className="mob-file-type-text">{badge.typeName}</span>
                      <span>·</span>
                      <span>{f.size}</span>
                      <span>·</span>
                      <span className="mob-file-folder-inline">{f.category}</span>
                    </div>
                  </div>

                  <div className="mob-file-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="mob-file-icon-btn"
                      onClick={() => downloadFileItem(f)}
                      aria-label={`Save or share ${f.name}`}
                      title="Save / Share"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="mob-file-icon-btn danger"
                      onClick={() => confirmDeleteFile(f)}
                      aria-label={`Delete ${f.name}`}
                      title="Delete"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        </div>

        {/* Create New Folder Modal */}
        {isCreatingCategory && (
          <div
            className="modal-overlay obs-modal-overlay"
            onClick={() => setIsCreatingCategory(false)}
          >
            <div className="modal-card obs-new-note-modal" onClick={(e) => e.stopPropagation()}>
              <div className="obs-modal-head">
                <div>
                  <p className="eyebrow">DOCUMENT FOLDERS</p>
                  <h3>Create New Folder</h3>
                </div>
                <button
                  type="button"
                  className="obs-modal-close"
                  onClick={() => setIsCreatingCategory(false)}
                  aria-label="Close modal"
                >
                  ✕
                </button>
              </div>

              <form
                className="obs-new-note-form"
                onSubmit={(e) => {
                  handleAddCategory(e);
                }}
              >
                <label className="obs-field-label">
                  Folder Name
                  <input
                    type="text"
                    className="obs-modal-input"
                    placeholder="e.g. Contracts, Invoices, Studies..."
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                  />
                </label>

                <div className="obs-modal-actions">
                  <button
                    type="button"
                    className="quiet-button obs-modal-btn-cancel"
                    onClick={() => setIsCreatingCategory(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="primary-button obs-modal-btn-submit">
                    Create Folder
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Upload File Modal (Mobile Offline Device Storage) */}
        {showUploadModal && (
          <div
            className="modal-overlay obs-modal-overlay"
            onClick={() => setShowUploadModal(false)}
          >
            <div className="modal-card obs-new-note-modal" onClick={(e) => e.stopPropagation()}>
              <div className="obs-modal-head">
                <div>
                  <p className="eyebrow">OFFLINE DEVICE STORAGE</p>
                  <h3>Add Document</h3>
                </div>
                <button
                  type="button"
                  className="obs-modal-close"
                  onClick={() => setShowUploadModal(false)}
                  aria-label="Close modal"
                >
                  ✕
                </button>
              </div>

              <div className="obs-new-note-form">
                <div className="obs-field-label">
                  Select Folder
                  {categories.length === 0 ? (
                    <p className="mob-no-folder-hint">
                      No folders yet. Create a folder first to save your document inside.
                    </p>
                  ) : (
                    <div className="obs-vault-picker-chips">
                      {categories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          className={`obs-picker-chip ${selectedCategory === cat ? 'active' : ''}`}
                          onClick={() => setSelectedCategory(cat)}
                        >
                          {cat}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="obs-picker-chip obs-picker-chip-new"
                        onClick={() => {
                          setShowInlineFolderInput((prev) => !prev);
                          setInlineFolderName('');
                        }}
                      >
                        {showInlineFolderInput ? '✕ Close' : '+ New Folder'}
                      </button>
                    </div>
                  )}

                  {(categories.length === 0 || showInlineFolderInput) && (
                    <div className="obs-inline-vault-creator">
                      <input
                        type="text"
                        className="obs-modal-input"
                        value={inlineFolderName}
                        onChange={(e) => setInlineFolderName(e.target.value)}
                        placeholder="e.g. Contracts, Work, Invoices..."
                      />
                      <button
                        type="button"
                        className="primary-button obs-inline-vault-add-btn"
                        onClick={handleAddInlineFolder}
                      >
                        Create
                      </button>
                    </div>
                  )}
                </div>

                <div
                  className={`mob-upload-dropzone ${!selectedCategory ? 'disabled' : ''}`}
                  onClick={handleMobilePickAttempt}
                >
                  <input
                    type="file"
                    multiple
                    accept="*/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.md,.json,.png,.jpg,.jpeg,.webp,.zip"
                    ref={dropzoneInputRef}
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        processUploadedFiles(e.target.files);
                      }
                      e.currentTarget.value = '';
                    }}
                  />
                  <div className="mob-upload-icon">
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="17 8 12 3 7 8" />
                      <line x1="12" y1="3" x2="12" y2="15" />
                    </svg>
                  </div>
                  <strong>
                    {selectedCategory
                      ? `Tap to Pick Files into "${selectedCategory}"`
                      : 'Create & Select a Folder Above First'}
                  </strong>
                  <span>PDF, Excel (.xlsx/.xls/.csv), Word (.docx/.doc), PowerPoint (.pptx/.ppt), Text, Images</span>
                </div>

                <p className="mob-offline-storage-note">
                  Files are stored directly inside this device&apos;s local database with zero server upload.
                </p>
              </div>

              <div className="obs-modal-actions">
                <button
                  type="button"
                  className="quiet-button obs-modal-btn-cancel"
                  onClick={() => setShowUploadModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary-button obs-modal-btn-submit"
                  onClick={handleMobilePickAttempt}
                >
                  Browse Device
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Interactive Document Viewer */}
        {viewerFile && (
          <DocumentStudioModal
            file={viewerFile}
            isMobile={true}
            categories={categories}
            onChangeCategory={(cat) => {
              const updated = { ...viewerFile, category: cat };
              if (onUpdateFile) onUpdateFile(updated);
              setViewerFile(updated);
            }}
            onClose={() => setViewerFile(null)}
            onUpdateFile={(updated) => {
              if (onUpdateFile) onUpdateFile(updated);
              setViewerFile(updated);
            }}
            onDownload={() => downloadFileItem(viewerFile)}
          />
        )}
      </section>
    );
  }

  // =========================================================================
  // DESKTOP PC FILES UI (UNCHANGED)
  // =========================================================================
  return (
    <section className="page files-page">
      {/* Category Navigation Bar */}
      <div className="folder-nav-bar">
        <div className="folder-pills">
          <button
            type="button"
            className={`folder-pill ${categoryFilter === 'All' ? 'active' : ''}`}
            onClick={() => setCategoryFilter('All')}
          >
            All Files ({files.length})
          </button>
          {categories.map((cat) => {
            const count = files.filter((f) => f.category.toLowerCase() === cat.toLowerCase()).length;
            const isCustom = !DEFAULT_CATEGORIES.includes(cat);
            if (!isCustom) {
              return (
                <button
                  key={cat}
                  type="button"
                  className={`folder-pill ${categoryFilter === cat ? 'active' : ''}`}
                  onClick={() => setCategoryFilter(cat)}
                >
                  {cat} ({count})
                </button>
              );
            }
            return (
              <div key={cat} className="folder-pill-wrapper">
                <button
                  type="button"
                  className={`folder-pill ${categoryFilter === cat ? 'active' : ''}`}
                  onClick={() => setCategoryFilter(cat)}
                >
                  {cat} ({count})
                </button>
                <button
                  type="button"
                  className="folder-delete-btn"
                  title="Delete custom category"
                  onClick={() => handleDeleteCategory(cat)}
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          className="quiet-button sm-btn"
          onClick={() => setIsCreatingCategory((prev) => !prev)}
        >
          {isCreatingCategory ? 'Cancel' : '+ New Category'}
        </button>
      </div>

      {/* New Category Inline Form */}
      {isCreatingCategory && (
        <form className="add-folder-form" onSubmit={handleAddCategory}>
          <input
            type="text"
            className="folder-name-input"
            placeholder="Category name (e.g., Financials, Contracts, Research)..."
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            autoFocus
          />
          <button type="submit" className="primary-button sm-btn">
            Create Category
          </button>
        </form>
      )}

      {/* Toolbar & Controls */}
      <div className="files-controls-bar">
        <div className="search-sort-group">
          <input
            type="text"
            className="search-input"
            placeholder="Search files by name or extension (.pdf, .png)..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />

          <CustomSelect
            className="sort-select-custom"
            value={sortBy}
            options={[
              { value: 'newest', label: 'Sort: Newest First' },
              { value: 'oldest', label: 'Sort: Oldest First' },
              { value: 'name', label: 'Sort: Name (A-Z)' },
              { value: 'size', label: 'Sort: Size (Largest)' }
            ]}
            onChange={(val) => setSortBy(val as any)}
          />

          <div className="view-mode-toggle">
            <button
              type="button"
              className={`view-btn ${viewMode === 'grid' ? 'active' : ''}`}
              onClick={() => setViewMode('grid')}
              title="Grid View"
            >
              Grid
            </button>
            <button
              type="button"
              className={`view-btn ${viewMode === 'list' ? 'active' : ''}`}
              onClick={() => setViewMode('list')}
              title="List View"
            >
              List
            </button>
          </div>
        </div>

        <div className="files-summary-badge">
          <span>
            Total Storage: <strong>{totalStorageFormatted}</strong> ({files.length} items)
          </span>
        </div>

        <button className="primary-button" onClick={() => setShowUploadModal(true)}>
          + Upload File
        </button>
      </div>

      {/* File Grid / List Display */}
      <section className="panel files-panel">
        {sortedFiles.length === 0 ? (
          <div className="empty-files-box">
            <p className="empty-title">No files found</p>
            <p className="empty-text">
              Upload a document, PDF, Excel sheet, Word doc, PowerPoint deck, or text file to begin organizing your files.
            </p>
            <button className="primary-button sm-btn" onClick={() => setShowUploadModal(true)}>
              + Upload File
            </button>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="files-grid">
            {sortedFiles.map((f) => {
              const badge = getFileBadgeIcon(f.extension, f.type);
              return (
                <div key={f.id} className="file-card-item">
                  <div className="file-card-header">
                    <span className="file-badge" style={{ backgroundColor: badge.color }}>
                      {badge.label}
                    </span>
                    <CustomSelect
                      value={f.category}
                      options={categories}
                      onChange={(val) => handleFileCategoryChange(f, val)}
                      className="card-category-custom-select"
                    />
                  </div>

                  <div className="file-card-body" onClick={() => setViewerFile(f)}>
                    <div className="file-icon-large">
                      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="16" y1="13" x2="8" y2="13" />
                        <line x1="16" y1="17" x2="8" y2="17" />
                      </svg>
                    </div>
                    <strong className="file-card-title" title={f.name}>
                      {f.name}
                    </strong>
                    <span className="file-card-meta">
                      {badge.typeName} · {f.size} · {f.uploadedAt}
                    </span>
                  </div>

                  <div className="file-card-footer">
                    <button
                      type="button"
                      className="quiet-button sm-btn"
                      onClick={() => setViewerFile(f)}
                      title="Open & View Document"
                    >
                      Open / View
                    </button>
                    <button
                      type="button"
                      className="quiet-button sm-btn"
                      onClick={() => downloadFileItem(f)}
                      title="Download File"
                    >
                      Download
                    </button>
                    <button
                      type="button"
                      className="card-delete-btn"
                      onClick={() => onDeleteFile(f.id)}
                      title="Delete File"
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* List View */
          <div className="files-list-table">
            <div className="list-header">
              <span className="col-header-name">NAME</span>
              <span className="col-header-cat">CATEGORY</span>
              <span className="col-header-size">SIZE</span>
              <span className="col-header-date">DATE</span>
              <span className="col-header-act">ACTIONS</span>
            </div>
            {sortedFiles.map((f) => {
              const badge = getFileBadgeIcon(f.extension, f.type);
              return (
                <div key={f.id} className="list-row">
                  <div className="list-name-col" onClick={() => setViewerFile(f)}>
                    <span className="file-badge-sm" style={{ backgroundColor: badge.color }}>
                      {badge.label}
                    </span>
                    <div className="list-file-info">
                      <strong className="list-file-name" title={f.name}>
                        {f.name}
                      </strong>
                      <span className="list-file-sub">
                        {badge.typeName} · {f.size} · {f.uploadedAt}
                      </span>
                    </div>
                  </div>
                  <div className="list-category-col">
                    <CustomSelect
                      value={f.category}
                      options={categories}
                      onChange={(val) => handleFileCategoryChange(f, val)}
                      className="list-category-custom-select"
                    />
                  </div>
                  <div className="list-size-col">{f.size}</div>
                  <div className="list-date-col">{f.uploadedAt}</div>
                  <div className="list-actions-col">
                    <button
                      type="button"
                      className="quiet-button sm-btn"
                      onClick={() => setViewerFile(f)}
                    >
                      Open / View
                    </button>
                    <button
                      type="button"
                      className="quiet-button sm-btn"
                      onClick={() => downloadFileItem(f)}
                    >
                      Download
                    </button>
                    <button
                      type="button"
                      className="quiet-button danger-sm sm-btn"
                      onClick={() => confirmDeleteFile(f)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Upload File Modal */}
      {showUploadModal && (
        <div className="modal-backdrop" onMouseDown={() => setShowUploadModal(false)}>
          <section className="composer upload-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <p className="eyebrow">UPLOAD NEW FILE RECORD</p>
                <h3 style={{ margin: 0 }}>Add Files to Workspace</h3>
              </div>
              <button type="button" className="close-btn" onClick={() => setShowUploadModal(false)} aria-label="Close modal">
                ✕
              </button>
            </div>

            <div
              className="dropzone-area"
              onClick={() => dropzoneInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  processUploadedFiles(e.dataTransfer.files);
                }
              }}
            >
              <input
                type="file"
                multiple
                ref={dropzoneInputRef}
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    processUploadedFiles(e.target.files);
                  }
                }}
              />
              <div className="dropzone-icon">📁</div>
              <p className="dropzone-text">
                <strong>Click to browse</strong> or drag &amp; drop files here
              </p>
              <small className="dropzone-sub">
                Supports PDFs, Excel, Word, PowerPoint, Text, Images, Code, Zip (Stored locally on device)
              </small>
            </div>

            <label style={{ marginTop: '14px' }}>
              Assign Category
              <CustomSelect
                value={selectedCategory}
                options={categories}
                onChange={(val) => setSelectedCategory(val)}
              />
            </label>

            <div className="modal-actions" style={{ marginTop: '16px' }}>
              <button
                type="button"
                className="quiet-button"
                onClick={() => setShowUploadModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => dropzoneInputRef.current?.click()}
              >
                Browse Files
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Interactive Full-Screen Document Studio & Annotator Modal */}
      {viewerFile && (
        <DocumentStudioModal
          file={viewerFile}
          onClose={() => setViewerFile(null)}
          onUpdateFile={(updated) => {
            if (onUpdateFile) onUpdateFile(updated);
            setViewerFile(updated);
          }}
          onDownload={() => downloadFileItem(viewerFile)}
        />
      )}
    </section>
  );
}

/* =========================================================================
   Full-Width Multi-Format File Studio Viewer Components
   ========================================================================= */

interface SheetData {
  name: string;
  rows: (string | number)[][];
}

/* Interactive Excel & Spreadsheet Viewer */
function SpreadsheetViewer({ file }: { file: FileItem }) {
  const [sheets, setSheets] = useState<SheetData[]>([]);
  const [activeSheetIndex, setActiveSheetIndex] = useState(0);
  const [searchFilter, setSearchFilter] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      setLoading(true);
      setErrorMsg(null);

      let wb: XLSX.WorkBook | null = null;
      if (file.dataUrl && file.dataUrl.startsWith('data:')) {
        const base64Str = file.dataUrl.split(',')[1];
        wb = XLSX.read(base64Str, { type: 'base64' });
      } else if (file.textContent) {
        wb = XLSX.read(file.textContent, { type: 'string' });
      }

      if (wb && wb.SheetNames && wb.SheetNames.length > 0) {
        const parsedSheets: SheetData[] = wb.SheetNames.map((sheetName) => {
          const worksheet = wb!.Sheets[sheetName];
          const rawRows = XLSX.utils.sheet_to_json<(string | number)[]>(worksheet, {
            header: 1,
            defval: ''
          });
          return { name: sheetName, rows: rawRows };
        });
        setSheets(parsedSheets);
      } else {
        setErrorMsg('No readable sheet data found in spreadsheet.');
      }
    } catch (err) {
      console.error('Spreadsheet parse error:', err);
      setErrorMsg('Unable to parse spreadsheet layout.');
    } finally {
      setLoading(false);
    }
  }, [file.id, file.dataUrl, file.textContent]);

  if (loading) {
    return (
      <div className="sheet-status-box">
        <p>Loading spreadsheet layout...</p>
      </div>
    );
  }

  if (errorMsg || sheets.length === 0) {
    return (
      <div className="sheet-status-box error">
        <p>{errorMsg || 'No spreadsheet rows available.'}</p>
        <span className="sub-text">Save or open with a spreadsheet app on your device.</span>
      </div>
    );
  }

  const currentSheet = sheets[activeSheetIndex] || sheets[0];
  const allRows = currentSheet.rows || [];

  const filteredRows = searchFilter.trim()
    ? allRows.filter((r) => r.some((c) => String(c).toLowerCase().includes(searchFilter.toLowerCase())))
    : allRows;

  const maxCols = Math.max(0, ...filteredRows.map((r) => r.length));
  const getColHeader = (index: number) => {
    let code = '';
    while (index >= 0) {
      code = String.fromCharCode((index % 26) + 65) + code;
      index = Math.floor(index / 26) - 1;
    }
    return code;
  };

  return (
    <div className="spreadsheet-viewer-container">
      <div className="spreadsheet-meta-bar">
        <div className="sheet-info-group">
          <span className="sheet-badge">EXCEL / SPREADSHEET</span>
          <span className="sheet-meta">
            Sheet: <strong>{currentSheet.name}</strong> · Rows: <strong>{allRows.length}</strong> · Cols:{' '}
            <strong>{maxCols}</strong>
          </span>
        </div>
        <div className="sheet-search-box">
          <input
            type="text"
            placeholder="Search spreadsheet cells..."
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            className="sheet-search-input"
          />
        </div>
      </div>

      {sheets.length > 1 && (
        <div className="spreadsheet-tabs-row">
          {sheets.map((s, idx) => (
            <button
              key={s.name}
              type="button"
              className={`sheet-tab-btn ${idx === activeSheetIndex ? 'active' : ''}`}
              onClick={() => setActiveSheetIndex(idx)}
            >
              {s.name} ({s.rows.length} rows)
            </button>
          ))}
        </div>
      )}

      <div className="spreadsheet-grid-viewport">
        <table className="excel-data-table">
          <thead>
            <tr>
              <th className="row-num-col">#</th>
              {Array.from({ length: maxCols }).map((_, cIdx) => (
                <th key={cIdx} className="excel-header-col">
                  {getColHeader(cIdx)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((row, rIdx) => (
              <tr key={rIdx}>
                <td className="row-num-cell">{rIdx + 1}</td>
                {Array.from({ length: maxCols }).map((_, cIdx) => (
                  <td key={cIdx} className="excel-grid-cell">
                    {row[cIdx] !== undefined && row[cIdx] !== null ? String(row[cIdx]) : ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* Microsoft Word & PowerPoint Document Viewer */
function DocxViewer({ file, onDownload }: { file: FileItem; onDownload: () => void }) {
  const [extractedText, setExtractedText] = useState<string | null>(file.textContent || null);
  const [loading, setLoading] = useState(!file.textContent && Boolean(file.dataUrl));
  const [isSlideDeck, setIsSlideDeck] = useState(false);

  useEffect(() => {
    if (file.textContent) {
      setExtractedText(file.textContent);
      setLoading(false);
      return;
    }

    if (!file.dataUrl || !file.dataUrl.startsWith('data:')) {
      setLoading(false);
      return;
    }

    let isMounted = true;
    setLoading(true);

    async function parseOfficeDocument() {
      try {
        const base64Str = file.dataUrl!.split(',')[1];
        const zip = await JSZip.loadAsync(base64Str, { base64: true });

        // 1. Parse DOCX (word/document.xml)
        const docXmlFile = zip.file('word/document.xml');
        if (docXmlFile) {
          const docXmlText = await docXmlFile.async('string');
          const parser = new DOMParser();
          const xmlDoc = parser.parseFromString(docXmlText, 'text/xml');
          const paragraphs = xmlDoc.getElementsByTagName('w:p');
          const lines: string[] = [];
          for (let i = 0; i < paragraphs.length; i++) {
            const textNodes = paragraphs[i].getElementsByTagName('w:t');
            let pText = '';
            for (let j = 0; j < textNodes.length; j++) {
              pText += textNodes[j].textContent || '';
            }
            if (pText.trim()) {
              lines.push(pText.trim());
            }
          }
          if (isMounted && lines.length > 0) {
            setExtractedText(lines.join('\n\n'));
            setIsSlideDeck(false);
            setLoading(false);
            return;
          }
        }

        // 2. Parse PPTX (ppt/slides/slide*.xml)
        const slideFiles = Object.keys(zip.files).filter((f) =>
          f.match(/^ppt\/slides\/slide\d+\.xml$/i)
        );
        if (slideFiles.length > 0) {
          slideFiles.sort((a, b) => {
            const numA = parseInt(a.match(/\d+/)?.[0] || '0', 10);
            const numB = parseInt(b.match(/\d+/)?.[0] || '0', 10);
            return numA - numB;
          });

          const slides: string[] = [];
          for (let i = 0; i < slideFiles.length; i++) {
            const slideXmlText = await zip.files[slideFiles[i]].async('string');
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(slideXmlText, 'text/xml');
            const textNodes = xmlDoc.getElementsByTagName('a:t');
            let sText = '';
            for (let j = 0; j < textNodes.length; j++) {
              const txt = textNodes[j].textContent || '';
              if (txt.trim()) {
                sText += txt.trim() + ' ';
              }
            }
            if (sText.trim()) {
              slides.push(`SLIDE ${i + 1}\n${sText.trim()}`);
            }
          }
          if (isMounted && slides.length > 0) {
            setExtractedText(slides.join('\n\n'));
            setIsSlideDeck(true);
            setLoading(false);
            return;
          }
        }
      } catch (err) {
        console.error('Office zip extraction error:', err);
      }

      if (isMounted) {
        setLoading(false);
      }
    }

    parseOfficeDocument();

    return () => {
      isMounted = false;
    };
  }, [file.dataUrl, file.textContent]);

  const extUpper = file.extension?.toUpperCase() || (isSlideDeck ? 'PPTX' : 'DOCX');

  const paragraphs = useMemo(() => {
    if (!extractedText || isSlideDeck) return [];
    return extractedText.split('\n\n').filter((p) => p.trim().length > 0);
  }, [extractedText, isSlideDeck]);

  const docPages = useMemo(() => {
    if (isSlideDeck || paragraphs.length === 0) return [];
    const pages: string[][] = [];
    let currentPage: string[] = [];
    let currentLen = 0;

    paragraphs.forEach((p) => {
      currentPage.push(p);
      currentLen += p.length;
      if (currentLen > 1400 || currentPage.length >= 7) {
        pages.push(currentPage);
        currentPage = [];
        currentLen = 0;
      }
    });
    if (currentPage.length > 0) {
      pages.push(currentPage);
    }
    return pages;
  }, [paragraphs, isSlideDeck]);

  const [activeSlideIdx, setActiveSlideIdx] = useState(0);

  const parsedSlides = useMemo(() => {
    if (!extractedText || !isSlideDeck) return [];
    return extractedText.split('\n\n').map((block, idx) => {
      const lines = block.split('\n');
      const headerLine = lines[0] || `SLIDE ${idx + 1}`;
      const bodyText = lines.slice(1).join(' ');
      const sentences = bodyText.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0);
      const slideTitle = sentences[0] || `Slide Title ${idx + 1}`;
      const slidePoints = sentences.length > 1 ? sentences.slice(1) : [bodyText];

      return {
        id: idx,
        slideNumLabel: headerLine,
        title: slideTitle,
        points: slidePoints,
        rawBody: bodyText
      };
    });
  }, [extractedText, isSlideDeck]);

  if (loading) {
    return (
      <div className="sheet-status-box">
        <p>Loading document layout for {extUpper}...</p>
      </div>
    );
  }

  return (
    <div className="docx-viewer-container">
      <div className="docx-content-viewport">
        {extractedText ? (
          isSlideDeck && parsedSlides.length > 0 ? (
            <div className="pptx-studio-container">
              <div className="pptx-nav-controller">
                <button
                  type="button"
                  className="quiet-button sm-btn"
                  disabled={activeSlideIdx === 0}
                  onClick={() => setActiveSlideIdx((prev) => Math.max(0, prev - 1))}
                >
                  ◄ Prev
                </button>

                <div className="pptx-counter-badge">
                  <span>
                    Slide <strong>{activeSlideIdx + 1}</strong> / <strong>{parsedSlides.length}</strong>
                  </span>
                </div>

                <button
                  type="button"
                  className="quiet-button sm-btn"
                  disabled={activeSlideIdx === parsedSlides.length - 1}
                  onClick={() => setActiveSlideIdx((prev) => Math.min(parsedSlides.length - 1, prev + 1))}
                >
                  Next ►
                </button>
              </div>

              <div className="pptx-widescreen-frame">
                <div className="pptx-slide-canvas">
                  <div className="pptx-canvas-header">
                    <span className="pptx-slide-badge">{parsedSlides[activeSlideIdx].slideNumLabel}</span>
                    <span className="pptx-deck-title">{file.name}</span>
                  </div>

                  <div className="pptx-canvas-body">
                    <h2 className="pptx-slide-title">{parsedSlides[activeSlideIdx].title}</h2>
                    <ul className="pptx-bullet-list">
                      {parsedSlides[activeSlideIdx].points.map((pt, pIdx) => (
                        <li key={pIdx}>{pt}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="pptx-canvas-footer">
                    <span>Daymark Presentation Studio</span>
                    <span>
                      {activeSlideIdx + 1} / {parsedSlides.length}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pptx-thumbnails-bar">
                {parsedSlides.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`pptx-thumb-card ${idx === activeSlideIdx ? 'active' : ''}`}
                    onClick={() => setActiveSlideIdx(idx)}
                  >
                    <span className="thumb-num">SLIDE {idx + 1}</span>
                    <span className="thumb-title">{s.title.substring(0, 28)}...</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="docx-pages-wrapper">
              {docPages.map((pageParagraphs, pIdx) => (
                <div key={pIdx} className="docx-page-sheet">
                  <div className="docx-page-header">
                    <span className="docx-page-doc-title">{file.name}</span>
                    <span className="docx-page-meta">
                      Page {pIdx + 1} of {docPages.length}
                    </span>
                  </div>
                  <div className="docx-page-content">
                    {pageParagraphs.map((para, idx) => (
                      <p key={idx}>{para}</p>
                    ))}
                  </div>
                  <div className="docx-page-footer">
                    <span>Daymark Document Studio</span>
                    <span>{pIdx + 1}</span>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="docx-fallback-card">
            <h4>Microsoft Office Document ({extUpper})</h4>
            <p>
              Legacy binary {extUpper} preview requires an external viewer on mobile. Save or open {file.name} with your device&apos;s document app.
            </p>
            <button type="button" className="primary-button" onClick={onDownload}>
              Save / Open {file.name} ({file.size})
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* Full Screen Document Studio Modal */
interface DocumentStudioModalProps {
  file: FileItem;
  isMobile?: boolean;
  categories?: string[];
  onChangeCategory?: (cat: string) => void;
  onClose: () => void;
  onUpdateFile: (file: FileItem) => void;
  onDownload: () => void;
}

function DocumentStudioModal({
  file,
  isMobile = false,
  categories,
  onChangeCategory,
  onClose,
  onDownload
}: DocumentStudioModalProps) {
  const isPdf =
    file.extension?.toLowerCase() === 'pdf' ||
    file.name.toLowerCase().endsWith('.pdf') ||
    (file.type || '').includes('pdf');

  const isSvg =
    !isPdf &&
    (file.extension?.toLowerCase() === 'svg' ||
      (file.type || '').includes('svg') ||
      (file.dataUrl || '').startsWith('data:image/svg'));

  const isImage =
    isSvg ||
    ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(file.extension?.toLowerCase() || '') ||
    (file.type || '').startsWith('image/');

  const isSpreadsheet =
    ['xlsx', 'xls', 'csv', 'tsv', 'ods'].includes(file.extension?.toLowerCase() || '') ||
    (file.type || '').includes('sheet') ||
    (file.type || '').includes('excel') ||
    (file.type || '').includes('csv');

  const isDocxOrPpt =
    ['docx', 'doc', 'pptx', 'ppt', 'rtf'].includes(file.extension?.toLowerCase() || '') ||
    (file.type || '').includes('wordprocessingml') ||
    (file.type || '').includes('msword') ||
    (file.type || '').includes('presentationml') ||
    (file.type || '').includes('powerpoint');

  const isTextOrCode =
    !isSpreadsheet &&
    !isDocxOrPpt &&
    (file.textContent ||
      ['md', 'txt', 'json', 'js', 'ts', 'jsx', 'tsx', 'css', 'html', 'py', 'sql', 'yaml', 'yml', 'xml', 'log'].includes(
        file.extension?.toLowerCase() || ''
      ) ||
      (file.type || '').startsWith('text/'));

  // Convert Base64 PDF DataURL to Blob URL for Desktop WebView inline PDF rendering
  const pdfBlobUrl = useMemo(() => {
    if (!file.dataUrl || !isPdf || isMobile) return null;
    if (file.dataUrl.startsWith('blob:')) return file.dataUrl;
    if (file.dataUrl.startsWith('data:')) {
      try {
        const parts = file.dataUrl.split(';base64,');
        const mimeMatch = parts[0].match(/:(.*?);/);
        const mime = mimeMatch ? mimeMatch[1] : 'application/pdf';
        const bstr = atob(parts[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        const blob = new Blob([u8arr], { type: mime });
        return URL.createObjectURL(blob);
      } catch (e) {
        console.error('DataURL to Blob conversion failed:', e);
        return file.dataUrl;
      }
    }
    return file.dataUrl;
  }, [file.dataUrl, isPdf, isMobile]);

  useEffect(() => {
    return () => {
      if (pdfBlobUrl && pdfBlobUrl.startsWith('blob:')) {
        URL.revokeObjectURL(pdfBlobUrl);
      }
    };
  }, [pdfBlobUrl]);

  return (
    <div className="modal-backdrop document-studio-backdrop" onMouseDown={onClose}>
      <div className="document-studio-container full-width-studio" onMouseDown={(e) => e.stopPropagation()}>
        {/* Studio Header Bar */}
        <div className="studio-header">
          <div className="studio-title-group">
            <span className="eyebrow">DOCUMENT VIEWER</span>
            <h2 className="studio-filename" title={file.name}>
              {file.name}
            </h2>
            <div className="studio-meta-pills">
              <span className="meta-pill">{file.size}</span>
              <span className="meta-pill">
                Folder: <strong>{file.category}</strong>
              </span>
              <span className="meta-pill">{file.uploadedAt}</span>
            </div>
          </div>

          <button
            type="button"
            className="close-btn studio-close-btn"
            onClick={onClose}
            aria-label="Close File Viewer"
            title="Close File Viewer"
          >
            ✕
          </button>
        </div>

        {/* Studio Sub-Header Action Toolbar */}
        <div className="studio-sub-toolbar">
          <div className="studio-tool-left">
            <button type="button" className="primary-button sm-btn mob-studio-save-btn" onClick={onDownload}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>{isMobile ? 'Save / Open' : 'Download File'}</span>
            </button>

            {isMobile && categories && onChangeCategory && (
              <CustomSelect
                value={file.category}
                options={categories}
                onChange={onChangeCategory}
                className="mob-studio-cat-select"
              />
            )}
          </div>
          <div className="studio-tool-right">
            <span className="format-badge-label">{file.extension?.toUpperCase() || 'FILE'}</span>
          </div>
        </div>

        {/* Studio Body Content */}
        <div className="studio-body full-width-body">
          {isPdf ? (
            isMobile ? (
              <div className="mob-pdf-card">
                <div className="mob-pdf-badge">PDF</div>
                <h3>{file.name}</h3>
                <p>
                  {file.size} · Stored offline on device. Tap below to open this PDF in your phone&apos;s PDF reader or save a copy to Documents/Daymark.
                </p>
                <button type="button" className="primary-button" onClick={onDownload}>
                  Open / Save PDF
                </button>
              </div>
            ) : (
              <div className="pdf-viewport-full">
                <iframe
                  src={pdfBlobUrl || file.dataUrl}
                  className="pdf-document-frame"
                  title={file.name}
                />
                {!pdfBlobUrl && !file.dataUrl && (
                  <div className="pdf-fallback-box">
                    <p>PDF Document ({file.name}) is ready for download.</p>
                    <button type="button" className="primary-button" onClick={onDownload}>
                      Download PDF
                    </button>
                  </div>
                )}
              </div>
            )
          ) : isSpreadsheet ? (
            <SpreadsheetViewer file={file} />
          ) : isDocxOrPpt ? (
            <DocxViewer file={file} onDownload={onDownload} />
          ) : isImage ? (
            <div className="image-viewport-full">
              <img src={file.dataUrl} className="image-document-view" alt={file.name} />
            </div>
          ) : isTextOrCode ? (
            <div className="text-viewer-container">
              <div className="text-viewer-toolbar">
                <span>
                  Format: <strong>{file.extension?.toUpperCase() || 'TEXT'}</strong>
                </span>
                <span>
                  Lines: <strong>{(file.textContent || '').split('\n').length}</strong>
                </span>
                <button
                  type="button"
                  className="quiet-button sm-btn"
                  onClick={(e) => {
                    navigator.clipboard.writeText(file.textContent || '');
                    const btn = e.currentTarget;
                    btn.textContent = 'Copied ✓';
                    setTimeout(() => {
                      btn.textContent = 'Copy Text';
                    }, 2000);
                  }}
                >
                  Copy Text
                </button>
              </div>
              <pre className="code-text-display">
                <code>{file.textContent || 'No text content available.'}</code>
              </pre>
            </div>
          ) : (
            <div className="generic-viewer-box">
              <span className="eyebrow">OFFLINE FILE RECORD</span>
              <h3>{file.name}</h3>
              <p>
                Type: {file.type || 'Binary Document'} · Size: {file.size}
              </p>
              <button type="button" className="primary-button" onClick={onDownload}>
                Save / Open {file.name} ({file.size})
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
