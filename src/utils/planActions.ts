// Applies AI editing actions (from ARIA chat or voice) to the floor plan.
// Distances in actions are in meters; the canvas uses 20px = 1m.
import { AIActionCommand, CanvasElement, RoomType } from '../types';
import { FURNITURE_CATALOG } from '../data/furnitureCatalog';
import { autoFurnishEntireFloorPlan } from './furnishingUtils';

const PX = 20;

const ROOM_DEFAULTS: Partial<Record<RoomType, [number, number]>> = {
  bedroom: [8, 7],
  living: [12, 9],
  kitchen: [8, 6],
  bathroom: [5, 4],
  garage: [10, 8],
  pool: [10, 6],
};

const EDIT_TYPES = ['addRoom', 'addFurniture', 'moveElement', 'resizeElement', 'deleteElement', 'clearAll', 'autoFurnish'];

export const isEditAction = (action: AIActionCommand) => EDIT_TYPES.includes(action.type);

const num = (value: unknown, limit = 200): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(-limit, Math.min(limit, value)) : undefined;

const isArea = (el: CanvasElement) => el.type === 'room' || el.type === 'pool';

const newId = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

// Doors, windows and furniture whose centre lies within a room
function contentsOf(room: CanvasElement, elements: CanvasElement[]): Set<string> {
  const pad = 6;
  const left = Math.min(room.x1, room.x2 ?? room.x1) - pad;
  const right = Math.max(room.x1, room.x2 ?? room.x1) + pad;
  const top = Math.min(room.y1, room.y2 ?? room.y1) - pad;
  const bottom = Math.max(room.y1, room.y2 ?? room.y1) + pad;
  return new Set(
    elements
      .filter((el) => el.type === 'door' || el.type === 'window' || el.type === 'furniture')
      .filter((el) => {
        const cx = (el.x1 + (el.x2 ?? el.x1)) / 2;
        const cy = (el.y1 + (el.y2 ?? el.y1)) / 2;
        return cx >= left && cx <= right && cy >= top && cy <= bottom;
      })
      .map((el) => el.id)
  );
}

// Nearest spot to the plan centre that does not overlap another room
function freeSpot(elements: CanvasElement[], w: number, h: number) {
  const taken = elements.filter((el) => isArea(el) && el.x2 !== undefined && el.y2 !== undefined);
  let spot = { x: 400 - w / 2, y: 300 - h / 2 };
  let best = Infinity;
  for (let x = 40; x <= 1200; x += 20) {
    for (let y = 40; y <= 800; y += 20) {
      const distance = Math.hypot(x + w / 2 - 400, y + h / 2 - 300);
      const free = taken.every(
        (el) =>
          x + w <= Math.min(el.x1, el.x2!) ||
          x >= Math.max(el.x1, el.x2!) ||
          y + h <= Math.min(el.y1, el.y2!) ||
          y >= Math.max(el.y1, el.y2!)
      );
      if (distance < best && free) {
        best = distance;
        spot = { x, y };
      }
    }
  }
  return spot;
}

export function applyPlanActions(
  start: CanvasElement[],
  actions: AIActionCommand[],
  style: { color: string; layer: number }
): CanvasElement[] {
  let elements = start;

  for (const action of actions) {
    const x = num(action.x);
    const y = num(action.y);
    const width = num(action.width);
    const height = num(action.height);
    const target = elements.find((el) => el.id === action.id);

    if (action.type === 'addRoom' && action.roomType) {
      const [dw, dh] = ROOM_DEFAULTS[action.roomType] || [6, 5];
      const w = Math.max(width ?? dw, 1) * PX;
      const h = Math.max(height ?? dh, 1) * PX;
      const spot = x !== undefined && y !== undefined ? { x: x * PX, y: y * PX } : freeSpot(elements, w, h);
      elements = [
        ...elements,
        {
          id: newId('el'),
          type: action.roomType === 'pool' ? 'pool' : 'room',
          roomType: action.roomType,
          label: action.label || action.roomType.toUpperCase(),
          x1: spot.x,
          y1: spot.y,
          x2: spot.x + w,
          y2: spot.y + h,
          color: style.color,
          lineWidth: 2,
          layer: style.layer,
        },
      ];
    } else if (action.type === 'addFurniture' && action.furnitureType) {
      const item = FURNITURE_CATALOG.find((f) => f.id === action.furnitureType);
      if (!item) continue;
      const left = x !== undefined ? x * PX : 400 - item.width / 2;
      const top = y !== undefined ? y * PX : 300 - item.height / 2;
      elements = [
        ...elements,
        {
          id: newId('furn'),
          type: 'furniture',
          furnitureType: action.furnitureType,
          label: item.name,
          x1: left,
          y1: top,
          x2: left + item.width,
          y2: top + item.height,
          color: '#a78bfa',
          lineWidth: 1.5,
          layer: 3,
        },
      ];
    } else if (action.type === 'moveElement' && target) {
      const dx = (num(action.dx) ?? 0) * PX;
      const dy = (num(action.dy) ?? 0) * PX;
      const ids = isArea(target) ? contentsOf(target, elements) : new Set<string>();
      ids.add(target.id);
      elements = elements.map((el) =>
        ids.has(el.id)
          ? {
              ...el,
              x1: el.x1 + dx,
              y1: el.y1 + dy,
              x2: el.x2 === undefined ? el.x2 : el.x2 + dx,
              y2: el.y2 === undefined ? el.y2 : el.y2 + dy,
              points: el.points?.map((p) => ({ x: p.x + dx, y: p.y + dy })),
            }
          : el
      );
    } else if (action.type === 'resizeElement' && target) {
      // Keeps the top-left corner in place
      elements = elements.map((el) =>
        el.id === target.id
          ? {
              ...el,
              x1: Math.min(el.x1, el.x2 ?? el.x1),
              y1: Math.min(el.y1, el.y2 ?? el.y1),
              x2: Math.min(el.x1, el.x2 ?? el.x1) + (width && width > 0 ? width * PX : Math.abs((el.x2 ?? el.x1) - el.x1)),
              y2: Math.min(el.y1, el.y2 ?? el.y1) + (height && height > 0 ? height * PX : Math.abs((el.y2 ?? el.y1) - el.y1)),
            }
          : el
      );
    } else if (action.type === 'deleteElement' && target) {
      const ids = isArea(target) ? contentsOf(target, elements) : new Set<string>();
      // Keep doors and windows that a neighbouring room shares
      elements
        .filter((other) => isArea(other) && other.id !== target.id)
        .forEach((other) =>
          contentsOf(other, elements).forEach((id) => {
            if (elements.find((el) => el.id === id)?.type !== 'furniture') ids.delete(id);
          })
        );
      ids.add(target.id);
      elements = elements.filter((el) => !ids.has(el.id));
    } else if (action.type === 'clearAll') {
      elements = [];
    } else if (action.type === 'autoFurnish') {
      elements = [...elements, ...autoFurnishEntireFloorPlan(elements)];
    }
  }

  return elements;
}
