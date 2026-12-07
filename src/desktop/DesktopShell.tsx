import React from 'react';
import { Task, RoadmapMap, Note, FileItem } from '../types';
import { Sidebar } from '../components/Sidebar';
import { Header } from '../components/Header';
import { CommandPaletteModal } from '../components/CommandPaletteModal';
import { SplashScreen } from '../components/SplashScreen';
import { PrivacyTermsModal } from '../components/PrivacyTermsModal';
import { AppDialogModal, DialogOptions } from '../components/AppDialogModal';
import { AppExportModal } from '../components/AppExportModal';
import { AppToastCapsule } from '../components/AppToastCapsule';

export interface AppShellProps {
  showSplash: boolean;
  onCompleteSplash: () => void;
  activePage: string;
  onSelectPage: (page: string) => void;
  workspaceName: string;
  tasks: Task[];
  notes: Note[];
  roadmaps: RoadmapMap[];
  files: FileItem[];
  headerAction?: { label: string; onClick: () => void };
  isSearchOpen: boolean;
  setIsSearchOpen: React.Dispatch<React.SetStateAction<boolean>>;
  renderPage: () => React.ReactNode;
  legalModal: 'privacy' | 'terms' | null;
  setLegalModal: React.Dispatch<React.SetStateAction<'privacy' | 'terms' | null>>;
  dialogState: DialogOptions;
  closeDialog: () => void;
  globalExportModal: {
    isOpen: boolean;
    title: string;
    filename: string;
    content: string;
    mimeType: string;
  };
  closeExportModal: () => void;
}

interface DesktopShellProps extends AppShellProps {
  mainFocus: string;
  focusDone: boolean;
  setFocusDone: React.Dispatch<React.SetStateAction<boolean>>;
  customMinutes: number;
  timerSeconds: number;
  setTimerSeconds: React.Dispatch<React.SetStateAction<number>>;
  isTimerActive: boolean;
  setIsTimerActive: React.Dispatch<React.SetStateAction<boolean>>;
  formatTimer: (sec: number) => string;
  isMiniPlayerOpen: boolean;
  setIsMiniPlayerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isMiniPlayerMinimized: boolean;
  setIsMiniPlayerMinimized: React.Dispatch<React.SetStateAction<boolean>>;
  miniPlayerPos: { x: number; y: number };
  handleMouseDownPlayer: (e: React.MouseEvent) => void;
  handlePopOutDesktopWindow: () => void;
}

export function DesktopShell({
  showSplash,
  onCompleteSplash,
  activePage,
  onSelectPage,
  workspaceName,
  tasks,
  notes,
  roadmaps,
  files,
  headerAction,
  isSearchOpen,
  setIsSearchOpen,
  renderPage,
  legalModal,
  setLegalModal,
  dialogState,
  closeDialog,
  globalExportModal,
  closeExportModal,
  mainFocus,
  focusDone,
  setFocusDone,
  customMinutes,
  timerSeconds,
  setTimerSeconds,
  isTimerActive,
  setIsTimerActive,
  formatTimer,
  isMiniPlayerOpen,
  setIsMiniPlayerOpen,
  isMiniPlayerMinimized,
  setIsMiniPlayerMinimized,
  miniPlayerPos,
  handleMouseDownPlayer,
  handlePopOutDesktopWindow
}: DesktopShellProps) {
  return (
    <main className="app-shell platform-desktop">
      {showSplash && <SplashScreen onComplete={onCompleteSplash} />}

      <Sidebar
        activePage={activePage}
        onSelectPage={onSelectPage}
        taskCount={tasks.filter((t) => t.status !== 'complete').length}
        workspaceName={workspaceName}
      />

      <section className="workspace">
        <Header
          page={activePage}
          actionLabel={headerAction?.label}
          onActionClick={headerAction?.onClick}
          onOpenSearch={() => setIsSearchOpen(true)}
          onOpenSettings={() => onSelectPage('Settings')}
        />
        {renderPage()}
      </section>

      <CommandPaletteModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        tasks={tasks}
        notes={notes}
        roadmaps={roadmaps}
        files={files}
        onNavigate={onSelectPage}
      />

      {isMiniPlayerOpen && (
        <div
          className={`focus-mini-player-widget ${isMiniPlayerMinimized ? 'minimized' : ''}`}
          style={{
            left: `${miniPlayerPos.x}px`,
            top: `${miniPlayerPos.y}px`
          }}
        >
          <div className="mini-player-header" onMouseDown={handleMouseDownPlayer}>
            <div className="mini-player-title-group">
              <svg className="drag-grip-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <circle cx="9" cy="6" r="1.5" fill="currentColor" />
                <circle cx="15" cy="6" r="1.5" fill="currentColor" />
                <circle cx="9" cy="12" r="1.5" fill="currentColor" />
                <circle cx="15" cy="12" r="1.5" fill="currentColor" />
                <circle cx="9" cy="18" r="1.5" fill="currentColor" />
                <circle cx="15" cy="18" r="1.5" fill="currentColor" />
              </svg>
              <span>FOCUS MINI-PLAYER</span>
            </div>

            <div className="mini-player-header-actions" onMouseDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="mini-player-icon-btn"
                onClick={handlePopOutDesktopWindow}
                title="Pop Out into Desktop OS Window (Floats outside browser app)"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
              </button>
              <button
                type="button"
                className="mini-player-icon-btn"
                onClick={() => setIsMiniPlayerMinimized((prev) => !prev)}
                title={isMiniPlayerMinimized ? 'Expand Mini-Player' : 'Minimize Mini-Player'}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </button>
              <button
                type="button"
                className="mini-player-icon-btn close-btn"
                onClick={() => setIsMiniPlayerOpen(false)}
                title="Close Mini-Player"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          </div>

          {!isMiniPlayerMinimized && (
            <>
              <div className="mini-player-body">
                <div className={`mini-player-disc ${isTimerActive ? 'active-pulse' : ''}`}>
                  <svg className="disc-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="9" />
                    <circle cx="12" cy="12" r="3" />
                    <line x1="12" y1="3" x2="12" y2="9" />
                  </svg>
                </div>

                <div className="mini-player-info">
                  <h4 className={`mini-player-focus-text ${focusDone ? 'completed' : ''}`} title={mainFocus}>
                    {mainFocus}
                  </h4>
                  <div className="mini-player-timer-digits">{formatTimer(timerSeconds)}</div>
                  <span className="mini-player-sprint-tag">
                    {customMinutes}M SPRINT • {focusDone ? 'COMPLETED' : isTimerActive ? 'RUNNING' : 'PAUSED'}
                  </span>
                </div>
              </div>

              <div className="mini-player-controls">
                <button
                  type="button"
                  className={`mini-player-btn primary ${isTimerActive ? 'active' : ''}`}
                  onClick={() => setIsTimerActive((prev) => !prev)}
                >
                  {isTimerActive ? (
                    <>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                        <rect x="6" y="4" width="4" height="16" rx="1" />
                        <rect x="14" y="4" width="4" height="16" rx="1" />
                      </svg>
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                        <polygon points="5 3 19 12 5 21 5 3" />
                      </svg>
                      <span>Start</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="quiet-button sm-btn mini-player-btn"
                  onClick={() => {
                    setIsTimerActive(false);
                    setTimerSeconds(customMinutes * 60);
                  }}
                >
                  Reset
                </button>
                <button
                  type="button"
                  className="quiet-button sm-btn mini-player-btn"
                  onClick={() => setTimerSeconds((prev) => prev + 300)}
                  title="Add +5 minutes"
                >
                  +5m
                </button>
                <button
                  type="button"
                  className={`quiet-button sm-btn mini-player-btn ${focusDone ? 'completed' : ''}`}
                  onClick={() => setFocusDone((prev) => !prev)}
                  title="Toggle focus completed"
                >
                  {focusDone ? 'Done ✓' : 'Complete'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <PrivacyTermsModal type={legalModal} onClose={() => setLegalModal(null)} />
      <AppDialogModal dialog={dialogState} onClose={closeDialog} />
      <AppExportModal
        isOpen={globalExportModal.isOpen}
        title={globalExportModal.title}
        filename={globalExportModal.filename}
        content={globalExportModal.content}
        mimeType={globalExportModal.mimeType}
        onClose={closeExportModal}
      />
      <AppToastCapsule />
    </main>
  );
}
