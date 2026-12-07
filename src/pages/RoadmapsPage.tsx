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
        <p>No roadmaps created yet.</p>
        <button className="primary-button" onClick={() => onCreateMap()}>
          Create First Roadmap
        </button>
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
