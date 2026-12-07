import { useEffect, useRef, useState } from 'react';
import { ScreenTier } from '../platform/detectPlatform';
import { AppShellProps } from '../desktop/DesktopShell';
import { MobileNav } from '../components/MobileNav';
import { Header } from '../components/Header';
import { CommandPaletteModal } from '../components/CommandPaletteModal';
import { SplashScreen } from '../components/SplashScreen';
import { PrivacyTermsModal } from '../components/PrivacyTermsModal';
import { AppDialogModal } from '../components/AppDialogModal';
import { AppExportModal } from '../components/AppExportModal';
import { AppToastCapsule } from '../components/AppToastCapsule';

interface MobileShellProps extends AppShellProps {
  screenTier: ScreenTier;
  isNoteEditorOpen?: boolean;
  onHeaderBack?: () => void;
  hasMobileBackOverride?: boolean;
  mobileInfoButton?: {
    onClick: () => void;
    active?: boolean;
  } | null;
}

const PAGE_ORDER = ['Today', 'Tasks', 'Roadmaps', 'Notes', 'Files', 'Reports', 'Settings'];

export function MobileShell({
  showSplash,
  onCompleteSplash,
  activePage,
  onSelectPage,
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
  screenTier,
  isNoteEditorOpen = false,
  onHeaderBack,
  hasMobileBackOverride = false,
  mobileInfoButton = null
}: MobileShellProps) {
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const maxHeightRef = useRef<number>(typeof window !== 'undefined' ? window.innerHeight : 800);
  const prevPageRef = useRef<string>(activePage);
  const dirRef = useRef<'forward' | 'backward' | 'fade'>('fade');

  if (prevPageRef.current !== activePage) {
    const prevIdx = PAGE_ORDER.findIndex((p) => p.toLowerCase() === prevPageRef.current.toLowerCase());
    const nextIdx = PAGE_ORDER.findIndex((p) => p.toLowerCase() === activePage.toLowerCase());
    if (prevIdx !== -1 && nextIdx !== -1 && prevIdx !== nextIdx) {
      dirRef.current = nextIdx > prevIdx ? 'forward' : 'backward';
    } else {
      dirRef.current = 'fade';
    }
    prevPageRef.current = activePage;
  }

  useEffect(() => {
    const isTextEditable = (el: Element | null): boolean => {
      if (!el || !(el instanceof HTMLElement)) return false;
      if (el.isContentEditable) return true;
      if (el.tagName === 'TEXTAREA') return true;
      if (el.tagName === 'INPUT') {
        const type = (el as HTMLInputElement).type.toLowerCase();
        return !['checkbox', 'radio', 'range', 'color', 'file', 'button', 'submit', 'reset'].includes(type);
      }
      return false;
    };

    const evaluateKeyboard = () => {
      const vv = window.visualViewport;
      const currentH = vv ? vv.height : window.innerHeight;
      if (currentH > maxHeightRef.current) {
        maxHeightRef.current = currentH;
      }
      const heightShrunk = maxHeightRef.current - currentH > 130;
      const focusedEditable = isTextEditable(document.activeElement);
      setIsKeyboardOpen(heightShrunk || focusedEditable);
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (isTextEditable(e.target as Element)) {
        setIsKeyboardOpen(true);
      }
    };

    const handleFocusOut = () => {
      window.setTimeout(() => {
        evaluateKeyboard();
      }, 120);
    };

    window.addEventListener('focusin', handleFocusIn);
    window.addEventListener('focusout', handleFocusOut);
    window.visualViewport?.addEventListener('resize', evaluateKeyboard);
    window.addEventListener('resize', evaluateKeyboard);

    return () => {
      window.removeEventListener('focusin', handleFocusIn);
      window.removeEventListener('focusout', handleFocusOut);
      window.visualViewport?.removeEventListener('resize', evaluateKeyboard);
      window.removeEventListener('resize', evaluateKeyboard);
    };
  }, []);

  return (
    <main
      className={`app-shell platform-mobile ${isKeyboardOpen ? 'keyboard-open' : ''}`}
      data-screen-tier={screenTier}
    >
      {showSplash && <SplashScreen onComplete={onCompleteSplash} />}

      <section className="workspace">
        <Header
          page={activePage}
          actionLabel={headerAction?.label}
          onActionClick={headerAction?.onClick}
          onOpenSearch={() => setIsSearchOpen(true)}
          onOpenSettings={() => onSelectPage('Settings')}
          onBack={onHeaderBack}
          hasMobileBackOverride={hasMobileBackOverride}
          mobileInfoButton={mobileInfoButton}
          minimalMobileHeader
        />
        <div key={activePage} className={`mobile-page-transition transition-${dirRef.current}`}>
          {renderPage()}
        </div>
      </section>

      {!isSearchOpen &&
        (activePage === 'Tasks' ||
          activePage === 'Roadmaps' ||
          activePage === 'Files' ||
          (activePage === 'Notes' && !isNoteEditorOpen)) && (
        <button
          type="button"
          className="obs-fab-new-note"
          data-tour="fab-add"
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent('daymark:mobile-fab-add', { detail: { page: activePage } })
            )
          }
          aria-label={
            activePage === 'Tasks'
              ? 'Create new task'
              : activePage === 'Roadmaps'
              ? 'Create new roadmap node'
              : activePage === 'Files'
              ? 'Upload file'
              : 'Create new note'
          }
          title={
            activePage === 'Tasks'
              ? 'Create new task'
              : activePage === 'Roadmaps'
              ? 'Create new roadmap node'
              : activePage === 'Files'
              ? 'Upload file'
              : 'Create new note'
          }
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
      )}

      <MobileNav
        activePage={activePage}
        onSelectPage={onSelectPage}
        taskCount={tasks.filter((t) => t.status !== 'complete').length}
      />

      <CommandPaletteModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        tasks={tasks}
        notes={notes}
        roadmaps={roadmaps}
        files={files}
        onNavigate={onSelectPage}
      />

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
