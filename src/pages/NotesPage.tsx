import { useState, useRef, useEffect, MouseEvent } from 'react';
import { Note, NoteFolder } from '../types';
import { CustomSelect } from '../components/CustomSelect';
import { DialogOptions } from '../components/AppDialogModal';
import { showCautionToast } from '../utils/toast';
import {
  assignNoteToWidget,
  getPinnedNoteWidgets,
  pinNoteToHomeScreen,
  type PinnedNoteWidgetInfo
} from '../utils/widgetBridge';

interface NotesPageProps {
  notes: Note[];
  onSaveNote: (note: Note) => void;
  onCreateNote: (folderId?: string, title?: string, content?: string) => Note | void;
  onDeleteNote: (id: string) => void;
  onShowDialog?: (opts: Omit<DialogOptions, 'isOpen'>) => void;
  isMobile?: boolean;
  mobileEditorOpen?: boolean;
  onSetMobileEditorOpen?: (open: boolean) => void;
  mobileInfoOpen?: boolean;
  onSetMobileInfoOpen?: (open: boolean) => void;
  focusedNoteId?: string | null;
  onConsumeFocusedNoteId?: () => void;
}

const DEFAULT_FOLDERS: NoteFolder[] = [];

interface ImageCropModalProps {
  imageSrc: string;
  onSave: (croppedDataUrl: string) => void;
  onClose: () => void;
}

function ImageCropModal({ imageSrc, onSave, onClose }: ImageCropModalProps) {
  const [crop, setCrop] = useState({ x: 10, y: 10, width: 80, height: 80 });
  const [aspectRatio, setAspectRatio] = useState<string>('free');
  const [isDragging, setIsDragging] = useState<string | null>(null);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0, initialCrop: { x: 10, y: 10, width: 80, height: 80 } });

  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!imgRef.current || !previewCanvasRef.current) return;
    const img = imgRef.current;
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sourceX = (crop.x / 100) * img.naturalWidth;
    const sourceY = (crop.y / 100) * img.naturalHeight;
    const sourceW = (crop.width / 100) * img.naturalWidth;
    const sourceH = (crop.height / 100) * img.naturalHeight;

    canvas.width = Math.max(1, Math.round(sourceW));
    canvas.height = Math.max(1, Math.round(sourceH));

    ctx.drawImage(img, sourceX, sourceY, sourceW, sourceH, 0, 0, canvas.width, canvas.height);
  }, [crop, imageSrc]);

  const handleApplyCrop = () => {
    if (!imgRef.current) return;
    const img = imgRef.current;

    const canvas = document.createElement('canvas');
    const sourceX = (crop.x / 100) * img.naturalWidth;
    const sourceY = (crop.y / 100) * img.naturalHeight;
    const sourceW = Math.max(1, (crop.width / 100) * img.naturalWidth);
    const sourceH = Math.max(1, (crop.height / 100) * img.naturalHeight);

    canvas.width = Math.round(sourceW);
    canvas.height = Math.round(sourceH);

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, sourceX, sourceY, sourceW, sourceH, 0, 0, canvas.width, canvas.height);
      const isPng = imageSrc.startsWith('data:image/png');
      const croppedDataUrl = canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.9);
      onSave(croppedDataUrl);
    }
  };

  const handleMouseDown = (handle: string, e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(handle);
    setDragStart({
      x: e.clientX,
      y: e.clientY,
      initialCrop: { ...crop }
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const deltaXPercent = ((e.clientX - dragStart.x) / rect.width) * 100;
    const deltaYPercent = ((e.clientY - dragStart.y) / rect.height) * 100;

    const init = dragStart.initialCrop;
    let newX = init.x;
    let newY = init.y;
    let newW = init.width;
    let newH = init.height;

    if (isDragging === 'move') {
      newX = Math.max(0, Math.min(100 - init.width, init.x + deltaXPercent));
      newY = Math.max(0, Math.min(100 - init.height, init.y + deltaYPercent));
    } else if (isDragging === 'nw') {
      const targetX = Math.max(0, Math.min(init.x + init.width - 5, init.x + deltaXPercent));
      const targetY = Math.max(0, Math.min(init.y + init.height - 5, init.y + deltaYPercent));
      newW = init.x + init.width - targetX;
      newH = init.y + init.height - targetY;
      newX = targetX;
      newY = targetY;
    } else if (isDragging === 'ne') {
      newW = Math.max(5, Math.min(100 - init.x, init.width + deltaXPercent));
      const targetY = Math.max(0, Math.min(init.y + init.height - 5, init.y + deltaYPercent));
      newH = init.y + init.height - targetY;
      newY = targetY;
    } else if (isDragging === 'sw') {
      const targetX = Math.max(0, Math.min(init.x + init.width - 5, init.x + deltaXPercent));
      newW = init.x + init.width - targetX;
      newX = targetX;
      newH = Math.max(5, Math.min(100 - init.y, init.height + deltaYPercent));
    } else if (isDragging === 'se') {
      newW = Math.max(5, Math.min(100 - init.x, init.width + deltaXPercent));
      newH = Math.max(5, Math.min(100 - init.y, init.height + deltaYPercent));
    }

    setCrop({
      x: Math.round(newX * 10) / 10,
      y: Math.round(newY * 10) / 10,
      width: Math.round(newW * 10) / 10,
      height: Math.round(newH * 10) / 10
    });
  };

  const handleMouseUp = () => {
    setIsDragging(null);
  };

  const applyPresetRatio = (ratioStr: string) => {
    setAspectRatio(ratioStr);
    if (!imgRef.current) return;
    const naturalRatio = imgRef.current.naturalWidth / imgRef.current.naturalHeight;

    let targetRatio = 1;
    if (ratioStr === '1:1') targetRatio = 1;
    else if (ratioStr === '4:3') targetRatio = 4 / 3;
    else if (ratioStr === '16:9') targetRatio = 16 / 9;
    else if (ratioStr === '3:2') targetRatio = 3 / 2;
    else return;

    let newW = 80;
    let newH = (newW * naturalRatio) / targetRatio;
    if (newH > 80) {
      newH = 80;
      newW = (newH * targetRatio) / naturalRatio;
    }

    setCrop({
      x: Math.round((100 - newW) / 2),
      y: Math.round((100 - newH) / 2),
      width: Math.round(newW),
      height: Math.round(newH)
    });
  };

  return (
    <div className="modal-overlay crop-modal-overlay" onClick={onClose}>
      <div
        className="modal-card crop-modal-card"
        onClick={(e) => e.stopPropagation()}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
      >
        <div className="modal-header">
          <div className="modal-title-with-icon">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 2v14a2 2 0 002 2h14"/>
              <path d="M18 22V8a2 2 0 00-2-2H2"/>
            </svg>
            <h3>Crop Picture</h3>
          </div>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        <div className="crop-modal-body">
          <div className="crop-preset-toolbar">
            <span className="crop-label">Aspect Ratio:</span>
            {['free', '1:1', '4:3', '16:9', '3:2'].map((ratio) => (
              <button
                key={ratio}
                type="button"
                className={`quiet-button sm-btn ${aspectRatio === ratio ? 'active' : ''}`}
                onClick={() => applyPresetRatio(ratio)}
              >
                {ratio === 'free' ? 'Freeform' : ratio}
              </button>
            ))}
          </div>

          <div className="crop-stage-container">
            <div className="crop-image-wrapper" ref={containerRef}>
              <img
                ref={imgRef}
                src={imageSrc}
                alt="To Crop"
                className="crop-target-img"
                onLoad={() => setCrop((prev) => ({ ...prev }))}
              />

              <div
                className="crop-box-overlay"
                style={{
                  left: `${crop.x}%`,
                  top: `${crop.y}%`,
                  width: `${crop.width}%`,
                  height: `${crop.height}%`
                }}
                onMouseDown={(e) => handleMouseDown('move', e)}
              >
                <div className="crop-handle handle-nw" onMouseDown={(e) => handleMouseDown('nw', e)} />
                <div className="crop-handle handle-ne" onMouseDown={(e) => handleMouseDown('ne', e)} />
                <div className="crop-handle handle-sw" onMouseDown={(e) => handleMouseDown('sw', e)} />
                <div className="crop-handle handle-se" onMouseDown={(e) => handleMouseDown('se', e)} />
              </div>
            </div>

            <div className="crop-preview-panel">
              <span className="preview-label">Live Preview:</span>
              <div className="preview-canvas-box">
                <canvas ref={previewCanvasRef} className="crop-preview-canvas" />
              </div>
              <div className="crop-dimension-info">
                {crop.width}% × {crop.height}%
              </div>
            </div>
          </div>

          <div className="crop-sliders-row">
            <label>
              Width %:
              <input
                type="range"
                min="10"
                max="100"
                value={crop.width}
                onChange={(e) => setCrop((p) => ({ ...p, width: Number(e.target.value) }))}
              />
            </label>
            <label>
              Height %:
              <input
                type="range"
                min="10"
                max="100"
                value={crop.height}
                onChange={(e) => setCrop((p) => ({ ...p, height: Number(e.target.value) }))}
              />
            </label>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="quiet-button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="primary-button" onClick={handleApplyCrop}>
            Apply Crop
          </button>
        </div>
      </div>
    </div>
  );
}

export function NotesPage({
  notes,
  onSaveNote,
  onCreateNote,
  onDeleteNote,
  onShowDialog,
  isMobile = false,
  mobileEditorOpen,
  onSetMobileEditorOpen,
  mobileInfoOpen = false,
  onSetMobileInfoOpen,
  focusedNoteId = null,
  onConsumeFocusedNoteId
}: NotesPageProps) {
  const [activeId, setActiveId] = useState<string>(notes[0]?.id || '');
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileViewMode, setMobileViewMode] = useState<'vault' | 'editor'>('vault');
  const [mobileToolboxOpen, setMobileToolboxOpen] = useState(false);
  const [mobileLayoutMode, setMobileLayoutMode] = useState<'tree' | 'grid'>('tree');
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const openNewestOnAddRef = useRef(false);
  const prevTopNoteIdRef = useRef(notes[0]?.id || '');

  const isEditorOpen = isMobile
    ? onSetMobileEditorOpen
      ? Boolean(mobileEditorOpen)
      : mobileViewMode === 'editor'
    : false;

  const setEditorOpen = (open: boolean) => {
    setMobileViewMode(open ? 'editor' : 'vault');
    onSetMobileEditorOpen?.(open);
    if (!open) {
      setMobileToolboxOpen(false);
      onSetMobileInfoOpen?.(false);
    }
  };

  // Mobile New Note (with Vault & Details) Modal State
  const [newNoteModalOpen, setNewNoteModalOpen] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteDetails, setNewNoteDetails] = useState('');
  const [newNoteVaultId, setNewNoteVaultId] = useState<string>('');
  const [showInlineVaultInput, setShowInlineVaultInput] = useState(false);
  const [newNoteInlineVault, setNewNoteInlineVault] = useState('');

  // Folders State
  const [folders, setFolders] = useState<NoteFolder[]>(() => {
    try {
      const stored = localStorage.getItem('daymark.noteFolders');
      if (stored) return JSON.parse(stored);
    } catch {
      // Fallback
    }
    return DEFAULT_FOLDERS;
  });

  const [selectedFolderId, setSelectedFolderId] = useState<string>('all');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [pinnedWidgets, setPinnedWidgets] = useState<PinnedNoteWidgetInfo[]>([]);
  const [isPinningWidget, setIsPinningWidget] = useState(false);

  const refreshPinnedWidgets = async () => {
    const info = await getPinnedNoteWidgets();
    setPinnedWidgets(info.widgets || []);
  };

  useEffect(() => {
    if (!isMobile || !isEditorOpen) return;
    void refreshPinnedWidgets();
  }, [isMobile, isEditorOpen, activeId, mobileInfoOpen]);

  useEffect(() => {
    localStorage.setItem('daymark.noteFolders', JSON.stringify(folders));
    window.dispatchEvent(new CustomEvent('daymark:note-folders-updated'));
  }, [folders]);

  // Open specific note directly when launched from a pinned Home Screen Note Widget
  useEffect(() => {
    if (!focusedNoteId) return;
    const target = notes.find((n) => n.id === focusedNoteId);
    if (target) {
      setActiveId(target.id);
      if (target.folderId) {
        setSelectedFolderId(target.folderId);
      }
      if (isMobile) {
        setEditorOpen(true);
      }
      onConsumeFocusedNoteId?.();
    }
  }, [focusedNoteId, notes, isMobile]);

  const handleCreateFolder = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newFolderName.trim()) {
      showCautionToast(isMobile ? 'Please enter a vault name' : 'Please enter a folder name');
      return;
    }
    const newFolder: NoteFolder = {
      id: `f_${Date.now()}`,
      name: newFolderName.trim()
    };
    setFolders((prev) => [...prev, newFolder]);
    setNewFolderName('');
    setIsCreatingFolder(false);
    setSelectedFolderId(newFolder.id);
  };

  const handleDeleteFolder = (folderId: string) => {
    const targetFolder = folders.find((f) => f.id === folderId);
    const folderName = targetFolder ? targetFolder.name : 'this vault';
    const label = isMobile ? 'Vault' : 'Folder';
    const removeVault = () => {
      setFolders((prev) => prev.filter((f) => f.id !== folderId));
      if (selectedFolderId === folderId) setSelectedFolderId('all');
    };
    if (onShowDialog) {
      onShowDialog({
        title: `Delete ${label}`,
        message: `Are you sure you want to delete ${label.toLowerCase()} "${folderName}"? Notes inside will remain accessible.`,
        type: 'danger',
        confirmLabel: `Delete ${label}`,
        cancelLabel: 'Cancel',
        onConfirm: removeVault
      });
    } else {
      removeVault();
    }
  };

  const [selectedImgElement, setSelectedImgElement] = useState<HTMLImageElement | null>(null);
  const [isCropping, setIsCropping] = useState(false);

  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync folders to local storage
  useEffect(() => {
    localStorage.setItem('daymark.folders', JSON.stringify(folders));
  }, [folders]);

  // Active Note
  const activeNote = notes.find((n) => n.id === activeId) || notes[0];

  useEffect(() => {
    if (!activeNote && notes.length > 0) {
      setActiveId(notes[0].id);
    }
  }, [notes, activeNote]);

  useEffect(() => {
    const newestId = notes[0]?.id || '';
    if (openNewestOnAddRef.current && newestId && newestId !== prevTopNoteIdRef.current) {
      openNewestOnAddRef.current = false;
      setActiveId(newestId);
      if (isMobile) {
        setEditorOpen(true);
      }
    }
    prevTopNoteIdRef.current = newestId;
  }, [notes, isMobile]);

  const openNewNoteModal = (preselectedVaultId?: string) => {
    const fallbackVault =
      preselectedVaultId !== undefined
        ? preselectedVaultId
        : selectedFolderId !== 'all' && selectedFolderId !== 'unorganized'
        ? selectedFolderId
        : folders[0]?.id || '';
    setNewNoteTitle('');
    setNewNoteDetails('');
    setNewNoteVaultId(fallbackVault);
    setShowInlineVaultInput(false);
    setNewNoteInlineVault('');
    setNewNoteModalOpen(true);
  };

  const openNewNoteModalRef = useRef<() => void>(() => {});
  openNewNoteModalRef.current = () => openNewNoteModal();

  useEffect(() => {
    if (!isMobile) return;
    const handleFabAdd = (e: Event) => {
      const detail = (e as CustomEvent<{ page?: string }>).detail;
      if (detail?.page === 'Notes') {
        openNewNoteModalRef.current();
      }
    };
    window.addEventListener('daymark:mobile-fab-add', handleFabAdd);
    return () => window.removeEventListener('daymark:mobile-fab-add', handleFabAdd);
  }, [isMobile]);

  const escapeHtml = (text: string) =>
    text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const handleAddInlineVault = () => {
    const trimmed = newNoteInlineVault.trim();
    if (!trimmed) {
      showCautionToast('Please enter a vault name');
      return;
    }
    const existing = folders.find((f) => f.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      setNewNoteVaultId(existing.id);
      setNewNoteInlineVault('');
      setShowInlineVaultInput(false);
      return;
    }
    const createdVault: NoteFolder = {
      id: `f_${Date.now()}`,
      name: trimmed
    };
    setFolders((prev) => [...prev, createdVault]);
    setNewNoteVaultId(createdVault.id);
    setNewNoteInlineVault('');
    setShowInlineVaultInput(false);
    showCautionToast(`Vault "${trimmed}" created`, 'success');
  };

  const handleSubmitNewNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteTitle.trim()) {
      showCautionToast('Please enter a note title');
      return;
    }
    let targetVaultId = newNoteVaultId;

    if (showInlineVaultInput && newNoteInlineVault.trim()) {
      const trimmedVault = newNoteInlineVault.trim();
      const existing = folders.find((f) => f.name.toLowerCase() === trimmedVault.toLowerCase());
      if (existing) {
        targetVaultId = existing.id;
      } else {
        const createdVault: NoteFolder = {
          id: `f_${Date.now()}`,
          name: trimmedVault
        };
        setFolders((prev) => [...prev, createdVault]);
        targetVaultId = createdVault.id;
      }
    }

    const htmlBody = newNoteDetails.trim()
      ? newNoteDetails
          .split(/\r?\n/)
          .map((line) => `<p>${escapeHtml(line) || '<br>'}</p>`)
          .join('')
      : '';

    openNewestOnAddRef.current = true;
    const created = onCreateNote(
      targetVaultId || undefined,
      newNoteTitle.trim(),
      htmlBody
    );

    if (targetVaultId) {
      setCollapsedFolders((prev) => ({ ...prev, [targetVaultId]: false }));
    }

    setNewNoteModalOpen(false);
    if (created && created.id) {
      openNewestOnAddRef.current = false;
      setActiveId(created.id);
      if (isMobile) {
        setEditorOpen(true);
      }
    }
  };

  const toggleFolderCollapse = (key: string) => {
    setCollapsedFolders((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Sync editor innerHTML when activeNote or mobile editor visibility changes
  useEffect(() => {
    if (editorRef.current && activeNote) {
      if (editorRef.current.innerHTML !== activeNote.content) {
        editorRef.current.innerHTML = activeNote.content || '';
      }
      setSelectedImgElement(null);
    }
  }, [activeNote?.id, isEditorOpen]);

  // Filter notes by search & folder
  const filteredNotes = notes.filter((n) => {
    const textContent = (n.content || '').replace(/<[^>]*>?/gm, '');
    const matchesSearch =
      n.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      textContent.toLowerCase().includes(searchTerm.toLowerCase());

    if (!matchesSearch) return false;

    if (selectedFolderId === 'all') return true;
    if (selectedFolderId === 'unorganized') return !n.folderId;
    return n.folderId === selectedFolderId;
  });




  const saveCurrentContent = () => {
    if (!activeNote || !editorRef.current) return;
    const currentHtml = editorRef.current.innerHTML;
    if (currentHtml !== activeNote.content) {
      onSaveNote({
        ...activeNote,
        content: currentHtml,
        updatedAt: new Date().toISOString()
      });
    }
  };

  const handleTitleChange = (val: string) => {
    if (!activeNote) return;
    onSaveNote({
      ...activeNote,
      title: val,
      updatedAt: new Date().toISOString()
    });
  };

  const handleFolderChange = (folderId: string) => {
    if (!activeNote) return;
    onSaveNote({
      ...activeNote,
      folderId: folderId || undefined,
      updatedAt: new Date().toISOString()
    });
  };

  const highlightSelectedImage = (imgEl: HTMLImageElement | null) => {
    if (!editorRef.current) return;
    const allImgs = editorRef.current.querySelectorAll('img');
    allImgs.forEach((img) => {
      if (img === imgEl) {
        img.classList.add('selected-image');
      } else {
        img.classList.remove('selected-image');
      }
    });
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target && target.tagName === 'IMG') {
      const img = target as HTMLImageElement;
      if (!img.classList.contains('inline-note-image')) {
        img.classList.add('inline-note-image');
      }
      if (
        !img.classList.contains('wrap-inline') &&
        !img.classList.contains('wrap-left') &&
        !img.classList.contains('wrap-right') &&
        !img.classList.contains('wrap-break')
      ) {
        img.classList.add('wrap-inline');
      }
      setSelectedImgElement(img);
      highlightSelectedImage(img);
    } else {
      setSelectedImgElement(null);
      highlightSelectedImage(null);
    }
  };

  // Insert DOM Node directly at cursor without breaking paragraphs
  const insertNodeAtCursor = (node: Node) => {
    if (editorRef.current) {
      editorRef.current.focus();
    }
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      if (editorRef.current && editorRef.current.contains(range.commonAncestorContainer)) {
        range.deleteContents();
        range.insertNode(node);

        range.setStartAfter(node);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);

        if (node instanceof HTMLImageElement) {
          setSelectedImgElement(node);
          highlightSelectedImage(node);
        }

        saveCurrentContent();
        return;
      }
    }

    if (editorRef.current) {
      editorRef.current.appendChild(node);
      if (node instanceof HTMLImageElement) {
        setSelectedImgElement(node);
        highlightSelectedImage(node);
      }
      saveCurrentContent();
    }
  };

  // Helper to compress image data URL before inserting to keep DOM responsive
  const compressImage = (
    dataUrl: string,
    maxDimension: number,
    quality: number,
    callback: (compressedUrl: string) => void
  ) => {
    const img = new Image();
    img.onload = () => {
      let width = img.width;
      let height = img.height;

      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        const isPng = dataUrl.startsWith('data:image/png');
        const compressed = canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', quality);
        callback(compressed);
      } else {
        callback(dataUrl);
      }
    };
    img.onerror = () => callback(dataUrl);
    img.src = dataUrl;
  };

  // Formatting State Tracking
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    strikeThrough: false,
    insertUnorderedList: false,
    insertOrderedList: false,
    justifyLeft: false,
    justifyCenter: false,
    justifyRight: false,
    justifyFull: false,
  });

  const checkFormatStates = () => {
    if (!editorRef.current) return;
    try {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const anchor = sel.anchorNode;
        if (anchor && editorRef.current.contains(anchor)) {
          setActiveFormats({
            bold: document.queryCommandState('bold'),
            italic: document.queryCommandState('italic'),
            underline: document.queryCommandState('underline'),
            strikeThrough: document.queryCommandState('strikeThrough'),
            insertUnorderedList: document.queryCommandState('insertUnorderedList'),
            insertOrderedList: document.queryCommandState('insertOrderedList'),
            justifyLeft: document.queryCommandState('justifyLeft'),
            justifyCenter: document.queryCommandState('justifyCenter'),
            justifyRight: document.queryCommandState('justifyRight'),
            justifyFull: document.queryCommandState('justifyFull'),
          });
          return;
        }
      }
    } catch {}
    setActiveFormats({
      bold: false,
      italic: false,
      underline: false,
      strikeThrough: false,
      insertUnorderedList: false,
      insertOrderedList: false,
      justifyLeft: false,
      justifyCenter: false,
      justifyRight: false,
      justifyFull: false,
    });
  };

  useEffect(() => {
    const handleSelectionChange = () => {
      checkFormatStates();
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, []);

  // Formatting commands (Bold, Italic, Underline, Font size, Color)
  const execFormat = (command: string, value: string | undefined = undefined) => {
    if (editorRef.current) {
      editorRef.current.focus();
    }
    document.execCommand(command, false, value);
    saveCurrentContent();
    setTimeout(checkFormatStates, 10);
  };

  // Paste handler for seamless Ctrl+V inline image insertion at cursor
  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const clipboardData = e.clipboardData;
    if (!clipboardData) return;

    const files = clipboardData.files;
    const items = clipboardData.items;
    let imageFile: File | null = null;

    if (files && files.length > 0) {
      for (let i = 0; i < files.length; i++) {
        if (files[i].type.startsWith('image/')) {
          imageFile = files[i];
          break;
        }
      }
    }

    if (!imageFile && items && items.length > 0) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          imageFile = items[i].getAsFile();
          break;
        }
      }
    }

    if (imageFile) {
      e.preventDefault();
      e.stopPropagation();
      readAndInsertInlineImage(imageFile);
    }
  };

  // Upload button handler for inline image insertion at cursor
  const handleImageFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    for (let i = 0; i < files.length; i++) {
      readAndInsertInlineImage(files[i]);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const readAndInsertInlineImage = (file: File) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result as string;
      if (rawDataUrl) {
        compressImage(rawDataUrl, 1600, 0.85, (compressedDataUrl) => {
          const img = document.createElement('img');
          img.src = compressedDataUrl;
          img.className = 'inline-note-image wrap-inline';
          img.alt = 'Inserted Picture';
          img.style.maxWidth = '100%';
          img.style.height = 'auto';

          insertNodeAtCursor(img);
        });
      }
    };
    reader.readAsDataURL(file);
  };

  // Picture Toolbar Options: Wrap Modes, Size, Crop, Delete
  const setWrapMode = (mode: 'wrap-inline' | 'wrap-left' | 'wrap-right' | 'wrap-break') => {
    if (!selectedImgElement) return;
    selectedImgElement.classList.remove('wrap-inline', 'wrap-left', 'wrap-right', 'wrap-break');
    selectedImgElement.classList.add(mode);

    if (mode === 'wrap-inline') {
      selectedImgElement.style.float = 'none';
      selectedImgElement.style.display = 'inline-block';
      selectedImgElement.style.margin = '4px 8px';
    } else if (mode === 'wrap-left') {
      selectedImgElement.style.float = 'left';
      selectedImgElement.style.display = 'block';
      selectedImgElement.style.margin = '6px 18px 6px 0';
    } else if (mode === 'wrap-right') {
      selectedImgElement.style.float = 'right';
      selectedImgElement.style.display = 'block';
      selectedImgElement.style.margin = '6px 0 6px 18px';
    } else if (mode === 'wrap-break') {
      selectedImgElement.style.float = 'none';
      selectedImgElement.style.display = 'block';
      selectedImgElement.style.margin = '12px auto';
    }
    saveCurrentContent();
  };

  const setSizePreset = (percent: number) => {
    if (!selectedImgElement) return;
    selectedImgElement.style.width = `${percent}%`;
    selectedImgElement.style.height = 'auto';
    saveCurrentContent();
  };

  const setCustomWidth = (pxWidth: number) => {
    if (!selectedImgElement || pxWidth <= 0) return;
    selectedImgElement.style.width = `${pxWidth}px`;
    selectedImgElement.style.height = 'auto';
    saveCurrentContent();
  };

  const handleDeleteSelectedImage = () => {
    if (!selectedImgElement) return;
    selectedImgElement.remove();
    setSelectedImgElement(null);
    saveCurrentContent();
  };

  const handleSaveCrop = (croppedDataUrl: string) => {
    if (selectedImgElement) {
      selectedImgElement.src = croppedDataUrl;
      saveCurrentContent();
    }
    setIsCropping(false);
  };

  const formatDate = (iso: string) => {
    if (!iso) return '';
    const date = new Date(iso);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const formatRelativeSync = (iso: string) => {
    if (!iso) return 'Just now';
    const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
    if (diff < 10) return 'Just now';
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    return formatDate(iso);
  };

  const renderEditorPanel = () => (
    <main className="panel note-editor-panel">
      {activeNote ? (
        <>
          <div className="editor-meta">
            <span className="eyebrow">CREATED: {formatDate(activeNote.createdAt)}</span>
            <span className="eyebrow">LAST EDITED: {formatDate(activeNote.updatedAt)}</span>
          </div>

          {/* Editor Top Control Bar */}
          <div className="editor-toolbar">
            <div className="folder-select-group">
              <label>Folder:</label>
              <CustomSelect
                className="folder-select-custom"
                value={activeNote.folderId || ''}
                options={[
                  { value: '', label: 'Unorganized' },
                  ...folders.map((f) => ({ value: f.id, label: f.name }))
                ]}
                onChange={(val) => handleFolderChange(val)}
              />
            </div>
          </div>

          {/* Note Title */}
              <input
                type="text"
                className="note-title-input"
                value={activeNote.title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="Note Title..."
              />

              {/* Dynamic Picture Options Toolbar (Shown when an image is selected) */}
              {selectedImgElement && (
                <div className="picture-options-bar">
                  <div className="picture-bar-title">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                      <circle cx="8.5" cy="8.5" r="1.5"/>
                      <polyline points="21 15 16 10 5 21"/>
                    </svg>
                    <span>PICTURE TOOLS</span>
                  </div>

                  {/* Text Wrap Modes */}
                  <div className="picture-tool-group">
                    <span className="tool-sublabel">Text Wrap:</span>
                    <button
                      type="button"
                      className={`picture-tool-btn ${
                        selectedImgElement.classList.contains('wrap-inline') ||
                        (!selectedImgElement.classList.contains('wrap-left') &&
                         !selectedImgElement.classList.contains('wrap-right') &&
                         !selectedImgElement.classList.contains('wrap-break'))
                          ? 'active'
                          : ''
                      }`}
                      onClick={() => setWrapMode('wrap-inline')}
                      title="In Line with Text (Write in front, beside, or around text)"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="3" y="7" width="18" height="10" rx="1.5"/>
                        <line x1="3" y1="12" x2="21" y2="12"/>
                      </svg>
                      <span>In Line</span>
                    </button>
                    <button
                      type="button"
                      className={`picture-tool-btn ${selectedImgElement.classList.contains('wrap-left') ? 'active' : ''}`}
                      onClick={() => setWrapMode('wrap-left')}
                      title="Wrap Left (Float image left, text wraps on right side)"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="3" y="4" width="8" height="10" rx="1"/>
                        <line x1="14" y1="5" x2="21" y2="5"/>
                        <line x1="14" y1="9" x2="21" y2="9"/>
                        <line x1="3" y1="18" x2="21" y2="18"/>
                      </svg>
                      <span>Wrap Left</span>
                    </button>
                    <button
                      type="button"
                      className={`picture-tool-btn ${selectedImgElement.classList.contains('wrap-right') ? 'active' : ''}`}
                      onClick={() => setWrapMode('wrap-right')}
                      title="Wrap Right (Float image right, text wraps on left side)"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="13" y="4" width="8" height="10" rx="1"/>
                        <line x1="3" y1="5" x2="10" y2="5"/>
                        <line x1="3" y1="9" x2="10" y2="9"/>
                        <line x1="3" y1="18" x2="21" y2="18"/>
                      </svg>
                      <span>Wrap Right</span>
                    </button>
                    <button
                      type="button"
                      className={`picture-tool-btn ${selectedImgElement.classList.contains('wrap-break') ? 'active' : ''}`}
                      onClick={() => setWrapMode('wrap-break')}
                      title="Break Text (Block image, text stays strictly above & below)"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <line x1="3" y1="4" x2="21" y2="4"/>
                        <rect x="5" y="8" width="14" height="8" rx="1"/>
                        <line x1="3" y1="20" x2="21" y2="20"/>
                      </svg>
                      <span>Break Text</span>
                    </button>
                  </div>

                  {/* Size Presets */}
                  <div className="picture-tool-group">
                    <span className="tool-sublabel">Size:</span>
                    {[25, 50, 75, 100].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        className="picture-tool-btn sm"
                        onClick={() => setSizePreset(pct)}
                      >
                        {pct}%
                      </button>
                    ))}
                    <div className="custom-width-input-wrapper">
                      <input
                        type="number"
                        className="custom-width-input"
                        placeholder="px"
                        min="20"
                        max="2000"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const val = Number((e.target as HTMLInputElement).value);
                            if (val > 0) setCustomWidth(val);
                          }
                        }}
                      />
                      <span className="px-unit">px</span>
                    </div>
                  </div>

                  {/* Crop & Delete Action Buttons */}
                  <div className="picture-tool-group right-align">
                    <button
                      type="button"
                      className="picture-tool-btn crop-btn"
                      onClick={() => setIsCropping(true)}
                      title="Crop Picture"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M6 2v14a2 2 0 002 2h14"/>
                        <path d="M18 22V8a2 2 0 00-2-2H2"/>
                      </svg>
                      <span>Crop Picture</span>
                    </button>
                    <button
                      type="button"
                      className="picture-tool-btn delete-btn"
                      onClick={handleDeleteSelectedImage}
                      title="Delete Picture"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M3 6h18"/>
                        <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                      </svg>
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Rich Text Formatting Toolbar */}
              <div className="rich-formatting-toolbar">
                <div className="tool-group">
                  <CustomSelect
                    className="format-dropdown-custom"
                    value="p"
                    placeholder="Font Style"
                    options={[
                      { value: 'p', label: 'Normal Text' },
                      { value: 'h1', label: 'Heading 1' },
                      { value: 'h2', label: 'Heading 2' },
                      { value: 'h3', label: 'Heading 3' },
                      { value: 'blockquote', label: 'Quote' }
                    ]}
                    onChange={(val) => execFormat('formatBlock', val)}
                  />

                  <CustomSelect
                    className="format-dropdown-custom"
                    value="3"
                    placeholder="Font Size"
                    options={[
                      { value: '1', label: 'Small' },
                      { value: '3', label: 'Normal' },
                      { value: '5', label: 'Large' },
                      { value: '7', label: 'Huge' }
                    ]}
                    onChange={(val) => execFormat('fontSize', val)}
                  />
                </div>

                <div className="tool-group">
                  <button
                    type="button"
                    className={`format-btn bold-btn ${activeFormats.bold ? 'active' : ''}`}
                    onClick={() => execFormat('bold')}
                    title="Bold (Ctrl+B)"
                  >
                    B
                  </button>
                  <button
                    type="button"
                    className={`format-btn italic-btn ${activeFormats.italic ? 'active' : ''}`}
                    onClick={() => execFormat('italic')}
                    title="Italic (Ctrl+I)"
                  >
                    I
                  </button>
                  <button
                    type="button"
                    className={`format-btn underline-btn ${activeFormats.underline ? 'active' : ''}`}
                    onClick={() => execFormat('underline')}
                    title="Underline (Ctrl+U)"
                  >
                    U
                  </button>
                  <button
                    type="button"
                    className={`format-btn strike-btn ${activeFormats.strikeThrough ? 'active' : ''}`}
                    onClick={() => execFormat('strikeThrough')}
                    title="Strikethrough"
                  >
                    S
                  </button>
                </div>

                <div className="tool-group">
                  <label className="color-tool-label" title="Text Color">
                    <span>A</span>
                    <input
                      type="color"
                      className="color-picker-input"
                      onChange={(e) => execFormat('foreColor', e.target.value)}
                      defaultValue="#e7e0d4"
                    />
                  </label>
                  <label className="color-tool-label highlight" title="Highlight Color">
                    <span>H</span>
                    <input
                      type="color"
                      className="color-picker-input"
                      onChange={(e) => execFormat('hiliteColor', e.target.value)}
                      defaultValue="#933e2d"
                    />
                  </label>
                </div>

                <div className="tool-group">
                  <button
                    type="button"
                    className={`format-btn ${activeFormats.insertUnorderedList ? 'active' : ''}`}
                    onClick={() => execFormat('insertUnorderedList')}
                    title="Bulleted List"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="9" y1="6" x2="20" y2="6"/>
                      <line x1="9" y1="12" x2="20" y2="12"/>
                      <line x1="9" y1="18" x2="20" y2="18"/>
                      <circle cx="4" cy="6" r="1.5" fill="currentColor"/>
                      <circle cx="4" cy="12" r="1.5" fill="currentColor"/>
                      <circle cx="4" cy="18" r="1.5" fill="currentColor"/>
                    </svg>
                  </button>
                  <button
                    type="button"
                    className={`format-btn ${activeFormats.insertOrderedList ? 'active' : ''}`}
                    onClick={() => execFormat('insertOrderedList')}
                    title="Numbered List"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="10" y1="6" x2="21" y2="6"/>
                      <line x1="10" y1="12" x2="21" y2="12"/>
                      <line x1="10" y1="18" x2="21" y2="18"/>
                      <path d="M4 6h2v4"/>
                      <path d="M4 10h4"/>
                      <path d="M4 14h3c.6 0 1 .4 1 1s-.4 1-1 1H4v2h4"/>
                    </svg>
                  </button>
                </div>

                {/* Text Alignment Toolbar (Align Left, Center, Right, Justify) */}
                <div className="tool-group">
                  <button
                    type="button"
                    className={`format-btn ${activeFormats.justifyLeft ? 'active' : ''}`}
                    onClick={() => execFormat('justifyLeft')}
                    title="Align Left"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <line x1="3" y1="6" x2="21" y2="6"/>
                      <line x1="3" y1="12" x2="14" y2="12"/>
                      <line x1="3" y1="18" x2="18" y2="18"/>
                    </svg>
                  </button>
                  <button
                    type="button"
                    className={`format-btn ${activeFormats.justifyCenter ? 'active' : ''}`}
                    onClick={() => execFormat('justifyCenter')}
                    title="Align Center / Middle"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <line x1="3" y1="6" x2="21" y2="6"/>
                      <line x1="6" y1="12" x2="18" y2="12"/>
                      <line x1="4" y1="18" x2="20" y2="18"/>
                    </svg>
                  </button>
                  <button
                    type="button"
                    className={`format-btn ${activeFormats.justifyRight ? 'active' : ''}`}
                    onClick={() => execFormat('justifyRight')}
                    title="Align Right"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <line x1="3" y1="6" x2="21" y2="6"/>
                      <line x1="10" y1="12" x2="21" y2="12"/>
                      <line x1="6" y1="18" x2="21" y2="18"/>
                    </svg>
                  </button>
                  <button
                    type="button"
                    className={`format-btn ${activeFormats.justifyFull ? 'active' : ''}`}
                    onClick={() => execFormat('justifyFull')}
                    title="Justify"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <line x1="3" y1="6" x2="21" y2="6"/>
                      <line x1="3" y1="11" x2="21" y2="11"/>
                      <line x1="3" y1="16" x2="21" y2="16"/>
                      <line x1="3" y1="21" x2="21" y2="21"/>
                    </svg>
                  </button>
                </div>

                <div className="tool-group media-tool">
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    ref={fileInputRef}
                    onChange={handleImageFileSelect}
                    style={{ display: 'none' }}
                  />
                  <button
                    type="button"
                    className="quiet-button sm-btn"
                    onClick={() => fileInputRef.current?.click()}
                    title="Insert picture at cursor position"
                  >
                    Attach Picture at Cursor
                  </button>
                </div>
              </div>

              {/* Rich Content Editable Area (MS Word Inline Text & Pictures) */}
              <div className="note-body-wrapper">
                <div
                  ref={editorRef}
                  className="rich-editor-content"
                  contentEditable={true}
                  onInput={saveCurrentContent}
                  onBlur={saveCurrentContent}
                  onPaste={handlePaste}
                  onClick={handleEditorClick}
                  data-placeholder="Start typing your note here... Copy and paste images (Ctrl+V) or use 'Attach Picture at Cursor' to insert images anywhere!"
                />
              </div>

              <div className="editor-actions">
                <button
                  type="button"
                  className="quiet-button danger"
                  onClick={() => {
                    const confirmDelete = () => {
                      onDeleteNote(activeNote.id);
                      if (isMobile) setEditorOpen(false);
                    };
                    if (onShowDialog) {
                      onShowDialog({
                        title: 'Delete Note',
                        message: `Are you sure you want to delete note "${activeNote.title}"? This action cannot be undone.`,
                        type: 'danger',
                        confirmLabel: 'Delete Note',
                        cancelLabel: 'Cancel',
                        onConfirm: confirmDelete
                      });
                    } else {
                      confirmDelete();
                    }
                  }}
                >
                  Delete Note
                </button>
                <small className="autosave-label">
                  Synced to local browser storage ({formatRelativeSync(activeNote.updatedAt)}) ✓
                </small>
              </div>
            </>
          ) : (
            <p className="empty-text">Select or create a note to begin writing.</p>
          )}
        </main>
  );

  // Mobile Obsidian-Inspired Vault + Full-Screen Editor
  if (isMobile) {
    const showTreeView =
      mobileLayoutMode === 'tree' && selectedFolderId === 'all' && !searchTerm.trim();

    const unorganizedNotes = notes.filter((n) => !n.folderId);
    const activeTargetFolderId =
      selectedFolderId !== 'all' && selectedFolderId !== 'unorganized' ? selectedFolderId : undefined;

    const openMobileNote = (noteId: string) => {
      setActiveId(noteId);
      setEditorOpen(true);
    };

    const renderNoteGridCard = (n: Note) => {
      const folderName = folders.find((f) => f.id === n.folderId)?.name;
      const cleanPreview = (n.content || '')
        .replace(/<br\s*\/?>|<\/div>|<\/p>|<\/li>/gi, ' ')
        .replace(/<[^>]*>?/gm, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return (
        <button
          key={n.id}
          type="button"
          className="obs-note-card"
          onClick={() => openMobileNote(n.id)}
        >
          <div className="obs-note-card-top">
            <span className="obs-card-folder-pill">{folderName || 'Unassigned'}</span>
            <span className="obs-card-time">{formatRelativeSync(n.updatedAt)}</span>
          </div>
          <h4 className="obs-card-title">{n.title || 'Untitled Note'}</h4>
          <p className="obs-card-excerpt">
            {cleanPreview ? cleanPreview.slice(0, 95) + (cleanPreview.length > 95 ? '...' : '') : 'Tap to start writing...'}
          </p>
        </button>
      );
    };

    const renderTreeNoteRow = (n: Note) => {
      const cleanPreview = (n.content || '')
        .replace(/<br\s*\/?>|<\/div>|<\/p>|<\/li>/gi, ' ')
        .replace(/<[^>]*>?/gm, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return (
        <button
          key={n.id}
          type="button"
          className="obs-tree-note-row"
          onClick={() => openMobileNote(n.id)}
        >
          <svg className="obs-file-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
          </svg>
          <div className="obs-tree-note-body">
            <strong>{n.title || 'Untitled Note'}</strong>
            <span>{cleanPreview ? cleanPreview.slice(0, 58) + (cleanPreview.length > 58 ? '...' : '') : 'Empty note'}</span>
          </div>
          <span className="obs-tree-note-time">{formatRelativeSync(n.updatedAt)}</span>
        </button>
      );
    };

    const activeNoteVaultName = activeNote
      ? folders.find((f) => f.id === activeNote.folderId)?.name || 'Notes'
      : 'Notes';

    const isNotePinnedToWidget = Boolean(
      activeNote && pinnedWidgets.some((w) => w.noteId === activeNote.id)
    );

    const handlePinCurrentNoteWidget = async () => {
      if (!activeNote || isPinningWidget) return;
      saveCurrentContent();
      setIsPinningWidget(true);
      try {
        const res = await pinNoteToHomeScreen(activeNote.id);
        if (res.requested) {
          showCautionToast('Confirm "Add" to pin this note to Home Screen', 'info');
          window.setTimeout(() => {
            void refreshPinnedWidgets();
          }, 900);
        } else {
          showCautionToast('Use Home Screen -> Widgets -> Daymark Note to pin', 'info');
        }
      } finally {
        setIsPinningWidget(false);
      }
    };

    const handleAssignToExistingWidget = async (appWidgetId: number) => {
      if (!activeNote) return;
      saveCurrentContent();
      const ok = await assignNoteToWidget(appWidgetId, activeNote.id);
      if (ok) {
        await refreshPinnedWidgets();
        showCautionToast('Home widget updated to show this note', 'success');
      } else {
        showCautionToast('Could not update widget', 'error');
      }
    };

    return (
      <section className="page notes-page mobile-notes-obsidian">
        {isEditorOpen && activeNote ? (
          <div className="obs-fullscreen-editor">
            {/* Compact Vault + Pin-to-Widget Strip */}
            <div className="obs-editor-meta-bar">
              <span className="obs-editor-vault-pill">{activeNoteVaultName}</span>
              <button
                type="button"
                className={`obs-pin-widget-btn ${isNotePinnedToWidget ? 'pinned' : ''}`}
                onClick={handlePinCurrentNoteWidget}
                disabled={isPinningWidget}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="4" />
                  <line x1="8" y1="9" x2="16" y2="9" />
                  <line x1="8" y1="13" x2="13" y2="13" />
                </svg>
                <span>
                  {isPinningWidget
                    ? 'Pinning...'
                    : isNotePinnedToWidget
                    ? 'On Home Widget ✓'
                    : 'Add to Home Widget'}
                </span>
              </button>
            </div>

            {/* Borderless Full-Screen Title */}
            <input
              type="text"
              className="obs-fullscreen-title-input"
              value={activeNote.title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="Note Title..."
            />

            {/* Dynamic Picture Options Toolbar (Shown only when an image is tapped) */}
            {selectedImgElement && (
              <div className="picture-options-bar obs-mobile-pic-bar">
                <div className="picture-bar-title">
                  <span>PICTURE TOOLS</span>
                </div>
                <div className="picture-tool-group">
                  <button
                    type="button"
                    className={`picture-tool-btn ${
                      selectedImgElement.classList.contains('wrap-inline') ||
                      (!selectedImgElement.classList.contains('wrap-left') &&
                        !selectedImgElement.classList.contains('wrap-right') &&
                        !selectedImgElement.classList.contains('wrap-break'))
                        ? 'active'
                        : ''
                    }`}
                    onClick={() => setWrapMode('wrap-inline')}
                  >
                    In Line
                  </button>
                  <button
                    type="button"
                    className={`picture-tool-btn ${selectedImgElement.classList.contains('wrap-left') ? 'active' : ''}`}
                    onClick={() => setWrapMode('wrap-left')}
                  >
                    Wrap Left
                  </button>
                  <button
                    type="button"
                    className={`picture-tool-btn ${selectedImgElement.classList.contains('wrap-right') ? 'active' : ''}`}
                    onClick={() => setWrapMode('wrap-right')}
                  >
                    Wrap Right
                  </button>
                  <button
                    type="button"
                    className={`picture-tool-btn ${selectedImgElement.classList.contains('wrap-break') ? 'active' : ''}`}
                    onClick={() => setWrapMode('wrap-break')}
                  >
                    Break Text
                  </button>
                </div>
                <div className="picture-tool-group">
                  {[25, 50, 75, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      className="picture-tool-btn sm"
                      onClick={() => setSizePreset(pct)}
                    >
                      {pct}%
                    </button>
                  ))}
                  <button
                    type="button"
                    className="picture-tool-btn crop-btn"
                    onClick={() => setIsCropping(true)}
                  >
                    Crop
                  </button>
                  <button
                    type="button"
                    className="picture-tool-btn delete-btn"
                    onClick={handleDeleteSelectedImage}
                  >
                    Delete
                  </button>
                </div>
              </div>
            )}

            {/* Full-Screen Borderless Rich Writing Area */}
            <div className="obs-fullscreen-body-wrap">
              <div
                ref={editorRef}
                className="rich-editor-content obs-fullscreen-body"
                contentEditable={true}
                onInput={saveCurrentContent}
                onBlur={saveCurrentContent}
                onPaste={handlePaste}
                onClick={handleEditorClick}
                data-placeholder="Start writing your note..."
              />
            </div>

            {/* Hidden File Input for Attach Picture */}
            <input
              type="file"
              accept="image/*"
              multiple
              ref={fileInputRef}
              onChange={handleImageFileSelect}
              style={{ display: 'none' }}
            />

            {/* Animated Pop-Out Formatting Toolbox */}
            <div className={`obs-toolbox-popover ${mobileToolboxOpen ? 'open' : ''}`} aria-hidden={!mobileToolboxOpen}>
              <div className="obs-toolbox-head">
                <span>Formatting Toolbox</span>
                <button
                  type="button"
                  className="obs-toolbox-close"
                  onClick={() => setMobileToolboxOpen(false)}
                  aria-label="Close toolbox"
                >
                  ✕
                </button>
              </div>

              <div className="obs-toolbox-row">
                <CustomSelect
                  className="format-dropdown-custom"
                  value="p"
                  placeholder="Style"
                  options={[
                    { value: 'p', label: 'Normal Text' },
                    { value: 'h1', label: 'Heading 1' },
                    { value: 'h2', label: 'Heading 2' },
                    { value: 'h3', label: 'Heading 3' },
                    { value: 'blockquote', label: 'Quote' }
                  ]}
                  onChange={(val) => execFormat('formatBlock', val)}
                />
                <CustomSelect
                  className="format-dropdown-custom"
                  value="3"
                  placeholder="Size"
                  options={[
                    { value: '1', label: 'Small' },
                    { value: '3', label: 'Normal' },
                    { value: '5', label: 'Large' },
                    { value: '7', label: 'Huge' }
                  ]}
                  onChange={(val) => execFormat('fontSize', val)}
                />
              </div>

              <div className="obs-toolbox-row">
                <button
                  type="button"
                  className={`format-btn bold-btn ${activeFormats.bold ? 'active' : ''}`}
                  onClick={() => execFormat('bold')}
                >
                  B
                </button>
                <button
                  type="button"
                  className={`format-btn italic-btn ${activeFormats.italic ? 'active' : ''}`}
                  onClick={() => execFormat('italic')}
                >
                  I
                </button>
                <button
                  type="button"
                  className={`format-btn underline-btn ${activeFormats.underline ? 'active' : ''}`}
                  onClick={() => execFormat('underline')}
                >
                  U
                </button>
                <button
                  type="button"
                  className={`format-btn strike-btn ${activeFormats.strikeThrough ? 'active' : ''}`}
                  onClick={() => execFormat('strikeThrough')}
                >
                  S
                </button>
                <label className="color-tool-label" title="Text Color">
                  <span>A</span>
                  <input
                    type="color"
                    className="color-picker-input"
                    onChange={(e) => execFormat('foreColor', e.target.value)}
                    defaultValue="#e7e0d4"
                  />
                </label>
                <label className="color-tool-label highlight" title="Highlight Color">
                  <span>H</span>
                  <input
                    type="color"
                    className="color-picker-input"
                    onChange={(e) => execFormat('hiliteColor', e.target.value)}
                    defaultValue="#933e2d"
                  />
                </label>
              </div>

              <div className="obs-toolbox-row">
                <button
                  type="button"
                  className={`format-btn ${activeFormats.insertUnorderedList ? 'active' : ''}`}
                  onClick={() => execFormat('insertUnorderedList')}
                  title="Bulleted List"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                    <line x1="9" y1="6" x2="20" y2="6" />
                    <line x1="9" y1="12" x2="20" y2="12" />
                    <line x1="9" y1="18" x2="20" y2="18" />
                    <circle cx="4" cy="6" r="1.5" fill="currentColor" />
                    <circle cx="4" cy="12" r="1.5" fill="currentColor" />
                    <circle cx="4" cy="18" r="1.5" fill="currentColor" />
                  </svg>
                </button>
                <button
                  type="button"
                  className={`format-btn ${activeFormats.insertOrderedList ? 'active' : ''}`}
                  onClick={() => execFormat('insertOrderedList')}
                  title="Numbered List"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="10" y1="6" x2="21" y2="6" />
                    <line x1="10" y1="12" x2="21" y2="12" />
                    <line x1="10" y1="18" x2="21" y2="18" />
                    <path d="M4 6h2v4" />
                    <path d="M4 10h4" />
                    <path d="M4 14h3c.6 0 1 .4 1 1s-.4 1-1 1H4v2h4" />
                  </svg>
                </button>
                <button
                  type="button"
                  className={`format-btn ${activeFormats.justifyLeft ? 'active' : ''}`}
                  onClick={() => execFormat('justifyLeft')}
                  title="Align Left"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <line x1="3" y1="12" x2="14" y2="12" />
                    <line x1="3" y1="18" x2="18" y2="18" />
                  </svg>
                </button>
                <button
                  type="button"
                  className={`format-btn ${activeFormats.justifyCenter ? 'active' : ''}`}
                  onClick={() => execFormat('justifyCenter')}
                  title="Align Center"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <line x1="6" y1="12" x2="18" y2="12" />
                    <line x1="4" y1="18" x2="20" y2="18" />
                  </svg>
                </button>
                <button
                  type="button"
                  className={`format-btn ${activeFormats.justifyRight ? 'active' : ''}`}
                  onClick={() => execFormat('justifyRight')}
                  title="Align Right"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <line x1="10" y1="12" x2="21" y2="12" />
                    <line x1="6" y1="18" x2="21" y2="18" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="obs-toolbox-pic-btn"
                  onClick={() => {
                    fileInputRef.current?.click();
                    setMobileToolboxOpen(false);
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <polyline points="21 15 16 10 5 21" />
                  </svg>
                  <span>Image</span>
                </button>
              </div>
            </div>

            {/* Floating Toolbox Toggle Icon */}
            <button
              type="button"
              className={`obs-toolbox-fab ${mobileToolboxOpen ? 'active' : ''}`}
              onClick={() => setMobileToolboxOpen((prev) => !prev)}
              aria-label="Toggle formatting toolbox"
              title="Formatting Toolbox"
            >
              {mobileToolboxOpen ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 20h16" />
                  <path d="m6 16 6-12 6 12" />
                  <path d="M8 12h8" />
                </svg>
              )}
            </button>

            {/* Note Info Modal (Triggered from top-right "i" button) */}
            {mobileInfoOpen && (
              <div className="modal-overlay obs-modal-overlay" onClick={() => onSetMobileInfoOpen?.(false)}>
                <div className="modal-card obs-new-note-modal obs-info-modal" onClick={(e) => e.stopPropagation()}>
                  <div className="obs-modal-head">
                    <div>
                      <p className="eyebrow">NOTE DETAILS</p>
                      <h3>Note Information</h3>
                    </div>
                    <button
                      type="button"
                      className="obs-modal-close"
                      onClick={() => onSetMobileInfoOpen?.(false)}
                      aria-label="Close info"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="obs-info-rows">
                    <div className="obs-info-row">
                      <span>Vault</span>
                      <strong>{activeNoteVaultName}</strong>
                    </div>
                    <div className="obs-info-row">
                      <span>Created</span>
                      <strong>{formatDate(activeNote.createdAt)}</strong>
                    </div>
                    <div className="obs-info-row">
                      <span>Last Edited</span>
                      <strong>{formatDate(activeNote.updatedAt)}</strong>
                    </div>
                    <div className="obs-info-row">
                      <span>Storage</span>
                      <strong className="obs-info-synced">
                        Synced ({formatRelativeSync(activeNote.updatedAt)}) ✓
                      </strong>
                    </div>
                  </div>

                  {/* Direct Home Screen Widget Assignment Controls */}
                  <div className="obs-widget-assign-box">
                    <div className="obs-widget-assign-head">
                      <span>Home Screen Widget</span>
                      <button
                        type="button"
                        className="obs-widget-mini-btn accent"
                        onClick={handlePinCurrentNoteWidget}
                        disabled={isPinningWidget}
                      >
                        + Pin New Widget
                      </button>
                    </div>
                    {pinnedWidgets.length > 0 && (
                      <div className="obs-widget-slots-list">
                        {pinnedWidgets.map((w, idx) => {
                          const isSame = w.noteId === activeNote.id;
                          return (
                            <div key={w.appWidgetId} className="obs-widget-slot-row">
                              <span>Note Widget #{idx + 1}</span>
                              <button
                                type="button"
                                className={`obs-widget-mini-btn ${isSame ? 'active' : ''}`}
                                onClick={() => void handleAssignToExistingWidget(w.appWidgetId)}
                                disabled={isSame}
                              >
                                {isSame ? 'Showing This Note ✓' : 'Show This Note'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="obs-modal-actions">
                    <button
                      type="button"
                      className="quiet-button obs-info-delete-btn"
                      onClick={() => {
                        const confirmDelete = () => {
                          onDeleteNote(activeNote.id);
                          setEditorOpen(false);
                        };
                        onSetMobileInfoOpen?.(false);
                        if (onShowDialog) {
                          onShowDialog({
                            title: 'Delete Note',
                            message: `Are you sure you want to delete "${activeNote.title || 'Untitled Note'}"? This action cannot be undone.`,
                            type: 'danger',
                            confirmLabel: 'Delete Note',
                            cancelLabel: 'Cancel',
                            onConfirm: confirmDelete
                          });
                        } else {
                          confirmDelete();
                        }
                      }}
                    >
                      Delete Note
                    </button>
                    <button
                      type="button"
                      className="primary-button obs-modal-btn-submit"
                      onClick={() => onSetMobileInfoOpen?.(false)}
                    >
                      Done
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="obs-vault-container">
            {/* Obsidian-Style Top Search + Action Bar */}
            <div className="obs-vault-topbar">
              <div className="obs-search-pill">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search notes & folders..."
                  aria-label="Search notes"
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

              <button
                type="button"
                className={`obs-icon-btn ${isCreatingFolder ? 'active' : ''}`}
                onClick={() => setIsCreatingFolder(true)}
                title="Create New Vault"
                aria-label="Create New Vault"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                  <line x1="12" y1="11" x2="12" y2="17" />
                  <line x1="9" y1="14" x2="15" y2="14" />
                </svg>
              </button>

              <button
                type="button"
                className={`obs-icon-btn ${mobileLayoutMode === 'grid' ? 'active' : ''}`}
                onClick={() => setMobileLayoutMode((prev) => (prev === 'tree' ? 'grid' : 'tree'))}
                title={mobileLayoutMode === 'tree' ? 'Switch to Card Grid' : 'Switch to Vault Tree'}
                aria-label="Toggle layout"
              >
                {mobileLayoutMode === 'tree' ? (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="3" width="7" height="7" rx="1.5" />
                    <rect x="14" y="3" width="7" height="7" rx="1.5" />
                    <rect x="3" y="14" width="7" height="7" rx="1.5" />
                    <rect x="14" y="14" width="7" height="7" rx="1.5" />
                  </svg>
                ) : (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                    <line x1="8" y1="13" x2="16" y2="13" />
                  </svg>
                )}
              </button>
            </div>

            {/* Single-Row Scrollable Vault Filter Strip */}
            <div className="obs-folder-strip" role="tablist" aria-label="Note vaults" data-tour="notes-folders">
              <button
                type="button"
                className={`obs-strip-chip ${selectedFolderId === 'all' ? 'active' : ''}`}
                onClick={() => setSelectedFolderId('all')}
              >
                All Vaults <span>{notes.length}</span>
              </button>
              {unorganizedNotes.length > 0 && (
                <button
                  type="button"
                  className={`obs-strip-chip ${selectedFolderId === 'unorganized' ? 'active' : ''}`}
                  onClick={() => setSelectedFolderId('unorganized')}
                >
                  Unassigned <span>{unorganizedNotes.length}</span>
                </button>
              )}
              {folders.map((f) => {
                const count = notes.filter((n) => n.folderId === f.id).length;
                return (
                  <button
                    key={f.id}
                    type="button"
                    className={`obs-strip-chip ${selectedFolderId === f.id ? 'active' : ''}`}
                    onClick={() => setSelectedFolderId(f.id)}
                  >
                    {f.name} <span>{count}</span>
                  </button>
                );
              })}
            </div>

            {/* Vault Content: Collapsible Obsidian Vault Explorer OR Card Grid */}
            <div data-tour="notes-list">
            {showTreeView ? (
              <div className="obs-tree-list">
                {folders.length === 0 && unorganizedNotes.length === 0 ? (
                  <div className="obs-empty-state">
                    <p>No vaults yet. Tap <strong>+ Vault</strong> above to create your first vault.</p>
                  </div>
                ) : (
                  <>
                    {folders.map((f) => {
                      const folderNotes = notes.filter((n) => n.folderId === f.id);
                      const isCollapsed = Boolean(collapsedFolders[f.id]);
                      return (
                        <div key={f.id} className="obs-folder-group">
                          <div className="obs-folder-row">
                            <button
                              type="button"
                              className="obs-folder-toggle"
                              onClick={() => toggleFolderCollapse(f.id)}
                            >
                              <svg
                                className={`obs-chevron ${isCollapsed ? 'collapsed' : ''}`}
                                width="15"
                                height="15"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.4"
                              >
                                <polyline points="6 9 12 15 18 9" />
                              </svg>
                              <svg className="obs-folder-svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                              </svg>
                              <span className="obs-folder-name">{f.name}</span>
                              <span className="obs-folder-count">{folderNotes.length}</span>
                            </button>
                            <div className="obs-folder-actions">
                              <button
                                type="button"
                                className="obs-mini-action"
                                title={`New note in ${f.name}`}
                                onClick={() => openNewNoteModal(f.id)}
                              >
                                +
                              </button>
                              <button
                                type="button"
                                className="obs-mini-action danger"
                                title={`Delete ${f.name}`}
                                onClick={() => handleDeleteFolder(f.id)}
                              >
                                ×
                              </button>
                            </div>
                          </div>
                          {!isCollapsed && (
                            <div className="obs-folder-children">
                              {folderNotes.length > 0 ? (
                                folderNotes.map(renderTreeNoteRow)
                              ) : (
                                <p className="obs-empty-text">No notes in {f.name} yet.</p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Unassigned Notes (shown only if there are unassigned notes) */}
                    {unorganizedNotes.length > 0 && (
                      <div className="obs-folder-group">
                        <div className="obs-folder-row">
                          <button
                            type="button"
                            className="obs-folder-toggle"
                            onClick={() => toggleFolderCollapse('unorganized')}
                          >
                            <svg
                              className={`obs-chevron ${collapsedFolders['unorganized'] ? 'collapsed' : ''}`}
                              width="15"
                              height="15"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.4"
                            >
                              <polyline points="6 9 12 15 18 9" />
                            </svg>
                            <svg className="obs-folder-svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                            </svg>
                            <span className="obs-folder-name">Unassigned Notes</span>
                            <span className="obs-folder-count">{unorganizedNotes.length}</span>
                          </button>
                          <div className="obs-folder-actions">
                            <button
                              type="button"
                              className="obs-mini-action"
                              title="New unassigned note"
                              onClick={() => openNewNoteModal('')}
                            >
                              +
                            </button>
                          </div>
                        </div>
                        {!collapsedFolders['unorganized'] && (
                          <div className="obs-folder-children">
                            {unorganizedNotes.map(renderTreeNoteRow)}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="obs-cards-grid">
                {filteredNotes.length === 0 ? (
                  <div className="obs-empty-state">
                    <p>No notes in this vault yet.</p>
                  </div>
                ) : (
                  filteredNotes.map(renderNoteGridCard)
                )}
              </div>
            )}
            </div>
          </div>
        )}

        {/* Create New Vault Modal */}
        {isCreatingFolder && (
          <div className="modal-overlay obs-modal-overlay" onClick={() => setIsCreatingFolder(false)}>
            <div className="modal-card obs-new-note-modal" onClick={(e) => e.stopPropagation()}>
              <div className="obs-modal-head">
                <div>
                  <p className="eyebrow">VAULT WORKSPACE</p>
                  <h3>Create New Vault</h3>
                </div>
                <button
                  type="button"
                  className="obs-modal-close"
                  onClick={() => {
                    setIsCreatingFolder(false);
                    setNewFolderName('');
                  }}
                  aria-label="Close modal"
                >
                  ✕
                </button>
              </div>

              <form className="obs-new-note-form" onSubmit={handleCreateFolder}>
                <label className="obs-field-label">
                  <span>Vault Name</span>
                  <input
                    type="text"
                    className="obs-modal-input"
                    placeholder="e.g., Work, Personal, Study, Ideas..."
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    autoFocus
                  />
                </label>

                <div className="obs-modal-actions">
                  <button
                    type="button"
                    className="quiet-button obs-modal-btn-cancel"
                    onClick={() => {
                      setIsCreatingFolder(false);
                      setNewFolderName('');
                    }}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="primary-button obs-modal-btn-submit">
                    Create Vault
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* New Note Modal (Title + Vault Picker + Details) */}
        {newNoteModalOpen && (
          <div className="modal-overlay obs-modal-overlay" onClick={() => setNewNoteModalOpen(false)}>
            <div className="modal-card obs-new-note-modal" onClick={(e) => e.stopPropagation()}>
              <div className="obs-modal-head">
                <div>
                  <p className="eyebrow">CREATE NOTE</p>
                  <h3>New Note Details</h3>
                </div>
                <button
                  type="button"
                  className="obs-modal-close"
                  onClick={() => setNewNoteModalOpen(false)}
                  aria-label="Close modal"
                >
                  ✕
                </button>
              </div>

              <form className="obs-new-note-form" onSubmit={handleSubmitNewNote}>
                <label className="obs-field-label">
                  <span>Note Title</span>
                  <input
                    type="text"
                    className="obs-modal-input"
                    placeholder="Enter note title..."
                    value={newNoteTitle}
                    onChange={(e) => setNewNoteTitle(e.target.value)}
                    autoFocus
                  />
                </label>

                <div className="obs-field-label">
                  <span>Select Vault</span>
                  <div className="obs-vault-picker-chips">
                    {folders.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={`obs-picker-chip ${newNoteVaultId === f.id ? 'active' : ''}`}
                        onClick={() => {
                          setNewNoteVaultId(f.id);
                          setShowInlineVaultInput(false);
                        }}
                      >
                        {f.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`obs-picker-chip ${newNoteVaultId === '' && !showInlineVaultInput ? 'active' : ''}`}
                      onClick={() => {
                        setNewNoteVaultId('');
                        setShowInlineVaultInput(false);
                      }}
                    >
                      Unassigned
                    </button>
                    <button
                      type="button"
                      className={`obs-picker-chip obs-picker-chip-new ${showInlineVaultInput ? 'active' : ''}`}
                      onClick={() => setShowInlineVaultInput((prev) => !prev)}
                    >
                      {showInlineVaultInput ? 'Cancel' : '+ New Vault'}
                    </button>
                  </div>

                  {showInlineVaultInput && (
                    <div className="obs-inline-vault-creator">
                      <input
                        type="text"
                        className="obs-modal-input"
                        placeholder="Type new vault name (e.g., Projects)..."
                        value={newNoteInlineVault}
                        onChange={(e) => setNewNoteInlineVault(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddInlineVault();
                          }
                        }}
                        autoFocus
                      />
                      <button
                        type="button"
                        className="primary-button obs-inline-vault-add-btn"
                        onClick={handleAddInlineVault}
                      >
                        Add
                      </button>
                    </div>
                  )}
                </div>

                <label className="obs-field-label">
                  <span>Note Details <em className="obs-optional-tag">(Optional)</em></span>
                  <textarea
                    className="obs-modal-textarea"
                    rows={4}
                    placeholder="Write initial details or leave blank to start in editor..."
                    value={newNoteDetails}
                    onChange={(e) => setNewNoteDetails(e.target.value)}
                  />
                </label>

                <div className="obs-modal-actions">
                  <button
                    type="button"
                    className="quiet-button obs-modal-btn-cancel"
                    onClick={() => setNewNoteModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="primary-button obs-modal-btn-submit">
                    Create & Open Note
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {isCropping && selectedImgElement && (
          <ImageCropModal
            imageSrc={selectedImgElement.src}
            onSave={handleSaveCrop}
            onClose={() => setIsCropping(false)}
          />
        )}
      </section>
    );
  }

  return (
    <section className="page notes-page">
      {/* Folder Navigation Bar */}
      <div className="folder-nav-bar">
        <div className="folder-pills">
          <button
            type="button"
            className={`folder-pill ${selectedFolderId === 'all' ? 'active' : ''}`}
            onClick={() => setSelectedFolderId('all')}
          >
            All Notes ({notes.length})
          </button>
          <button
            type="button"
            className={`folder-pill ${selectedFolderId === 'unorganized' ? 'active' : ''}`}
            onClick={() => setSelectedFolderId('unorganized')}
          >
            Unorganized ({notes.filter((n) => !n.folderId).length})
          </button>
          {folders.map((f) => {
            const count = notes.filter((n) => n.folderId === f.id).length;
            return (
              <div key={f.id} className="folder-pill-wrapper">
                <button
                  type="button"
                  className={`folder-pill ${selectedFolderId === f.id ? 'active' : ''}`}
                  onClick={() => setSelectedFolderId(f.id)}
                >
                  {f.name} ({count})
                </button>
                <button
                  type="button"
                  className="folder-delete-btn"
                  title="Delete folder"
                  onClick={() => handleDeleteFolder(f.id)}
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
          onClick={() => setIsCreatingFolder((prev) => !prev)}
        >
          {isCreatingFolder ? 'Cancel' : '+ New Folder'}
        </button>
      </div>

      {/* New Folder Inline Form */}
      {isCreatingFolder && (
        <form className="add-folder-form" onSubmit={handleCreateFolder}>
          <input
            type="text"
            className="folder-name-input"
            placeholder="Folder name (e.g., Ideas, Project Spec)..."
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            autoFocus
          />
          <button type="submit" className="primary-button sm-btn">
            Create Folder
          </button>
        </form>
      )}

      <div className="notes-layout">
        {/* Notes Sidebar List */}
        <aside className="note-list-sidebar">
          <button
            className="primary-button full-width"
            onClick={() =>
              onCreateNote(
                selectedFolderId !== 'all' && selectedFolderId !== 'unorganized'
                  ? selectedFolderId
                  : undefined
              )
            }
          >
            + New Note
          </button>

          <input
            type="text"
            className="search-input"
            placeholder="Search notes..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />

          <div className="note-items">
            {filteredNotes.length === 0 ? (
              <p className="empty-text">No notes in this view.</p>
            ) : (
              filteredNotes.map((n) => {
                const folderName = folders.find((f) => f.id === n.folderId)?.name;
                const cleanPreview = (n.content || '')
                  .replace(/<br\s*\/?>|<\/div>|<\/p>|<\/li>/gi, ' ')
                  .replace(/<[^>]*>?/gm, '')
                  .replace(/&nbsp;/gi, ' ')
                  .replace(/\s+/g, ' ')
                  .trim();
                return (
                  <button
                    key={n.id}
                    className={`note-item-card ${activeNote?.id === n.id ? 'active' : ''}`}
                    onClick={() => setActiveId(n.id)}
                  >
                    <div className="note-card-head">
                      <strong>{n.title || 'Untitled Note'}</strong>
                      {folderName && <span className="card-folder-tag">{folderName}</span>}
                    </div>
                    <p>{cleanPreview ? cleanPreview.substring(0, 75) + '...' : 'Empty note...'}</p>
                    <span className="timestamp">{formatDate(n.createdAt)}</span>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Note Editor Area — MS Word Style Rich Content & Inline Pictures */}
        {renderEditorPanel()}
      </div>

      {/* Image Crop Modal Overlay */}
      {isCropping && selectedImgElement && (
        <ImageCropModal
          imageSrc={selectedImgElement.src}
          onSave={handleSaveCrop}
          onClose={() => setIsCropping(false)}
        />
      )}
    </section>
  );
}
