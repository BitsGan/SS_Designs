import React, { useRef, useEffect, useCallback, useState } from 'react';
import { CanvasElement, ToolType, RenderStyle, Point, Layer, FurnitureType, PlotConfiguration } from '../types';
import { sound } from '../utils/audio';
import { ZoomIn, ZoomOut, Maximize2, RotateCw } from 'lucide-react';
import { MiniMap } from './MiniMap';
import { calculatePlotEnvelope } from '../utils/setbackUtils';
import {
  RENDER_STYLE_OPTIONS,
  RenderPalette,
  getPalette,
  strokeSketchRect,
  drawFloorPattern,
  drawGlow,
  drawPlanDimensions,
} from '../utils/renderThemes';
import { useStyleWipe } from '../utils/useStyleWipe';

interface Canvas2DProps {
  elements: CanvasElement[];
  setElements: React.Dispatch<React.SetStateAction<CanvasElement[]>>;
  currentTool: ToolType;
  currentColor: string;
  renderStyle: RenderStyle;
  onSetRenderStyle?: (style: RenderStyle) => void;
  theme?: 'dark' | 'light';
  gridSize: number;
  strokeWidth: number;
  snapEnabled: boolean;
  showGrid: boolean;
  selectedElementId: string | null;
  onSelectElement: (el: CanvasElement | null) => void;
  activeLayer: number;
  layers: Layer[];
  saveHistory: () => void;
  onUpdateStatusCoords: (x: number, y: number) => void;
  plotConfig?: PlotConfiguration;
  onToggleInteractiveState?: (id: string, prop?: 'isOpen' | 'isOn' | 'waterActive') => void;
}

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const Canvas2D: React.FC<Canvas2DProps> = ({
  elements,
  setElements,
  currentTool,
  currentColor,
  renderStyle,
  onSetRenderStyle,
  theme = 'dark',
  gridSize,
  strokeWidth,
  snapEnabled,
  showGrid,
  selectedElementId,
  onSelectElement,
  activeLayer,
  layers,
  saveHistory,
  onUpdateStatusCoords,
  plotConfig,
  onToggleInteractiveState,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wipeRef = useRef<HTMLDivElement | null>(null);
  useStyleWipe(canvasRef, wipeRef, `${renderStyle}|${theme}`);

  // Pan & Zoom state
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<Point>({ x: 0, y: 0 });
  const [showMiniMap, setShowMiniMap] = useState<boolean>(true);

  // Mouse interaction state
  const isDrawingRef = useRef(false);
  const isDraggingRef = useRef(false);
  const isPanningRef = useRef(false);
  const activeHandleRef = useRef<ResizeHandle | null>(null);

  const panStartRef = useRef<Point>({ x: 0, y: 0 });
  const startPosRef = useRef<Point>({ x: 0, y: 0 });
  const dragOffsetRef = useRef<Point>({ x: 0, y: 0 });
  const spacePressedRef = useRef<boolean>(false);
  const activePolyIdRef = useRef<string | null>(null);
  const activeFreehandIdRef = useRef<string | null>(null);

  // Track Spacebar for Space+Drag canvas panning
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        spacePressedRef.current = true;
      }
      if (e.key === 'Escape' && activePolyIdRef.current) {
        activePolyIdRef.current = null;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spacePressedRef.current = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Reset active polygon draft if switching away from poly tool
  useEffect(() => {
    if (currentTool !== 'poly') {
      activePolyIdRef.current = null;
    }
  }, [currentTool]);

  // Utility to calculate snap coordinate
  const snap = useCallback(
    (val: number) => {
      return snapEnabled ? Math.round(val / gridSize) * gridSize : val;
    },
    [snapEnabled, gridSize]
  );

  // Convert client viewport coordinates to canvas world coordinates
  const getWorldPos = useCallback(
    (clientX: number, clientY: number) => {
      if (!canvasRef.current) return { x: 0, y: 0, rx: 0, ry: 0 };
      const rect = canvasRef.current.getBoundingClientRect();
      const screenX = clientX - rect.left;
      const screenY = clientY - rect.top;

      const worldX = (screenX - panOffset.x) / zoomLevel;
      const worldY = (screenY - panOffset.y) / zoomLevel;

      return {
        x: snap(worldX),
        y: snap(worldY),
        rx: worldX,
        ry: worldY,
      };
    },
    [snap, panOffset, zoomLevel]
  );

  // Calculate Element Bounding Box in world coords
  const getBounds = (el: CanvasElement) => {
    if (el.type === 'text') {
      return { x: el.x1, y: el.y1 - 16, w: 100, h: 22 };
    }
    if (el.type === 'freehand' || el.type === 'poly') {
      if (!el.points || el.points.length === 0) return null;
      const xs = el.points.map((p) => p.x);
      const ys = el.points.map((p) => p.y);
      const minx = Math.min(...xs);
      const miny = Math.min(...ys);
      const maxx = Math.max(...xs);
      const maxy = Math.max(...ys);
      return { x: minx, y: miny, w: Math.max(10, maxx - minx), h: Math.max(10, maxy - miny) };
    }
    if (el.x2 !== undefined && el.y2 !== undefined) {
      const minx = Math.min(el.x1, el.x2);
      const miny = Math.min(el.y1, el.y2);
      const w = Math.abs(el.x2 - el.x1);
      const h = Math.abs(el.y2 - el.y1);
      return { x: minx, y: miny, w: Math.max(10, w), h: Math.max(10, h) };
    }
    return null;
  };

  // Get resize handles for selected element
  const getHandlePositions = (bounds: { x: number; y: number; w: number; h: number }) => {
    const { x, y, w, h } = bounds;
    return {
      nw: { x, y },
      n: { x: x + w / 2, y },
      ne: { x: x + w, y },
      e: { x: x + w, y: y + h / 2 },
      se: { x: x + w, y: y + h },
      s: { x: x + w / 2, y: y + h },
      sw: { x, y: y + h },
      w: { x, y: y + h / 2 },
    };
  };

  // Test if click hits a handle
  const hitTestHandle = (
    worldPos: Point,
    bounds: { x: number; y: number; w: number; h: number }
  ): ResizeHandle | null => {
    const handles = getHandlePositions(bounds);
    const radius = 6 / zoomLevel;
    for (const [key, pt] of Object.entries(handles)) {
      if (Math.hypot(worldPos.x - pt.x, worldPos.y - pt.y) <= radius * 1.5) {
        return key as ResizeHandle;
      }
    }
    return null;
  };

  // Draw authentic Blueprint Hatch Lines
  const drawHatchLines = (
    ctx: CanvasRenderingContext2D,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    color: string,
    alpha = 0.5,
    step = 8
  ) => {
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1;
    const span = Math.max(1, maxY - minY);
    for (let i = minX - span; i < maxX + span; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, minY);
      ctx.lineTo(i + span, maxY);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  // Rounded rectangle path; ctx.roundRect is missing in older Safari and Firefox
  const roundedPath = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number) => {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  // Draw 2D Architectural Furniture Symbols
  const drawFurnitureSymbol = (
    ctx: CanvasRenderingContext2D,
    type: FurnitureType | undefined,
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    palette: RenderPalette
  ) => {
    ctx.save();
    const body = palette.furnitureFill(type);
    if (palette.furnitureShadow && type !== 'plant_tree' && type !== 'garden_light' && type !== 'stepping_stones') {
      ctx.fillStyle = palette.furnitureShadow;
      const radius = type === 'car' || type === 'suv' ? Math.min(w, h) * 0.28 : 4;
      roundedPath(ctx, x + 3, y + 3, w, h, radius);
      ctx.fill();
    }
    ctx.strokeStyle = color;
    ctx.fillStyle = body;
    ctx.lineWidth = 1.2;

    switch (type) {
      case 'bed_king':
      case 'bed_single':
        // Bed frame + Pillows + Folded Duvet line
        roundedPath(ctx, x, y, w, h, 4);
        ctx.fill();
        ctx.stroke();
        // Headboard
        ctx.fillStyle = color;
        ctx.fillRect(x + 3, y, w - 6, 3);
        // Pillows
        ctx.fillStyle = palette.furnitureDetail;
        ctx.strokeStyle = color;
        if (type === 'bed_king') {
          ctx.fillRect(x + 4, y + 6, (w - 12) / 2, 8);
          ctx.strokeRect(x + 4, y + 6, (w - 12) / 2, 8);
          ctx.fillRect(x + w / 2 + 2, y + 6, (w - 12) / 2, 8);
          ctx.strokeRect(x + w / 2 + 2, y + 6, (w - 12) / 2, 8);
        } else {
          ctx.fillRect(x + 4, y + 6, w - 8, 8);
          ctx.strokeRect(x + 4, y + 6, w - 8, 8);
        }
        // Duvet crease line
        ctx.beginPath();
        ctx.moveTo(x + 2, y + h * 0.45);
        ctx.lineTo(x + w - 2, y + h * 0.45);
        ctx.stroke();
        break;

      case 'sofa_3p':
      case 'sofa_l':
      case 'armchair':
        // Sofa base + Armrests + Back cushion
        roundedPath(ctx, x, y, w, h, 5);
        ctx.fill();
        ctx.stroke();
        // Backrest
        ctx.strokeRect(x, y, w, 5);
        // Left & Right Armrests
        ctx.strokeRect(x, y, 5, h);
        ctx.strokeRect(x + w - 5, y, 5, h);
        // Cushions
        if (type === 'sofa_3p') {
          const cw = (w - 10) / 3;
          ctx.strokeRect(x + 5, y + 5, cw, h - 5);
          ctx.strokeRect(x + 5 + cw, y + 5, cw, h - 5);
          ctx.strokeRect(x + 5 + cw * 2, y + 5, cw, h - 5);
        }
        break;

      case 'dining_6p':
      case 'dining_4p':
        // Table top
        ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
        ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
        // Top & Bottom Chairs
        const chairsCount = type === 'dining_6p' ? 3 : 2;
        const chairW = (w - 12) / chairsCount;
        for (let i = 0; i < chairsCount; i++) {
          ctx.strokeRect(x + 6 + i * (chairW + 2), y, chairW - 2, 4);
          ctx.strokeRect(x + 6 + i * (chairW + 2), y + h - 4, chairW - 2, 4);
        }
        break;

      case 'kitchen_island':
        // Island counter + Sink basins
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        // Dual sink
        ctx.strokeRect(x + 6, y + 4, 14, h - 8);
        ctx.strokeRect(x + 22, y + 4, 14, h - 8);
        // Faucet dot
        ctx.beginPath();
        ctx.arc(x + 21, y + h / 2, 2, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'bathtub':
        // Outer tub box + Oval inner basin + Drain
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h / 2, w / 2 - 3, h / 2 - 3, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + w - 8, y + h / 2, 2, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        break;

      case 'toilet':
        // Cistern tank + Bowl
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, 5);
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + 5 + (h - 5) / 2, w / 2 - 2, (h - 5) / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
        break;

      case 'shower':
        // Glass shower enclosure with diagonal floor drain lines
        ctx.strokeRect(x, y, w, h);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w, y + h);
        ctx.moveTo(x + w, y);
        ctx.lineTo(x, y + h);
        ctx.strokeStyle = color;
        ctx.stroke();
        // Central drain
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, 3, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        break;

      case 'car':
      case 'suv':
        // Vehicle chassis, hood, windshield, wheels
        roundedPath(ctx, x, y, w, h, Math.min(w, h) * 0.28);
        ctx.fill();
        ctx.stroke();
        // Windshield, roof, rear window
        [[0.2, 0.16], [0.41, 0.24], [0.7, 0.14]].forEach(([top, height]) => {
          roundedPath(ctx, x + w * 0.14, y + h * top, w * 0.72, h * height, 5);
          ctx.stroke();
        });
        // Wheels
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(x - 2, y + h * 0.15, 3, h * 0.15);
        ctx.fillRect(x + w - 1, y + h * 0.15, 3, h * 0.15);
        ctx.fillRect(x - 2, y + h * 0.7, 3, h * 0.15);
        ctx.fillRect(x + w - 1, y + h * 0.7, 3, h * 0.15);
        break;

      case 'plant_tree':
        // Tree foliage circles
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, w / 2 - 2, 0, Math.PI * 2);
        ctx.strokeStyle = '#10b981';
        ctx.fillStyle = 'rgba(16, 185, 129, 0.2)';
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#10b981';
        ctx.fill();
        break;

      case 'wardrobe':
        // Wardrobe closet with sliding door tracks and clothes hanger rail
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y);
        ctx.lineTo(x + w / 2, y + h);
        ctx.stroke();
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(x + 4, y + h / 2);
        ctx.lineTo(x + w - 4, y + h / 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = color;
        ctx.fillRect(x + w / 2 - 3, y + h / 2 - 3, 2, 6);
        ctx.fillRect(x + w / 2 + 1, y + h / 2 - 3, 2, 6);
        break;

      case 'coffee_table':
        // Rounded coffee table top with lower shelf / frame
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
        ctx.strokeRect(x + w / 2 - 4, y + h / 2 - 3, 8, 6);
        break;

      case 'tv_unit':
        // Media console cabinet + TV screen stand
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        ctx.fillStyle = palette.furnitureDetail;
        ctx.fillRect(x + 4, y + 2, w - 8, 3);
        ctx.strokeRect(x + 4, y + 2, w - 8, 3);
        ctx.fillRect(x + w / 2 - 4, y + 5, 8, 2);
        break;

      case 'stove':
        // 4-burner cooktop with control knobs
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        const bRad = Math.min(w, h) * 0.16;
        [
          [x + w * 0.3, y + h * 0.35],
          [x + w * 0.7, y + h * 0.35],
          [x + w * 0.3, y + h * 0.72],
          [x + w * 0.7, y + h * 0.72],
        ].forEach(([bx, by]) => {
          ctx.beginPath();
          ctx.arc(bx, by, bRad, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(bx, by, 2, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
        });
        break;

      case 'fridge':
        // French-door double refrigerator
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y);
        ctx.lineTo(x + w / 2, y + h);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.fillRect(x + w / 2 - 3, y + 4, 2, h * 0.4);
        ctx.fillRect(x + w / 2 + 1, y + 4, 2, h * 0.4);
        break;

      case 'vanity':
        // Bathroom vanity with oval undermount basin & faucet
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h / 2, w * 0.32, h * 0.32, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + w / 2, y + 4, 2, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        break;

      case 'desk':
        // Executive desk + Task chair + Computer
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        ctx.strokeRect(x + w / 2 - 6, y + 3, 12, 6);
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h + 6, 6, 0, Math.PI * 2);
        ctx.stroke();
        break;

      case 'meeting_table':
        // Conference boardroom table + 6 chairs
        ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
        ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
        ctx.strokeRect(x + w * 0.3, y + h / 2 - 2, w * 0.4, 4);
        const mChairs = 3;
        const mcW = (w - 16) / mChairs;
        for (let i = 0; i < mChairs; i++) {
          ctx.strokeRect(x + 8 + i * mcW, y, mcW - 4, 4);
          ctx.strokeRect(x + 8 + i * mcW, y + h - 4, mcW - 4, 4);
        }
        break;

      case 'sun_lounger':
        // Slatted pool lounger with headrest
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        for (let ly = y + 4; ly < y + h; ly += 5) {
          ctx.beginPath();
          ctx.moveTo(x, ly);
          ctx.lineTo(x + w, ly);
          ctx.stroke();
        }
        ctx.fillStyle = palette.furnitureDetail;
        ctx.fillRect(x + 2, y + 2, w - 4, 6);
        break;

      case 'garden_pergola':
        // 4 Timber corner posts + Cross-hatched timber lattice rafters
        ctx.strokeStyle = '#9a3412';
        ctx.fillStyle = 'rgba(154, 52, 18, 0.15)';
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        // Corner posts
        const postS = 4;
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(x, y, postS, postS);
        ctx.fillRect(x + w - postS, y, postS, postS);
        ctx.fillRect(x, y + h - postS, postS, postS);
        ctx.fillRect(x + w - postS, y + h - postS, postS, postS);
        // Cross slats
        ctx.strokeStyle = '#c2410c';
        ctx.lineWidth = 1;
        for (let sx = x + 8; sx < x + w; sx += 8) {
          ctx.beginPath();
          ctx.moveTo(sx, y);
          ctx.lineTo(sx, y + h);
          ctx.stroke();
        }
        break;

      case 'garden_fountain':
        // Concentric circular stone basins + Jet center
        ctx.strokeStyle = '#06b6d4';
        ctx.fillStyle = 'rgba(6, 182, 212, 0.25)';
        const fR = Math.min(w, h) / 2;
        const fCx = x + w / 2;
        const fCy = y + h / 2;
        ctx.beginPath();
        ctx.arc(fCx, fCy, fR - 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Inner basin
        ctx.beginPath();
        ctx.arc(fCx, fCy, fR * 0.55, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.4)';
        ctx.fill();
        ctx.stroke();
        // Jet nozzle
        ctx.beginPath();
        ctx.arc(fCx, fCy, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        break;

      case 'flower_bed':
        // Organic raised mulch bed + Flower cluster blossoms
        ctx.strokeStyle = '#15803d';
        ctx.fillStyle = 'rgba(21, 128, 61, 0.3)';
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        // Flower dots
        const petals = ['#e11d48', '#f59e0b', '#a855f7', '#38bdf8'];
        for (let fx = x + 6; fx < x + w - 4; fx += 8) {
          for (let fy = y + 6; fy < y + h - 4; fy += 8) {
            ctx.beginPath();
            ctx.arc(fx, fy, 2, 0, Math.PI * 2);
            ctx.fillStyle = petals[(fx + fy) % petals.length];
            ctx.fill();
          }
        }
        break;

      case 'garden_bench':
        // Slatted park bench with iron armrests
        ctx.strokeStyle = '#94a3b8';
        ctx.fillStyle = '#b45309';
        ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
        ctx.strokeRect(x, y, w, h);
        for (let by = y + 4; by < y + h; by += 4) {
          ctx.beginPath();
          ctx.moveTo(x + 2, by);
          ctx.lineTo(x + w - 2, by);
          ctx.stroke();
        }
        break;

      case 'stepping_stones':
        // Organic oval stone pathway slabs
        ctx.fillStyle = '#64748b';
        ctx.strokeStyle = '#94a3b8';
        const stoneStep = h / 3;
        for (let i = 0; i < 3; i++) {
          const sy = y + i * stoneStep + stoneStep / 2;
          const sx = x + w / 2 + (i % 2 === 0 ? -3 : 3);
          ctx.beginPath();
          ctx.ellipse(sx, sy, w * 0.35, stoneStep * 0.35, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        break;

      case 'compound_gate':
        // Driveway gate with concrete piers and wrought-iron bars
        ctx.strokeStyle = '#f59e0b';
        ctx.fillStyle = '#1e293b';
        const pierWidth = 6;
        ctx.fillRect(x, y, pierWidth, h);
        ctx.strokeRect(x, y, pierWidth, h);
        ctx.fillRect(x + w - pierWidth, y, pierWidth, h);
        ctx.strokeRect(x + w - pierWidth, y, pierWidth, h);
        // Iron gate bars
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x + pierWidth, y + 2, w - pierWidth * 2, h - 4);
        for (let bx = x + pierWidth + 4; bx < x + w - pierWidth; bx += 5) {
          ctx.beginPath();
          ctx.moveTo(bx, y + 2);
          ctx.lineTo(bx, y + h - 2);
          ctx.stroke();
        }
        break;

      case 'outdoor_bbq':
        // BBQ grill countertop + Charcoal grill grate
        ctx.strokeRect(x, y, w, h);
        ctx.fillStyle = '#334155';
        ctx.fillRect(x, y, w, h);
        // Grill grate
        ctx.strokeRect(x + 4, y + 3, w - 8, h - 6);
        ctx.strokeStyle = '#ef4444';
        for (let gx = x + 6; gx < x + w - 4; gx += 4) {
          ctx.beginPath();
          ctx.moveTo(gx, y + 3);
          ctx.lineTo(gx, y + h - 3);
          ctx.stroke();
        }
        break;

      case 'garden_light':
        // Landscape bollard light with radial light glow
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#fef08a';
        ctx.fill();
        ctx.strokeStyle = '#f59e0b';
        ctx.stroke();
        // Radial rays
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.4)';
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
          ctx.beginPath();
          ctx.moveTo(x + w / 2 + Math.cos(a) * 6, y + h / 2 + Math.sin(a) * 6);
          ctx.lineTo(x + w / 2 + Math.cos(a) * 10, y + h / 2 + Math.sin(a) * 10);
          ctx.stroke();
        }
        break;

      default:
        // Generic Furniture Block
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        break;
    }

    ctx.restore();
  };

  // Main Render Loop
  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = getPalette(renderStyle, theme === 'light' ? 'light' : 'dark');
    // All drawing is in CSS pixels; the backing store is scaled for sharp HiDPI output
    const dpr = canvas.width / (canvas.clientWidth || canvas.width || 1);
    const viewW = canvas.width / dpr;
    const viewH = canvas.height / dpr;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, viewW, viewH);

    const reach = Math.hypot(viewW, viewH) / 2;
    const vignette = ctx.createRadialGradient(viewW / 2, viewH / 2, reach * 0.4, viewW / 2, viewH / 2, reach);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, palette.vignette);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, viewW, viewH);

    // Apply Pan & Zoom Transformation
    ctx.translate(panOffset.x, panOffset.y);
    ctx.scale(zoomLevel, zoomLevel);

    // Draw Grid: only the visible lines, as a single path
    if (showGrid) {
      ctx.save();
      const left = -panOffset.x / zoomLevel;
      const top = -panOffset.y / zoomLevel;
      const right = left + viewW / zoomLevel;
      const bottom = top + viewH / zoomLevel;
      ctx.strokeStyle = palette.grid;
      ctx.lineWidth = 1 / zoomLevel;
      ctx.beginPath();
      for (let x = Math.floor(left / gridSize) * gridSize; x <= right; x += gridSize) {
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
      }
      for (let y = Math.floor(top / gridSize) * gridSize; y <= bottom; y += gridSize) {
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Draw Plot Compound & Setback Boundaries
    if (plotConfig) {
      const envelope = calculatePlotEnvelope(plotConfig, 400, 300);

      ctx.save();
      // 1. Manicured Lawn Grass Turf Fill on Entire Plot
      ctx.fillStyle = renderStyle === 'realistic' ? 'rgba(21, 128, 61, 0.15)' : 'rgba(79, 195, 247, 0.03)';
      ctx.fillRect(
        envelope.plotMinX,
        envelope.plotMinY,
        envelope.plotMaxX - envelope.plotMinX,
        envelope.plotMaxY - envelope.plotMinY
      );

      // 2. Asphalt Road on Frontage Side
      const roadW = 50;
      ctx.fillStyle = '#1e293b';
      if (plotConfig.roadFrontage === 'east') {
        ctx.fillRect(envelope.plotMaxX, envelope.plotMinY - 20, roadW, envelope.plotMaxY - envelope.plotMinY + 40);
      } else if (plotConfig.roadFrontage === 'west') {
        ctx.fillRect(envelope.plotMinX - roadW, envelope.plotMinY - 20, roadW, envelope.plotMaxY - envelope.plotMinY + 40);
      } else if (plotConfig.roadFrontage === 'north') {
        ctx.fillRect(envelope.plotMinX - 20, envelope.plotMinY - roadW, envelope.plotMaxX - envelope.plotMinX + 40, roadW);
      } else if (plotConfig.roadFrontage === 'south') {
        ctx.fillRect(envelope.plotMinX - 20, envelope.plotMaxY, envelope.plotMaxX - envelope.plotMinX + 40, roadW);
      }

      // 3. Perimeter Compound Boundary Wall
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3 / zoomLevel;
      ctx.strokeRect(
        envelope.plotMinX,
        envelope.plotMinY,
        envelope.plotMaxX - envelope.plotMinX,
        envelope.plotMaxY - envelope.plotMinY
      );

      // Corner Masonry Posts
      const postPx = 8;
      ctx.fillStyle = '#f59e0b';
      [
        [envelope.plotMinX - postPx / 2, envelope.plotMinY - postPx / 2],
        [envelope.plotMaxX - postPx / 2, envelope.plotMinY - postPx / 2],
        [envelope.plotMinX - postPx / 2, envelope.plotMaxY - postPx / 2],
        [envelope.plotMaxX - postPx / 2, envelope.plotMaxY - postPx / 2],
      ].forEach(([px, py]) => {
        ctx.fillRect(px, py, postPx, postPx);
      });

      // Plot Dimension Labels
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 10px "DM Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        `PROPERTY BOUNDARY · ${plotConfig.widthM}m × ${plotConfig.depthM}m`,
        (envelope.plotMinX + envelope.plotMaxX) / 2,
        envelope.plotMinY - 8
      );

      // 4. Regulatory Setback Restriction Lines (Dashed Golden/Amber Envelope)
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5 / zoomLevel;
      ctx.setLineDash([6 / zoomLevel, 4 / zoomLevel]);
      ctx.strokeRect(
        envelope.minX,
        envelope.minY,
        envelope.maxX - envelope.minX,
        envelope.maxY - envelope.minY
      );
      ctx.setLineDash([]);

      // Setback Distance Badges
      ctx.fillStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.font = '9px "DM Mono", monospace';
      ctx.fillText(
        `FRONT SETBACK: ${plotConfig.frontSetbackM}m`,
        plotConfig.roadFrontage === 'east' ? envelope.maxX + 45 : (envelope.minX + envelope.maxX) / 2,
        plotConfig.roadFrontage === 'east' ? (envelope.minY + envelope.maxY) / 2 : envelope.maxY + 14
      );
      ctx.fillText(
        `REAR SETBACK: ${plotConfig.rearSetbackM}m`,
        plotConfig.roadFrontage === 'east' ? envelope.minX - 45 : (envelope.minX + envelope.maxX) / 2,
        plotConfig.roadFrontage === 'east' ? (envelope.minY + envelope.maxY) / 2 : envelope.minY - 6
      );

      ctx.restore();
    }

    // Render Canvas Elements: floors first so opaque rooms never cover their contents
    const isVisible = (el: CanvasElement) => layers.find((l) => l.id === el.layer)?.visible !== false;
    const visible = elements.filter(isVisible);
    const rooms = visible.filter((el) => el.type === 'room' && el.x2 !== undefined && el.y2 !== undefined);
    const rank = (el: CanvasElement) => (el.type === 'room' ? 0 : el.type === 'pool' ? 1 : 2);
    const roomAt = (x: number, y: number) =>
      rooms.find((r) => {
        const b = getBounds(r);
        return b && x >= b.x - 4 && x <= b.x + b.w + 4 && y >= b.y - 4 && y <= b.y + b.h + 4;
      });

    [...visible].sort((a, b) => rank(a) - rank(b)).forEach((el) => {
      const isSel = el.id === selectedElementId;
      ctx.save();

      // Wall / Line Width & Colors
      ctx.lineWidth = el.lineWidth || strokeWidth;
      ctx.strokeStyle = isSel ? '#f59e0b' : palette.furnitureStroke;
      ctx.fillStyle = isSel ? 'rgba(245, 158, 11, 0.15)' : palette.furnitureFill();

      if (el.type === 'room' && el.x2 !== undefined && el.y2 !== undefined) {
        const rx = Math.min(el.x1, el.x2);
        const ry = Math.min(el.y1, el.y2);
        const rw = Math.abs(el.x2 - el.x1);
        const rh = Math.abs(el.y2 - el.y1);

        // Floor fill
        ctx.fillStyle = palette.roomFill(el.roomType);
        ctx.fillRect(rx, ry, rw, rh);
        if (palette.floorLines) {
          drawFloorPattern(ctx, el.roomType, rx, ry, rw, rh, palette.floorLines);
        }
        if (palette.glow && el.roomType !== 'garage') {
          ctx.save();
          ctx.beginPath();
          ctx.rect(rx, ry, rw, rh);
          ctx.clip();
          drawGlow(ctx, rx + rw / 2, ry + rh / 2, Math.max(rw, rh) * 0.6, 0.22);
          ctx.restore();
        }
        if (isSel) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.15)';
          ctx.fillRect(rx, ry, rw, rh);
        }

        // Perimeter Walls: outline band with a filled core
        const edge = el.isSetbackViolated ? '#ef4444' : isSel ? '#f59e0b' : palette.wallStroke;
        ctx.strokeStyle = edge;
        ctx.lineWidth = palette.wallWidth;
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.strokeStyle = palette.wallFill;
        ctx.lineWidth = palette.wallWidth - 2.4;
        ctx.strokeRect(rx, ry, rw, rh);
        if (palette.sketchy) {
          const half = palette.wallWidth / 2;
          strokeSketchRect(ctx, rx - half, ry - half, rw + half * 2, rh + half * 2, el.id, edge);
        }

        // Highlight Setback Encroachment
        if (el.isSetbackViolated) {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(rx - 3, ry - 3, rw + 6, rh + 6);
          ctx.setLineDash([]);
          // Warning Pill
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(rx + rw / 2 - 50, ry + rh / 2 + 18, 100, 14);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 8px "DM Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`⚠️ SETBACK +${el.setbackViolationAmountM || 0.5}m`, rx + rw / 2, ry + rh / 2 + 25);
        }

        // Room Labels & Area Calculation (bottom-left, clear of furniture)
        const areaM2 = Math.round((rw * 0.05) * (rh * 0.05) * 10) / 10;
        const areaSqFt = Math.round(areaM2 * 10.7639);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = isSel ? '#b45309' : palette.label;
        ctx.font = '10px "DM Mono", monospace';
        ctx.fillText((el.label || el.roomType || 'ROOM').toUpperCase(), rx + 9, ry + rh - 19);

        ctx.fillStyle = palette.subLabel;
        ctx.font = '8px "DM Mono", monospace';
        ctx.fillText(rw > 110 ? `${areaM2} m² · ${areaSqFt} sq ft` : `${areaM2} m²`, rx + 9, ry + rh - 8);

        // Side dimensions for the selected room; the whole plan is dimensioned separately
        if (isSel) {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#f59e0b';
          ctx.fillText(`${Math.round(rw * 0.05 * 10) / 10}m`, rx + rw / 2, ry - 9);
          ctx.save();
          ctx.translate(rx - 10, ry + rh / 2);
          ctx.rotate(-Math.PI / 2);
          ctx.fillText(`${Math.round(rh * 0.05 * 10) / 10}m`, 0, 0);
          ctx.restore();
        }
      } else if (el.type === 'pool' && el.x2 !== undefined && el.y2 !== undefined) {
        const rx = Math.min(el.x1, el.x2);
        const ry = Math.min(el.y1, el.y2);
        const rw = Math.abs(el.x2 - el.x1);
        const rh = Math.abs(el.y2 - el.y1);

        ctx.fillStyle = 'rgba(6, 182, 212, 0.35)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = '#06b6d4';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(rx, ry, rw, rh);

        // Water ripple lines
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = 1;
        for (let y = ry + 12; y < ry + rh; y += 14) {
          ctx.beginPath();
          ctx.moveTo(rx + 8, y);
          ctx.bezierCurveTo(rx + rw * 0.3, y - 4, rx + rw * 0.7, y + 4, rx + rw - 8, y);
          ctx.stroke();
        }

        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 10px "DM Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(el.label || 'SWIMMING POOL', rx + rw / 2, ry + rh / 2);
      } else if (el.type === 'wall' && el.x2 !== undefined && el.y2 !== undefined) {
        ctx.beginPath();
        ctx.moveTo(el.x1, el.y1);
        ctx.lineTo(el.x2, el.y2);
        ctx.lineWidth = palette.wallWidth;
        ctx.strokeStyle = isSel ? '#f59e0b' : palette.wallStroke;
        ctx.stroke();
        ctx.lineWidth = palette.wallWidth - 2.4;
        ctx.strokeStyle = palette.wallFill;
        ctx.stroke();
      } else if (el.type === 'door' && el.x2 !== undefined && el.y2 !== undefined) {
        const dx = el.x2 - el.x1;
        const dy = el.y2 - el.y1;
        const len = Math.max(12, Math.hypot(dx, dy));
        const angle = Math.atan2(dy, dx);
        const under = roomAt((el.x1 + el.x2) / 2, (el.y1 + el.y2) / 2);

        ctx.save();
        ctx.translate(el.x1, el.y1);
        ctx.rotate(angle);

        // Opening cut into the wall
        const gap = palette.wallWidth + 2;
        ctx.fillStyle = palette.background;
        ctx.fillRect(0, -gap / 2, len, gap);
        ctx.fillStyle = palette.roomFill(under?.roomType);
        ctx.fillRect(0, -gap / 2, len, gap);

        // Door leaf, plus swing arc when open
        ctx.strokeStyle = isSel ? '#f59e0b' : palette.door;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (el.isOpen !== false) {
          ctx.moveTo(0, 0);
          ctx.lineTo(0, -len);
          ctx.arc(0, 0, len, -Math.PI / 2, 0, false);
        } else {
          ctx.rect(0, -2, len, 4);
        }
        ctx.stroke();

        ctx.restore();
      } else if (el.type === 'window' && el.x2 !== undefined && el.y2 !== undefined) {
        const dx = el.x2 - el.x1;
        const dy = el.y2 - el.y1;
        const len = Math.max(12, Math.hypot(dx, dy));
        const angle = Math.atan2(dy, dx);

        ctx.save();
        ctx.translate(el.x1, el.y1);
        ctx.rotate(angle);

        if (palette.glow) {
          drawGlow(ctx, len / 2, 0, Math.min(45, len), 0.5);
        }
        ctx.fillStyle = palette.windowFill;
        ctx.fillRect(0, -3.5, len, 7);
        ctx.strokeStyle = isSel ? '#f59e0b' : palette.windowStroke;
        ctx.lineWidth = 1;
        ctx.strokeRect(0, -3.5, len, 7);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len, 0);
        ctx.stroke();

        ctx.restore();
      } else if (el.type === 'furniture' && el.x2 !== undefined && el.y2 !== undefined) {
        const fx = Math.min(el.x1, el.x2);
        const fy = Math.min(el.y1, el.y2);
        const fw = Math.abs(el.x2 - el.x1);
        const fh = Math.abs(el.y2 - el.y1);
        const stroke = isSel ? '#f59e0b' : palette.furnitureStroke;
        drawFurnitureSymbol(ctx, el.furnitureType, fx, fy, fw, fh, stroke, palette);
        if (palette.sketchy) strokeSketchRect(ctx, fx, fy, fw, fh, el.id, stroke);
      } else if (el.type === 'stair' && el.x2 !== undefined && el.y2 !== undefined) {
        const sx = Math.min(el.x1, el.x2);
        const sy = Math.min(el.y1, el.y2);
        const sw = Math.abs(el.x2 - el.x1);
        const sh = Math.abs(el.y2 - el.y1);
        ctx.strokeRect(sx, sy, sw, sh);

        // Tread lines
        const stepCount = 8;
        for (let i = 1; i < stepCount; i++) {
          ctx.beginPath();
          ctx.moveTo(sx, sy + (sh / stepCount) * i);
          ctx.lineTo(sx + sw, sy + (sh / stepCount) * i);
          ctx.stroke();
        }
        // UP arrow
        ctx.fillStyle = '#f59e0b';
        ctx.font = '8px "DM Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('UP ▶', sx + sw / 2, sy + sh / 2);
      } else if (el.type === 'measure' && el.x2 !== undefined && el.y2 !== undefined) {
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(el.x1, el.y1);
        ctx.lineTo(el.x2, el.y2);
        ctx.stroke();

        // End ticks
        ctx.beginPath();
        ctx.moveTo(el.x1, el.y1 - 4);
        ctx.lineTo(el.x1, el.y1 + 4);
        ctx.moveTo(el.x2, el.y2 - 4);
        ctx.lineTo(el.x2, el.y2 + 4);
        ctx.stroke();

        // Distance text
        const distM = Math.round(Math.hypot(el.x2 - el.x1, el.y2 - el.y1) * 0.05 * 10) / 10;
        ctx.fillStyle = '#f59e0b';
        ctx.font = '9px "DM Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${distM}m`, (el.x1 + el.x2) / 2, (el.y1 + el.y2) / 2 - 4);
      } else if (el.type === 'circle' && el.x2 !== undefined && el.y2 !== undefined) {
        const cx = (el.x1 + el.x2) / 2;
        const cy = (el.y1 + el.y2) / 2;
        const rx = Math.max(6, Math.abs(el.x2 - el.x1) / 2);
        const ry = Math.max(6, Math.abs(el.y2 - el.y1) / 2);
        ctx.fillStyle = isSel ? 'rgba(245, 158, 11, 0.16)' : palette.roomFill('living');
        ctx.strokeStyle = isSel ? '#f59e0b' : el.color || palette.wallStroke;
        ctx.lineWidth = el.lineWidth || strokeWidth;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (el.type === 'column' && el.x2 !== undefined && el.y2 !== undefined) {
        const sx = Math.min(el.x1, el.x2);
        const sy = Math.min(el.y1, el.y2);
        const sw = Math.max(12, Math.abs(el.x2 - el.x1));
        const sh = Math.max(12, Math.abs(el.y2 - el.y1));
        ctx.fillStyle = isSel ? 'rgba(245, 158, 11, 0.35)' : palette.wallFill;
        ctx.strokeStyle = isSel ? '#f59e0b' : palette.wallStroke;
        ctx.lineWidth = 2;
        ctx.fillRect(sx, sy, sw, sh);
        ctx.strokeRect(sx, sy, sw, sh);
        // Structural column cross-brace
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + sw, sy + sh);
        ctx.moveTo(sx + sw, sy);
        ctx.lineTo(sx, sy + sh);
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (el.type === 'arrow' && el.x2 !== undefined && el.y2 !== undefined) {
        const dx = el.x2 - el.x1;
        const dy = el.y2 - el.y1;
        const angle = Math.atan2(dy, dx);
        const headLen = 11;
        ctx.strokeStyle = isSel ? '#f59e0b' : el.color || '#4fc3f7';
        ctx.fillStyle = ctx.strokeStyle;
        ctx.lineWidth = el.lineWidth || strokeWidth;
        ctx.beginPath();
        ctx.moveTo(el.x1, el.y1);
        ctx.lineTo(el.x2, el.y2);
        ctx.stroke();
        if (Math.hypot(dx, dy) > 4) {
          ctx.beginPath();
          ctx.moveTo(el.x2, el.y2);
          ctx.lineTo(el.x2 - headLen * Math.cos(angle - Math.PI / 6), el.y2 - headLen * Math.sin(angle - Math.PI / 6));
          ctx.lineTo(el.x2 - headLen * Math.cos(angle + Math.PI / 6), el.y2 - headLen * Math.sin(angle + Math.PI / 6));
          ctx.closePath();
          ctx.fill();
        }
      } else if (el.type === 'arc' && el.x2 !== undefined && el.y2 !== undefined) {
        const midX = (el.x1 + el.x2) / 2;
        const midY = (el.y1 + el.y2) / 2;
        const dx = el.x2 - el.x1;
        const dy = el.y2 - el.y1;
        const ctrlX = midX - dy * 0.4;
        const ctrlY = midY + dx * 0.4;
        ctx.strokeStyle = isSel ? '#f59e0b' : el.color || '#4fc3f7';
        ctx.lineWidth = el.lineWidth || strokeWidth;
        ctx.beginPath();
        ctx.moveTo(el.x1, el.y1);
        ctx.quadraticCurveTo(ctrlX, ctrlY, el.x2, el.y2);
        ctx.stroke();
      } else if (el.type === 'poly' && el.points && el.points.length > 0) {
        ctx.strokeStyle = isSel ? '#f59e0b' : el.color || palette.wallStroke;
        ctx.fillStyle = isSel ? 'rgba(245, 158, 11, 0.15)' : palette.roomFill('living');
        ctx.lineWidth = el.lineWidth || strokeWidth;
        ctx.beginPath();
        ctx.moveTo(el.points[0].x, el.points[0].y);
        for (let i = 1; i < el.points.length; i++) {
          ctx.lineTo(el.points[i].x, el.points[i].y);
        }
        if (el.closed && el.points.length >= 3) {
          ctx.closePath();
          ctx.fill();
        }
        ctx.stroke();
        // Vertex markers while drafting or selected
        if (isSel || el.id === activePolyIdRef.current) {
          ctx.fillStyle = '#f59e0b';
          el.points.forEach((pt) => {
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 3.5 / zoomLevel, 0, Math.PI * 2);
            ctx.fill();
          });
        }
      } else if (el.type === 'freehand' && el.points && el.points.length > 0) {
        ctx.strokeStyle = isSel ? '#f59e0b' : el.color || '#4fc3f7';
        ctx.lineWidth = el.lineWidth || strokeWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(el.points[0].x, el.points[0].y);
        for (let i = 1; i < el.points.length; i++) {
          ctx.lineTo(el.points[i].x, el.points[i].y);
        }
        ctx.stroke();
      } else if (el.type === 'text' && el.label) {
        ctx.fillStyle = renderStyle === 'sketch' || theme === 'light' ? palette.label : el.color || palette.label;
        ctx.font = '12px "DM Sans", sans-serif';
        ctx.fillText(el.label, el.x1, el.y1);
      }

      // Draw Selected Element Transform Handles
      if (isSel) {
        const bounds = getBounds(el);
        if (bounds) {
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1 / zoomLevel;
          ctx.setLineDash([4 / zoomLevel, 4 / zoomLevel]);
          ctx.strokeRect(bounds.x - 3, bounds.y - 3, bounds.w + 6, bounds.h + 6);
          ctx.setLineDash([]);

          // 8 Resize Handles
          const handles = getHandlePositions(bounds);
          const handleR = 4 / zoomLevel;
          ctx.fillStyle = '#f59e0b';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1 / zoomLevel;

          Object.values(handles).forEach((pt) => {
            ctx.fillRect(pt.x - handleR, pt.y - handleR, handleR * 2, handleR * 2);
            ctx.strokeRect(pt.x - handleR, pt.y - handleR, handleR * 2, handleR * 2);
          });
        }
      }

      ctx.restore();
    });

    drawPlanDimensions(ctx, rooms, palette.dimension);

    // Draw Dynamic Compass Rose & Scale Bar in Bottom Left
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // screen coords

    // Scale Rule (e.g. 5 meters = 100px * zoomLevel)
    const scalePx = 100 * zoomLevel;
    const scaleMeters = 5;
    const scaleX = 20;
    const scaleY = viewH - 24;

    ctx.strokeStyle = palette.dimension;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(scaleX, scaleY);
    ctx.lineTo(scaleX + scalePx, scaleY);
    ctx.moveTo(scaleX, scaleY - 4);
    ctx.lineTo(scaleX, scaleY + 4);
    ctx.moveTo(scaleX + scalePx / 2, scaleY - 3);
    ctx.lineTo(scaleX + scalePx / 2, scaleY + 3);
    ctx.moveTo(scaleX + scalePx, scaleY - 4);
    ctx.lineTo(scaleX + scalePx, scaleY + 4);
    ctx.stroke();

    ctx.fillStyle = palette.dimension;
    ctx.font = '9px "DM Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`0`, scaleX - 2, scaleY - 6);
    ctx.fillText(`${scaleMeters / 2}m`, scaleX + scalePx / 2 - 8, scaleY - 6);
    ctx.fillText(`${scaleMeters}m (1:50)`, scaleX + scalePx - 16, scaleY - 6);

    ctx.restore();
  }, [
    elements,
    panOffset,
    zoomLevel,
    selectedElementId,
    renderStyle,
    showGrid,
    gridSize,
    strokeWidth,
    currentColor,
    layers,
    theme,
    plotConfig,
  ]);

  // Request Animation Frame Redraw (cancelling any stale frame so the latest state always wins)
  const renderRef = useRef(render);
  useEffect(() => {
    renderRef.current = render;
    const frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [render]);

  // Resize the backing store only when the container or pixel ratio actually changes
  useEffect(() => {
    const container = containerRef.current;
    const handleResize = () => {
      const canvas = canvasRef.current;
      if (!container || !canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(container.clientWidth * dpr);
      const h = Math.round(container.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      renderRef.current();
    };
    handleResize();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    if (container) observer?.observe(container);
    window.addEventListener('resize', handleResize);
    // Canvas text doesn't repaint by itself when web fonts finish loading
    document.fonts?.ready.then(() => renderRef.current());
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  // Wheel Zoom (centered at mouse pointer)
  const handleWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
    const newZoom = Math.min(3.5, Math.max(0.3, zoomLevel * zoomFactor));

    // Keep world coordinate under mouse stationary
    const newPanX = mouseX - (mouseX - panOffset.x) * (newZoom / zoomLevel);
    const newPanY = mouseY - (mouseY - panOffset.y) * (newZoom / zoomLevel);

    setZoomLevel(newZoom);
    setPanOffset({ x: newPanX, y: newPanY });
  };

  // React registers wheel listeners as passive, which blocks preventDefault, so attach natively
  const wheelRef = useRef(handleWheel);
  wheelRef.current = handleWheel;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const listener = (e: WheelEvent) => wheelRef.current(e);
    canvas.addEventListener('wheel', listener, { passive: false });
    return () => canvas.removeEventListener('wheel', listener);
  }, []);

  // Mouse Down Event Handler
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Middle mouse button or Spacebar held = Pan
    if (e.button === 1 || spacePressedRef.current) {
      isPanningRef.current = true;
      panStartRef.current = { x: e.clientX - panOffset.x, y: e.clientY - panOffset.y };
      return;
    }

    if (e.button !== 0) return; // Only Left Click for drawing/selecting

    const pos = getWorldPos(e.clientX, e.clientY);
    onUpdateStatusCoords(Math.round(pos.rx), Math.round(pos.ry));

    // 1. Check if clicking on a resize handle of selected element
    if (selectedElementId && currentTool === 'select') {
      const selEl = elements.find((el) => el.id === selectedElementId);
      if (selEl) {
        const bounds = getBounds(selEl);
        if (bounds) {
          const handle = hitTestHandle(pos, bounds);
          if (handle) {
            activeHandleRef.current = handle;
            isDraggingRef.current = true;
            startPosRef.current = pos;
            saveHistory();
            sound.playClick();
            return;
          }
        }
      }
    }

    // 2. Select Tool: Check if clicking inside any element
    if (currentTool === 'select') {
      let found: CanvasElement | null = null;
      for (let i = elements.length - 1; i >= 0; i--) {
        const el = elements[i];
        const bounds = getBounds(el);
        if (
          bounds &&
          pos.rx >= bounds.x &&
          pos.rx <= bounds.x + bounds.w &&
          pos.ry >= bounds.y &&
          pos.ry <= bounds.y + bounds.h
        ) {
          found = el;
          break;
        }
      }

      if (found) {
        onSelectElement(found);
        isDraggingRef.current = true;
        dragOffsetRef.current = { x: pos.rx - found.x1, y: pos.ry - found.y1 };
        saveHistory();
        sound.playClick();
      } else {
        onSelectElement(null);
      }
      return;
    }

    // 3. Drawing Tools
    if (currentTool === 'poly') {
      sound.playClick();
      if (!activePolyIdRef.current) {
        saveHistory();
        const polyId = 'poly_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        activePolyIdRef.current = polyId;
        const newPoly: CanvasElement = {
          id: polyId,
          type: 'poly',
          x1: pos.x,
          y1: pos.y,
          points: [{ x: pos.x, y: pos.y }],
          closed: false,
          color: currentColor,
          lineWidth: strokeWidth,
          layer: activeLayer,
        };
        setElements((prev) => [...prev, newPoly]);
        onSelectElement(newPoly);
      } else {
        const polyId = activePolyIdRef.current;
        let closedNow = false;
        setElements((prev) =>
          prev.map((el) => {
            if (el.id !== polyId) return el;
            const pts = el.points || [];
            if (pts.length >= 3 && Math.hypot(pos.x - pts[0].x, pos.y - pts[0].y) <= 14) {
              closedNow = true;
              return { ...el, closed: true };
            }
            return { ...el, points: [...pts, { x: pos.x, y: pos.y }] };
          })
        );
        if (closedNow) {
          activePolyIdRef.current = null;
          sound.playSnap();
        }
      }
      return;
    }

    isDrawingRef.current = true;
    startPosRef.current = pos;
    saveHistory();
    sound.playClick();

    if (currentTool === 'freehand') {
      const freeId = 'free_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      activeFreehandIdRef.current = freeId;
      const newFree: CanvasElement = {
        id: freeId,
        type: 'freehand',
        x1: pos.rx,
        y1: pos.ry,
        points: [{ x: pos.rx, y: pos.ry }],
        color: currentColor,
        lineWidth: strokeWidth,
        layer: activeLayer,
      };
      setElements((prev) => [...prev, newFree]);
      onSelectElement(newFree);
    } else {
      const newEl: CanvasElement = {
        id: 'el_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        type: currentTool,
        x1: pos.x,
        y1: pos.y,
        x2: currentTool === 'text' ? undefined : pos.x,
        y2: currentTool === 'text' ? undefined : pos.y,
        color: currentColor,
        lineWidth: strokeWidth,
        layer: activeLayer,
        label:
          currentTool === 'room'
            ? 'ROOM'
            : currentTool === 'text'
            ? 'Text Note'
            : currentTool === 'pool'
            ? 'SWIMMING POOL'
            : undefined,
        roomType: currentTool === 'room' ? 'bedroom' : currentTool === 'pool' ? 'pool' : undefined,
        furnitureType: currentTool === 'furniture' ? 'sofa_3p' : undefined,
      };

      setElements((prev) => [...prev, newEl]);
      onSelectElement(newEl);
      if (currentTool === 'text') {
        isDrawingRef.current = false;
      }
    }
  };

  const handleDoubleClick = () => {
    if (currentTool === 'poly' && activePolyIdRef.current) {
      const polyId = activePolyIdRef.current;
      setElements((prev) =>
        prev.map((el) =>
          el.id === polyId && (el.points?.length || 0) >= 3
            ? { ...el, closed: true }
            : el
        )
      );
      activePolyIdRef.current = null;
      sound.playSnap();
    }
  };

  // Mouse Move Event Handler
  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Panning
    if (isPanningRef.current) {
      setPanOffset({
        x: e.clientX - panStartRef.current.x,
        y: e.clientY - panStartRef.current.y,
      });
      return;
    }

    const pos = getWorldPos(e.clientX, e.clientY);
    onUpdateStatusCoords(Math.round(pos.rx), Math.round(pos.ry));

    // Resizing via Handle
    if (isDraggingRef.current && activeHandleRef.current && selectedElementId) {
      const handle = activeHandleRef.current;
      setElements((prev) =>
        prev.map((el) => {
          if (el.id !== selectedElementId) return el;
          const copy = { ...el };
          if (handle.includes('w')) copy.x1 = pos.x;
          if (handle.includes('e') && copy.x2 !== undefined) copy.x2 = pos.x;
          if (handle.includes('n')) copy.y1 = pos.y;
          if (handle.includes('s') && copy.y2 !== undefined) copy.y2 = pos.y;
          return copy;
        })
      );
      return;
    }

    // Dragging Selected Element Position
    if (isDraggingRef.current && selectedElementId && currentTool === 'select') {
      setElements((prev) =>
        prev.map((el) => {
          if (el.id !== selectedElementId) return el;
          const diffX = pos.x - el.x1;
          const diffY = pos.y - el.y1;
          return {
            ...el,
            x1: pos.x,
            y1: pos.y,
            x2: el.x2 !== undefined ? el.x2 + diffX : undefined,
            y2: el.y2 !== undefined ? el.y2 + diffY : undefined,
            points: el.points
              ? el.points.map((pt) => ({ x: pt.x + diffX, y: pt.y + diffY }))
              : undefined,
          };
        })
      );
      return;
    }

    // Active Freehand Drawing
    if (isDrawingRef.current && currentTool === 'freehand' && activeFreehandIdRef.current) {
      const freeId = activeFreehandIdRef.current;
      setElements((prev) =>
        prev.map((el) => {
          if (el.id !== freeId) return el;
          const pts = el.points || [];
          const last = pts[pts.length - 1];
          if (last && Math.hypot(pos.rx - last.x, pos.ry - last.y) < 3) return el;
          return { ...el, points: [...pts, { x: pos.rx, y: pos.ry }] };
        })
      );
      return;
    }

    // Active Shape Drawing
    if (isDrawingRef.current && selectedElementId) {
      setElements((prev) =>
        prev.map((el) => {
          if (el.id !== selectedElementId) return el;
          return { ...el, x2: pos.x, y2: pos.y };
        })
      );
    }
  };

  // Mouse Up Event Handler
  const handleMouseUp = () => {
    if (isPanningRef.current) {
      isPanningRef.current = false;
    }
    if (isDrawingRef.current || isDraggingRef.current) {
      isDrawingRef.current = false;
      isDraggingRef.current = false;
      activeHandleRef.current = null;
      activeFreehandIdRef.current = null;
      sound.playSnap();
    }
  };

  // Zoom Controls Handlers
  const handleZoomIn = () => setZoomLevel((z) => Math.min(3.5, z * 1.25));
  const handleZoomOut = () => setZoomLevel((z) => Math.max(0.3, z / 1.25));
  const handleResetZoom = () => {
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
    sound.playClick();
  };

  return (
    <div ref={containerRef} className="w-full h-full relative overflow-hidden bg-[#0b0f19]">
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onDoubleClick={handleDoubleClick}
        className="w-full h-full block cursor-crosshair"
      />
      {/* Style-change wipe overlay (see useStyleWipe) */}
      <div
        ref={wipeRef}
        aria-hidden="true"
        className="absolute inset-0 overflow-hidden pointer-events-none"
        style={{ display: 'none' }}
      >
        <div className="absolute inset-0 overflow-hidden will-change-transform">
          <canvas className="block w-full h-full will-change-transform" />
        </div>
        <div className="absolute inset-0 will-change-transform">
          <div className="absolute inset-y-0 right-full w-[3%] min-w-6 bg-gradient-to-r from-white/0 to-white/35" />
        </div>
      </div>

      {/* Render style switcher */}
      {onSetRenderStyle && (
        <div className="absolute bottom-12 left-1/2 -translate-x-1/2 z-20 flex flex-wrap justify-center gap-1.5 w-max max-w-[max(14rem,calc(100%-22rem))] select-none">
          {RENDER_STYLE_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={renderStyle === option.id}
              onClick={() => {
                sound.playClick();
                onSetRenderStyle(option.id);
              }}
              className={`px-3.5 py-1.5 rounded-full border text-[11px] font-dm-sans font-medium whitespace-nowrap shadow-lg transition-colors duration-200 cursor-pointer ${
                renderStyle === option.id
                  ? 'bg-[#4cc0ee] border-[#4cc0ee] text-[#08111f]'
                  : 'bg-[#0f1626]/95 border-[#22304d] text-slate-400 hover:text-slate-100 hover:border-[#3b5278]'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}

      {/* Floating Canvas Navigation Bar */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 bg-[#111827]/90 border border-[#1e293b] p-1 rounded-lg shadow-lg backdrop-blur select-none">
        <button
          onClick={handleZoomIn}
          className="w-7 h-7 rounded hover:bg-[#1e3a5f] text-slate-300 hover:text-[#4fc3f7] flex items-center justify-center transition-colors cursor-pointer"
          title="Zoom In"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleZoomOut}
          className="w-7 h-7 rounded hover:bg-[#1e3a5f] text-slate-300 hover:text-[#4fc3f7] flex items-center justify-center transition-colors cursor-pointer"
          title="Zoom Out"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleResetZoom}
          className="px-2 h-7 rounded hover:bg-[#1e3a5f] text-slate-300 hover:text-[#4fc3f7] text-[10px] font-dm-mono flex items-center justify-center transition-colors cursor-pointer"
          title="Fit & Reset Canvas"
        >
          <Maximize2 className="w-3 h-3 mr-1" />
          <span>{Math.round(zoomLevel * 100)}%</span>
        </button>
      </div>

      {/* Live Radar MiniMap */}
      {showMiniMap && (
        <MiniMap
          elements={elements}
          viewOffset={panOffset}
          zoomLevel={zoomLevel}
          canvasWidth={canvasRef.current?.clientWidth || 800}
          canvasHeight={canvasRef.current?.clientHeight || 500}
          onNavigate={(wx, wy) => {
            const cw = canvasRef.current?.clientWidth || 800;
            const ch = canvasRef.current?.clientHeight || 500;
            setPanOffset({
              x: cw / 2 - wx * zoomLevel,
              y: ch / 2 - wy * zoomLevel,
            });
          }}
        />
      )}
    </div>
  );
};
