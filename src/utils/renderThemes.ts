import { CanvasElement, FurnitureType, RenderStyle, RoomType } from '../types';

export interface RenderPalette {
  background: string;
  /** Darkened colour towards the canvas edges */
  vignette: string;
  grid: string;
  wallFill: string;
  wallStroke: string;
  wallWidth: number;
  roomFill: (type?: RoomType) => string;
  floorLines: string | null;
  furnitureFill: (type?: FurnitureType) => string;
  furnitureStroke: string;
  furnitureDetail: string;
  furnitureShadow: string | null;
  label: string;
  subLabel: string;
  dimension: string;
  door: string;
  windowFill: string;
  windowStroke: string;
  /** Warm light pools in rooms and at windows */
  glow: boolean;
  /** Second, slightly offset stroke for a hand-drafted look */
  sketchy: boolean;
}

const flat = (color: string) => () => color;

const REALISTIC_FLOORS: Partial<Record<RoomType, string>> = {
  bedroom: '#b58558',
  office: '#b58558',
  closet: '#b58558',
  living: '#c4af92',
  dining: '#c4af92',
  hallway: '#c4af92',
  bathroom: '#a8b6c8',
  kitchen: '#dad7d0',
  garage: '#8b9099',
  balcony: '#a8a29e',
  patio: '#a8a29e',
  garden: '#6f9a5c',
  pool: '#5fb6cf',
};

const REALISTIC_FURNITURE: Partial<Record<FurnitureType, string>> = {
  bed_king: '#f2efe8',
  bed_single: '#f2efe8',
  wardrobe: '#875c3d',
  sofa_3p: '#445775',
  sofa_l: '#445775',
  armchair: '#445775',
  coffee_table: '#6b4729',
  tv_unit: '#151829',
  dining_6p: '#7a5334',
  dining_4p: '#7a5334',
  meeting_table: '#6b4729',
  desk: '#875c3d',
  kitchen_island: '#3e495b',
  stove: '#3e495b',
  fridge: '#d9dde3',
  bathtub: '#f4f6fa',
  toilet: '#f4f6fa',
  shower: '#cfe3ee',
  vanity: '#f4f6fa',
  car: '#b71c1c',
  suv: '#b71c1c',
  sun_lounger: '#e7ded0',
};

export const RENDER_PALETTES: Record<RenderStyle, RenderPalette> = {
  blueprint: {
    background: '#0a1220',
    vignette: 'rgba(2, 5, 12, 0.55)',
    grid: 'rgba(79, 195, 247, 0.08)',
    wallFill: '#14324c',
    wallStroke: '#4fb8ea',
    wallWidth: 6,
    roomFill: flat('#0e1c2d'),
    floorLines: null,
    furnitureFill: flat('#122840'),
    furnitureStroke: '#3f8fbe',
    furnitureDetail: '#1b3c5c',
    furnitureShadow: null,
    label: '#c4dcec',
    subLabel: '#6d8ca3',
    dimension: '#b7813a',
    door: '#4f87a8',
    windowFill: '#0a1220',
    windowStroke: '#7ed3f7',
    glow: false,
    sketchy: false,
  },
  wireframe: {
    background: '#07090f',
    vignette: 'rgba(0, 0, 0, 0.5)',
    grid: 'rgba(255, 255, 255, 0.025)',
    wallFill: '#07090f',
    wallStroke: '#d5d9e0',
    wallWidth: 5,
    roomFill: flat('#080a10'),
    floorLines: null,
    furnitureFill: flat('#10121a'),
    furnitureStroke: '#a9aeb8',
    furnitureDetail: '#1a1d27',
    furnitureShadow: null,
    label: '#e5e7eb',
    subLabel: '#7b818d',
    dimension: '#6b7280',
    door: '#8b919c',
    windowFill: '#07090f',
    windowStroke: '#ffffff',
    glow: false,
    sketchy: false,
  },
  sketch: {
    background: '#efe6d2',
    vignette: 'rgba(60, 48, 30, 0.28)',
    grid: 'rgba(90, 74, 48, 0.1)',
    wallFill: '#cfc5ae',
    wallStroke: '#322a1d',
    wallWidth: 7,
    roomFill: flat('#f1e9d6'),
    floorLines: null,
    furnitureFill: flat('#e0d8c4'),
    furnitureStroke: '#463c2b',
    furnitureDetail: '#c9c0aa',
    furnitureShadow: null,
    label: '#2d2619',
    subLabel: '#7d725c',
    dimension: '#7a5a1e',
    door: '#6b5f48',
    windowFill: '#f1e9d6',
    windowStroke: '#463c2b',
    glow: false,
    sketchy: true,
  },
  realistic: {
    background: '#0d121c',
    vignette: 'rgba(2, 4, 10, 0.55)',
    grid: 'rgba(255, 255, 255, 0.025)',
    wallFill: '#e9edf2',
    wallStroke: '#2b3140',
    wallWidth: 7,
    roomFill: (type) => (type && REALISTIC_FLOORS[type]) || '#c4af92',
    floorLines: 'rgba(60, 40, 20, 0.12)',
    furnitureFill: (type) => (type && REALISTIC_FURNITURE[type]) || '#8a6a4d',
    furnitureStroke: '#2b3140',
    furnitureDetail: 'rgba(255, 255, 255, 0.55)',
    furnitureShadow: 'rgba(0, 0, 0, 0.25)',
    label: '#1b2230',
    subLabel: 'rgba(27, 34, 48, 0.65)',
    dimension: '#8b919c',
    door: '#6b4a30',
    windowFill: '#12293a',
    windowStroke: '#6cc5e8',
    glow: false,
    sketchy: false,
  },
  night: {
    background: '#040814',
    vignette: 'rgba(0, 0, 6, 0.6)',
    grid: 'rgba(100, 120, 200, 0.05)',
    wallFill: '#2b3760',
    wallStroke: '#7083bd',
    wallWidth: 7,
    roomFill: (type) => (type === 'garage' ? '#0b1330' : '#101938'),
    floorLines: null,
    furnitureFill: flat('rgba(26, 36, 72, 0.88)'),
    furnitureStroke: '#5b6da8',
    furnitureDetail: '#35436f',
    furnitureShadow: null,
    label: '#b8c2e6',
    subLabel: '#6f7aa6',
    dimension: '#c98a2c',
    door: '#6676a8',
    windowFill: '#5a4415',
    windowStroke: '#f2c14e',
    glow: true,
    sketchy: false,
  },
  xray: {
    background: '#010a09',
    vignette: 'rgba(0, 0, 0, 0.5)',
    grid: 'rgba(45, 212, 160, 0.05)',
    wallFill: 'rgba(16, 185, 129, 0.18)',
    wallStroke: '#2ed3a0',
    wallWidth: 6,
    roomFill: flat('rgba(16, 185, 129, 0.07)'),
    floorLines: null,
    furnitureFill: flat('rgba(45, 212, 191, 0.1)'),
    furnitureStroke: '#3fbfa4',
    furnitureDetail: 'rgba(94, 234, 212, 0.18)',
    furnitureShadow: null,
    label: '#a7f3d0',
    subLabel: '#4f9d85',
    dimension: '#5eb59a',
    door: '#3a9c83',
    windowFill: '#010a09',
    windowStroke: '#8ff5d4',
    glow: false,
    sketchy: false,
  },
};

export const RENDER_STYLE_OPTIONS: { id: RenderStyle; label: string }[] = [
  { id: 'blueprint', label: 'Blueprint' },
  { id: 'wireframe', label: 'Wireframe' },
  { id: 'sketch', label: 'Sketch' },
  { id: 'realistic', label: 'Photo-Real' },
  { id: 'night', label: 'Night' },
  { id: 'xray', label: 'X-Ray' },
];

/** The app's light theme only changes the two line-drawing styles; the other four keep their own look. */
export function getPalette(style: RenderStyle, theme: 'dark' | 'light'): RenderPalette {
  const palette = RENDER_PALETTES[style];
  if (theme !== 'light' || (style !== 'blueprint' && style !== 'wireframe')) return palette;
  const ink = style === 'blueprint' ? '#0369a1' : '#1f2937';
  return {
    ...palette,
    background: '#ffffff',
    vignette: 'rgba(15, 23, 42, 0.06)',
    grid: 'rgba(15, 23, 42, 0.09)',
    wallFill: style === 'blueprint' ? '#d7ecf8' : '#ffffff',
    wallStroke: ink,
    roomFill: flat(style === 'blueprint' ? '#f1f8fd' : '#ffffff'),
    furnitureFill: flat(style === 'blueprint' ? '#e3f1fa' : '#f8fafc'),
    furnitureStroke: ink,
    furnitureDetail: '#cbd5e1',
    label: '#0f172a',
    subLabel: '#64748b',
    door: ink,
    windowFill: '#ffffff',
    windowStroke: ink,
  };
}

/** Stable pseudo-random offset in [-1, 1] so sketch lines don't shimmer between redraws. */
function jitter(seed: number, i: number) {
  const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
}

export function strokeSketchRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  id: string,
  color: string
) {
  let seed = 0;
  for (let i = 0; i < id.length; i++) seed = (seed + id.charCodeAt(i) * (i + 1)) % 997;
  const j = (i: number) => jitter(seed, i) * 2.5;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(x - 3, y + j(1));
  ctx.lineTo(x + w + 3, y + j(2));
  ctx.moveTo(x + w + j(3), y - 3);
  ctx.lineTo(x + w + j(4), y + h + 3);
  ctx.moveTo(x + w + 3, y + h + j(5));
  ctx.lineTo(x - 3, y + h + j(6));
  ctx.moveTo(x + j(7), y + h + 3);
  ctx.lineTo(x + j(8), y - 3);
  ctx.stroke();
  ctx.restore();
}

/** Wood planks for dry rooms, square tiles for wet ones. Batched into one path for speed. */
export function drawFloorPattern(
  ctx: CanvasRenderingContext2D,
  type: RoomType | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  if (type === 'garage' || type === 'garden' || type === 'pool') return;
  const tiled = type === 'bathroom' || type === 'kitchen';
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  for (let py = y + (tiled ? 16 : 8); py < y + h; py += tiled ? 16 : 8) {
    ctx.moveTo(x, py);
    ctx.lineTo(x + w, py);
  }
  if (tiled) {
    for (let px = x + 16; px < x + w; px += 16) {
      ctx.moveTo(px, y);
      ctx.lineTo(px, y + h);
    }
  }
  ctx.stroke();
  ctx.restore();
}

/** Radial gradients instead of ctx.filter / shadowBlur: identical and fast in every engine. */
export function drawGlow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(250, 180, 60, ${alpha})`);
  g.addColorStop(1, 'rgba(250, 180, 60, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Overall width and depth dimension lines around all rooms. */
export function drawPlanDimensions(ctx: CanvasRenderingContext2D, rooms: CanvasElement[], color: string) {
  if (rooms.length === 0) return;
  const xs = rooms.flatMap((r) => [r.x1, r.x2 ?? r.x1]);
  const ys = rooms.flatMap((r) => [r.y1, r.y2 ?? r.y1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const top = minY - 22;
  const left = minX - 22;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(minX, top);
  ctx.lineTo(maxX, top);
  ctx.moveTo(minX, top - 5);
  ctx.lineTo(minX, top + 5);
  ctx.moveTo(maxX, top - 5);
  ctx.lineTo(maxX, top + 5);
  ctx.moveTo(left, minY);
  ctx.lineTo(left, maxY);
  ctx.moveTo(left - 5, minY);
  ctx.lineTo(left + 5, minY);
  ctx.moveTo(left - 5, maxY);
  ctx.lineTo(left + 5, maxY);
  ctx.stroke();

  ctx.font = '10px "DM Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`${((maxX - minX) * 0.05).toFixed(1)} m`, (minX + maxX) / 2, top - 5);
  ctx.translate(left - 5, (minY + maxY) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(`${((maxY - minY) * 0.05).toFixed(1)} m`, 0, 0);
  ctx.restore();
}
