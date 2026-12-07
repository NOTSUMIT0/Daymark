import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface TourStep {
  id: string;
  page: 'Today' | 'Tasks' | 'Roadmaps' | 'Notes' | 'Files' | 'Reports';
  sectionLabel: string;
  title: string;
  description: string;
  target: string;
  preferCardPosition?: 'top' | 'bottom' | 'auto';
}

export const APP_TOUR_STEPS: TourStep[] = [
  // TODAY (3 steps)
  {
    id: 'today-focus',
    page: 'Today',
    sectionLabel: 'Today · Focus Sprint',
    title: 'Daily Main Focus & Timer',
    description:
      'Tap to set your #1 goal for today and press Start Sprint. The countdown continues in your notification bar even when switching apps and rings an alarm when done.',
    target: 'today-focus',
    preferCardPosition: 'bottom'
  },
  {
    id: 'today-queue',
    page: 'Today',
    sectionLabel: 'Today · Active Queue',
    title: 'Active Tasks & Quick Capture',
    description:
      'Quick-add a task right here. Pending and in-progress tasks appear cleanly on Today—check any task off to mark it complete and clear it from view.',
    target: 'today-queue',
    preferCardPosition: 'bottom'
  },
  {
    id: 'today-routines',
    page: 'Today',
    sectionLabel: 'Today · Daily Habits',
    title: 'Daily Routine Checkpoints',
    description:
      'Build repeatable daily habits by tapping + Add. Edit or remove checkpoints anytime and check off your daily streak circles each day.',
    target: 'today-routines',
    preferCardPosition: 'top'
  },

  // TASKS (3 steps)
  {
    id: 'tasks-summary',
    page: 'Tasks',
    sectionLabel: 'Tasks · Overview',
    title: 'Stats, Search & Filters',
    description:
      'Track total tasks, completion %, and high-priority items at a glance, then search or filter across All, Pending, In Progress, and Completed.',
    target: 'tasks-summary',
    preferCardPosition: 'bottom'
  },
  {
    id: 'tasks-fab',
    page: 'Tasks',
    sectionLabel: 'Tasks · Create',
    title: 'Tap + to Add Tasks',
    description:
      'Create tasks with High, Medium, or Low priority, due dates (with early device reminders), and resource links.',
    target: 'fab-add',
    preferCardPosition: 'top'
  },
  {
    id: 'tasks-list',
    page: 'Tasks',
    sectionLabel: 'Tasks · Manage Work',
    title: 'Track, Edit & Complete Tasks',
    description:
      'All your tasks appear here. Update progress statuses or delete items anytime—added and completed counts remain accurately tracked in Reports.',
    target: 'tasks-list',
    preferCardPosition: 'bottom'
  },

  // ROADMAPS (2 clear empty-ready steps)
  {
    id: 'roadmap-topbar',
    page: 'Roadmaps',
    sectionLabel: 'Roadmaps · Blueprints & Export',
    title: 'Create & Export Flowcharts',
    description:
      'Tap + New Roadmap to create visual flow diagrams, switch between saved maps, or export zoomed/framed PNG images and PDFs to phone storage.',
    target: 'roadmap-topbar',
    preferCardPosition: 'bottom'
  },
  {
    id: 'roadmap-canvas',
    page: 'Roadmaps',
    sectionLabel: 'Roadmaps · Nodes & Connections',
    title: 'Build, Connect & Update Status',
    description:
      'Inside your roadmap canvas, add milestone nodes, drag to arrange, tap a node for 8 connection dots to link steps, and double-tap or hold to set Pending / Progress / Complete status.',
    target: 'roadmap-canvas',
    preferCardPosition: 'bottom'
  },

  // NOTES (3 steps)
  {
    id: 'notes-folders',
    page: 'Notes',
    sectionLabel: 'Notes · Vault Folders',
    title: 'Custom Vault Folders & Search',
    description:
      'Create custom Vault folders with the New Vault icon above, filter notes by folder, or toggle between Folder Tree and Card Grid views.',
    target: 'notes-folders',
    preferCardPosition: 'bottom'
  },
  {
    id: 'notes-fab',
    page: 'Notes',
    sectionLabel: 'Notes · Write',
    title: 'Tap + to Write Notes',
    description:
      'Pick a folder and write notes or checklists in distraction-free full-screen mode with formatting and photo attachments—auto-saved offline.',
    target: 'fab-add',
    preferCardPosition: 'top'
  },
  {
    id: 'notes-list',
    page: 'Notes',
    sectionLabel: 'Notes · Home Screen Widget',
    title: 'Pin Notes Straight to Home Screen',
    description:
      'Open any note here and tap "Add to Home Widget" (or add a Daymark Note widget from your Home Screen) to read checklists directly and tap to edit anytime.',
    target: 'notes-list',
    preferCardPosition: 'bottom'
  },

  // FOLDERS / FILES (3 steps)
  {
    id: 'files-folders',
    page: 'Files',
    sectionLabel: 'Folders · Custom Organization',
    title: 'Create Folders Your Way',
    description:
      'Tap the + Folder icon to create your own folders for documents—nothing is pre-cluttered so you organize everything your way.',
    target: 'files-folders',
    preferCardPosition: 'bottom'
  },
  {
    id: 'files-fab',
    page: 'Files',
    sectionLabel: 'Folders · Offline Upload',
    title: 'Upload PDF, Excel, Word & PPT',
    description:
      'Tap + to save PDFs, Excel sheets (XLSX/CSV), Word docs, PowerPoint slides, text files, or images purely inside local phone storage.',
    target: 'fab-add',
    preferCardPosition: 'top'
  },
  {
    id: 'files-list',
    page: 'Files',
    sectionLabel: 'Folders · View & Export',
    title: 'Preview & Share Documents',
    description:
      'Stored files appear here with names, types, and sizes. Tap any file to preview it inside the app or export/share copies anytime.',
    target: 'files-list',
    preferCardPosition: 'bottom'
  },

  // REPORTS (3 steps)
  {
    id: 'reports-period',
    page: 'Reports',
    sectionLabel: 'Reports · Timeframes',
    title: 'Weekly, Monthly & All-Time Views',
    description:
      'Switch periods to review real task completions (including deleted tasks!), roadmap progress, missed deadlines, and uploaded document counts.',
    target: 'reports-period',
    preferCardPosition: 'bottom'
  },
  {
    id: 'reports-charts',
    page: 'Reports',
    sectionLabel: 'Reports · Visual Analytics',
    title: 'Pie & Velocity Charts',
    description:
      'See your Task Breakdown pie chart, Added vs Completed bar trend, priority alerts, and file storage breakdown clearly at a glance.',
    target: 'reports-charts',
    preferCardPosition: 'bottom'
  },
  {
    id: 'reports-export',
    page: 'Reports',
    sectionLabel: 'Reports · Download Summary',
    title: 'Export .TXT or .PDF Reports',
    description:
      'Tap Export .TXT or Save .PDF to download a complete summary report directly onto your phone storage.',
    target: 'reports-export',
    preferCardPosition: 'bottom'
  }
];

interface AppTourProps {
  isOpen: boolean;
  activePage: string;
  onNavigatePage: (page: string) => void;
  onClose: () => void;
}

interface SpotlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function AppTour({ isOpen, activePage, onNavigatePage, onClose }: AppTourProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [cardBox, setCardBox] = useState<{ left: number; top: number; width: number; height: number }>({
    left: 16,
    top: 160,
    width: 320,
    height: 220
  });
  const cardRef = useRef<HTMLDivElement>(null);

  const step = APP_TOUR_STEPS[stepIndex] || APP_TOUR_STEPS[0];

  // Reset step to 0 whenever tour opens
  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
    }
  }, [isOpen]);

  // Navigate to step's page automatically when needed
  useEffect(() => {
    if (!isOpen) return;
    if (activePage !== step.page) {
      onNavigatePage(step.page);
    }
  }, [isOpen, step.page, activePage, onNavigatePage]);

  const measureTarget = (shouldScroll: boolean) => {
    if (!isOpen || typeof document === 'undefined') return;
    const el = document.querySelector(`[data-tour="${step.target}"]`) as HTMLElement | null;
    if (!el) {
      setRect(null);
      return;
    }

    if (shouldScroll) {
      el.scrollIntoView({
        behavior: 'smooth',
        block: step.preferCardPosition === 'top' ? 'end' : 'start'
      });
    }

    const r = el.getBoundingClientRect();
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    const pad = 6;

    const top = Math.max(48, r.top - pad);
    const maxVisibleBottom = winH - 20;
    const rawHeight = r.height + pad * 2;
    const clampedHeight = Math.max(44, Math.min(rawHeight, maxVisibleBottom - top));

    setRect({
      left: Math.max(8, r.left - pad),
      top,
      width: Math.min(winW - 16, r.width + pad * 2),
      height: clampedHeight
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    setRect(null);
    const t0 = window.setTimeout(() => measureTarget(true), 140);
    const t1 = window.setTimeout(() => measureTarget(false), 380);
    const t2 = window.setTimeout(() => measureTarget(false), 680);

    const onPassiveMeasure = () => measureTarget(false);
    window.addEventListener('resize', onPassiveMeasure);
    window.addEventListener('scroll', onPassiveMeasure, true);
    return () => {
      window.clearTimeout(t0);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', onPassiveMeasure);
      window.removeEventListener('scroll', onPassiveMeasure, true);
    };
  }, [isOpen, stepIndex, activePage, step.target]);

  // Compute strict non-overlapping Spotlight + Card Box layout
  const [layoutResult, setLayoutResult] = useState<{
    spotlight: SpotlightRect | null;
    card: { left: number; top: number; width: number; height: number };
  }>({
    spotlight: null,
    card: cardBox
  });

  useLayoutEffect(() => {
    if (!isOpen) return;
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    const cardW = Math.min(360, winW - 28);
    const cardH = cardRef.current?.offsetHeight || 210;
    const cardLeft = Math.round((winW - cardW) / 2);
    const gap = 14;

    if (!rect) {
      const centeredCard = {
        left: cardLeft,
        top: Math.max(68, Math.round((winH - cardH) / 2)),
        width: cardW,
        height: cardH
      };
      setCardBox(centeredCard);
      setLayoutResult({ spotlight: null, card: centeredCard });
      return;
    }

    const spaceAbove = rect.top - 52;
    const spaceBelow = winH - 22 - (rect.top + rect.height);

    let placeBelow = true;
    if (step.preferCardPosition === 'top' && spaceAbove >= cardH + gap) {
      placeBelow = false;
    } else if (step.preferCardPosition === 'bottom' && spaceBelow >= cardH + gap) {
      placeBelow = true;
    } else if (spaceBelow >= cardH + gap) {
      placeBelow = true;
    } else if (spaceAbove >= cardH + gap) {
      placeBelow = false;
    } else {
      placeBelow = spaceBelow >= spaceAbove;
    }

    let finalRect = { ...rect };
    let cardTop: number;

    if (placeBelow) {
      cardTop = finalRect.top + finalRect.height + gap;
      if (cardTop + cardH > winH - 16) {
        cardTop = winH - cardH - 16;
        // Trim spotlight bottom strictly above the card so zero overlap ever happens
        const maxSpotlightHeight = Math.max(56, cardTop - gap - finalRect.top);
        finalRect.height = Math.min(finalRect.height, maxSpotlightHeight);
      }
    } else {
      cardTop = finalRect.top - cardH - gap;
      if (cardTop < 52) {
        cardTop = 52;
        // Push spotlight top cleanly below card
        const minSpotlightTop = cardTop + cardH + gap;
        const bottomEdge = Math.min(winH - 20, finalRect.top + finalRect.height);
        finalRect.top = minSpotlightTop;
        finalRect.height = Math.max(56, bottomEdge - minSpotlightTop);
      }
    }

    const nextCard = { left: cardLeft, top: cardTop, width: cardW, height: cardH };
    setCardBox(nextCard);
    setLayoutResult({ spotlight: finalRect, card: nextCard });
  }, [isOpen, rect, stepIndex, step.preferCardPosition]);

  if (!isOpen) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === APP_TOUR_STEPS.length - 1;
  const progressPct = Math.round(((stepIndex + 1) / APP_TOUR_STEPS.length) * 100);
  const activeSpotlight = layoutResult.spotlight;
  const activeCard = layoutResult.card;

  return (
    <div className="tour-overlay-root" role="dialog" aria-modal="true" aria-label="Daymark Guided Walkthrough">
      {/* Clean Spotlight Cutout + Accent Border Halo (no arrows) */}
      <svg className="tour-spotlight-svg" width="100%" height="100%">
        <defs>
          <mask id="daymark-tour-mask">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {activeSpotlight && (
              <rect
                x={activeSpotlight.left}
                y={activeSpotlight.top}
                width={activeSpotlight.width}
                height={activeSpotlight.height}
                rx="16"
                ry="16"
                fill="black"
              />
            )}
          </mask>
        </defs>

        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(10, 9, 7, 0.80)"
          mask="url(#daymark-tour-mask)"
        />

        {activeSpotlight && (
          <rect
            className="tour-spotlight-ring"
            x={activeSpotlight.left - 1.5}
            y={activeSpotlight.top - 1.5}
            width={activeSpotlight.width + 3}
            height={activeSpotlight.height + 3}
            rx="17"
            ry="17"
            fill="none"
            stroke="#df7a5e"
            strokeWidth="2.5"
          />
        )}
      </svg>

      {/* Editorial Coachmark Box */}
      <div
        ref={cardRef}
        className="tour-coachmark-card"
        style={{
          left: `${activeCard.left}px`,
          top: `${activeCard.top}px`,
          width: `${activeCard.width}px`
        }}
      >
        <div className="tour-card-top">
          <span className="tour-step-eyebrow">
            {step.sectionLabel.toUpperCase()} · {stepIndex + 1}/{APP_TOUR_STEPS.length}
          </span>
          <button type="button" className="tour-skip-btn" onClick={onClose}>
            Skip
          </button>
        </div>

        <h3 className="tour-card-title">{step.title}</h3>
        <p className="tour-card-desc">{step.description}</p>

        <div className="tour-progress-track">
          <div className="tour-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>

        <div className="tour-card-actions">
          <button
            type="button"
            className="tour-nav-btn secondary"
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            disabled={isFirst}
          >
            ← Prev
          </button>

          <span className="tour-step-dots">
            Step {stepIndex + 1} of {APP_TOUR_STEPS.length}
          </span>

          <button
            type="button"
            className="tour-nav-btn primary"
            onClick={() => {
              if (isLast) {
                onClose();
              } else {
                setStepIndex((i) => Math.min(APP_TOUR_STEPS.length - 1, i + 1));
              }
            }}
          >
            {isLast ? 'Finish ✓' : 'Next →'}
          </button>
        </div>
      </div>
    </div>
  );
}
