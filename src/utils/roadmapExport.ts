import { RoadmapMap, RoadmapNode, PortPosition, NodeStatus } from '../types';

export type RoadmapExportAspect = 'landscape' | 'portrait';
export type RoadmapExportFormat = 'png' | 'pdf';
export type RoadmapExportTheme = 'light' | 'dark';

export interface RoadmapExportOptions {
  aspect: RoadmapExportAspect;
  zoom: number;
  pan: { x: number; y: number };
  theme: RoadmapExportTheme;
  resolutionScale?: number;
}

const NODE_WIDTH = 240;
const NODE_HEIGHT = 156;
const HEADER_HEIGHT = 76;

export function getExportFrameDimensions(aspect: RoadmapExportAspect) {
  if (aspect === 'portrait') {
    return { frameW: 760, frameH: 1020, headerH: HEADER_HEIGHT };
  }
  return { frameW: 1040, frameH: 660, headerH: HEADER_HEIGHT };
}

export function computeFitExportTransform(
  map: RoadmapMap,
  aspect: RoadmapExportAspect
): { zoom: number; pan: { x: number; y: number } } {
  const { frameW, frameH, headerH } = getExportFrameDimensions(aspect);
  const bodyH = frameH - headerH;

  if (map.nodes.length === 0) {
    return { zoom: 0.9, pan: { x: 80, y: 60 } };
  }

  const minX = Math.min(...map.nodes.map((n) => n.x));
  const minY = Math.min(...map.nodes.map((n) => n.y));
  const maxX = Math.max(...map.nodes.map((n) => n.x + NODE_WIDTH));
  const maxY = Math.max(...map.nodes.map((n) => n.y + NODE_HEIGHT));

  const contentW = Math.max(NODE_WIDTH, maxX - minX);
  const contentH = Math.max(NODE_HEIGHT, maxY - minY);

  const availW = Math.max(180, frameW - 96);
  const availH = Math.max(180, bodyH - 72);

  const fitZoom = Math.min(
    1.15,
    Math.max(0.28, Number(Math.min(availW / contentW, availH / contentH).toFixed(3)))
  );

  const panX = (frameW - contentW * fitZoom) / 2 - minX * fitZoom;
  const panY = (bodyH - contentH * fitZoom) / 2 - minY * fitZoom;

  return { zoom: fitZoom, pan: { x: panX, y: panY } };
}

function getPortCoords(node: RoadmapNode, side: PortPosition) {
  switch (side) {
    case 'top-left':
      return { x: node.x, y: node.y };
    case 'top':
      return { x: node.x + NODE_WIDTH / 2, y: node.y };
    case 'top-right':
      return { x: node.x + NODE_WIDTH, y: node.y };
    case 'right':
      return { x: node.x + NODE_WIDTH, y: node.y + NODE_HEIGHT / 2 };
    case 'bottom-right':
      return { x: node.x + NODE_WIDTH, y: node.y + NODE_HEIGHT };
    case 'bottom':
      return { x: node.x + NODE_WIDTH / 2, y: node.y + NODE_HEIGHT };
    case 'bottom-left':
      return { x: node.x, y: node.y + NODE_HEIGHT };
    case 'left':
    default:
      return { x: node.x, y: node.y + NODE_HEIGHT / 2 };
  }
}

function getPortOutwardVector(side: PortPosition) {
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
}

function getStatusAccent(state: NodeStatus): string {
  if (state === 'complete') return '#4d8c65';
  if (state === 'progress') return '#d99b26';
  return '#d9534f';
}

function getStatusLabel(state: NodeStatus): string {
  if (state === 'complete') return 'COMPLETED';
  if (state === 'progress') return 'IN PROGRESS';
  return 'PENDING';
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(word);
        current = '';
      }
      if (lines.length === maxLines) {
        const lastIdx = maxLines - 1;
        let last = lines[lastIdx];
        while (ctx.measureText(`${last}...`).width > maxWidth && last.length > 1) {
          last = last.slice(0, -1);
        }
        lines[lastIdx] = `${last}...`;
        return lines;
      }
    }
  }

  if (current) {
    if (lines.length >= maxLines) {
      let last = lines[maxLines - 1];
      while (ctx.measureText(`${last}...`).width > maxWidth && last.length > 1) {
        last = last.slice(0, -1);
      }
      lines[maxLines - 1] = `${last}...`;
    } else {
      lines.push(current);
    }
  }
  return lines;
}

/**
 * Draws the roadmap cleanly on a pure blank document background (no editor dot-grid or canvas chrome).
 */
export function drawRoadmapExportToCanvas(
  canvas: HTMLCanvasElement,
  map: RoadmapMap,
  options: RoadmapExportOptions
) {
  const { frameW, frameH, headerH } = getExportFrameDimensions(options.aspect);
  const scale = options.resolutionScale ?? 2;

  const outW = Math.round(frameW * scale);
  const outH = Math.round(frameH * scale);
  if (canvas.width !== outW || canvas.height !== outH) {
    canvas.width = outW;
    canvas.height = outH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isDark = options.theme === 'dark';
  const palette = isDark
    ? {
        bg: '#161412',
        paper: '#221f1b',
        ink: '#eee7db',
        quiet: '#9e9689',
        line: '#34302a',
        wire: '#9e968a',
        wireCasing: '#161412',
        pinFill: '#221f1b',
        badgeBg: '#191714',
        accent: '#d97757'
      }
    : {
        bg: '#ffffff',
        paper: '#fbfaf7',
        ink: '#1d1a16',
        quiet: '#676159',
        line: '#dfd9cc',
        wire: '#6d665d',
        wireCasing: '#ffffff',
        pinFill: '#ffffff',
        badgeBg: '#f2eee4',
        accent: '#933e2d'
      };

  // Pure blank page background
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, outW, outH);

  ctx.save();
  ctx.scale(scale, scale);

  // Diagram body area (clipped cleanly below header)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, headerH, frameW, frameH - headerH);
  ctx.clip();

  ctx.translate(options.pan.x, headerH + options.pan.y);
  ctx.scale(options.zoom, options.zoom);

  // 1. Blueprint Connections
  for (const source of map.nodes) {
    const links = source.links || [];
    links.forEach((link, linkIdx) => {
      const targetId = typeof link === 'string' ? link : link.targetId;
      const target = map.nodes.find((n) => n.id === targetId);
      if (!target) return;

      const sSide: PortPosition = typeof link === 'string' ? 'right' : link.sourceSide || 'right';
      const tSide: PortPosition = typeof link === 'string' ? 'left' : link.targetSide || 'left';

      const p1 = getPortCoords(source, sSide);
      const p2 = getPortCoords(target, tSide);

      const v1 = getPortOutwardVector(sSide);
      const v2 = getPortOutwardVector(tSide);

      const endX = p2.x + v2.dx * 7.5;
      const endY = p2.y + v2.dy * 7.5;

      const dist = Math.hypot(endX - p1.x, endY - p1.y);
      const handle = Math.max(46, Math.min(180, dist * 0.46));

      const laneOffset =
        links.length > 1 ? (linkIdx - (links.length - 1) / 2) * 14 : 0;
      const nx = dist > 1 ? -(endY - p1.y) / dist : 0;
      const ny = dist > 1 ? (endX - p1.x) / dist : 1;

      const cx1 = p1.x + v1.dx * handle + nx * laneOffset;
      const cy1 = p1.y + v1.dy * handle + ny * laneOffset;
      const cx2 = endX + v2.dx * handle + nx * laneOffset;
      const cy2 = endY + v2.dy * handle + ny * laneOffset;

      // Clean background halo so crossing lines stay crisp
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.bezierCurveTo(cx1, cy1, cx2, cy2, endX, endY);
      ctx.strokeStyle = palette.wireCasing;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Foreground wire
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.bezierCurveTo(cx1, cy1, cx2, cy2, endX, endY);
      ctx.strokeStyle = palette.wire;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Tapered arrowhead kissing target socket
      const tangentX = endX - cx2;
      const tangentY = endY - cy2;
      const angle =
        Math.hypot(tangentX, tangentY) > 0.5
          ? Math.atan2(tangentY, tangentX)
          : Math.atan2(-v2.dy, -v2.dx);

      ctx.save();
      ctx.translate(endX, endY);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.lineTo(-5.5, -4);
      ctx.lineTo(-3.2, 0);
      ctx.lineTo(-5.5, 4);
      ctx.closePath();
      ctx.fillStyle = palette.wire;
      ctx.fill();
      ctx.restore();

      // Socket anchor dots
      [p1, p2].forEach((pt) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = palette.pinFill;
        ctx.fill();
        ctx.lineWidth = 2.1;
        ctx.strokeStyle = palette.wire;
        ctx.stroke();
      });
    });
  }

  // 2. Node Cards
  map.nodes.forEach((node, index) => {
    const nx = node.x;
    const ny = node.y;
    const statusColor = getStatusAccent(node.state);

    ctx.save();
    ctx.shadowColor = isDark ? 'rgba(0,0,0,0.42)' : 'rgba(20,16,12,0.08)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;

    drawRoundedRect(ctx, nx, ny, NODE_WIDTH, NODE_HEIGHT, 8);
    ctx.fillStyle = palette.paper;
    ctx.fill();
    ctx.restore();

    drawRoundedRect(ctx, nx, ny, NODE_WIDTH, NODE_HEIGHT, 8);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = palette.line;
    ctx.stroke();

    // Top status stripe
    ctx.save();
    drawRoundedRect(ctx, nx, ny, NODE_WIDTH, NODE_HEIGHT, 8);
    ctx.clip();
    ctx.fillStyle = statusColor;
    ctx.fillRect(nx, ny, NODE_WIDTH, 4);
    ctx.restore();

    // Index badge
    const badgeLabel = `#${index + 1}`;
    ctx.font = '700 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const badgeW = Math.max(26, ctx.measureText(badgeLabel).width + 12);
    drawRoundedRect(ctx, nx + 16, ny + 14, badgeW, 18, 4);
    ctx.fillStyle = palette.badgeBg;
    ctx.fill();
    ctx.fillStyle = palette.quiet;
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeLabel, nx + 22, ny + 23);

    // Status dots top-right
    const dotDefs: { status: NodeStatus; color: string; cx: number }[] = [
      { status: 'pending', color: '#d9534f', cx: nx + NODE_WIDTH - 64 },
      { status: 'progress', color: '#d99b26', cx: nx + NODE_WIDTH - 42 },
      { status: 'complete', color: '#4d8c65', cx: nx + NODE_WIDTH - 20 }
    ];
    for (const d of dotDefs) {
      const cy = ny + 23;
      if (node.state === d.status) {
        ctx.beginPath();
        ctx.arc(d.cx, cy, 9.5, 0, Math.PI * 2);
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(d.cx, cy, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = d.color;
      ctx.fill();
    }

    // Node Title
    ctx.fillStyle = palette.ink;
    ctx.font = '700 14.5px Georgia, serif';
    ctx.textBaseline = 'top';
    const titleLines = wrapLines(ctx, node.title || `Node ${index + 1}`, NODE_WIDTH - 32, 1);
    if (titleLines[0]) {
      ctx.fillText(titleLines[0], nx + 16, ny + 44);
    }

    // Node Detail
    ctx.fillStyle = palette.quiet;
    ctx.font = '400 11.8px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const detailLines = wrapLines(ctx, node.detail || '', NODE_WIDTH - 32, 2);
    detailLines.forEach((line, li) => {
      ctx.fillText(line, nx + 16, ny + 68 + li * 16.5);
    });

    // Footer divider & status text
    ctx.beginPath();
    ctx.moveTo(nx + 16, ny + NODE_HEIGHT - 32);
    ctx.lineTo(nx + NODE_WIDTH - 16, ny + NODE_HEIGHT - 32);
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = statusColor;
    ctx.font = '700 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(getStatusLabel(node.state), nx + 16, ny + NODE_HEIGHT - 17);
  });

  ctx.restore(); // end diagram clip

  // Clean document title typography on blank canvas (no shaded header bar)
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, frameW, headerH);

  const headerPadX = 28;
  ctx.fillStyle = palette.ink;
  ctx.font = '700 22px Georgia, serif';
  ctx.textBaseline = 'top';
  const mapTitleLines = wrapLines(ctx, map.title || 'Untitled Roadmap', frameW - headerPadX * 2 - 110, 1);
  ctx.fillText(mapTitleLines[0] || 'Roadmap', headerPadX, 16);

  // Subtle right-aligned count label
  ctx.save();
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.quiet;
  ctx.font = '700 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    `${map.nodes.length} ${map.nodes.length === 1 ? 'MILESTONE' : 'MILESTONES'}`,
    frameW - headerPadX,
    22
  );
  ctx.restore();

  if (map.description) {
    ctx.fillStyle = palette.quiet;
    ctx.font = '400 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const mapDescLines = wrapLines(ctx, map.description, frameW - headerPadX * 2, 1);
    if (mapDescLines[0]) {
      ctx.fillText(mapDescLines[0], headerPadX, 45);
    }
  }

  ctx.beginPath();
  ctx.moveTo(headerPadX, headerH - 1);
  ctx.lineTo(frameW - headerPadX, headerH - 1);
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.restore();
}

export function renderRoadmapToCanvas(
  map: RoadmapMap,
  options: RoadmapExportOptions
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  drawRoadmapExportToCanvas(canvas, map, options);
  return canvas;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Generates a valid single-page PDF 1.4 embedding the rendered roadmap JPEG image.
 */
export function canvasToPdfDataUrl(canvas: HTMLCanvasElement): string {
  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.95);
  const imgBytes = dataUrlToBytes(jpegDataUrl);

  const imgW = canvas.width;
  const imgH = canvas.height;
  const pageW = 792;
  const pageH = Math.max(240, Math.round((792 * imgH) / Math.max(1, imgW)));

  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let cursor = 0;

  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    cursor += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    cursor += b.length;
  };

  pushStr('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));

  offsets.push(cursor);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets.push(cursor);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  offsets.push(cursor);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  offsets.push(cursor);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`
  );
  pushBytes(imgBytes);
  pushStr('\nendstream\nendobj\n');

  const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
  offsets.push(cursor);
  pushStr(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

  const xrefOffset = cursor;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Uint8Array(totalLen);
  let writePos = 0;
  for (const c of chunks) {
    merged.set(c, writePos);
    writePos += c.length;
  }

  return `data:application/pdf;base64,${uint8ToBase64(merged)}`;
}
