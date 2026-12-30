import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense, lazy } from 'react';
import {
  CanvasElement,
  ToolType,
  RenderStyle,
  AppMode,
  Layer,
  RoomType,
  CanvasSnapshot,
  AIActionCommand,
  ProjectMetadata,
  TemplateProject,
  FurnitureType,
  PlotConfiguration,
  SolarVentilationState,
} from './types';
import { TopBar } from './components/TopBar';
import { Sidebar } from './components/Sidebar';
import { CanvasToolbar } from './components/CanvasToolbar';
import { Canvas2D } from './components/Canvas2D';
import { RightPanel } from './components/RightPanel';
import { StatusBar } from './components/StatusBar';
import { CollapsibleBar, HiddenBarTabs } from './components/CollapsibleBar';
import { HomePage } from './components/HomePage';
import { useAutoSave } from './utils/useAutoSave';
import { AuthPages, AuthMode } from './components/AuthPages';
import { CloudProjectsModal } from './components/CloudProjectsModal';
import { PanelLeftOpen, Loader2, MailWarning } from 'lucide-react';
import { onAuthStateChanged, sendEmailVerification, signOut, User } from 'firebase/auth';
import { auth, testConnection } from './firebase';
import { CloudProjectRecord, syncUserProfile } from './services/firebaseService';

// Lazy-load heavy views, modals, and auxiliary controls to optimize initial bundle size
const View3D = lazy(() => import('./components/View3D').then((m) => ({ default: m.View3D })));
const AIAssistant = lazy(() => import('./components/AIAssistant').then((m) => ({ default: m.AIAssistant })));
import { applyPlanActions, isEditAction } from './utils/planActions';
const VoiceControl = lazy(() => import('./components/VoiceControl').then((m) => ({ default: m.VoiceControl })));
const GestureControl = lazy(() => import('./components/GestureControl').then((m) => ({ default: m.GestureControl })));
const SolarVentilationBar = lazy(() => import('./components/SolarVentilationBar').then((m) => ({ default: m.SolarVentilationBar })));
const TemplatesModal = lazy(() => import('./components/TemplatesModal').then((m) => ({ default: m.TemplatesModal })));
const AnalysisModal = lazy(() => import('./components/AnalysisModal').then((m) => ({ default: m.AnalysisModal })));
const ProjectSettingsModal = lazy(() => import('./components/ProjectSettingsModal').then((m) => ({ default: m.ProjectSettingsModal })));
const AIGeneratorModal = lazy(() => import('./components/AIGeneratorModal').then((m) => ({ default: m.AIGeneratorModal })));
const PlotSettingsModal = lazy(() => import('./components/PlotSettingsModal').then((m) => ({ default: m.PlotSettingsModal })));

import { FURNITURE_CATALOG } from './data/furnitureCatalog';
import { TEMPLATES } from './data/templates';
import { exportHighResPNG, exportToSVG } from './utils/exportUtils';
import { autoFurnishEntireFloorPlan } from './utils/furnishingUtils';
import { sound } from './utils/audio';
import { validateSetbacks } from './utils/setbackUtils';

const INITIAL_LAYERS: Layer[] = [
  { id: 0, name: 'Floor Plan & Rooms', color: '#4fc3f7', visible: true },
  { id: 1, name: 'Walls & Openings', color: '#f59e0b', visible: true },
  { id: 2, name: 'Dimensions & Annotations', color: '#10b981', visible: true },
  { id: 3, name: 'Furniture & Fixtures', color: '#a78bfa', visible: true },
];

const INITIAL_METADATA: ProjectMetadata = {
  projectName: 'Modern Luxury Villa Residence',
  clientName: 'Private Client',
  architectName: 'SS Developments Lead Architect',
  location: 'Los Angeles, CA',
  scale: '1:50',
  date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
  revision: 'A.01',
  unit: 'metric',
};

const INITIAL_PLOT_CONFIG: PlotConfiguration = {
  widthM: 45,
  depthM: 30,
  frontSetbackM: 4.5,
  rearSetbackM: 3.0,
  leftSetbackM: 2.0,
  rightSetbackM: 2.0,
  roadFrontage: 'east',
  northAngleDeg: 0,
  shape: 'rectangular',
};

const INITIAL_SOLAR_STATE: SolarVentilationState = {
  timeOfDayHour: 14.0, // 2:00 PM
  season: 'summer',
  simulationActive: true,
  windSpeedKmh: 14,
  windDirectionDeg: 65,
  showShadows: true,
  showAirflowStreams: true,
};

const ROOM_SIZES: Record<RoomType, [number, number]> = {
  bedroom: [160, 140],
  bathroom: [80, 80],
  kitchen: [140, 100],
  living: [220, 160],
  garage: [200, 140],
  office: [140, 110],
  pool: [220, 110],
  dining: [140, 120],
  balcony: [160, 60],
  hallway: [80, 160],
  closet: [60, 60],
  patio: [180, 120],
  garden: [200, 140],
};

const ROOM_LABELS: Record<RoomType, string> = {
  bedroom: 'BEDROOM',
  bathroom: 'BATHROOM',
  kitchen: 'KITCHEN',
  living: 'LIVING ROOM',
  garage: 'GARAGE',
  office: 'OFFICE',
  pool: 'POOL',
  dining: 'DINING ROOM',
  balcony: 'BALCONY',
  hallway: 'FOYER / HALLWAY',
  closet: 'WALK-IN CLOSET',
  patio: 'OUTDOOR PATIO',
  garden: 'LANDSCAPE GARDEN',
};

export default function App() {
  // Application Modes & Rendering
  const [appMode, setAppMode] = useState<AppMode>('blueprint');
  const [renderStyle, setRenderStyle] = useState<RenderStyle>('blueprint');

  // Tools & Styling
  const [currentTool, setCurrentTool] = useState<ToolType>('room');
  const [currentColor, setCurrentColor] = useState<string>('#4fc3f7');
  const [strokeWidth, setStrokeWidth] = useState<number>(2);
  const [gridSize, setGridSize] = useState<number>(20);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [showGrid, setShowGrid] = useState<boolean>(true);

  // Project Metadata & Modals
  const [projectMetadata, setProjectMetadata] = useState<ProjectMetadata>(INITIAL_METADATA);
  const [isTemplatesModalOpen, setIsTemplatesModalOpen] = useState<boolean>(false);
  const [isAnalysisModalOpen, setIsAnalysisModalOpen] = useState<boolean>(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
  const [isAIGeneratorOpen, setIsAIGeneratorOpen] = useState<boolean>(false);
  const [isPlotModalOpen, setIsPlotModalOpen] = useState<boolean>(false);

  // Plot & Solar Study State
  const [plotConfig, setPlotConfig] = useState<PlotConfiguration>(INITIAL_PLOT_CONFIG);
  const [solarState, setSolarState] = useState<SolarVentilationState>(INITIAL_SOLAR_STATE);
  const [showSolarBar, setShowSolarBar] = useState<boolean>(true);

  // Voice Architecture Control & Walkthrough Mode
  const [voiceActive, setVoiceActive] = useState<boolean>(false);
  const [isWalkthrough, setIsWalkthrough] = useState<boolean>(false);

  // Light / Dark Theme
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // Right Side Panel Open / Collapsed
  const [isRightPanelOpen, setIsRightPanelOpen] = useState<boolean>(true);
  const [isLeftBarOpen, setIsLeftBarOpen] = useState<boolean>(true);
  const [isTopBarHidden, setIsTopBarHidden] = useState<boolean>(false);
  const [isSolarBarHidden, setIsSolarBarHidden] = useState<boolean>(false);
  const [isToolbarHidden, setIsToolbarHidden] = useState<boolean>(false);

  // Apply theme class to document root
  useEffect(() => {
    document.documentElement.classList.toggle('theme-light', theme === 'light');
  }, [theme]);

  // Layers
  const [layers, setLayers] = useState<Layer[]>(INITIAL_LAYERS);
  const [activeLayer, setActiveLayer] = useState<number>(0);

  // Elements & Undo History
  const [elements, setElements] = useState<CanvasElement[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const sampleDraftRef = useRef<CanvasElement[]>([]);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);

  // 3D View Parameters
  const [rot3dX, setRot3dX] = useState<number>(30);
  const [rot3dY, setRot3dY] = useState<number>(45);
  const [zoom3d, setZoom3d] = useState<number>(8);
  const [height3d, setHeight3d] = useState<number>(3);
  const [autoRotate, setAutoRotate] = useState<boolean>(true);

  // Hand Gestures
  const [gestureActive, setGestureActive] = useState<boolean>(false);
  const [showGestureGuide, setShowGestureGuide] = useState<boolean>(false);

  // Status Bar Coordinates
  const [cursorCoords, setCursorCoords] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Firebase Auth & Cloud Persistence State
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [authView, setAuthView] = useState<AuthMode>(() => {
    const p = window.location.pathname.toLowerCase();
    return p.includes('register') ? 'register' : 'login';
  });
  const [showAuthScreen, setShowAuthScreen] = useState<boolean>(() => {
    const p = window.location.pathname.toLowerCase();
    return p.includes('login') || p.includes('register');
  });
  const [showHome, setShowHome] = useState<boolean>(() => window.location.pathname === '/');
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isCloudModalOpen, setIsCloudModalOpen] = useState<boolean>(false);
  const [currentCloudProjectId, setCurrentCloudProjectId] = useState<string | null>(null);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);

  // Custom React Dialog State (avoids window.prompt / window.confirm in iframe)
  const [isAddLayerOpen, setIsAddLayerOpen] = useState<boolean>(false);
  const [newLayerTitle, setNewLayerTitle] = useState<string>('');
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState<boolean>(false);

  // Startup Firestore Connection Test + Auth Listener
  useEffect(() => {
    testConnection();
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setShowAuthScreen(false);
        setAuthNotice(null);
        if (/^\/(login|register)/.test(window.location.pathname)) {
          window.history.replaceState({}, '', '/studio');
        }
        const providerId =
          firebaseUser.providerData.some((p) => p.providerId === 'google.com')
            ? 'google.com'
            : 'password';
        syncUserProfile(firebaseUser, providerId).catch((err) =>
          console.warn('Profile sync note:', err)
        );
      }
    });
    return () => unsubscribe();
  }, []);

  // Sync browser back/forward for /, /studio, /login and /register
  useEffect(() => {
    const onPopState = () => {
      const p = window.location.pathname.toLowerCase();
      setShowHome(p === '/');
      if (p.includes('register')) {
        setAuthView('register');
        setShowAuthScreen(true);
      } else if (p.includes('login')) {
        setAuthView('login');
        setShowAuthScreen(true);
      } else {
        setShowAuthScreen(false);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateAuthMode = useCallback((mode: AuthMode) => {
    setAuthView(mode);
    setShowAuthScreen(true);
    const targetPath = mode === 'register' ? '/register' : '/login';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  const exitAuthToStudio = useCallback(() => {
    setShowAuthScreen(false);
    setShowHome(false);
    setAuthNotice(null);
    if (window.location.pathname !== '/studio') {
      window.history.pushState({}, '', '/studio');
    }
  }, []);

  // Saving, exporting and sharing need an account
  const requireAuth = (reason: string) => {
    if (user) return true;
    setAuthNotice(reason);
    setShowHome(false);
    navigateAuthMode('login');
    return false;
  };

  const handleSignOut = async () => {
    sound.playClick();
    await signOut(auth);
    // Do not leave this account's plan on screen for whoever signs in next
    setCurrentCloudProjectId(null);
    setElements(sampleDraftRef.current);
    setProjectMetadata(INITIAL_METADATA);
    setLayers(INITIAL_LAYERS);
    setPlotConfig(INITIAL_PLOT_CONFIG);
    setHistory([]);
    setSelectedElementId(null);
    navigateAuthMode('login');
  };

  const saveStatus = useAutoSave({
    user,
    metadata: projectMetadata,
    elements,
    layers,
    plotConfig,
    cloudId: currentCloudProjectId,
    onCloudId: setCurrentCloudProjectId,
    onRestore: (draft) => {
      setElements(draft.elements);
      setLayers(draft.layers);
      setPlotConfig(draft.plotConfig);
      setProjectMetadata(draft.metadata);
      setCurrentCloudProjectId(draft.cloudId);
    },
  });

  // Airflow drives the moving 3D view, so switching it off also stops the camera turning
  const handleChangeSolarState = (updater: (prev: SolarVentilationState) => SolarVentilationState) => {
    const next = updater(solarState);
    if (next.showAirflowStreams !== solarState.showAirflowStreams) setAutoRotate(next.showAirflowStreams);
    setSolarState(next);
  };

  // Save current state into history
  const saveHistory = useCallback(() => {
    setHistory((prev) => {
      const next = [...prev, JSON.stringify(elements)];
      if (next.length > 30) next.shift();
      return next;
    });
  }, [elements]);

  // Undo action
  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const copy = [...prev];
      const previousState = copy.pop();
      if (previousState) {
        setElements(JSON.parse(previousState));
        setSelectedElementId(null);
        sound.playSnap();
      }
      return copy;
    });
  }, []);

  // Initialize initial sample architectural blueprint
  useEffect(() => {
    const cx = 400;
    const cy = 280;

    const initialDraft: CanvasElement[] = [
      {
        id: 'el_1',
        type: 'room',
        x1: cx - 200,
        y1: cy - 160,
        x2: cx + 200,
        y2: cy + 160,
        color: '#4fc3f7',
        lineWidth: 2,
        layer: 0,
        label: 'GREAT LIVING ROOM',
        roomType: 'living',
      },
      {
        id: 'el_furn_1',
        type: 'furniture',
        furnitureType: 'sofa_l',
        x1: cx - 140,
        y1: cy - 60,
        x2: cx - 84,
        y2: cy - 14,
        color: '#a78bfa',
        lineWidth: 1.5,
        layer: 3,
        label: 'L-Sofa',
      },
      {
        id: 'el_furn_2',
        type: 'furniture',
        furnitureType: 'coffee_table',
        x1: cx - 70,
        y1: cy - 45,
        x2: cx - 44,
        y2: cy - 29,
        color: '#a78bfa',
        lineWidth: 1.5,
        layer: 3,
      },
      {
        id: 'el_2',
        type: 'room',
        x1: cx + 200,
        y1: cy - 160,
        x2: cx + 360,
        y2: cy + 0,
        color: '#4fc3f7',
        lineWidth: 2,
        layer: 0,
        label: 'KITCHEN & PANTRY',
        roomType: 'kitchen',
      },
      {
        id: 'el_furn_3',
        type: 'furniture',
        furnitureType: 'kitchen_island',
        x1: cx + 230,
        y1: cy - 110,
        x2: cx + 280,
        y2: cy - 88,
        color: '#a78bfa',
        lineWidth: 1.5,
        layer: 3,
      },
      {
        id: 'el_3',
        type: 'room',
        x1: cx + 200,
        y1: cy + 0,
        x2: cx + 360,
        y2: cy + 160,
        color: '#4fc3f7',
        lineWidth: 2,
        layer: 0,
        label: 'PRIMARY SUITE',
        roomType: 'bedroom',
      },
      {
        id: 'el_furn_4',
        type: 'furniture',
        furnitureType: 'bed_king',
        x1: cx + 240,
        y1: cy + 40,
        x2: cx + 284,
        y2: cy + 80,
        color: '#a78bfa',
        lineWidth: 1.5,
        layer: 3,
      },
      {
        id: 'el_4',
        type: 'room',
        x1: cx - 360,
        y1: cy - 160,
        x2: cx - 200,
        y2: cy - 20,
        color: '#4fc3f7',
        lineWidth: 2,
        layer: 0,
        label: 'GUEST BEDROOM',
        roomType: 'bedroom',
      },
      {
        id: 'el_5',
        type: 'room',
        x1: cx - 360,
        y1: cy - 20,
        x2: cx - 200,
        y2: cy + 160,
        color: '#4fc3f7',
        lineWidth: 2,
        layer: 0,
        label: 'SPA BATH & UTILITY',
        roomType: 'bathroom',
      },
      {
        id: 'el_door_1',
        type: 'door',
        x1: cx - 200,
        y1: cy - 100,
        x2: cx - 200,
        y2: cy - 65,
        color: '#f59e0b',
        lineWidth: 2,
        layer: 1,
      },
      {
        id: 'el_door_2',
        type: 'door',
        x1: cx + 200,
        y1: cy - 80,
        x2: cx + 200,
        y2: cy - 45,
        color: '#f59e0b',
        lineWidth: 2,
        layer: 1,
      },
      {
        id: 'el_door_3',
        type: 'door',
        x1: cx + 200,
        y1: cy + 60,
        x2: cx + 200,
        y2: cy + 95,
        color: '#f59e0b',
        lineWidth: 2,
        layer: 1,
      },
      {
        id: 'el_win_1',
        type: 'window',
        x1: cx - 120,
        y1: cy - 160,
        x2: cx + 40,
        y2: cy - 160,
        color: '#10b981',
        lineWidth: 2.5,
        layer: 1,
      },
      {
        id: 'el_win_2',
        type: 'window',
        x1: cx + 360,
        y1: cy + 40,
        x2: cx + 360,
        y2: cy + 120,
        color: '#10b981',
        lineWidth: 2.5,
        layer: 1,
      },
    ];

    sampleDraftRef.current = initialDraft;
    setElements(initialDraft);
  }, []);

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      if (e.key === 'Escape' && isWalkthrough) {
        setIsWalkthrough(false);
        return;
      }

      if (e.ctrlKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedElementId) {
          saveHistory();
          sound.playDelete();
          setElements((prev) => prev.filter((el) => el.id !== selectedElementId));
          setSelectedElementId(null);
        }
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const keyMap: Record<string, ToolType> = {
          s: 'select',
          r: 'room',
          w: 'wall',
          d: 'door',
          c: 'circle',
          a: 'arrow',
          p: 'poly',
          f: 'freehand',
          t: 'text',
          m: 'measure',
        };
        const mapped = keyMap[e.key.toLowerCase()];
        if (mapped) {
          sound.playClick();
          setCurrentTool(mapped);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, selectedElementId, saveHistory, isWalkthrough]);

  // Switch App Mode
  const handleSetMode = (mode: AppMode) => {
    setAppMode(mode);
    if (mode === 'realistic') {
      setRenderStyle('realistic');
    } else if (mode === 'blueprint') {
      setRenderStyle('blueprint');
      setIsWalkthrough(false);
    }
  };

  // Add Room Preset
  const handleAddPresetRoom = (type: RoomType) => {
    const cx = 400;
    const cy = 300;
    const s = ROOM_SIZES[type] || [120, 100];
    saveHistory();
    sound.playClick();

    // Drop the room in the free spot nearest the centre, so presets don't stack on each other
    const [w, h] = s;
    const taken = elements.filter((el) => (el.type === 'room' || el.type === 'pool') && el.x2 !== undefined && el.y2 !== undefined);
    const isFree = (x: number, y: number) =>
      taken.every(
        (el) =>
          x + w <= Math.min(el.x1, el.x2!) ||
          x >= Math.max(el.x1, el.x2!) ||
          y + h <= Math.min(el.y1, el.y2!) ||
          y >= Math.max(el.y1, el.y2!)
      );
    let spot = { x: cx - w / 2, y: cy - h / 2 };
    let best = Infinity;
    for (let x = 40; x <= 1200; x += 20) {
      for (let y = 40; y <= 800; y += 20) {
        const distance = Math.hypot(x + w / 2 - cx, y + h / 2 - cy);
        if (distance < best && isFree(x, y)) {
          best = distance;
          spot = { x, y };
        }
      }
    }

    const newRoom: CanvasElement = {
      id: 'el_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      type: type === 'pool' ? 'pool' : 'room',
      x1: spot.x,
      y1: spot.y,
      x2: spot.x + w,
      y2: spot.y + h,
      color: currentColor,
      lineWidth: 2,
      layer: activeLayer,
      roomType: type,
      label: ROOM_LABELS[type] || 'ROOM',
    };

    setElements((prev) => [...prev, newRoom]);
    setSelectedElementId(newRoom.id);
  };

  // Add Furniture from catalog
  const handleAddFurniture = (furnitureType: FurnitureType) => {
    const itemDef = FURNITURE_CATALOG.find((f) => f.id === furnitureType);
    const fw = itemDef ? itemDef.width : 30;
    const fh = itemDef ? itemDef.height : 20;

    const cx = 400;
    const cy = 300;
    saveHistory();
    sound.playClick();

    const newFurniture: CanvasElement = {
      id: 'furn_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      type: 'furniture',
      furnitureType,
      x1: cx - fw / 2,
      y1: cy - fh / 2,
      x2: cx + fw / 2,
      y2: cy + fh / 2,
      color: '#a78bfa',
      lineWidth: 1.5,
      layer: 3,
      label: itemDef?.name,
    };

    setElements((prev) => [...prev, newFurniture]);
    setSelectedElementId(newFurniture.id);
  };

  // Smart Auto-Furnish All Rooms
  const handleAutoFurnish = () => {
    saveHistory();
    const newItems = autoFurnishEntireFloorPlan(elements);
    setElements((prev) => [...prev, ...newItems]);
    sound.playSuccess();
  };

  // Load Template from library
  const handleSelectTemplate = (template: TemplateProject) => {
    saveHistory();
    setCurrentCloudProjectId(null);
    setElements(template.elements);
    setSelectedElementId(null);
    setProjectMetadata((prev) => ({
      ...prev,
      projectName: template.name,
    }));
  };

  // Delete Selected Element
  const handleDeleteSelected = () => {
    if (selectedElementId) {
      saveHistory();
      sound.playDelete();
      setElements((prev) => prev.filter((el) => el.id !== selectedElementId));
      setSelectedElementId(null);
    }
  };

  // Layer Management
  const handleAddLayer = () => {
    setNewLayerTitle(`Layer ${layers.length + 1}`);
    setIsAddLayerOpen(true);
  };

  const confirmAddLayer = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newLayerTitle.trim();
    if (!name) return;
    const colors = ['#4fc3f7', '#f59e0b', '#10b981', '#ef4444', '#a78bfa', '#fb7185'];
    const newLayer: Layer = {
      id: layers.length > 0 ? Math.max(...layers.map((l) => l.id)) + 1 : 0,
      name,
      color: colors[layers.length % colors.length],
      visible: true,
    };
    setLayers((prev) => [...prev, newLayer]);
    setActiveLayer(newLayer.id);
    setIsAddLayerOpen(false);
    sound.playSuccess();
  };

  const handleToggleLayerVisible = (layerId: number) => {
    setLayers((prev) =>
      prev.map((l) => (l.id === layerId ? { ...l, visible: l.visible === false ? true : false } : l))
    );
    sound.playClick();
  };

  // Clear Canvas
  const handleClear = () => {
    setIsClearConfirmOpen(true);
  };

  const confirmClearCanvas = () => {
    saveHistory();
    sound.playDelete();
    setElements([]);
    setSelectedElementId(null);
    setIsClearConfirmOpen(false);
  };

  // Export High-Res PNG with Certified Title Block
  const handleExportPNG = () => {
    if (!requireAuth('Sign in to export your plan.')) return;
    const canvas = document.querySelector('canvas') as HTMLCanvasElement;
    if (canvas) {
      const dataUrl = exportHighResPNG(canvas, projectMetadata, 2);
      const link = document.createElement('a');
      link.download = `${projectMetadata.projectName.toLowerCase().replace(/\s+/g, '-')}-blueprint.png`;
      link.href = dataUrl;
      link.click();
      sound.playSuccess();
    }
  };

  // Export Scalable Vector SVG for CAD
  const handleExportSVG = () => {
    if (!requireAuth('Sign in to export your plan.')) return;
    const svgContent = exportToSVG(elements, projectMetadata);
    const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
    const link = document.createElement('a');
    link.download = `${projectMetadata.projectName.toLowerCase().replace(/\s+/g, '-')}-vector.svg`;
    link.href = URL.createObjectURL(blob);
    link.click();
    sound.playSuccess();
  };

  // Interactive Object State Toggle (Doors, Lights, BBQ/Fire, Water Fountains/Pools, Cars/Engines)
  const handleToggleInteractiveState = useCallback((id: string) => {
    setElements((prev) =>
      prev.map((el) => {
        if (el.id !== id) return el;
        saveHistory();

        if (el.type === 'door' || el.furnitureType === 'compound_gate') {
          const nextState = el.isOpen === false ? true : false;
          if (nextState) sound.playDoorOpen();
          else sound.playDoorClose();
          return { ...el, isOpen: nextState };
        }

        if (el.furnitureType === 'garden_light' || el.furnitureType === 'tv_unit') {
          const nextState = el.isOn === false ? true : false;
          sound.playLightClick();
          return { ...el, isOn: nextState };
        }

        if (el.furnitureType === 'outdoor_bbq' || el.furnitureType === 'stove') {
          const nextState = el.isOn === true ? false : true;
          sound.playFireIgnite();
          return { ...el, isOn: nextState };
        }

        if (
          el.type === 'pool' ||
          el.furnitureType === 'garden_fountain' ||
          el.furnitureType === 'bathtub' ||
          el.furnitureType === 'shower'
        ) {
          const nextState = el.waterActive === false ? true : false;
          sound.playWaterSplash();
          return { ...el, waterActive: nextState };
        }

        if (el.furnitureType === 'car' || el.furnitureType === 'suv') {
          const nextState = el.isOn === false ? true : false;
          sound.playCarHonk();
          return { ...el, isOn: nextState };
        }

        // Generic toggle
        const nextState = el.isOpen === false ? true : false;
        return { ...el, isOpen: nextState };
      })
    );
  }, [saveHistory]);

  // Real-time setback validation & auto-tagging (clears flags when moved back inside bounds)
  useEffect(() => {
    if (!plotConfig) return;
    const { elements: validatedElements } = validateSetbacks(elements, plotConfig);
    const anyDiff = validatedElements.some(
      (updatedEl, i) =>
        updatedEl.isSetbackViolated !== elements[i]?.isSetbackViolated ||
        updatedEl.setbackViolationAmountM !== elements[i]?.setbackViolationAmountM
    );
    if (anyDiff) {
      setElements(validatedElements);
    }
  }, [elements, plotConfig]);

  // Execute Action triggered from Gemini AI Assistant or Voice Control
  const handleExecuteAIAction = (action: AIActionCommand) => {
    switch (action.type) {
      case 'addRoom':
        if (action.roomType) {
          handleAddPresetRoom(action.roomType);
          if (action.label) {
            setElements((prev) => {
              if (prev.length === 0) return prev;
              const copy = [...prev];
              copy[copy.length - 1].label = action.label;
              return copy;
            });
          }
        }
        break;
      case 'addFurniture':
        if (action.furnitureType) {
          handleAddFurniture(action.furnitureType);
        }
        break;
      case 'setTool':
        if (action.tool) setCurrentTool(action.tool);
        break;
      case 'setStyle':
        if (action.style) setRenderStyle(action.style);
        break;
      case 'setMode':
        if (action.mode) handleSetMode(action.mode);
        break;
      case 'loadTemplate':
        if (action.templateId) {
          const tmpl = TEMPLATES.find((t) => t.id === action.templateId);
          if (tmpl) {
            handleSelectTemplate(tmpl);
            sound.playSuccess();
          }
        }
        break;
      case 'batchAddElements':
        if (action.elements && action.elements.length > 0) {
          saveHistory();
          sound.playSuccess();
          setElements((prev) => [...prev, ...action.elements!]);
        }
        break;
      case 'autoFurnish':
        handleAutoFurnish();
        break;
      case 'undo':
        handleUndo();
        break;
      case 'clearAll':
        saveHistory();
        sound.playDelete();
        setElements([]);
        setSelectedElementId(null);
        break;
    }
  };

  // Runs a batch of AI actions (chat or voice). All plan edits form a single undo step.
  const handleExecuteAIActions = (actions: AIActionCommand[]) => {
    const edits = actions.filter(isEditAction);
    if (edits.length > 0) {
      const next = applyPlanActions(elements, edits, { color: currentColor, layer: activeLayer });
      saveHistory();
      sound.playSuccess();
      setElements(next);
      setSelectedElementId(null);
    }
    actions
      .filter((a) => !isEditAction(a))
      .forEach((a) => {
        if (a.type === 'startWalkthrough') {
          setAppMode('3d');
          setIsWalkthrough(true);
        } else if (a.type === 'openGenerator') {
          setIsAIGeneratorOpen(true);
        } else if (a.type === 'openAnalysis') {
          setIsAnalysisModalOpen(true);
        } else {
          handleExecuteAIAction(a);
        }
      });
  };

  // Voice asks for confirmation before wiping the canvas
  const handleExecuteVoiceActions = (actions: AIActionCommand[]) => {
    handleExecuteAIActions(actions.filter((a) => a.type !== 'clearAll'));
    if (actions.some((a) => a.type === 'clearAll')) handleClear();
  };

  const selectedElement = useMemo(
    () => elements.find((el) => el.id === selectedElementId) || null,
    [elements, selectedElementId]
  );

  const canvasSnapshot: CanvasSnapshot = useMemo(() => {
    const roomsList = elements
      .filter((e) => e.type === 'room')
      .map((e) => {
        const w = e.x2 !== undefined ? Math.round(Math.abs(e.x2 - e.x1)) : 0;
        const h = e.y2 !== undefined ? Math.round(Math.abs(e.y2 - e.y1)) : 0;
        const areaM2 = Math.round((w * 0.05) * (h * 0.05) * 10) / 10;
        return {
          label: e.label || e.roomType || 'ROOM',
          type: e.roomType,
          w,
          h,
          areaM2,
          layer: e.layer,
        };
      });

    const totalAreaM2 = roomsList.reduce((sum, r) => sum + r.areaM2, 0);

    const toMeters = (px: number) => Math.round((px / 20) * 10) / 10;
    const items = elements.slice(0, 150).map((e) => ({
      id: e.id,
      type: e.type,
      label: e.label || e.roomType || e.furnitureType,
      x: toMeters(Math.min(e.x1, e.x2 ?? e.x1)),
      y: toMeters(Math.min(e.y1, e.y2 ?? e.y1)),
      width: toMeters(Math.abs((e.x2 ?? e.x1) - e.x1)),
      height: toMeters(Math.abs((e.y2 ?? e.y1) - e.y1)),
    }));

    return {
      items,
      plot: plotConfig,
      elementCount: elements.length,
      currentTool,
      renderStyle,
      appMode,
      gridSize,
      unit: projectMetadata.unit,
      rooms: roomsList,
      totalAreaM2: Math.round(totalAreaM2 * 10) / 10,
      walls: elements.filter((e) => e.type === 'wall').length,
      doors: elements.filter((e) => e.type === 'door').length,
      windows: elements.filter((e) => e.type === 'window').length,
      furniture: elements.filter((e) => e.type === 'furniture').length,
      layers: layers.map((l) => l.name),
      selectedElement: selectedElement
        ? { type: selectedElement.type, label: selectedElement.label || selectedElement.roomType }
        : null,
    };
  }, [elements, currentTool, renderStyle, appMode, gridSize, layers, selectedElement, projectMetadata.unit, plotConfig]);

  const builtUpAreaM2 = useMemo(() => {
    return Math.round(canvasSnapshot.totalAreaM2 * 1.18 * 10) / 10;
  }, [canvasSnapshot.totalAreaM2]);

  if (showHome) {
    return (
      <HomePage
        onStart={() => {
          sound.playClick();
          if (user) {
            exitAuthToStudio();
          } else {
            setShowHome(false);
            navigateAuthMode('login');
          }
        }}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="h-screen w-screen bg-[#0d1117] text-slate-200 flex items-center justify-center font-dm-mono text-xs gap-2.5">
        <Loader2 className="w-4 h-4 animate-spin text-[#4fc3f7]" />
        <span>Initializing SS Design Studio…</span>
      </div>
    );
  }

  // The studio needs an account, including when /studio is opened directly
  if (showAuthScreen || !user) {
    return (
      <AuthPages
        mode={authView}
        onChangeMode={navigateAuthMode}
        onSuccess={exitAuthToStudio}
        notice={authNotice}
      />
    );
  }

  return (
    <div className="flex flex-col h-screen w-screen bg-[#0d1117] overflow-hidden select-none font-dm-sans text-slate-100">
      {/* Email verification reminder for newly registered email/password accounts */}
      {user && !user.emailVerified && (
        <div className="bg-amber-950/70 px-4 py-1.5 text-[11px] font-dm-sans text-amber-200 flex items-center justify-between gap-3 shrink-0 z-30">
          <div className="flex items-center gap-2 truncate">
            <MailWarning className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">
              {verifyNotice ||
                `Verify ${user.email} to enable cloud blueprint saving & sync.`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                try {
                  await sendEmailVerification(user);
                  setVerifyNotice(`Verification link sent to ${user.email}.`);
                } catch (err: any) {
                  setVerifyNotice(err?.message || 'Unable to resend link right now.');
                }
              }}
              className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-dm-mono text-[10px] cursor-pointer"
            >
              Resend Email
            </button>
            <button
              type="button"
              onClick={async () => {
                await user.reload();
                if (auth.currentUser?.emailVerified) {
                  setUser({ ...auth.currentUser } as User);
                  setVerifyNotice(null);
                  syncUserProfile(auth.currentUser, 'password').catch(() => {});
                } else {
                  setVerifyNotice('Email still not verified yet — check your inbox.');
                }
              }}
              className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 font-dm-mono text-[10px] cursor-pointer"
            >
              Refresh Status
            </button>
          </div>
        </div>
      )}

      {/* Voice Architecture Control Floating Banner */}
      {voiceActive && (
        <Suspense fallback={null}>
          <VoiceControl
            isActive={voiceActive}
            onToggle={() => setVoiceActive(!voiceActive)}
            canvasSnapshot={canvasSnapshot}
            onExecuteActions={handleExecuteVoiceActions}
          />
        </Suspense>
      )}

      {/* Top Application Bar */}
      {!isTopBarHidden && (
        <CollapsibleBar label="Menu bar" onHide={() => setIsTopBarHidden(true)}>
        <TopBar
          mode={appMode}
          onSetMode={handleSetMode}
          gestureActive={gestureActive}
          onToggleGesture={() => setGestureActive(!gestureActive)}
          onShowGuide={() => setShowGestureGuide(true)}
          onClear={handleClear}
          onExportPNG={handleExportPNG}
          onExportSVG={handleExportSVG}
          onOpenTemplates={() => setIsTemplatesModalOpen(true)}
          onOpenAnalysis={() => setIsAnalysisModalOpen(true)}
          onOpenSettings={() => setIsSettingsModalOpen(true)}
          onOpenAIGenerator={() => setIsAIGeneratorOpen(true)}
          onToggleVoice={() => setVoiceActive(!voiceActive)}
          voiceActive={voiceActive}
          onOpenPlotSettings={() => setIsPlotModalOpen(true)}
          onAutoFurnish={handleAutoFurnish}
          onToggleSolarBar={() => {
              // Re-opens a bar that was hidden with its arrow instead of switching it off
              if (showSolarBar && isSolarBarHidden) setIsSolarBarHidden(false);
              else {
                setShowSolarBar(!showSolarBar);
                setIsSolarBarHidden(false);
              }
            }}
          showSolarBar={showSolarBar}
          projectName={projectMetadata.projectName}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          user={user}
          cloudSaving={saveStatus === 'saving'}
          onOpenCloudProjects={() => setIsCloudModalOpen(true)}
          onOpenAuth={(mode) => navigateAuthMode(mode)}
          onSignOut={handleSignOut}
        />
        </CollapsibleBar>
      )}

      {/* Solar & Wind Sunlight Simulation Control Bar */}
      {showSolarBar && !isSolarBarHidden && (
        <Suspense fallback={null}>
          <CollapsibleBar label="Solar bar" onHide={() => setIsSolarBarHidden(true)}>
            <SolarVentilationBar
              solarState={solarState}
              onChangeSolarState={handleChangeSolarState}
              northAngleDeg={plotConfig.northAngleDeg}
            />
          </CollapsibleBar>
        </Suspense>
      )}

      {/* Main Studio Workspace */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* Left Tools Palette */}
        {isLeftBarOpen ? (
          <Sidebar
            activeTool={currentTool}
            onSelectTool={setCurrentTool}
            onHide={() => setIsLeftBarOpen(false)}
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setIsLeftBarOpen(true);
            }}
            className="absolute left-0 top-1/2 -translate-y-1/2 z-30 p-2 rounded-r-lg bg-[#111827] hover:bg-[#1e293b] border border-l-0 border-[#1e293b] text-slate-400 hover:text-[#4fc3f7] shadow-lg cursor-pointer transition-colors"
            title="Show Drawing Tools"
            aria-label="Show Drawing Tools"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        )}

        <HiddenBarTabs
          bars={[
            { label: 'Menu bar', hidden: isTopBarHidden, onShow: () => setIsTopBarHidden(false) },
            { label: 'Solar bar', hidden: showSolarBar && isSolarBarHidden, onShow: () => setIsSolarBarHidden(false) },
            { label: 'Toolbar', hidden: appMode !== '3d' && isToolbarHidden, onShow: () => setIsToolbarHidden(false) },
          ]}
        />

        {/* Center Canvas Area */}
        <div className="flex-1 flex flex-col overflow-hidden relative">
          {/* Canvas Sub-Toolbar */}
          {appMode !== '3d' && !isToolbarHidden && (
            <CollapsibleBar label="Toolbar" onHide={() => setIsToolbarHidden(true)}>
              <CanvasToolbar
                gridSize={gridSize}
                onSetGridSize={setGridSize}
                currentColor={currentColor}
                onSetColor={setCurrentColor}
                strokeWidth={strokeWidth}
                onSetStrokeWidth={setStrokeWidth}
                snapEnabled={snapEnabled}
                onToggleSnap={() => setSnapEnabled(!snapEnabled)}
                showGrid={showGrid}
                onToggleShowGrid={() => setShowGrid(!showGrid)}
                onUndo={handleUndo}
                canUndo={history.length > 0}
              />
            </CollapsibleBar>
          )}

          {/* View Container: 2D Canvas or 3D / Walkthrough Mode */}
          <div className="flex-1 relative overflow-hidden bg-[#0d1117]">
            {appMode === '3d' ? (
              <Suspense fallback={<div className="w-full h-full flex items-center justify-center bg-[#0d1117] text-cyan-400 font-dm-mono text-xs">Loading 3D engine…</div>}>
                <View3D
                  elements={elements}
                  rotX={rot3dX}
                  rotY={rot3dY}
                  zoom={zoom3d}
                  wallHeight={height3d}
                  autoRotate={autoRotate}
                  isWalkthrough={isWalkthrough}
                  onToggleWalkthrough={() => setIsWalkthrough(!isWalkthrough)}
                  renderStyle={renderStyle}
                  onSetRenderStyle={setRenderStyle}
                  solarState={solarState}
                  plotConfig={plotConfig}
                  onToggleInteractiveState={handleToggleInteractiveState}
                />
              </Suspense>
            ) : (
              <Canvas2D
                elements={elements}
                setElements={setElements}
                currentTool={currentTool}
                currentColor={currentColor}
                renderStyle={renderStyle}
                onSetRenderStyle={setRenderStyle}
                theme={theme}
                gridSize={gridSize}
                strokeWidth={strokeWidth}
                snapEnabled={snapEnabled}
                showGrid={showGrid}
                selectedElementId={selectedElementId}
                onSelectElement={(el) => setSelectedElementId(el ? el.id : null)}
                activeLayer={activeLayer}
                layers={layers}
                saveHistory={saveHistory}
                onUpdateStatusCoords={(x, y) => setCursorCoords({ x, y })}
                plotConfig={plotConfig}
                onToggleInteractiveState={handleToggleInteractiveState}
              />
            )}

            {/* Hand Gesture Tracking Overlay */}
            {(gestureActive || showGestureGuide) && (
              <Suspense fallback={null}>
                <GestureControl
                  active={gestureActive}
                  onToggle={() => setGestureActive(!gestureActive)}
                  currentTool={currentTool}
                  onSetTool={setCurrentTool}
                  renderStyle={renderStyle}
                  onSetRenderStyle={setRenderStyle}
                  onUndo={handleUndo}
                  elements={elements}
                  setElements={setElements}
                  selectedElementId={selectedElementId}
                  onSelectElement={(el) => setSelectedElementId(el ? el.id : null)}
                  showGuide={showGestureGuide}
                  onCloseGuide={() => setShowGestureGuide(false)}
                />
              </Suspense>
            )}

            {/* Bottom Floating Mode Pill */}
            <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 bg-[#111827]/90 border border-[#1e293b] rounded-full px-3.5 py-1 text-[10px] font-dm-mono text-slate-400 flex items-center gap-2 shadow-lg backdrop-blur pointer-events-none z-10 whitespace-nowrap">
              <div
                className={`w-1.5 h-1.5 rounded-full ${
                  isWalkthrough
                    ? 'bg-emerald-400'
                    : appMode === '3d'
                    ? 'bg-amber-400'
                    : 'bg-[#4fc3f7]'
                } animate-pulse`}
              />
              <span>
                {isWalkthrough
                  ? 'FIRST-PERSON WALKTHROUGH · WASD TO WALK'
                  : appMode === '3d'
                  ? '3D ARCHITECTURAL MODEL · ORBIT VIEW'
                  : appMode === 'realistic'
                  ? 'REALISTIC MODE · MATERIAL PREVIEW'
                  : 'BLUEPRINT MODE · DRAFTING'}
              </span>
            </div>
          </div>
        </div>

        {/* Right Properties & Inspector Panel */}
        <RightPanel
          renderStyle={renderStyle}
          onSetRenderStyle={setRenderStyle}
          appMode={appMode}
          rot3dX={rot3dX}
          onSetRot3dX={setRot3dX}
          rot3dY={rot3dY}
          onSetRot3dY={setRot3dY}
          zoom3d={zoom3d}
          onSetZoom3d={setZoom3d}
          height3d={height3d}
          onSetHeight3d={setHeight3d}
          autoRotate={autoRotate}
          onToggleAutoRotate={() => setAutoRotate(!autoRotate)}
          selectedElement={selectedElement}
          onUpdateElement={(updated) => {
            if (!selectedElementId) return;
            setElements((prev) =>
              prev.map((el) => (el.id === selectedElementId ? { ...el, ...updated } : el))
            );
          }}
          onDeleteSelected={handleDeleteSelected}
          onAddPresetRoom={handleAddPresetRoom}
          onAddFurniture={handleAddFurniture}
          layers={layers}
          activeLayer={activeLayer}
          onSetActiveLayer={setActiveLayer}
          onToggleLayerVisible={handleToggleLayerVisible}
          onAddLayer={handleAddLayer}
          elements={elements}
          isOpen={isRightPanelOpen}
          onTogglePanel={() => setIsRightPanelOpen((open) => !open)}
        />
      </div>

      {/* Floating AI Architectural Assistant */}
      <Suspense fallback={null}>
        <AIAssistant canvasSnapshot={canvasSnapshot} onExecuteActions={handleExecuteAIActions} />
      </Suspense>

      {/* Bottom Status Bar */}
      <StatusBar
        currentTool={currentTool}
        cursorX={cursorCoords.x}
        cursorY={cursorCoords.y}
        itemCount={elements.length}
        snapEnabled={snapEnabled}
        gestureActive={gestureActive}
        saveStatus={saveStatus}
        onSignInToSave={() => requireAuth('Sign in to save your plan.')}
      />

      {/* Modals wrapped in Suspense and conditionally rendered */}
      <Suspense fallback={null}>
        {isAIGeneratorOpen && (
          <AIGeneratorModal
            isOpen={isAIGeneratorOpen}
            onClose={() => setIsAIGeneratorOpen(false)}
            plotConfig={plotConfig}
            onUpdatePlotConfig={setPlotConfig}
            onApplyPlan={(newElements, name) => {
              saveHistory();
              setCurrentCloudProjectId(null);
              setElements(newElements);
              setSelectedElementId(null);
              setProjectMetadata((prev) => ({ ...prev, projectName: name }));
              sound.playSuccess();
            }}
          />
        )}

        {isPlotModalOpen && (
          <PlotSettingsModal
            isOpen={isPlotModalOpen}
            onClose={() => setIsPlotModalOpen(false)}
            plotConfig={plotConfig}
            onUpdate={setPlotConfig}
            builtUpAreaM2={builtUpAreaM2}
          />
        )}

        {isTemplatesModalOpen && (
          <TemplatesModal
            isOpen={isTemplatesModalOpen}
            onClose={() => setIsTemplatesModalOpen(false)}
            onSelectTemplate={handleSelectTemplate}
          />
        )}

        {isAnalysisModalOpen && (
          <AnalysisModal
            isOpen={isAnalysisModalOpen}
            onClose={() => setIsAnalysisModalOpen(false)}
            elements={elements}
            northAngleDeg={plotConfig.northAngleDeg}
            onApplyFix={handleExecuteAIAction}
            canExport={() => requireAuth('Sign in to export or share your plan.')}
          />
        )}

        {isSettingsModalOpen && (
          <ProjectSettingsModal
            isOpen={isSettingsModalOpen}
            onClose={() => setIsSettingsModalOpen(false)}
            metadata={projectMetadata}
            onUpdateMetadata={(meta) => setProjectMetadata((prev) => ({ ...prev, ...meta }))}
          />
        )}
      </Suspense>

      <CloudProjectsModal
        isOpen={isCloudModalOpen}
        onClose={() => setIsCloudModalOpen(false)}
        user={user}
        currentProjectId={currentCloudProjectId}
        projectMetadata={projectMetadata}
        elements={elements}
        layers={layers}
        plotConfig={plotConfig}
        onSavedProject={(id) => setCurrentCloudProjectId(id)}
        onDeletedProject={(id) => {
          if (id === currentCloudProjectId) setCurrentCloudProjectId(null);
        }}
        onLoadProject={(rec: CloudProjectRecord) => {
          saveHistory();
          setElements(rec.elements);
          if (rec.layers && rec.layers.length > 0) {
            setLayers(rec.layers);
          }
          if (rec.plotConfig) {
            setPlotConfig(rec.plotConfig);
          }
          setProjectMetadata((prev) => ({
            ...prev,
            projectName: rec.projectName,
            clientName: rec.clientName ?? prev.clientName,
            architectName: rec.architectName ?? prev.architectName,
            location: rec.location ?? prev.location,
            scale: rec.scale ?? prev.scale,
            unit: rec.unit ?? prev.unit,
            revision: rec.revision ?? prev.revision,
          }));
          setCurrentCloudProjectId(rec.id);
          setSelectedElementId(null);
        }}
        onOpenAuth={() => navigateAuthMode('login')}
        onRefreshUser={async () => {
          if (auth.currentUser) {
            await auth.currentUser.reload();
            setUser({ ...auth.currentUser } as User);
            if (auth.currentUser.emailVerified) {
              syncUserProfile(auth.currentUser, 'password').catch(() => {});
            }
          }
        }}
      />

      {/* Add Layer Modal (replaces window.prompt) */}
      {isAddLayerOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={confirmAddLayer}
            className="w-full max-w-sm bg-[#0a0f1d] ring-1 ring-[#1e3a5f] rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <h3 className="font-bebas text-xl tracking-[1.5px] text-[#4fc3f7]">
              ADD DRAFTING LAYER
            </h3>
            <input
              type="text"
              autoFocus
              value={newLayerTitle}
              onChange={(e) => setNewLayerTitle(e.target.value)}
              placeholder="Layer title"
              maxLength={40}
              className="w-full bg-[#111827] ring-1 ring-[#1e3a5f] focus:ring-[#4fc3f7] rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddLayerOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-[#111827] text-xs text-slate-300 hover:bg-[#1e293b] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#4fc3f7] text-[#0d1117] font-semibold text-xs hover:bg-[#38bdf8] cursor-pointer"
              >
                Create Layer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Clear Canvas Confirmation Modal (replaces window.confirm) */}
      {isClearConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#0a0f1d] ring-1 ring-red-500/40 rounded-2xl p-5 space-y-4 shadow-2xl">
            <h3 className="font-bebas text-xl tracking-[1.5px] text-red-400">
              CLEAR CANVAS?
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              This will remove all {elements.length} architectural elements from the current workspace. You can undo with Ctrl+Z.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsClearConfirmOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-[#111827] text-xs text-slate-300 hover:bg-[#1e293b] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmClearCanvas}
                className="px-4 py-1.5 rounded-lg bg-red-500 text-white font-semibold text-xs hover:bg-red-600 cursor-pointer"
              >
                Clear Canvas
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
