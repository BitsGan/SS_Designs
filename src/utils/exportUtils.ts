import { CanvasElement, ProjectMetadata, RoomType } from '../types';

export interface BOQItem {
  category: string;
  item: string;
  quantity: number;
  unit: string;
  rate: number;
  total: number;
}

export interface BOQReport {
  totalAreaM2: number;
  totalAreaSqFt: number;
  totalWallLinearM: number;
  roomsCount: number;
  doorsCount: number;
  windowsCount: number;
  currency: string;
  items: BOQItem[];
  grandTotal: number;
}

export interface VastuReport {
  overallScore: number; // 0 - 100
  verdict: string;
  checks: Array<{
    item: string;
    zone: string;
    idealZone: string;
    status: 'optimal' | 'acceptable' | 'warning';
    recommendation: string;
  }>;
}

// Pixel to real world scale: 20px = 1.0 meter (or 1px = 0.05m)
const PX_TO_M = 0.05;

// Calculate Bill of Quantities and cost estimations
export function calculateBOQ(elements: CanvasElement[], currency = '$', ratePerM2 = 1250): BOQReport {
  let totalAreaM2 = 0;
  let totalWallLinearM = 0;
  let doorsCount = 0;
  let windowsCount = 0;
  let roomsCount = 0;

  elements.forEach((el) => {
    if (el.type === 'room' && el.x2 !== undefined && el.y2 !== undefined) {
      roomsCount++;
      const wM = Math.abs(el.x2 - el.x1) * PX_TO_M;
      const hM = Math.abs(el.y2 - el.y1) * PX_TO_M;
      totalAreaM2 += wM * hM;
      totalWallLinearM += 2 * (wM + hM);
    } else if (el.type === 'wall' && el.x2 !== undefined && el.y2 !== undefined) {
      const lenM = Math.hypot(el.x2 - el.x1, el.y2 - el.y1) * PX_TO_M;
      totalWallLinearM += lenM;
    } else if (el.type === 'door') {
      doorsCount++;
    } else if (el.type === 'window') {
      windowsCount++;
    }
  });

  const totalAreaSqFt = totalAreaM2 * 10.7639;
  const rateScale = Math.max(0.1, ratePerM2 / 1250);
  const scaledRate = (base: number) => Math.round(base * rateScale);

  // Generate breakdown items
  const items: BOQItem[] = [
    {
      category: 'Substructure & Foundation',
      item: 'Reinforced Concrete Slab & Footings',
      quantity: Math.round(totalAreaM2 * 10) / 10,
      unit: 'm²',
      rate: scaledRate(180),
      total: Math.round(totalAreaM2 * scaledRate(180)),
    },
    {
      category: 'Superstructure & Walls',
      item: 'Structural Brickwork / Steel Stud Wall Framing',
      quantity: Math.round(totalWallLinearM * 2.8 * 10) / 10, // 2.8m ceiling height
      unit: 'm²',
      rate: scaledRate(95),
      total: Math.round(totalWallLinearM * 2.8 * scaledRate(95)),
    },
    {
      category: 'Fenestration',
      item: 'Solid Core Acoustic Doors & Architectural Hardware',
      quantity: Math.max(1, doorsCount),
      unit: 'sets',
      rate: scaledRate(420),
      total: Math.max(1, doorsCount) * scaledRate(420),
    },
    {
      category: 'Fenestration',
      item: 'Double-Glazed Low-E Thermal Windows',
      quantity: Math.max(1, windowsCount),
      unit: 'units',
      rate: scaledRate(550),
      total: Math.max(1, windowsCount) * scaledRate(550),
    },
    {
      category: 'Interior Finishes',
      item: 'Premium Porcelain Tile & Hardwood Flooring',
      quantity: Math.round(totalAreaM2 * 10) / 10,
      unit: 'm²',
      rate: scaledRate(110),
      total: Math.round(totalAreaM2 * scaledRate(110)),
    },
    {
      category: 'Interior Finishes',
      item: 'Drywall, Skim Coating & Zero-VOC Architectural Paint',
      quantity: Math.round(totalWallLinearM * 2.8 * 2 * 10) / 10, // both sides
      unit: 'm²',
      rate: scaledRate(38),
      total: Math.round(totalWallLinearM * 2.8 * 2 * scaledRate(38)),
    },
    {
      category: 'MEP Services',
      item: 'Electrical Wiring, Recessed LED Fixtures & Distribution',
      quantity: Math.round(totalAreaM2 * 10) / 10,
      unit: 'm²',
      rate: scaledRate(85),
      total: Math.round(totalAreaM2 * scaledRate(85)),
    },
    {
      category: 'MEP Services',
      item: 'Plumbing Supply, Drainage & Sanitary Rough-Ins',
      quantity: Math.max(1, roomsCount),
      unit: 'zones',
      rate: scaledRate(850),
      total: Math.max(1, roomsCount) * scaledRate(850),
    },
  ];

  const grandTotal = items.reduce((sum, it) => sum + it.total, 0);

  return {
    totalAreaM2: Math.round(totalAreaM2 * 10) / 10,
    totalAreaSqFt: Math.round(totalAreaSqFt),
    totalWallLinearM: Math.round(totalWallLinearM * 10) / 10,
    roomsCount,
    doorsCount,
    windowsCount,
    currency,
    items,
    grandTotal,
  };
}

// Vastu Shastra & Architectural Compliance Analysis
// `northAngleDeg` is how far north is turned clockwise from the top of the plan (the plot setting)
export function analyzeVastu(elements: CanvasElement[], northAngleDeg = 0): VastuReport {
  const rooms = elements.filter((el) => el.type === 'room');
  if (rooms.length === 0) {
    return {
      overallScore: 50,
      verdict: 'Insufficient room elements drafted to perform compliance analysis.',
      checks: [],
    };
  }

  // Calculate bounding box of the floor plan to determine zones (NW, N, NE, W, Center, E, SW, S, SE)
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  rooms.forEach((r) => {
    minX = Math.min(minX, r.x1, r.x2 ?? r.x1);
    minY = Math.min(minY, r.y1, r.y2 ?? r.y1);
    maxX = Math.max(maxX, r.x1, r.x2 ?? r.x1);
    maxY = Math.max(maxY, r.y1, r.y2 ?? r.y1);
  });

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);

  const getZone = (cx: number, cy: number): string => {
    // Offset from the middle of the plan, turned so that "up" is true north
    const dx = (cx - minX) / spanX - 0.5;
    const dy = (cy - minY) / spanY - 0.5;
    const angle = (northAngleDeg * Math.PI) / 180;
    const rx = 0.5 + dx * Math.cos(angle) + dy * Math.sin(angle);
    const ry = 0.5 - dx * Math.sin(angle) + dy * Math.cos(angle);

    // After turning: top = North, bottom = South, left = West, right = East
    const isNorth = ry < 0.35;
    const isSouth = ry > 0.65;
    const isWest = rx < 0.35;
    const isEast = rx > 0.65;

    if (isNorth && isEast) return 'North-East (Ishanya)';
    if (isNorth && isWest) return 'North-West (Vayavya)';
    if (isSouth && isEast) return 'South-East (Agneya)';
    if (isSouth && isWest) return 'South-West (Nairutya)';
    if (isNorth) return 'North (Kubera)';
    if (isSouth) return 'South (Yama)';
    if (isEast) return 'East (Indra)';
    if (isWest) return 'West (Varuna)';
    return 'Brahmasthan (Central Zone)';
  };

  const checks: VastuReport['checks'] = [];
  let scorePoints = 0;
  let totalEvaluated = 0;

  rooms.forEach((r) => {
    const cx = (r.x1 + (r.x2 ?? r.x1)) / 2;
    const cy = (r.y1 + (r.y2 ?? r.y1)) / 2;
    const currentZone = getZone(cx, cy);
    const type = r.roomType || 'bedroom';
    const label = r.label || type.toUpperCase();

    if (type === 'bedroom') {
      totalEvaluated++;
      const isSW = currentZone.includes('South-West') || currentZone.includes('South') || currentZone.includes('West');
      if (isSW) {
        scorePoints += 100;
        checks.push({
          item: `${label}`,
          zone: currentZone,
          idealZone: 'South-West (Nairutya)',
          status: 'optimal',
          recommendation: 'Optimal placement for master sleeping quarters promoting stability and rest.',
        });
      } else {
        scorePoints += 60;
        checks.push({
          item: `${label}`,
          zone: currentZone,
          idealZone: 'South-West (Nairutya)',
          status: 'acceptable',
          recommendation: 'Position bed headboard towards South/East to optimize energy flow.',
        });
      }
    } else if (type === 'kitchen') {
      totalEvaluated++;
      const isSE = currentZone.includes('South-East') || currentZone.includes('North-West');
      if (isSE) {
        scorePoints += 100;
        checks.push({
          item: `${label}`,
          zone: currentZone,
          idealZone: 'South-East (Agneya / Fire)',
          status: 'optimal',
          recommendation: 'Flawless fire zone placement for stove and culinary activities.',
        });
      } else {
        scorePoints += 45;
        checks.push({
          item: `${label}`,
          zone: currentZone,
          idealZone: 'South-East (Agneya)',
          status: 'warning',
          recommendation: 'Ensure cooking range faces East and sink is placed in North-East corner of kitchen.',
        });
      }
    } else if (type === 'living') {
      totalEvaluated++;
      const isNE = currentZone.includes('North') || currentZone.includes('East') || currentZone.includes('Central');
      if (isNE) {
        scorePoints += 100;
        checks.push({
          item: `${label}`,
          zone: currentZone,
          idealZone: 'North / East / Central',
          status: 'optimal',
          recommendation: 'Excellent daylight exposure and social welcoming energy.',
        });
      } else {
        scorePoints += 70;
        checks.push({
          item: `${label}`,
          zone: currentZone,
          idealZone: 'North / East',
          status: 'acceptable',
          recommendation: 'Keep heavier furniture on South/West perimeter of living area.',
        });
      }
    } else if (type === 'bathroom') {
      totalEvaluated++;
      const isNW_W = currentZone.includes('North-West') || currentZone.includes('West') || currentZone.includes('South');
      if (isNW_W) {
        scorePoints += 100;
        checks.push({
          item: `${label}`,
          zone: currentZone,
          idealZone: 'North-West (Vayavya) / West',
          status: 'optimal',
          recommendation: 'Compliant sanitary drainage location away from sacred North-East zone.',
        });
      } else {
        scorePoints += 30;
        checks.push({
          item: `${label}`,
          zone: currentZone,
          idealZone: 'North-West / West',
          status: 'warning',
          recommendation: 'Avoid placing water closets directly in North-East or South-West corners.',
        });
      }
    } else if (type === 'pool') {
      totalEvaluated++;
      const isNE = currentZone.includes('North-East') || currentZone.includes('East') || currentZone.includes('North');
      if (isNE) {
        scorePoints += 100;
        checks.push({
          item: `${label}`,
          zone: currentZone,
          idealZone: 'North-East (Water Element)',
          status: 'optimal',
          recommendation: 'Harmonious water placement enhancing vitality and positive influx.',
        });
      } else {
        scorePoints += 60;
        checks.push({
          item: `${label}`,
          zone: currentZone,
          idealZone: 'North-East / North',
          status: 'acceptable',
          recommendation: 'Water body in current zone acceptable with proper peripheral green shielding.',
        });
      }
    }
  });

  const overallScore = totalEvaluated > 0 ? Math.round(scorePoints / totalEvaluated) : 75;
  const verdict =
    overallScore >= 85
      ? 'Exceptional Architectural Harmony — Highly compliant with Vastu Shastra & IRC spatial principles.'
      : overallScore >= 65
      ? 'Good Spatial Balance — Minor refinements to zone alignments recommended for peak compliance.'
      : 'Moderate Compliance — Consider realigning wet zones (kitchen/bath) and primary suites.';

  return {
    overallScore,
    verdict,
    checks,
  };
}

// Room names such as "KITCHEN & DINING" must be escaped, or the SVG file will not open
const escapeXml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Generate SVG string for CAD/Vector export
export function exportToSVG(elements: CanvasElement[], metadata: ProjectMetadata): string {
  let minX = 0, minY = 0, maxX = 1200, maxY = 800;

  if (elements.length > 0) {
    // Polygons and freehand strokes keep their shape in `points`
    const pts = elements.flatMap((e) =>
      e.points?.length ? e.points : [{ x: e.x1, y: e.y1 }, { x: e.x2 ?? e.x1, y: e.y2 ?? e.y1 }]
    );
    minX = Math.min(...pts.map((p) => p.x)) - 80;
    minY = Math.min(...pts.map((p) => p.y)) - 80;
    maxX = Math.max(...pts.map((p) => p.x)) + 80;
    maxY = Math.max(...pts.map((p) => p.y)) + 140;
  }

  const w = Math.max(600, maxX - minX);
  const h = Math.max(400, maxY - minY);

  let svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <style>
      .bg { fill: #0b1528; }
      .grid { stroke: rgba(79,195,247,0.1); stroke-width: 0.5; }
      .room { fill: rgba(79,195,247,0.06); stroke: #4fc3f7; stroke-width: 2.5; }
      .wall { stroke: #f59e0b; stroke-width: 3.5; stroke-linecap: square; }
      .door { stroke: #f59e0b; stroke-width: 2; fill: none; }
      .window { stroke: #10b981; stroke-width: 3; }
      .furniture { stroke: #a78bfa; stroke-width: 1.5; fill: rgba(167,139,250,0.1); }
      .pool { fill: rgba(6,182,212,0.35); stroke: #06b6d4; stroke-width: 2.5; }
      .shape { stroke: #4fc3f7; stroke-width: 2; fill: none; }
      .arrowhead { fill: #4fc3f7; }
      .dim { stroke: #f59e0b; stroke-width: 1; stroke-dasharray: 4,4; }
      .text-title { font-family: 'DM Mono', monospace; font-size: 11px; fill: #4fc3f7; font-weight: bold; }
      .text-label { font-family: 'DM Sans', sans-serif; font-size: 10px; fill: #e2e8f0; }
      .text-dim { font-family: 'DM Mono', monospace; font-size: 9px; fill: #f59e0b; }
      .titleblock { fill: #0a0e17; stroke: #1e3a5f; stroke-width: 1.5; }
    </style>
  </defs>

  <rect x="${minX}" y="${minY}" width="${w}" height="${h}" class="bg" />
`;

  // Rooms first, so that doors, windows and furniture sit on top of them
  const ordered = [...elements].sort((a, b) => Number(b.type === 'room') - Number(a.type === 'room'));

  ordered.forEach((el) => {
    if (el.type === 'text') {
      if (el.label) svg += `  <text x="${el.x1}" y="${el.y1}" class="text-label">${escapeXml(el.label)}</text>\n`;
      return;
    }
    if (el.type === 'poly' || el.type === 'freehand') {
      if (!el.points?.length) return;
      const list = el.points.map((p) => `${p.x},${p.y}`).join(' ');
      const tag = el.type === 'poly' && el.closed ? 'polygon' : 'polyline';
      svg += `  <${tag} points="${list}" class="shape" />\n`;
      return;
    }
    if (el.x2 === undefined || el.y2 === undefined) return;

    const x = Math.min(el.x1, el.x2);
    const y = Math.min(el.y1, el.y2);
    const width = Math.abs(el.x2 - el.x1);
    const height = Math.abs(el.y2 - el.y1);
    const box = `x="${x}" y="${y}" width="${width}" height="${height}"`;
    const ends = `x1="${el.x1}" y1="${el.y1}" x2="${el.x2}" y2="${el.y2}"`;
    const dx = el.x2 - el.x1;
    const dy = el.y2 - el.y1;
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;

    switch (el.type) {
      case 'room':
        svg += `  <rect ${box} class="room" />\n`;
        if (el.label) {
          const area = Math.round(width * PX_TO_M * height * PX_TO_M * 10) / 10;
          svg += `  <text x="${x + 8}" y="${y + height - 20}" class="text-title">${escapeXml(el.label)}</text>\n`;
          svg += `  <text x="${x + 8}" y="${y + height - 8}" class="text-dim">${area} m²</text>\n`;
        }
        break;
      case 'pool':
        svg += `  <rect ${box} class="pool" />\n`;
        svg += `  <text x="${x + width / 2}" y="${y + height / 2}" text-anchor="middle" class="text-title">${escapeXml(el.label || 'SWIMMING POOL')}</text>\n`;
        break;
      case 'wall':
        svg += `  <line ${ends} class="wall" />\n`;
        break;
      case 'door': {
        const len = Math.max(12, Math.hypot(dx, dy));
        svg += `  <path d="M 0 0 L 0 ${-len} A ${len} ${len} 0 0 1 ${len} 0" transform="translate(${el.x1} ${el.y1}) rotate(${angle})" class="door" />\n`;
        break;
      }
      case 'window':
        svg += `  <line ${ends} class="window" />\n`;
        break;
      case 'furniture':
        svg += `  <rect ${box} rx="3" class="furniture" />\n`;
        break;
      case 'stair':
        svg += `  <rect ${box} class="shape" />\n`;
        for (let i = 1; i < 8; i++) {
          const step = y + (height / 8) * i;
          svg += `  <line x1="${x}" y1="${step}" x2="${x + width}" y2="${step}" class="shape" />\n`;
        }
        break;
      case 'circle':
        svg += `  <ellipse cx="${x + width / 2}" cy="${y + height / 2}" rx="${Math.max(6, width / 2)}" ry="${Math.max(6, height / 2)}" class="shape" />\n`;
        break;
      case 'column': {
        const cw = Math.max(12, width);
        const ch = Math.max(12, height);
        svg += `  <path d="M ${x} ${y} h ${cw} v ${ch} h ${-cw} z l ${cw} ${ch} M ${x + cw} ${y} l ${-cw} ${ch}" class="shape" />\n`;
        break;
      }
      case 'arrow':
        svg += `  <line ${ends} class="shape" />\n`;
        svg += `  <path d="M 0 0 L -10 -5.5 L -10 5.5 z" transform="translate(${el.x2} ${el.y2}) rotate(${angle})" class="arrowhead" />\n`;
        break;
      case 'arc':
        svg += `  <path d="M ${el.x1} ${el.y1} Q ${(el.x1 + el.x2) / 2 - dy * 0.4} ${(el.y1 + el.y2) / 2 + dx * 0.4} ${el.x2} ${el.y2}" class="shape" />\n`;
        break;
      case 'measure': {
        const metres = Math.round(Math.hypot(dx, dy) * PX_TO_M * 10) / 10;
        svg += `  <line ${ends} class="dim" />\n`;
        svg += `  <text x="${(el.x1 + el.x2) / 2}" y="${(el.y1 + el.y2) / 2 - 4}" text-anchor="middle" class="text-dim">${metres}m</text>\n`;
        break;
      }
    }
  });

  // Title Block
  const tbW = 330;
  const tbH = 65;
  const tbX = maxX - tbW - 20;
  const tbY = maxY - tbH - 20;

  svg += `
  <!-- Architect Title Block -->
  <g id="title-block">
    <rect x="${tbX}" y="${tbY}" width="${tbW}" height="${tbH}" class="titleblock" />
    <text x="${tbX + 12}" y="${tbY + 18}" font-family="Bebas Neue, sans-serif" font-size="14" fill="#4fc3f7" letter-spacing="1.5">SS DESIGN STUDIO · SS DEVELOPMENTS</text>
    <text x="${tbX + 12}" y="${tbY + 34}" font-family="DM Sans, sans-serif" font-size="9" fill="#94a3b8">PROJECT: ${escapeXml(metadata.projectName.toUpperCase())}</text>
    <text x="${tbX + 12}" y="${tbY + 46}" font-family="DM Sans, sans-serif" font-size="8" fill="#64748b">SCALE: ${escapeXml(metadata.scale)} | DATE: ${escapeXml(metadata.date)}</text>
    <text x="${tbX + 12}" y="${tbY + 57}" font-family="DM Mono, monospace" font-size="7.5" fill="#f59e0b">ARCHITECTURAL CERTIFICATION · REV ${escapeXml(metadata.revision)}</text>
  </g>
</svg>`;

  return svg;
}

// Export High-Res PNG with Architect Title Block Stamp
export function exportHighResPNG(
  canvas: HTMLCanvasElement,
  metadata: ProjectMetadata,
  scaleFactor = 2
): string {
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = canvas.width * scaleFactor;
  exportCanvas.height = canvas.height * scaleFactor;
  const ctx = exportCanvas.getContext('2d');
  if (!ctx) return canvas.toDataURL('image/png');

  ctx.scale(scaleFactor, scaleFactor);

  // Draw main canvas content
  ctx.drawImage(canvas, 0, 0);

  // Render authentic Architectural Title Block at bottom right
  const tbW = 270;
  const tbH = 70;
  const tbX = canvas.width - tbW - 20;
  const tbY = canvas.height - tbH - 20;

  ctx.save();
  ctx.fillStyle = '#0a0f1d';
  ctx.fillRect(tbX, tbY, tbW, tbH);
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(tbX, tbY, tbW, tbH);

  // Inner border
  ctx.strokeStyle = 'rgba(79,195,247,0.4)';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(tbX + 4, tbY + 4, tbW - 8, tbH - 8);

  // Stamp text
  ctx.fillStyle = '#4fc3f7';
  ctx.font = 'bold 13px "Bebas Neue", sans-serif';
  ctx.fillText('SS DESIGN STUDIO · SS DEVELOPMENTS', tbX + 10, tbY + 18);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 9px "DM Sans", sans-serif';
  ctx.fillText(`PROJECT: ${metadata.projectName.toUpperCase()}`, tbX + 10, tbY + 32);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '8px "DM Mono", monospace';
  ctx.fillText(`ARCHITECT: ${metadata.architectName.toUpperCase()}`, tbX + 10, tbY + 44);
  ctx.fillText(`SCALE: ${metadata.scale}  |  DATE: ${metadata.date}  |  REV: ${metadata.revision}`, tbX + 10, tbY + 56);

  // Compass Rose / North Arrow on Title Block
  const compassX = tbX + tbW - 26;
  const compassY = tbY + 34;
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(compassX, compassY - 14);
  ctx.lineTo(compassX - 6, compassY + 8);
  ctx.lineTo(compassX, compassY + 3);
  ctx.lineTo(compassX + 6, compassY + 8);
  ctx.closePath();
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 8px "DM Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('N', compassX, compassY - 16);

  ctx.restore();

  return exportCanvas.toDataURL('image/png');
}
