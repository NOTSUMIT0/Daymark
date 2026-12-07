import { useEffect, useRef } from 'react';
import { RoadmapMap } from '../types';
import { RoadmapCanvas } from '../components/RoadmapCanvas';
import { DialogOptions } from '../components/AppDialogModal';

interface RoadmapsPageProps {
  roadmaps: RoadmapMap[];
  activeMapId: string;
  onSelectMap: (id: string) => void;
  onUpdateMap: (updated: Partial<RoadmapMap>) => void;
  onCreateMap: (title?: string, description?: string) => void;
  onDeleteMap: (id: string) => void;
  onShowDialog?: (opts: Omit<DialogOptions, 'isOpen'>) => void;
  isMobile?: boolean;
}

export function RoadmapsPage({
  roadmaps,
  activeMapId,
  onSelectMap,
  onUpdateMap,
  onCreateMap,
  onDeleteMap,
  onShowDialog,
  isMobile = false
}: RoadmapsPageProps) {
  const currentMap = roadmaps.find((m) => m.id === activeMapId) || roadmaps[0];
  const onCreateMapRef = useRef(onCreateMap);
  onCreateMapRef.current = onCreateMap;

  useEffect(() => {
    if (!isMobile || currentMap) return;
    const handleFabAdd = (e: Event) => {
      const detail = (e as CustomEvent<{ page?: string }>).detail;
      if (detail?.page === 'Roadmaps') {
        onCreateMapRef.current();
      }
    };
    window.addEventListener('daymark:mobile-fab-add', handleFabAdd);
    return () => window.removeEventListener('daymark:mobile-fab-add', handleFabAdd);
  }, [isMobile, currentMap]);

  if (!currentMap) {
    return (
      <section className={`page ${isMobile ? 'roadmaps-page roadmaps-page--mobile' : ''}`}>
        <div
          className="mob-roadmap-topbar"
          data-tour="roadmap-topbar"
          style={{ marginBottom: '12px' }}
        >
          <span className="eyebrow">ROADMAP BLUEPRINTS</span>
          <button type="button" className="primary-button" onClick={() => onCreateMap()}>
            + New Roadmap
          </button>
        </div>
        <div
          className="mob-empty-card"
          data-tour="roadmap-canvas"
          style={{
            padding: '28px 18px',
            borderRadius: '18px',
            border: '1px solid var(--line)',
            background: 'var(--paper)',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '10px'
          }}
        >
          <h3 style={{ margin: 0, fontFamily: 'var(--serif, Georgia, serif)', fontSize: '18px' }}>
            Build Your First Roadmap
          </h3>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--quiet)', lineHeight: 1.45, maxWidth: '280px' }}>
            Create visual milestone diagrams, connect nodes with 8 edge ports, set progress statuses, and export high-res PNG or PDF.
          </p>
          <button type="button" className="primary-button" onClick={() => onCreateMap()}>
            + Create First Roadmap
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className={`page roadmaps-page ${isMobile ? 'roadmaps-page--mobile' : ''}`}>
      <RoadmapCanvas
        map={currentMap}
        maps={roadmaps}
        onSelectMap={onSelectMap}
        onUpdateMap={onUpdateMap}
        onCreateMap={onCreateMap}
        onDeleteMap={onDeleteMap}
        onShowDialog={onShowDialog}
        isMobile={isMobile}
      />
    </section>
  );
}
