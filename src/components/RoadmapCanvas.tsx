import React, { useState, useRef, useEffect, useLayoutEffect, MouseEvent, WheelEvent } from 'react';
import { RoadmapMap, RoadmapNode, NodeStatus, NodeLink, PortPosition } from '../types';
import { NodeEditorModal } from './NodeEditorModal';
import { DialogOptions } from './AppDialogModal';
import { generateId } from '../utils/id';
import { showCautionToast } from '../utils/toast';
import { platformDownloadFile } from '../platform/downloadBridge';
import {
  getExportFrameDimensions,
  computeFitExportTransform,
  drawRoadmapExportToCanvas,
  renderRoadmapToCanvas,
  canvasToPdfDataUrl,
  RoadmapExportAspect,
  RoadmapExportFormat,
  RoadmapExportTheme
} from '../utils/roadmapExport';

interface RoadmapCanvasProps {
  map: RoadmapMap;
  maps: RoadmapMap[];
  onSelectMap: (id: string) => void;
  onUpdateMap: (updated: Partial<RoadmapMap>) => void;
  onCreateMap: (title?: string, description?: string) => void;
  onDeleteMap: (id: string) => void;
  onShowDialog?: (opts: Omit<DialogOptions, 'isOpen'>) => void;
  isMobile?: boolean;
}

const NODE_WIDTH = 240;
const DESKTOP_NODE_HEIGHT = 150;
const MOBILE_NODE_HEIGHT = 156;

const ALL_PORTS: PortPosition[] = [
  'top-left',
  'top',
  'top-right',
  'right',
  'bottom-right',
  'bottom',
  'bottom-left',
  'left'
];

interface GestureState {
  mode: 'idle' | 'pan' | 'nodeDrag' | 'pinch' | 'portDrag';
  panStart: { x: number; y: number };
  bgTouchStart: { x: number; y: number };
  bgMoved: boolean;
  pinchStartDist: number;
  pinchStartMid: { x: number; y: number };
  pinchStartPan: { x: number; y: number };
  pinchStartZoom: number;
  dragNodeId: string | null;
  dragOffset: { x: number; y: number };
  nodeTouchStart: { x: number; y: number };
  nodeMoved: boolean;
  hadConnectSource: boolean;
  longPressTriggered: boolean;
  portSourceNodeId: string | null;
  portSourceSide: PortPosition | null;
  portStartClient: { x: number; y: number };
  portMoved: boolean;
}

export function RoadmapCanvas({
  map,
  maps,
  onSelectMap,
  onUpdateMap,
  onCreateMap,
  onDeleteMap,
  onShowDialog,
  isMobile = false
}: RoadmapCanvasProps) {
  const nodeHeight = isMobile ? MOBILE_NODE_HEIGHT : DESKTOP_NODE_HEIGHT;

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });

  // Live refs so multi-touch frames never hit stale state
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);

  const updateZoom = (nextZoom: number) => {
    zoomRef.current = nextZoom;
    setZoom(nextZoom);
  };

  const updatePan = (nextPan: { x: number; y: number }) => {
    panRef.current = nextPan;
    setPan(nextPan);
  };

  // Node Dragging State
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  // Mobile Tap-to-Reveal-Ports & Hold-to-Edit State
  const [activePortsNodeId, setActivePortsNodeId] = useState<string | null>(null);
  const [holdingNodeId, setHoldingNodeId] = useState<string | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Single-Click / Drag Connection State
  const [connectSource, setConnectSource] = useState<{
    nodeId: string;
    side: PortPosition;
  } | null>(null);
  const [dragConnectionPos, setDragConnectionPos] = useState<{ x: number; y: number } | null>(null);

  const [editingNode, setEditingNode] = useState<RoadmapNode | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<{ sourceId: string; targetId: string } | null>(null);

  // Mobile Create New Roadmap Modal State
  const [isNewMapModalOpen, setIsNewMapModalOpen] = useState(false);
  const [newMapTitle, setNewMapTitle] = useState('');
  const [newMapDesc, setNewMapDesc] = useState('');

  // Mobile Export Roadmap (Interactive Blank Canvas -> PNG / PDF) Modal State
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportAspect, setExportAspect] = useState<RoadmapExportAspect>('landscape');
  const [exportZoom, setExportZoom] = useState<number>(1);
  const [exportPan, setExportPan] = useState<{ x: number; y: number }>({ x: 40, y: 40 });
  const [exportTheme, setExportTheme] = useState<RoadmapExportTheme>('light');
  const [exportFormat, setExportFormat] = useState<RoadmapExportFormat>('png');
  const [isExporting, setIsExporting] = useState(false);
  const exportPreviewCanvasRef = useRef<HTMLCanvasElement>(null);
  const exportGestureRef = useRef<{
    mode: 'idle' | 'drag' | 'pinch';
    startClient: { x: number; y: number };
    startPan: { x: number; y: number };
    startZoom: number;
    pinchDist: number;
    pinchMid: { x: number; y: number };
  }>({
    mode: 'idle',
    startClient: { x: 0, y: 0 },
    startPan: { x: 40, y: 40 },
    startZoom: 1,
    pinchDist: 1,
    pinchMid: { x: 0, y: 0 }
  });

  const canvasRef = useRef<HTMLDivElement>(null);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [isCanvasInfoOpen, setIsCanvasInfoOpen] = useState(false);
  const canvasInfoRef = useRef<HTMLDivElement>(null);

  const suppressNodeClickUntilRef = useRef<number>(0);
  const suppressPortClickUntilRef = useRef<number>(0);

  const gestureRef = useRef<GestureState>({
    mode: 'idle',
    panStart: { x: 0, y: 0 },
    bgTouchStart: { x: 0, y: 0 },
    bgMoved: false,
    pinchStartDist: 1,
    pinchStartMid: { x: 0, y: 0 },
    pinchStartPan: { x: 0, y: 0 },
    pinchStartZoom: 1,
    dragNodeId: null,
    dragOffset: { x: 0, y: 0 },
    nodeTouchStart: { x: 0, y: 0 },
    nodeMoved: false,
    hadConnectSource: false,
    longPressTriggered: false,
    portSourceNodeId: null,
    portSourceSide: null,
    portStartClient: { x: 0, y: 0 },
    portMoved: false
  });

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    setHoldingNodeId(null);
  };

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: globalThis.MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
      if (canvasInfoRef.current && !canvasInfoRef.current.contains(e.target as Node)) {
        setIsCanvasInfoOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Exact world coordinates for any of the 8 perimeter ports on a node card
  const getPortCoords = (node: RoadmapNode, side: PortPosition) => {
    switch (side) {
      case 'top-left':
        return { x: node.x, y: node.y };
      case 'top':
        return { x: node.x + NODE_WIDTH / 2, y: node.y };
      case 'top-right':
        return { x: node.x + NODE_WIDTH, y: node.y };
      case 'right':
        return { x: node.x + NODE_WIDTH, y: node.y + nodeHeight / 2 };
      case 'bottom-right':
        return { x: node.x + NODE_WIDTH, y: node.y + nodeHeight };
      case 'bottom':
        return { x: node.x + NODE_WIDTH / 2, y: node.y + nodeHeight };
      case 'bottom-left':
        return { x: node.x, y: node.y + nodeHeight };
      case 'left':
      default:
        return { x: node.x, y: node.y + nodeHeight / 2 };
    }
  };

  // Outward unit normal vector for Unreal-Engine-style directional tangents
  const getPortOutwardVector = (side: PortPosition) => {
    switch (side) {
      case 'top-left':
        return { dx: -0.707, dy: -0.707 };
      case 'top':
        return { dx: 0, dy: -1 };
      case 'top-right':
        return { dx: 0.707, dy: -0.707 };
      case 'right':
        return { dx: 1, dy: 0 };
      case 'bottom-right':
        return { dx: 0.707, dy: 0.707 };
      case 'bottom':
        return { dx: 0, dy: 1 };
      case 'bottom-left':
        return { dx: -0.707, dy: 0.707 };
      case 'left':
      default:
        return { dx: -1, dy: 0 };
    }
  };

  const getNearestPortOnNode = (
    refPoint: { x: number; y: number },
    targetNode: RoadmapNode
  ): PortPosition => {
    let bestPort: PortPosition = 'left';
    let bestDist = Infinity;
    for (const side of ALL_PORTS) {
      const pt = getPortCoords(targetNode, side);
      const d = Math.hypot(pt.x - refPoint.x, pt.y - refPoint.y);
      if (d < bestDist) {
        bestDist = d;
        bestPort = side;
      }
    }
    return bestPort;
  };

  // Fit entire roadmap graph inside visible canvas on Mobile
  const fitRoadmapToScreen = () => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;

    if (map.nodes.length === 0) {
      updateZoom(0.9);
      updatePan({ x: 20, y: 24 });
      return;
    }

    const minX = Math.min(...map.nodes.map((n) => n.x));
    const minY = Math.min(...map.nodes.map((n) => n.y));
    const maxX = Math.max(...map.nodes.map((n) => n.x + NODE_WIDTH));
    const maxY = Math.max(...map.nodes.map((n) => n.y + nodeHeight));

    const contentW = Math.max(NODE_WIDTH, maxX - minX);
    const contentH = Math.max(nodeHeight, maxY - minY);

    const padX = 16;
    const padTop = 44;
    const padBottom = 104;
    const availW = Math.max(120, rect.width - padX * 2);
    const availH = Math.max(120, rect.height - padTop - padBottom);

    const nextZoom = Math.min(
      1,
      Math.max(0.28, Number(Math.min(availW / contentW, availH / contentH).toFixed(3)))
    );

    const nextPanX = Math.round((rect.width - contentW * nextZoom) / 2 - minX * nextZoom);
    const nextPanY = Math.round(padTop + (availH - contentH * nextZoom) / 2 - minY * nextZoom);

    updateZoom(nextZoom);
    updatePan({ x: nextPanX, y: nextPanY });
  };

  useLayoutEffect(() => {
    if (!isMobile) return;
    setSelectedEdge(null);
    setConnectSource(null);
    setDragConnectionPos(null);
    setActivePortsNodeId(null);
    const raf = requestAnimationFrame(() => {
      fitRoadmapToScreen();
    });
    return () => cancelAnimationFrame(raf);
  }, [isMobile, map.id]);

  // Convert viewport client coordinates to canvas internal pixel coordinates
  const getCanvasCoords = (clientX: number, clientY: number) => {
    if (!canvasRef.current) return { x: 0, y: 0 };
    const rect = canvasRef.current.getBoundingClientRect();
    const x = (clientX - rect.left - panRef.current.x) / zoomRef.current;
    const y = (clientY - rect.top - panRef.current.y) / zoomRef.current;
    return { x, y };
  };

  // Track window mousemove & keydown during extending connection line (Desktop)
  useEffect(() => {
    if (!connectSource || isMobile) return;

    const handleWindowMouseMove = (e: globalThis.MouseEvent) => {
      const coords = getCanvasCoords(e.clientX, e.clientY);
      setDragConnectionPos(coords);
    };

    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConnectSource(null);
        setDragConnectionPos(null);
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('keydown', handleWindowKeyDown);

    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('keydown', handleWindowKeyDown);
    };
  }, [connectSource, zoom, pan, isMobile]);

  // Canvas Panning & Background Click Handler (Desktop Mouse)
  const handleCanvasMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    const isBg =
      e.target === e.currentTarget ||
      (e.target as HTMLElement).classList.contains('canvas-background') ||
      (e.target as HTMLElement).classList.contains('edges-layer');

    if (!isBg) return;

    if (connectSource) {
      setConnectSource(null);
      setDragConnectionPos(null);
    }

    setIsPanning(true);
    setPanStart({ x: e.clientX - panRef.current.x, y: e.clientY - panRef.current.y });
    setSelectedEdge(null);
  };

  const handleCanvasMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (isPanning) {
      updatePan({
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y
      });
      return;
    }

    // Node Dragging
    if (draggedNodeId) {
      const coords = getCanvasCoords(e.clientX, e.clientY);
      const newX = Math.round(coords.x - dragOffset.x);
      const newY = Math.round(coords.y - dragOffset.y);

      onUpdateMap({
        nodes: map.nodes.map((n) =>
          n.id === draggedNodeId ? { ...n, x: newX, y: newY } : n
        )
      });
    }
  };

  const handleCanvasMouseUp = () => {
    setIsPanning(false);
    setDraggedNodeId(null);
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    const delta = e.deltaY > 0 ? -0.06 : 0.06;
    const next = Math.min(2.0, Math.max(0.4, Number((zoomRef.current + delta).toFixed(2))));
    updateZoom(next);
  };

  // Single Click on Port Handle to start or finish connection
  const handlePortClick = (
    e: React.MouseEvent,
    node: RoadmapNode,
    side: PortPosition
  ) => {
    e.stopPropagation();

    if (Date.now() < suppressPortClickUntilRef.current) {
      return;
    }

    if (!connectSource) {
      if (!isMobile) {
        const sideLinksCount = (node.links || []).filter((l) => {
          if (typeof l === 'string') return side === 'right';
          return (l.sourceSide || 'right') === side;
        }).length;
        if (sideLinksCount >= 2) {
          return;
        }
      }

      setConnectSource({ nodeId: node.id, side });
      if (!isMobile) {
        setDragConnectionPos(getCanvasCoords(e.clientX, e.clientY));
      } else {
        setDragConnectionPos(null);
      }
      return;
    }

    if (connectSource.nodeId === node.id && connectSource.side === side) {
      setConnectSource(null);
      setDragConnectionPos(null);
      return;
    }

    if (connectSource.nodeId !== node.id) {
      attemptCompleteConnection(connectSource.nodeId, connectSource.side, node.id, side);
    }

    setConnectSource(null);
    setDragConnectionPos(null);
    setActivePortsNodeId(null);
  };

  // Single Click on Node Card
  const handleNodeClick = (e: React.MouseEvent<HTMLElement>, node: RoadmapNode) => {
    e.stopPropagation();

    if (Date.now() < suppressNodeClickUntilRef.current) {
      return;
    }

    setSelectedEdge(null);

    if (connectSource) {
      if (connectSource.nodeId !== node.id) {
        const srcNode = map.nodes.find((n) => n.id === connectSource.nodeId);
        const srcCoords = srcNode ? getPortCoords(srcNode, connectSource.side) : { x: node.x, y: node.y };
        const bestTargetSide = isMobile ? getNearestPortOnNode(srcCoords, node) : 'left';
        attemptCompleteConnection(connectSource.nodeId, connectSource.side, node.id, bestTargetSide);
      }
      setConnectSource(null);
      setDragConnectionPos(null);
      setActivePortsNodeId(null);
      return;
    }

    if (isMobile) {
      setActivePortsNodeId((prev) => (prev === node.id ? null : node.id));
    }
  };

  // Helper to initialize 2-finger pinch geometry
  const beginPinchGesture = (t1: React.Touch, t2: React.Touch) => {
    clearLongPressTimer();
    const rect = canvasRef.current?.getBoundingClientRect();
    const offsetLeft = rect ? rect.left : 0;
    const offsetTop = rect ? rect.top : 0;
    const dist = Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
    const mid = {
      x: (t1.clientX + t2.clientX) / 2 - offsetLeft,
      y: (t1.clientY + t2.clientY) / 2 - offsetTop
    };

    setIsPanning(false);
    setDraggedNodeId(null);

    gestureRef.current = {
      ...gestureRef.current,
      mode: 'pinch',
      pinchStartDist: dist,
      pinchStartMid: mid,
      pinchStartPan: { ...panRef.current },
      pinchStartZoom: zoomRef.current,
      dragNodeId: null,
      nodeMoved: false
    };
  };

  // Touch Start on Port Dot (supports BOTH Tap-to-Connect AND Drag-from-Dot-to-Target)
  const handleTouchStartPort = (
    e: React.TouchEvent<HTMLDivElement>,
    node: RoadmapNode,
    side: PortPosition
  ) => {
    if (e.touches.length !== 1) return;
    e.stopPropagation();
    clearLongPressTimer();

    // If a wire is already extending from another port, let touchEnd/click finish connecting
    if (connectSource) {
      return;
    }

    const touch = e.touches[0];
    gestureRef.current = {
      ...gestureRef.current,
      mode: 'portDrag',
      portSourceNodeId: node.id,
      portSourceSide: side,
      portStartClient: { x: touch.clientX, y: touch.clientY },
      portMoved: false
    };
  };

  // Touchscreen Support for Mobile & Tablets (1-finger Pan/Drag/Hold + Port Drag + 2-finger Pinch)
  const handleTouchStartCanvas = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      beginPinchGesture(e.touches[0], e.touches[1]);
      return;
    }

    if (e.touches.length !== 1) return;

    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('.mob-canvas-right-controls, .mob-canvas-live-pill')) {
      return;
    }

    const touch = e.touches[0];
    const isBg =
      e.target === e.currentTarget ||
      targetEl.classList.contains('canvas-background') ||
      targetEl.classList.contains('edges-layer');

    if (!isBg) return;

    gestureRef.current = {
      ...gestureRef.current,
      mode: 'pan',
      panStart: {
        x: touch.clientX - panRef.current.x,
        y: touch.clientY - panRef.current.y
      },
      bgTouchStart: { x: touch.clientX, y: touch.clientY },
      bgMoved: false,
      dragNodeId: null
    };

    setIsPanning(true);
  };

  const handleTouchMoveCanvas = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const [t1, t2] = [e.touches[0], e.touches[1]];
      if (gestureRef.current.mode !== 'pinch') {
        beginPinchGesture(t1, t2);
        return;
      }

      const rect = canvasRef.current?.getBoundingClientRect();
      const offsetLeft = rect ? rect.left : 0;
      const offsetTop = rect ? rect.top : 0;

      const dist = Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
      const mid = {
        x: (t1.clientX + t2.clientX) / 2 - offsetLeft,
        y: (t1.clientY + t2.clientY) / 2 - offsetTop
      };

      const g = gestureRef.current;
      const scaleRatio = dist / g.pinchStartDist;
      const nextZoom = Math.min(2.2, Math.max(0.25, Number((g.pinchStartZoom * scaleRatio).toFixed(3))));

      const worldX = (g.pinchStartMid.x - g.pinchStartPan.x) / g.pinchStartZoom;
      const worldY = (g.pinchStartMid.y - g.pinchStartPan.y) / g.pinchStartZoom;

      const nextPan = {
        x: mid.x - worldX * nextZoom,
        y: mid.y - worldY * nextZoom
      };

      updateZoom(nextZoom);
      updatePan(nextPan);
      return;
    }

    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const g = gestureRef.current;

    if (g.mode === 'portDrag' && g.portSourceNodeId && g.portSourceSide) {
      const moveDist = Math.hypot(
        touch.clientX - g.portStartClient.x,
        touch.clientY - g.portStartClient.y
      );
      if (moveDist > 8) {
        g.portMoved = true;
        if (!connectSource) {
          setConnectSource({ nodeId: g.portSourceNodeId, side: g.portSourceSide });
        }
        setDragConnectionPos(getCanvasCoords(touch.clientX, touch.clientY));
      }
      return;
    }

    if (g.mode === 'pan') {
      const moveDist = Math.hypot(
        touch.clientX - g.bgTouchStart.x,
        touch.clientY - g.bgTouchStart.y
      );
      if (moveDist > 5) {
        g.bgMoved = true;
      }
      updatePan({
        x: touch.clientX - g.panStart.x,
        y: touch.clientY - g.panStart.y
      });
      return;
    }

    if (g.mode === 'nodeDrag' && g.dragNodeId && !g.hadConnectSource && !g.longPressTriggered) {
      const moveDist = Math.hypot(
        touch.clientX - g.nodeTouchStart.x,
        touch.clientY - g.nodeTouchStart.y
      );
      if (!g.nodeMoved && moveDist <= 6) {
        return;
      }
      clearLongPressTimer();
      g.nodeMoved = true;
      setDraggedNodeId(g.dragNodeId);

      const coords = getCanvasCoords(touch.clientX, touch.clientY);
      const newX = Math.round(coords.x - g.dragOffset.x);
      const newY = Math.round(coords.y - g.dragOffset.y);

      onUpdateMap({
        nodes: map.nodes.map((n) =>
          n.id === g.dragNodeId ? { ...n, x: newX, y: newY } : n
        )
      });
      return;
    }

    if (connectSource) {
      const coords = getCanvasCoords(touch.clientX, touch.clientY);
      setDragConnectionPos(coords);
    }
  };

  const handleTouchEndCanvas = (e: React.TouchEvent<HTMLDivElement>) => {
    clearLongPressTimer();
    const g = gestureRef.current;

    if (g.mode === 'pinch' && e.touches.length > 0) {
      if (e.touches.length === 1) {
        g.mode = 'idle';
      }
      return;
    }

    if (e.touches.length === 0) {
      if (g.mode === 'portDrag' && g.portSourceNodeId && g.portSourceSide) {
        if (g.portMoved && e.changedTouches[0]) {
          suppressPortClickUntilRef.current = Date.now() + 350;
          const touch = e.changedTouches[0];
          const stack = document.elementsFromPoint(touch.clientX, touch.clientY);
          const portHit = stack.find(
            (el) =>
              el.classList.contains('port') &&
              el.getAttribute('data-node-id') &&
              el.getAttribute('data-node-id') !== g.portSourceNodeId
          );
          const nodeHit = stack.find(
            (el) =>
              el.classList.contains('canvas-node') &&
              el.getAttribute('data-node-id') &&
              el.getAttribute('data-node-id') !== g.portSourceNodeId
          );

          if (portHit) {
            const targetId = portHit.getAttribute('data-node-id')!;
            const targetSide = (portHit.getAttribute('data-port-side') || 'left') as PortPosition;
            attemptCompleteConnection(g.portSourceNodeId, g.portSourceSide, targetId, targetSide);
            setActivePortsNodeId(null);
          } else if (nodeHit) {
            const targetId = nodeHit.getAttribute('data-node-id')!;
            const targetNode = map.nodes.find((n) => n.id === targetId);
            const srcNode = map.nodes.find((n) => n.id === g.portSourceNodeId);
            if (targetNode && srcNode) {
              const srcPt = getPortCoords(srcNode, g.portSourceSide);
              const targetSide = getNearestPortOnNode(srcPt, targetNode);
              attemptCompleteConnection(g.portSourceNodeId, g.portSourceSide, targetId, targetSide);
            }
            setActivePortsNodeId(null);
          }
          setConnectSource(null);
          setDragConnectionPos(null);
        }
        g.mode = 'idle';
        g.portSourceNodeId = null;
        g.portSourceSide = null;
        g.portMoved = false;
        return;
      }

      if (g.mode === 'pan' && !g.bgMoved) {
        setSelectedEdge(null);
        setIsCanvasInfoOpen(false);
        setIsDropdownOpen(false);
        setActivePortsNodeId(null);
        if (connectSource) {
          setConnectSource(null);
          setDragConnectionPos(null);
        }
      }

      if (g.mode === 'nodeDrag') {
        if (g.longPressTriggered) {
          suppressNodeClickUntilRef.current = Date.now() + 400;
        } else if (g.nodeMoved) {
          suppressNodeClickUntilRef.current = Date.now() + 350;
        } else if (isMobile && g.dragNodeId) {
          suppressNodeClickUntilRef.current = Date.now() + 350;
          const tappedNode = map.nodes.find((n) => n.id === g.dragNodeId);
          if (tappedNode) {
            if (connectSource) {
              if (connectSource.nodeId !== tappedNode.id) {
                const srcNode = map.nodes.find((n) => n.id === connectSource.nodeId);
                const srcPt = srcNode
                  ? getPortCoords(srcNode, connectSource.side)
                  : { x: tappedNode.x, y: tappedNode.y };
                const targetSide = getNearestPortOnNode(srcPt, tappedNode);
                attemptCompleteConnection(
                  connectSource.nodeId,
                  connectSource.side,
                  tappedNode.id,
                  targetSide
                );
              }
              setConnectSource(null);
              setDragConnectionPos(null);
              setActivePortsNodeId(null);
            } else {
              setSelectedEdge(null);
              setActivePortsNodeId((prev) => (prev === tappedNode.id ? null : tappedNode.id));
            }
          }
        }
      }

      g.mode = 'idle';
      g.dragNodeId = null;
      g.nodeMoved = false;
      g.longPressTriggered = false;
      setIsPanning(false);
      setDraggedNodeId(null);
    }
  };

  // Node Drag Start on MouseDown (Desktop)
  const handleNodeMouseDown = (e: React.MouseEvent<HTMLElement>, node: RoadmapNode) => {
    if (connectSource || isMobile) return;

    e.stopPropagation();
    setSelectedEdge(null);
    const coords = getCanvasCoords(e.clientX, e.clientY);
    setDraggedNodeId(node.id);
    setDragOffset({
      x: coords.x - node.x,
      y: coords.y - node.y
    });
  };

  const handleTouchStartNode = (e: React.TouchEvent<HTMLElement>, node: RoadmapNode) => {
    // Allow 2-finger pinch gestures starting over nodes to bubble cleanly to the canvas
    if (e.touches.length !== 1) {
      clearLongPressTimer();
      return;
    }

    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('.port, .dot-btn, .edit-node-btn')) {
      return;
    }

    e.stopPropagation();
    setSelectedEdge(null);

    const touch = e.touches[0];
    const coords = getCanvasCoords(touch.clientX, touch.clientY);

    gestureRef.current = {
      ...gestureRef.current,
      mode: 'nodeDrag',
      dragNodeId: node.id,
      dragOffset: {
        x: coords.x - node.x,
        y: coords.y - node.y
      },
      nodeTouchStart: { x: touch.clientX, y: touch.clientY },
      nodeMoved: false,
      hadConnectSource: Boolean(connectSource),
      longPressTriggered: false
    };

    if (isMobile && !connectSource) {
      setHoldingNodeId(node.id);
      longPressTimerRef.current = setTimeout(() => {
        const currentGesture = gestureRef.current;
        if (currentGesture.mode === 'nodeDrag' && !currentGesture.nodeMoved && currentGesture.dragNodeId === node.id) {
          currentGesture.longPressTriggered = true;
          currentGesture.mode = 'idle';
          suppressNodeClickUntilRef.current = Date.now() + 450;
          setHoldingNodeId(null);
          setDraggedNodeId(null);
          setEditingNode(node);
        }
      }, 450);
    }
  };

  const getTargetId = (link: string | NodeLink): string =>
    typeof link === 'string' ? link : link.targetId;

  const attemptCompleteConnection = (
    sourceId: string,
    sourceSide: PortPosition,
    targetId: string,
    targetSide: PortPosition
  ) => {
    const sourceNode = map.nodes.find((n) => n.id === sourceId);
    if (!sourceNode) return;

    const alreadyLinked = (sourceNode.links || []).some((l) => getTargetId(l) === targetId);
    if (alreadyLinked) {
      if (isMobile) {
        showCautionToast('Nodes are already connected');
      }
      return;
    }

    const incomingCount = map.nodes.filter((n) =>
      (n.links || []).some((l) => {
        const tid = getTargetId(l);
        const tSide = typeof l === 'string' ? 'left' : l.targetSide || 'left';
        return tid === targetId && tSide === targetSide;
      })
    ).length;

    if (incomingCount >= 4) {
      return;
    }

    const newLink: NodeLink = {
      targetId,
      sourceSide,
      targetSide
    };

    const updatedNodes = map.nodes.map((n) =>
      n.id === sourceId ? { ...n, links: [...(n.links || []), newLink] } : n
    );
    onUpdateMap({ nodes: updatedNodes });
  };

  // Status Circle Toggle
  const handleStatusChange = (nodeId: string, newState: NodeStatus, e: React.MouseEvent) => {
    e.stopPropagation();
    onUpdateMap({
      nodes: map.nodes.map((n) => (n.id === nodeId ? { ...n, state: newState } : n))
    });
  };

  // Add Node centered on visible screen viewport
  const handleAddNode = () => {
    let initialX = 150;
    let initialY = 150;

    if (canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const visibleCenterY = isMobile ? Math.max(80, (rect.height - 90) / 2) : rect.height / 2;
      initialX = Math.round((rect.width / 2 - panRef.current.x) / zoomRef.current - NODE_WIDTH / 2);
      initialY = Math.round((visibleCenterY - panRef.current.y) / zoomRef.current - nodeHeight / 2);
    }

    const count = map.nodes.length;
    const offsetX = (count % 4) * 25;
    const offsetY = (count % 4) * 25;

    const newNode: RoadmapNode = {
      id: generateId(),
      title: `Node ${count + 1}`,
      detail: 'Describe key milestone objective and deliverables.',
      state: 'pending',
      links: [],
      x: initialX + offsetX,
      y: initialY + offsetY
    };

    onUpdateMap({ nodes: [...map.nodes, newNode] });
    setEditingNode(newNode);
  };

  const handleAddNodeRef = useRef(handleAddNode);
  handleAddNodeRef.current = handleAddNode;

  useEffect(() => {
    if (!isMobile) return;
    const handleFabAdd = (e: Event) => {
      const detail = (e as CustomEvent<{ page?: string }>).detail;
      if (detail?.page === 'Roadmaps') {
        setIsCanvasInfoOpen(false);
        handleAddNodeRef.current();
      }
    };
    window.addEventListener('daymark:mobile-fab-add', handleFabAdd);
    return () => window.removeEventListener('daymark:mobile-fab-add', handleFabAdd);
  }, [isMobile]);

  // Save Node Edits
  const handleSaveNode = (updatedNode: RoadmapNode) => {
    onUpdateMap({
      nodes: map.nodes.map((n) => (n.id === updatedNode.id ? updatedNode : n))
    });
    setEditingNode(null);
  };

  // Delete Node
  const handleDeleteNode = (nodeId: string) => {
    onUpdateMap({
      nodes: map.nodes
        .filter((n) => n.id !== nodeId)
        .map((n) => ({
          ...n,
          links: (n.links || []).filter((l) => getTargetId(l) !== nodeId)
        }))
    });
    if (activePortsNodeId === nodeId) {
      setActivePortsNodeId(null);
    }
    setEditingNode(null);
  };

  // Remove Selected Edge
  const handleDisconnectSelectedEdge = () => {
    if (!selectedEdge) return;
    onUpdateMap({
      nodes: map.nodes.map((n) =>
        n.id === selectedEdge.sourceId
          ? { ...n, links: (n.links || []).filter((l) => getTargetId(l) !== selectedEdge.targetId) }
          : n
      )
    });
    setSelectedEdge(null);
  };

  const handleResetCanvas = () => {
    if (isMobile) {
      fitRoadmapToScreen();
      return;
    }
    updateZoom(1);
    updatePan({ x: 0, y: 0 });
  };

  const handleCreateRoadmapSubmit = () => {
    if (!newMapTitle.trim()) {
      showCautionToast('Please enter a roadmap title');
      return;
    }
    onCreateMap(newMapTitle.trim(), newMapDesc.trim());
    setIsNewMapModalOpen(false);
    setNewMapTitle('');
    setNewMapDesc('');
  };

  const resetExportFit = (targetAspect: RoadmapExportAspect = exportAspect) => {
    const fit = computeFitExportTransform(map, targetAspect);
    setExportZoom(fit.zoom);
    setExportPan(fit.pan);
  };

  const adjustExportZoom = (nextZoomRaw: number) => {
    const nextZoom = Math.min(2.2, Math.max(0.25, Number(nextZoomRaw.toFixed(3))));
    const { frameW, frameH, headerH } = getExportFrameDimensions(exportAspect);
    const anchorX = frameW / 2;
    const anchorY = (frameH - headerH) / 2;
    const worldX = (anchorX - exportPan.x) / exportZoom;
    const worldY = (anchorY - exportPan.y) / exportZoom;
    setExportZoom(nextZoom);
    setExportPan({
      x: anchorX - worldX * nextZoom,
      y: anchorY - worldY * nextZoom
    });
  };

  const openExportModal = () => {
    const initialAspect: RoadmapExportAspect = 'landscape';
    const fit = computeFitExportTransform(map, initialAspect);
    setExportAspect(initialAspect);
    setExportTheme('light');
    setExportZoom(fit.zoom);
    setExportPan(fit.pan);
    setIsDropdownOpen(false);
    setIsCanvasInfoOpen(false);
    setIsExportModalOpen(true);
  };

  useEffect(() => {
    if (!isExportModalOpen || !exportPreviewCanvasRef.current) return;
    drawRoadmapExportToCanvas(exportPreviewCanvasRef.current, map, {
      aspect: exportAspect,
      zoom: exportZoom,
      pan: exportPan,
      theme: exportTheme,
      resolutionScale: 1
    });
  }, [isExportModalOpen, exportAspect, exportZoom, exportPan, exportTheme, map]);

  const handleExportPreviewTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const canvas = exportPreviewCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const { frameW, frameH, headerH } = getExportFrameDimensions(exportAspect);
    const sx = frameW / Math.max(1, rect.width);
    const sy = frameH / Math.max(1, rect.height);

    if (e.touches.length === 2) {
      const [t1, t2] = [e.touches[0], e.touches[1]];
      exportGestureRef.current = {
        mode: 'pinch',
        startClient: { x: 0, y: 0 },
        startPan: { ...exportPan },
        startZoom: exportZoom,
        pinchDist: Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)),
        pinchMid: {
          x: ((t1.clientX + t2.clientX) / 2 - rect.left) * sx,
          y: ((t1.clientY + t2.clientY) / 2 - rect.top) * sy - headerH
        }
      };
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      exportGestureRef.current = {
        ...exportGestureRef.current,
        mode: 'drag',
        startClient: { x: t.clientX, y: t.clientY },
        startPan: { ...exportPan }
      };
    }
  };

  const handleExportPreviewTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const canvas = exportPreviewCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const { frameW, frameH, headerH } = getExportFrameDimensions(exportAspect);
    const sx = frameW / Math.max(1, rect.width);
    const sy = frameH / Math.max(1, rect.height);
    const g = exportGestureRef.current;

    if (e.touches.length === 2) {
      const [t1, t2] = [e.touches[0], e.touches[1]];
      if (g.mode !== 'pinch') {
        handleExportPreviewTouchStart(e);
        return;
      }
      const dist = Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
      const mid = {
        x: ((t1.clientX + t2.clientX) / 2 - rect.left) * sx,
        y: ((t1.clientY + t2.clientY) / 2 - rect.top) * sy - headerH
      };
      const nextZoom = Math.min(2.2, Math.max(0.25, Number((g.startZoom * (dist / g.pinchDist)).toFixed(3))));
      const worldX = (g.pinchMid.x - g.startPan.x) / g.startZoom;
      const worldY = (g.pinchMid.y - g.startPan.y) / g.startZoom;
      setExportZoom(nextZoom);
      setExportPan({
        x: mid.x - worldX * nextZoom,
        y: mid.y - worldY * nextZoom
      });
      return;
    }

    if (e.touches.length === 1 && g.mode === 'drag') {
      const t = e.touches[0];
      const dx = (t.clientX - g.startClient.x) * sx;
      const dy = (t.clientY - g.startClient.y) * sy;
      setExportPan({
        x: g.startPan.x + dx,
        y: g.startPan.y + dy
      });
    }
  };

  const handleExportPreviewTouchEnd = () => {
    exportGestureRef.current.mode = 'idle';
  };

  const handleExportPreviewMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    exportGestureRef.current = {
      ...exportGestureRef.current,
      mode: 'drag',
      startClient: { x: e.clientX, y: e.clientY },
      startPan: { ...exportPan }
    };
  };

  const handleExportPreviewMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const g = exportGestureRef.current;
    if (g.mode !== 'drag' || !exportPreviewCanvasRef.current) return;
    const rect = exportPreviewCanvasRef.current.getBoundingClientRect();
    const { frameW, frameH } = getExportFrameDimensions(exportAspect);
    const sx = frameW / Math.max(1, rect.width);
    const sy = frameH / Math.max(1, rect.height);
    setExportPan({
      x: g.startPan.x + (e.clientX - g.startClient.x) * sx,
      y: g.startPan.y + (e.clientY - g.startClient.y) * sy
    });
  };

  const handleConfirmExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const rendered = renderRoadmapToCanvas(map, {
        aspect: exportAspect,
        zoom: exportZoom,
        pan: exportPan,
        theme: exportTheme,
        resolutionScale: 2
      });
      const baseSlug =
        (map.title || 'daymark_roadmap')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '') || 'daymark_roadmap';

      if (exportFormat === 'pdf') {
        const pdfUrl = canvasToPdfDataUrl(rendered);
        const res = await platformDownloadFile(`${baseSlug}.pdf`, pdfUrl, 'application/pdf');
        if (res.success) {
          showCautionToast(
            res.savedPath
              ? `PDF saved (${res.savedPath})`
              : 'Roadmap PDF ready to save or share',
            'success'
          );
          setIsExportModalOpen(false);
        } else if (res.method !== 'canceled') {
          showCautionToast(res.error || 'Could not export roadmap PDF', 'error');
        }
      } else {
        const pngUrl = rendered.toDataURL('image/png');
        const res = await platformDownloadFile(`${baseSlug}.png`, pngUrl, 'image/png');
        if (res.success) {
          showCautionToast(
            res.savedPath
              ? `Image saved (${res.savedPath})`
              : 'Roadmap image ready to save or share',
            'success'
          );
          setIsExportModalOpen(false);
        } else if (res.method !== 'canceled') {
          showCautionToast(res.error || 'Could not export roadmap image', 'error');
        }
      }
    } catch (err: any) {
      showCautionToast(err?.message || 'Export failed', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  // Helper to compute clean Unreal-Engine Blueprint Bezier spline for all 8 port directions
  const computeBlueprintPath = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    sSide: PortPosition,
    tSide: PortPosition,
    laneOffset = 0,
    pullbackPx = 0
  ) => {
    const v1 = getPortOutwardVector(sSide);
    const v2 = getPortOutwardVector(tSide);

    const endX = pullbackPx > 0 ? x2 + v2.dx * pullbackPx : x2;
    const endY = pullbackPx > 0 ? y2 + v2.dy * pullbackPx : y2;

    const dist = Math.hypot(endX - x1, endY - y1);
    const handle = Math.max(46, Math.min(180, dist * 0.46));

    const nx = dist > 1 ? -(endY - y1) / dist : 0;
    const ny = dist > 1 ? (endX - x1) / dist : 1;

    const cx1 = x1 + v1.dx * handle + nx * laneOffset;
    const cy1 = y1 + v1.dy * handle + ny * laneOffset;
    const cx2 = endX + v2.dx * handle + nx * laneOffset;
    const cy2 = endY + v2.dy * handle + ny * laneOffset;

    return `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${endX} ${endY}`;
  };

  const renderCanvasContent = () => {
    const portList: PortPosition[] = isMobile ? ALL_PORTS : ['left', 'right'];

    return (
      <div
        className="canvas-background"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0'
        }}
      >
        {/* SVG Layer for Unreal-Style Blueprint Edges */}
        <svg className="edges-layer">
          <defs>
            <marker
              id="edge-arrow"
              markerUnits={isMobile ? 'userSpaceOnUse' : 'strokeWidth'}
              markerWidth={isMobile ? '10' : '8'}
              markerHeight={isMobile ? '10' : '8'}
              refX={isMobile ? '8.5' : '7'}
              refY={isMobile ? '5' : '4'}
              orient="auto"
            >
              <path
                d={isMobile ? 'M0,1 L9.5,5 L0,9 L2.2,5 Z' : 'M0,0 L8,4 L0,8 Z'}
                className="arrow-head"
              />
            </marker>
            <marker
              id="edge-arrow-selected"
              markerUnits={isMobile ? 'userSpaceOnUse' : 'strokeWidth'}
              markerWidth={isMobile ? '11' : '8'}
              markerHeight={isMobile ? '11' : '8'}
              refX={isMobile ? '9' : '7'}
              refY={isMobile ? '5.5' : '4'}
              orient="auto"
            >
              <path
                d={isMobile ? 'M0,1 L10.5,5.5 L0,10 L2.4,5.5 Z' : 'M0,0 L8,4 L0,8 Z'}
                className="arrow-head-selected"
              />
            </marker>
            <marker
              id="edge-arrow-drag"
              markerUnits={isMobile ? 'userSpaceOnUse' : 'strokeWidth'}
              markerWidth={isMobile ? '11' : '8'}
              markerHeight={isMobile ? '11' : '8'}
              refX={isMobile ? '9' : '7'}
              refY={isMobile ? '5.5' : '4'}
              orient="auto"
            >
              <path
                d={isMobile ? 'M0,1 L10.5,5.5 L0,10 L2.4,5.5 Z' : 'M0,0 L8,4 L0,8 Z'}
                className="arrow-head-drag"
              />
            </marker>
          </defs>

          {/* Render Established Connections */}
          {map.nodes.flatMap((source) =>
            (source.links || []).map((link, linkIdx) => {
              const targetId = getTargetId(link);
              const target = map.nodes.find((n) => n.id === targetId);
              if (!target) return null;

              const sSide: PortPosition = typeof link === 'string' ? 'right' : link.sourceSide || 'right';
              const tSide: PortPosition = typeof link === 'string' ? 'left' : link.targetSide || 'left';

              const startPt = getPortCoords(source, sSide);
              const endPt = getPortCoords(target, tSide);

              // Subtle lane offset prevents sibling wires from stacking cleanly
              const totalFromNode = (source.links || []).length;
              const laneOffset =
                isMobile && totalFromNode > 1
                  ? (linkIdx - (totalFromNode - 1) / 2) * 14
                  : 0;

              const pathD = computeBlueprintPath(
                startPt.x,
                startPt.y,
                endPt.x,
                endPt.y,
                sSide,
                tSide,
                laneOffset,
                isMobile ? 7.5 : 0
              );
              const isSelected =
                selectedEdge?.sourceId === source.id && selectedEdge?.targetId === targetId;

              return (
                <g key={`${source.id}->${targetId}`}>
                  <path
                    d={pathD}
                    className="edge-click-target"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEdge({ sourceId: source.id, targetId });
                    }}
                  />
                  {isMobile && <path d={pathD} className="edge-casing" />}
                  <path
                    d={pathD}
                    className={`edge-path ${isSelected ? 'selected' : ''}`}
                    markerEnd={isSelected ? 'url(#edge-arrow-selected)' : 'url(#edge-arrow)'}
                  />
                  {isMobile && (
                    <>
                      <circle
                        cx={startPt.x}
                        cy={startPt.y}
                        r={4.2}
                        className={`edge-pin-dot ${isSelected ? 'selected' : ''}`}
                      />
                      <circle
                        cx={endPt.x}
                        cy={endPt.y}
                        r={4.2}
                        className={`edge-pin-dot ${isSelected ? 'selected' : ''}`}
                      />
                    </>
                  )}
                </g>
              );
            })
          )}

          {/* Active Temporary Extending Line */}
          {connectSource && dragConnectionPos && (() => {
            const sourceNode = map.nodes.find((n) => n.id === connectSource.nodeId);
            if (!sourceNode) return null;

            const sSide = connectSource.side;
            const startPt = getPortCoords(sourceNode, sSide);

            const x2 = dragConnectionPos.x;
            const y2 = dragConnectionPos.y;

            const tSide: PortPosition =
              Math.abs(x2 - startPt.x) >= Math.abs(y2 - startPt.y)
                ? x2 >= startPt.x
                  ? 'left'
                  : 'right'
                : y2 >= startPt.y
                ? 'top'
                : 'bottom';

            const pathD = computeBlueprintPath(
              startPt.x,
              startPt.y,
              x2,
              y2,
              sSide,
              tSide,
              0,
              0
            );

            return (
              <g>
                {isMobile && <path d={pathD} className="edge-casing" />}
                <path
                  d={pathD}
                  className="drag-edge-path"
                  markerEnd="url(#edge-arrow-drag)"
                />
                {isMobile && (
                  <circle cx={startPt.x} cy={startPt.y} r={5} className="edge-pin-dot drag" />
                )}
              </g>
            );
          })()}
        </svg>

        {/* Render Node Cards */}
        {map.nodes.map((node, index) => {
          const isSource = connectSource?.nodeId === node.id;
          const isTargetCandidate = Boolean(connectSource && connectSource.nodeId !== node.id);
          const showPorts = isMobile
            ? activePortsNodeId === node.id || isSource || isTargetCandidate
            : true;
          const isElevated =
            isMobile &&
            (draggedNodeId === node.id ||
              activePortsNodeId === node.id ||
              isSource ||
              holdingNodeId === node.id);

          return (
            <article
              key={node.id}
              data-node-id={node.id}
              className={`canvas-node ${node.state} ${isSource ? 'connect-source' : ''} ${
                isTargetCandidate ? 'connect-target-candidate' : ''
              } ${showPorts ? 'ports-visible' : 'ports-hidden'} ${
                holdingNodeId === node.id ? 'node-holding' : ''
              } ${isElevated ? 'node-elevated' : ''}`}
              style={{
                left: `${node.x}px`,
                top: `${node.y}px`
              }}
              onClick={(e) => handleNodeClick(e, node)}
              onMouseDown={(e) => handleNodeMouseDown(e, node)}
              onTouchStart={(e) => handleTouchStartNode(e, node)}
            >
              {/* Connection Ports (8 all-around on Mobile, 2 left/right on Desktop) */}
              {portList.map((side) => {
                const portClass =
                  side === 'left'
                    ? 'left-port'
                    : side === 'right'
                    ? 'right-port'
                    : `port-${side}`;
                const isActivePort = isSource && connectSource?.side === side;

                return (
                  <div
                    key={side}
                    data-node-id={node.id}
                    data-port-side={side}
                    className={`port ${portClass} ${isActivePort ? 'source-active' : ''}`}
                    onTouchStart={(e) => handleTouchStartPort(e, node, side)}
                    onClick={(e) => handlePortClick(e, node, side)}
                  />
                );
              })}

              <div className="node-card-header">
                <span className="node-index-badge">#{index + 1}</span>

                {/* Status Circle Selector */}
                <div className="node-status-dots">
                  <button
                    type="button"
                    className={`dot-btn pending ${node.state === 'pending' ? 'active' : ''}`}
                    title="Mark Pending (Red)"
                    onClick={(e) => handleStatusChange(node.id, 'pending', e)}
                  />
                  <button
                    type="button"
                    className={`dot-btn progress ${node.state === 'progress' ? 'active' : ''}`}
                    title="Mark In Progress (Yellow)"
                    onClick={(e) => handleStatusChange(node.id, 'progress', e)}
                  />
                  <button
                    type="button"
                    className={`dot-btn complete ${node.state === 'complete' ? 'active' : ''}`}
                    title="Mark Completed (Green)"
                    onClick={(e) => handleStatusChange(node.id, 'complete', e)}
                  />
                </div>
              </div>

              <div className="node-body">
                <h3 className="node-title">{node.title}</h3>
                <p className="node-detail">{node.detail}</p>
              </div>

              <div className="node-card-footer">
                <span className={`status-pill ${node.state}`}>
                  {node.state === 'pending'
                    ? 'Pending'
                    : node.state === 'progress'
                    ? 'In Progress'
                    : 'Completed'}
                </span>
                {!isMobile && (
                  <button
                    type="button"
                    className="edit-node-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingNode(node);
                    }}
                  >
                    Edit ✎
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    );
  };

  // =========================================================
  // DEDICATED MOBILE ROADMAP UI
  // =========================================================
  if (isMobile) {
    return (
      <div className="mob-roadmap-view">
        {/* Clean Mobile Roadmap Switcher + Icon Actions */}
        <div className="mob-roadmap-topbar" data-tour="roadmap-topbar">
          <div className="custom-roadmap-dropdown mob-roadmap-switcher" ref={dropdownRef}>
            <button
              type="button"
              className={`mob-roadmap-switch-btn ${isDropdownOpen ? 'open' : ''}`}
              onClick={() => {
                setIsCanvasInfoOpen(false);
                setIsDropdownOpen((prev) => !prev);
              }}
            >
              <span className="mob-roadmap-switch-left">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="6" cy="6" r="3" />
                  <circle cx="18" cy="18" r="3" />
                  <path d="M8.6 8.6L15.4 15.4" />
                </svg>
                <span className="mob-roadmap-switch-title">{map.title || 'Untitled Roadmap'}</span>
              </span>
              <span className="mob-roadmap-switch-right">
                <span className="mob-roadmap-node-count">{map.nodes.length}</span>
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  className={`mob-switch-chevron ${isDropdownOpen ? 'open' : ''}`}
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </span>
            </button>

            {isDropdownOpen && (
              <div className="roadmap-dropdown-menu mob-roadmap-dropdown-menu">
                {maps.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`roadmap-dropdown-item ${m.id === map.id ? 'active' : ''}`}
                    onClick={() => {
                      onSelectMap(m.id);
                      setIsDropdownOpen(false);
                    }}
                  >
                    <span className="mob-dropdown-item-title">{m.title || 'Untitled Roadmap'}</span>
                    <span className="mob-dropdown-item-meta">
                      {m.nodes.length} {m.nodes.length === 1 ? 'node' : 'nodes'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className="mob-roadmap-action-btn"
            data-tour="roadmap-export"
            onClick={openExportModal}
            aria-label="Export roadmap as image or PDF"
            title="Export Roadmap"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          </button>

          <button
            type="button"
            className="mob-roadmap-action-btn"
            onClick={() => {
              setIsDropdownOpen(false);
              setIsCanvasInfoOpen(false);
              setNewMapTitle('');
              setNewMapDesc('');
              setIsNewMapModalOpen(true);
            }}
            aria-label="Create new roadmap"
            title="New Roadmap"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>

          <button
            type="button"
            className="mob-roadmap-action-btn danger"
            onClick={() => {
              setIsDropdownOpen(false);
              onDeleteMap(map.id);
            }}
            aria-label="Delete roadmap"
            title="Delete Roadmap"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              <line x1="10" y1="11" x2="10" y2="17" />
              <line x1="14" y1="11" x2="14" y2="17" />
            </svg>
          </button>
        </div>

        {/* Uneditable Title & Description Display */}
        <section className="mob-roadmap-meta">
          <h2 className="mob-roadmap-title-display">{map.title || 'Untitled Roadmap'}</h2>
          {map.description && (
            <p className="mob-roadmap-desc-display">{map.description}</p>
          )}
        </section>

        {/* Full-Bleed Touch-First Interactive Canvas */}
        <section className="mob-graph-shell" data-tour="roadmap-canvas">
          <div
            ref={canvasRef}
            className={`canvas mob-canvas ${isPanning ? 'panning' : ''}`}
            onMouseDown={handleCanvasMouseDown}
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={handleCanvasMouseUp}
            onMouseLeave={handleCanvasMouseUp}
            onTouchStart={handleTouchStartCanvas}
            onTouchMove={handleTouchMoveCanvas}
            onTouchEnd={handleTouchEndCanvas}
            onTouchCancel={handleTouchEndCanvas}
            onWheel={handleWheel}
          >
            {renderCanvasContent()}

            {/* Active Link / Selection Floating Pill (Left Top of Canvas) */}
            {(connectSource || selectedEdge) && (
              <div
                className="mob-canvas-live-pill"
                onClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
              >
                {connectSource ? (
                  <>
                    <span>Tap any circle dot to connect</span>
                    <button
                      type="button"
                      className="mob-live-pill-btn"
                      onClick={() => {
                        setConnectSource(null);
                        setDragConnectionPos(null);
                      }}
                    >
                      Cancel
                    </button>
                  </>
                ) : selectedEdge ? (
                  <>
                    <span>Connection selected</span>
                    <button
                      type="button"
                      className="mob-live-pill-btn danger"
                      onClick={handleDisconnectSelectedEdge}
                    >
                      Disconnect
                    </button>
                  </>
                ) : null}
              </div>
            )}

            {/* Right-Side Canvas Options & Info ("i") Button + Drawer */}
            <div
              className="mob-canvas-right-controls"
              ref={canvasInfoRef}
              onClick={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className={`mob-canvas-info-btn ${isCanvasInfoOpen ? 'active' : ''}`}
                onClick={() => setIsCanvasInfoOpen((prev) => !prev)}
                aria-label="Canvas options and tips"
                title="Canvas options & tips"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="16" x2="12" y2="12" />
                  <circle cx="12" cy="8" r="0.7" fill="currentColor" />
                </svg>
              </button>

              {isCanvasInfoOpen && (
                <div className="mob-canvas-info-popover">
                  <div className="mob-canvas-info-head">
                    <span>CANVAS OPTIONS</span>
                    <span className="mob-canvas-zoom-badge">{Math.round(zoom * 100)}%</span>
                  </div>

                  <div className="mob-canvas-opt-zoom-row">
                    <button
                      type="button"
                      className="mob-opt-btn"
                      onClick={() =>
                        updateZoom(Math.max(0.25, Number((zoomRef.current - 0.12).toFixed(2))))
                      }
                      aria-label="Zoom out"
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="mob-opt-btn mob-opt-fit"
                      onClick={() => {
                        fitRoadmapToScreen();
                        setIsCanvasInfoOpen(false);
                      }}
                    >
                      Fit Screen
                    </button>
                    <button
                      type="button"
                      className="mob-opt-btn"
                      onClick={() =>
                        updateZoom(Math.min(2.2, Number((zoomRef.current + 0.12).toFixed(2))))
                      }
                      aria-label="Zoom in"
                    >
                      +
                    </button>
                  </div>

                  <div className="mob-canvas-opt-actions">
                    <button
                      type="button"
                      className="mob-opt-action-btn mob-opt-export-btn"
                      onClick={openExportModal}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                      </svg>
                      <span>Export Image / PDF</span>
                    </button>

                    {selectedEdge && (
                      <button
                        type="button"
                        className="mob-opt-action-btn danger"
                        onClick={() => {
                          handleDisconnectSelectedEdge();
                          setIsCanvasInfoOpen(false);
                        }}
                      >
                        Disconnect Selected Link
                      </button>
                    )}
                  </div>

                  <div className="mob-canvas-tips-box">
                    <p className="mob-canvas-tips-title">TOUCH GESTURES &amp; TIPS</p>
                    <ul>
                      <li><strong>Show ports:</strong> Tap a node once to show all 8 connection circles</li>
                      <li><strong>Connect:</strong> Tap or drag any circle dot to a target node dot</li>
                      <li><strong>Edit node:</strong> Hold a node card (long-press) to edit details</li>
                      <li><strong>Move / Pan / Zoom:</strong> Drag card, drag grid, or pinch with 2 fingers</li>
                    </ul>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Create New Roadmap Modal */}
        {isNewMapModalOpen && (
          <div
            className="modal-overlay obs-modal-overlay"
            onClick={() => setIsNewMapModalOpen(false)}
          >
            <div
              className="modal-card obs-new-note-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="obs-modal-head">
                <div>
                  <p className="eyebrow">ROADMAP BLUEPRINT</p>
                  <h3>Create New Roadmap</h3>
                </div>
                <button
                  type="button"
                  className="obs-modal-close"
                  onClick={() => setIsNewMapModalOpen(false)}
                  aria-label="Close modal"
                >
                  ✕
                </button>
              </div>

              <div className="obs-new-note-form">
                <label className="obs-field-label">
                  Roadmap Title
                  <input
                    type="text"
                    className="obs-modal-input"
                    value={newMapTitle}
                    onChange={(e) => setNewMapTitle(e.target.value)}
                    placeholder="e.g. Mobile Launch Blueprint"
                  />
                </label>

                <label className="obs-field-label">
                  Description <span className="obs-optional-tag">(Optional)</span>
                  <textarea
                    rows={3}
                    className="obs-modal-textarea"
                    value={newMapDesc}
                    onChange={(e) => setNewMapDesc(e.target.value)}
                    placeholder="Outline the main milestones and execution path..."
                  />
                </label>
              </div>

              <div className="obs-modal-actions">
                <button
                  type="button"
                  className="quiet-button obs-modal-btn-cancel"
                  onClick={() => setIsNewMapModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary-button obs-modal-btn-submit"
                  onClick={handleCreateRoadmapSubmit}
                >
                  Create Roadmap
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Export Roadmap (PNG / PDF with Zoom & Framing Preview) Modal */}
        {isExportModalOpen && (
          <div
            className="modal-overlay obs-modal-overlay"
            onClick={() => setIsExportModalOpen(false)}
          >
            <div
              className="modal-card obs-new-note-modal mob-export-roadmap-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="obs-modal-head">
                <div>
                  <p className="eyebrow">EXPORT BLUEPRINT</p>
                  <h3>Save as Image or PDF</h3>
                </div>
                <button
                  type="button"
                  className="obs-modal-close"
                  onClick={() => setIsExportModalOpen(false)}
                  aria-label="Close modal"
                >
                  ✕
                </button>
              </div>

              <div className="mob-export-body">
                {/* Interactive Drag & Pinch Blank-Page Export Preview */}
                <div className="mob-export-canvas-stage">
                  <canvas
                    ref={exportPreviewCanvasRef}
                    className={`mob-export-preview-canvas ${exportAspect}`}
                    onTouchStart={handleExportPreviewTouchStart}
                    onTouchMove={handleExportPreviewTouchMove}
                    onTouchEnd={handleExportPreviewTouchEnd}
                    onMouseDown={handleExportPreviewMouseDown}
                    onMouseMove={handleExportPreviewMouseMove}
                    onMouseUp={handleExportPreviewTouchEnd}
                    onMouseLeave={handleExportPreviewTouchEnd}
                  />
                  <span className="mob-export-drag-hint">Drag or pinch to adjust view</span>
                </div>

                {/* Page Aspect + Fit Button */}
                <div className="obs-field-label">
                  Page Frame
                  <div className="mob-export-pill-row three">
                    <button
                      type="button"
                      className={`mob-export-pill ${exportAspect === 'landscape' ? 'active' : ''}`}
                      onClick={() => {
                        setExportAspect('landscape');
                        resetExportFit('landscape');
                      }}
                    >
                      Landscape
                    </button>
                    <button
                      type="button"
                      className={`mob-export-pill ${exportAspect === 'portrait' ? 'active' : ''}`}
                      onClick={() => {
                        setExportAspect('portrait');
                        resetExportFit('portrait');
                      }}
                    >
                      Portrait
                    </button>
                    <button
                      type="button"
                      className="mob-export-pill"
                      onClick={() => resetExportFit(exportAspect)}
                    >
                      Fit All
                    </button>
                  </div>
                </div>

                {/* Zoom Scale Slider */}
                <div className="obs-field-label">
                  <div className="mob-export-slider-head">
                    <span>Zoom Level</span>
                    <span className="mob-export-zoom-val">{Math.round(exportZoom * 100)}%</span>
                  </div>
                  <div className="mob-export-slider-row">
                    <button
                      type="button"
                      className="mob-export-step-btn"
                      onClick={() => adjustExportZoom(exportZoom - 0.12)}
                      aria-label="Zoom out preview"
                    >
                      −
                    </button>
                    <input
                      type="range"
                      min={25}
                      max={200}
                      step={5}
                      value={Math.round(exportZoom * 100)}
                      onChange={(e) => adjustExportZoom(Number(e.target.value) / 100)}
                      className="mob-export-range"
                    />
                    <button
                      type="button"
                      className="mob-export-step-btn"
                      onClick={() => adjustExportZoom(exportZoom + 0.12)}
                      aria-label="Zoom in preview"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Format & Blank Theme Row */}
                <div className="mob-export-dual-row">
                  <div className="obs-field-label">
                    Format
                    <div className="mob-export-pill-row two">
                      <button
                        type="button"
                        className={`mob-export-pill ${exportFormat === 'png' ? 'active' : ''}`}
                        onClick={() => setExportFormat('png')}
                      >
                        PNG Image
                      </button>
                      <button
                        type="button"
                        className={`mob-export-pill ${exportFormat === 'pdf' ? 'active' : ''}`}
                        onClick={() => setExportFormat('pdf')}
                      >
                        PDF
                      </button>
                    </div>
                  </div>

                  <div className="obs-field-label">
                    Background
                    <div className="mob-export-pill-row two">
                      <button
                        type="button"
                        className={`mob-export-pill ${exportTheme === 'light' ? 'active' : ''}`}
                        onClick={() => setExportTheme('light')}
                      >
                        Light
                      </button>
                      <button
                        type="button"
                        className={`mob-export-pill ${exportTheme === 'dark' ? 'active' : ''}`}
                        onClick={() => setExportTheme('dark')}
                      >
                        Dark
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="obs-modal-actions">
                <button
                  type="button"
                  className="quiet-button obs-modal-btn-cancel"
                  onClick={() => setIsExportModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary-button obs-modal-btn-submit"
                  onClick={handleConfirmExport}
                  disabled={isExporting}
                >
                  {isExporting
                    ? 'Exporting...'
                    : exportFormat === 'pdf'
                    ? 'Export PDF'
                    : 'Export Image'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Edit Node Modal */}
        {editingNode && (
          <NodeEditorModal
            node={editingNode}
            allNodes={map.nodes}
            onSave={handleSaveNode}
            onDelete={handleDeleteNode}
            onClose={() => setEditingNode(null)}
            onShowDialog={onShowDialog}
            isMobile={isMobile}
          />
        )}
      </div>
    );
  }

  // =========================================================
  // DESKTOP PC ROADMAP UI (UNCHANGED)
  // =========================================================
  return (
    <div className="roadmap-container">
      {/* Selector & Roadmap Control Bar */}
      <div className="roadmap-selector-bar">
        <div className="selector-group">
          <label>Select Roadmap:</label>
          <div className="custom-roadmap-dropdown" ref={dropdownRef}>
            <button
              type="button"
              className={`roadmap-dropdown-trigger ${isDropdownOpen ? 'open' : ''}`}
              onClick={() => setIsDropdownOpen((prev) => !prev)}
            >
              <span>{map.title}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            {isDropdownOpen && (
              <div className="roadmap-dropdown-menu">
                {maps.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`roadmap-dropdown-item ${m.id === map.id ? 'active' : ''}`}
                    onClick={() => {
                      onSelectMap(m.id);
                      setIsDropdownOpen(false);
                    }}
                  >
                    <span>{m.title}</span>
                    {m.id === map.id && <span className="check-icon">✓</span>}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button type="button" className="quiet-button" onClick={() => onCreateMap()}>
            + New Roadmap
          </button>

          <button
            type="button"
            className="quiet-button danger"
            onClick={() => onDeleteMap(map.id)}
          >
            🗑 Delete Roadmap
          </button>
        </div>
      </div>

      {/* Title & Description Editor */}
      <section className="panel roadmap-meta-panel">
        <input
          type="text"
          className="roadmap-title-input"
          value={map.title}
          onChange={(e) => onUpdateMap({ title: e.target.value })}
          placeholder="Roadmap Title..."
        />
        <textarea
          className="roadmap-desc-input"
          value={map.description}
          onChange={(e) => onUpdateMap({ description: e.target.value })}
          placeholder="Describe the workflow, milestones, and delivery path..."
        />
      </section>

      {/* Main Blueprint Canvas Host */}
      <section className="graph-shell">
        <header className="canvas-header">
          <div>
            <p className="eyebrow">BLUEPRINT CANVAS · SINGLE-CLICK FLOW</p>
            <h2>{map.title}</h2>
          </div>

          <div className="canvas-actions">
            {connectSource ? (
              <span className="connect-indicator">
                ⚡ Move mouse &amp; click target port to connect (Esc to cancel)
              </span>
            ) : (
              <span className="instruction-text">
                Click port dot ONCE to extend line · Click target port to connect
              </span>
            )}

            {selectedEdge && (
              <button
                type="button"
                className="quiet-button danger-pill"
                onClick={handleDisconnectSelectedEdge}
              >
                Disconnect Link
              </button>
            )}

            <button
              type="button"
              className={`action-pill ${connectSource ? 'active' : ''}`}
              onClick={() =>
                setConnectSource(
                  connectSource
                    ? null
                    : map.nodes[0]
                    ? { nodeId: map.nodes[0].id, side: 'right' }
                    : null
                )
              }
            >
              {connectSource ? 'Cancel Connect' : 'Connect Nodes'}
            </button>

            <div className="zoom-controls">
              <button
                type="button"
                onClick={() =>
                  updateZoom(Math.max(0.4, Number((zoomRef.current - 0.1).toFixed(2))))
                }
              >
                −
              </button>
              <button type="button" onClick={handleResetCanvas}>
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() =>
                  updateZoom(Math.min(2.0, Number((zoomRef.current + 0.1).toFixed(2))))
                }
              >
                +
              </button>
            </div>

            <button type="button" className="primary-button" onClick={handleAddNode}>
              Add Node +
            </button>
          </div>
        </header>

        <div
          ref={canvasRef}
          className={`canvas ${isPanning ? 'panning' : ''}`}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleCanvasMouseMove}
          onMouseUp={handleCanvasMouseUp}
          onMouseLeave={handleCanvasMouseUp}
          onTouchStart={handleTouchStartCanvas}
          onTouchMove={handleTouchMoveCanvas}
          onTouchEnd={handleTouchEndCanvas}
          onWheel={handleWheel}
        >
          {renderCanvasContent()}
        </div>
      </section>

      <p className="page-caption">
        <strong>Canvas Tip:</strong> Click any port dot ONCE to extend a line to your cursor (no mouse holding required). Click target port to lock connection. Press Esc or click background to cancel.
      </p>

      {/* Edit Node Modal */}
      {editingNode && (
        <NodeEditorModal
          node={editingNode}
          allNodes={map.nodes}
          onSave={handleSaveNode}
          onDelete={handleDeleteNode}
          onClose={() => setEditingNode(null)}
          onShowDialog={onShowDialog}
        />
      )}
    </div>
  );
}
