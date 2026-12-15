
import { withJunctions, removeJunction, pruneJunctions } from './utils/junctions';
import { numberBySpace } from './utils/numbering';
import { buildPdf, type PdfPageImage } from './utils/pdfWriter';
import { UpdateBanner } from './components/UpdateBanner';
import { canPrintVectorPdf, printSheetToPdf, mergePdfs } from './utils/vectorPdf';
import { documentNoFor } from './utils/docNumbering';
const fileSafeDocNo = (m: ProjectMetadata, sheet: number) => documentNoFor(m, sheet).trim().replace(/\s+/g, '_').replace(/[\\/:*?"<>|]/g, '');
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { 
  ProductInstance, 
  Connection, 
  AnalysisResult, 
  ProjectMetadata, 
  Zone, 
  TextNode, 
  ProductTemplate, 
  Comment,
  PortCard,
  Junction,
  PaperSize,
  HistoryState, 
  Page, 
  AppSettings, ProjectModel, PageDrawing 
} from './types';
import { Canvas } from './components/Canvas';
import { analyzeSchematic } from './services/geminiService';
import { LeftSidebar } from './components/layout/LeftSidebar';
import { RightSidebar } from './components/layout/RightSidebar';
import { Toolbar } from './components/layout/Toolbar';
import { PropertiesSlot, RibbonSlot } from './components/layout/Ribbon';
import { SheetPanel, type SheetPanelKind } from './components/layout/SheetPanel';
import { BrowserCard, PropertiesCard } from './components/layout/FloatingCards';
import { PageBar } from './components/layout/PageBar';
import { PageGrid } from './components/canvas/PageGrid';
import { PALETTES } from './components/modals/AppSettingsModal';
import { ModalManager } from './components/managers/ModalManager';
import { TableShapesModal } from './components/modals/TableShapesModal';
import { shapesFromTable, type BulkResult } from './utils/bulkShapes';
import { CollabModal } from './components/modals/CollabModal';
import { useCollab } from './collab/useCollab';
import { TooltipProvider } from '@/components/ui/tooltip';
import { flushSync } from 'react-dom';
import { runTool } from './agent/tools';
import { useAgentCalls } from './agent/useAgentCalls';
import { WelcomeScreen } from './components/WelcomeScreen';
import { getPortPosition, getPortNormal, findSmartPath, getInstanceRect } from './utils/canvasHelpers';
import { useLibraryManager } from './hooks/useLibraryManager';
import { useHistory } from './hooks/useHistory';
import { useAppShortcuts } from './hooks/useAppShortcuts';
import { ActiveTool } from './components/canvas/CanvasToolbar';
import { exportBOM } from './utils/bom-exporter';
import { missingFrom, usedParts } from './utils/projectParts';
import { baseId, refreshVariant, variantsOf, viewVariant } from './utils/portView';
import { shapeKindOf, shapeTemplate, SHAPE_PREFIX, type ShapeKind } from './utils/shapes';
import type { DataTable } from './types';
import { areTemplates, readPages } from './utils/projectFile';
import { saveProject, loadProject, type RecentProject } from './services/projectStore';
import i18n, { appLanguage, documentT, type Language } from './i18n';
import { useTranslation } from 'react-i18next';
import { DocumentLanguageProvider } from './i18nDocument';
import { createMetadata, defaultPageName, docLanguageOf, retranslateDefaults } from './utils/documentDefaults';
import { loadPageTemplates } from './services/libraryStore';
import html2canvas from 'html2canvas-pro';
import { Capacitor } from '@capacitor/core';
import { isProjectModel } from './model3d/isProjectModel';
import { useInbox } from './model3d/useInbox';
import { MODEL_FILE } from './model3d/stepData';
import { DrawingSheet } from './drawing/DrawingSheet';
import { createDrawing, paperMm } from './drawing/createDrawing';
import { assemblyParts, createAssemblyDrawing, movedParts } from './drawing/exploded';
import { groupModels } from './model3d/assemblies';
import { getGeometry, getSection, getExploded } from './drawing/useGeometry';
import type { SectionGeometry } from './drawing/geometry';
import { dimensionGeometry, dimensionLabel } from './drawing/dimensions';
import { scaleLabel } from './drawing/layout';
import { isPageDrawing } from './drawing/isPageDrawing';

// Lazy load keys just in case but ModalManager handles them mostly

const createNewPage = (order: number, language: Language = appLanguage()): Page => ({
    id: crypto.randomUUID(),
    name: defaultPageName(language, order),
    instances: [],
    connections: [],
    zones: [],
    textNodes: [],
    comments: [],
    order
});

const DEFAULT_SETTINGS: AppSettings = {
    theme: 'dark',
    language: 'tr',
    palette: 'weave',
    geminiApiKey: ''
};

const PartsWorkspace = React.lazy(() => import('./model3d/PartsWorkspace'));
const SETTINGS_KEY = 'weave_app_settings';
const AUTOSAVE_DELAY_MS = 1500;

const loadSettings = (): AppSettings => {
    try {
        const saved = localStorage.getItem(SETTINGS_KEY);
        if (!saved) return DEFAULT_SETTINGS;
        const { theme, language, palette, geminiApiKey } = { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
        return { theme, language, palette, geminiApiKey };
    } catch {
        return DEFAULT_SETTINGS;
    }
};

const PAPER_DIMENSIONS: Record<PaperSize, { w: number, h: number }> = {
  'A3': { w: 420, h: 297 },
  'A4': { w: 297, h: 210 },
  'A6': { w: 148, h: 105 },
};

export default function App() {
  useTranslation(); // re-renders the messages below when the app language changes
  // --- CUSTOM HOOKS ---
  const { 
    libraries, 
    activeLibraryId, 
    templates, 
    setTemplates, 
    handleCreateLibrary, 
    handleDeleteLibrary, 
    handleRenameLibrary, 
    handleSwitchLibrary,
    libraryError
  } = useLibraryManager();
  // The project keeps its own copy of every part it uses; `templates` is the library.
  const [projectParts, setProjectParts] = useState<ProductTemplate[]>([]);
  /** Applies the same change to a part in the project and in the library, wherever it exists. */
  const updatePart = (id: string, change: (t: ProductTemplate) => ProductTemplate) => {
      const apply = (list: ProductTemplate[]) => list.some(t => t.id === id) ? list.map(t => t.id === id ? change(t) : t) : list;
      setProjectParts(apply);
      setTemplates(apply);
  };

  const {
      saveCheckpoint: saveHistoryCheckpoint,
      undo, redo, canUndo, canRedo,
      createSnapshot, clearHistory,
      pastStates, snapshots
  } = useHistory();

  // --- STATE ---
  const [pages, setPages] = useState<Page[]>(() => [createNewPage(1)]);
  const [activePageId, setActivePageId] = useState<string>(() => pages[0].id);
  const [projectId, setProjectId] = useState<string>(() => crypto.randomUUID());
  const [isGridView, setIsGridView] = useState(false); 
  const [ribbonSlot, setRibbonSlot] = useState<HTMLElement | null>(null);
  // the library and project panel stays as the user left it
  const [panel, setPanel] = useState<'library' | 'project' | null>(() => {
      const saved = localStorage.getItem('weave.panel');
      return saved === 'library' || saved === 'project' ? saved : null;
  });
  useEffect(() => { localStorage.setItem('weave.panel', panel ?? ''); }, [panel]);
  const [propertiesSlot, setPropertiesSlot] = useState<HTMLElement | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [activeTool, setActiveTool] = useState<ActiveTool>('cursor'); 

  const [projectMetadata, setProjectMetadata] = useState<ProjectMetadata>(() => createMetadata(appLanguage()));
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [clipboardInstance, setClipboardInstance] = useState<ProductInstance | null>(null);
  
  // App Settings
  const [appSettings, setAppSettings] = useState<AppSettings>(loadSettings);

  const [editingPortInfo, setEditingPortInfo] = useState<{templateId: string, portId: string} | null>(null);
  const [isLegendCollapsed, setIsLegendCollapsed] = useState(false);
  
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ProductTemplate | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAppSettingsOpen, setIsAppSettingsOpen] = useState(false);
  
  // Theme Toggle Effect
  useEffect(() => {
    if (appSettings.theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [appSettings.theme]);

  const [showWelcome, setShowWelcome] = useState(true);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isCollabOpen, setIsCollabOpen] = useState(false);
  const [isTableShapesOpen, setIsTableShapesOpen] = useState(false);
  const [isModelsOpen, setIsModelsOpen] = useState(false);
  const [droppedModel, setDroppedModel] = useState<File | null>(null);
  const [sheetPanel, setSheetPanel] = useState<SheetPanelKind | null>(null);
  const closeParts = useCallback(() => setIsModelsOpen(false), []);
  // A model file dropped anywhere on the window opens the models dialog and loads it.
  useEffect(() => {
    const model = (e: DragEvent) => [...(e.dataTransfer?.files ?? [])].find(f => MODEL_FILE.test(f.name));
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      const file = model(e);
      if (!file || (e.target as Element | null)?.closest?.('[role="dialog"]')) return;
      e.preventDefault();
      setDroppedModel(file);
      setIsModelsOpen(true);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, []);
  const [models, setModels] = useState<ProjectModel[]>([]);
  const [isPinoutOpen, setIsPinoutOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);

  

  
  const libraryInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);

  // Apply App Settings (Theme & Palette)
  useEffect(() => {
      // CSS uppercasing follows this: with 'tr', English "Library" would become "LİBRARY".
      document.documentElement.lang = appSettings.language;
      // 1. Save to local storage
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(appSettings)); } catch { /* storage unavailable */ }
      if (i18n.language !== appSettings.language) i18n.changeLanguage(appSettings.language);

      // 2. Apply Theme Class
      /* Note: We handle theme prop explicitly in components, but for global bg/text
         we can rely on the palette CSS variables and manual class switching if needed.
         Since 'ink' color changes based on palette, the background changes automatically.
      */

      // 3. Apply Color Palette Variables
      const root = document.documentElement;
      const palette = PALETTES.find(p => p.id === appSettings.palette) || PALETTES[0];
      
      // Palette values are raw "R G B" triplets; CSS needs a real color. Accents follow the
      // palette in both themes, while ink/alabaster (surface/text) are only tinted in dark
      // mode so light mode keeps its dark-on-light text.
      const rgb = (triplet: string) => `rgb(${triplet})`;
      root.style.setProperty('--color-paprika', rgb(palette.colors.paprika));
      root.style.setProperty('--color-apricot', rgb(palette.colors.apricot));
      root.style.setProperty('--color-vanilla', rgb(palette.colors.vanilla));
      if (appSettings.theme === 'dark') {
          root.style.setProperty('--color-ink', rgb(palette.colors.ink));
          root.style.setProperty('--color-alabaster', rgb(palette.colors.alabaster));
      } else {
          root.style.removeProperty('--color-ink');
          root.style.removeProperty('--color-alabaster');
      }

  }, [appSettings]);

  // Keep settings in sync when the toolbar language switcher changes i18n directly.
  useEffect(() => {
      const onChange = (lng: string) => {
          const lang = lng.startsWith('en') ? 'en' : 'tr';
          setAppSettings(prev => prev.language === lang ? prev : { ...prev, language: lang });
      };
      i18n.on('languageChanged', onChange);
      return () => i18n.off('languageChanged', onChange);
  }, []);

  /** Saves project settings; a document language change also translates untouched default sheet texts. */
  const applyProjectSettings = (metadata: ProjectMetadata) => {
      const next = retranslateDefaults(metadata, pages, docLanguageOf(projectMetadata));
      setProjectMetadata(next.metadata);
      if (next.pages !== pages) setPages(next.pages);
  };

  // --- DERIVED STATE (Shortcuts to active page data) ---
  const activePage = pages.find(p => p.id === activePageId) || pages[0];
  const instances = activePage.instances;
  const connections = activePage.connections;
  const zones = activePage.zones;
  const textNodes = activePage.textNodes;
  const comments = activePage.comments;

  const drawing = activePage.drawing;
  const setDrawing = (next: PageDrawing) =>
      setPages(prev => prev.map(p => p.id === activePageId ? { ...p, drawing: next } : p));
  useEffect(() => { if (drawing) setActiveTool('cursor'); }, [activePageId]);

  const selectedInstanceId = selectedIds.size === 1 ? Array.from(selectedIds)[0] : null;

  // --- ACTIONS HELPERS ---
  const updateActivePage = useCallback((updates: Partial<Page>) => {
      setPages(prev => prev.map(p => p.id === activePageId ? { ...p, ...updates } : p));
  }, [activePageId]);

  // Wrapped Setters for Child Components (Canvas etc) that expect direct setters
  const setInstances = (val: ProductInstance[] | ((prev: ProductInstance[]) => ProductInstance[])) => {
      const newInstances = typeof val === 'function' ? val(instances) : val;
      updateActivePage({ instances: newInstances });
  };
  const setConnections = (val: Connection[] | ((prev: Connection[]) => Connection[])) => {
      const newConnections = typeof val === 'function' ? val(connections) : val;
      setPages(prev => prev.map(p => p.id === activePageId
          ? { ...p, connections: newConnections, junctions: p.junctions && pruneJunctions(p.junctions, newConnections) }
          : p));
  };
  const setJunctions = (junctions: Junction[]) => updateActivePage({ junctions });
  const setWiring = (connections: Connection[], junctions: Junction[]) =>
      updateActivePage({ connections, junctions: pruneJunctions(junctions, connections) });
  const setZones = (val: Zone[] | ((prev: Zone[]) => Zone[])) => {
      const newZones = typeof val === 'function' ? val(zones) : val;
      updateActivePage({ zones: newZones });
  };
  const setTextNodes = (val: TextNode[] | ((prev: TextNode[]) => TextNode[])) => {
      const newTextNodes = typeof val === 'function' ? val(textNodes) : val;
      updateActivePage({ textNodes: newTextNodes });
  };
  const setPortCards = (portCards: PortCard[]) => updateActivePage({ portCards });
  const setComments = (val: Comment[] | ((prev: Comment[]) => Comment[])) => {
      const newComments = typeof val === 'function' ? val(comments) : val;
      updateActivePage({ comments: newComments });
  };


  const performCheckpoint = useCallback(() => {
    saveHistoryCheckpoint({
      pages, activePageId, templates: projectParts, metadata: projectMetadata
    });
  }, [saveHistoryCheckpoint, pages, activePageId, projectParts, projectMetadata]);

  // Undo restores a whole earlier copy, which would wipe what others changed meanwhile.
  const inSession = useRef(false);

  const handleUndo = useCallback(() => {
    if (inSession.current) return;
    const currentState = { pages, activePageId, templates: projectParts, metadata: projectMetadata };
    const restoredState = undo(currentState);
    if (restoredState) {
        setPages(restoredState.pages);
        setActivePageId(restoredState.activePageId);
        setProjectParts(restoredState.templates);
        if (restoredState.metadata) setProjectMetadata(restoredState.metadata);
    }
  }, [undo, pages, activePageId, projectParts, projectMetadata]);

  const handleRedo = useCallback(() => {
    if (inSession.current) return;
    const currentState = { pages, activePageId, templates: projectParts, metadata: projectMetadata };
    const restoredState = redo(currentState);
    if (restoredState) {
        setPages(restoredState.pages);
        setActivePageId(restoredState.activePageId);
        setProjectParts(restoredState.templates);
        if (restoredState.metadata) setProjectMetadata(restoredState.metadata);
    }
  }, [redo, pages, activePageId, projectParts, projectMetadata]);

  const handleRestoreHistoryState = (state: HistoryState) => {
      performCheckpoint();
      setPages(state.pages);
      setActivePageId(state.activePageId);
      setProjectParts(state.templates);
      if (state.metadata) setProjectMetadata(state.metadata);
  };

  const handleCreateSnapshot = (name: string) => {
      const currentState = { pages, activePageId, templates: projectParts, metadata: projectMetadata };
      createSnapshot(name, currentState);
  };

  useEffect(() => {
      const added = missingFrom(projectParts, usedParts(pages, templates));
      if (added.length > 0) setProjectParts(prev => [...prev, ...missingFrom(prev, added)]);
  }, [pages, projectParts, templates]);

  const inbox = useInbox(showWelcome ? null : projectId, setModels, id => pages.some(p => p.drawing?.modelId === id));

  // --- AUTOSAVE (IndexedDB) ---
  // Skipped until the user leaves the welcome screen so an untouched blank
  // project never shows up in the recent list.
  const [autosaveError, setAutosaveError] = useState(false);
  const saveNow = () => saveProject(projectId, { version: '2.0', metadata: projectMetadata, templates: usedParts(pages, projectParts), pages, activePageId, models })
      .then(() => { setAutosaveError(false); inbox.saved(projectId, models); return true; })
      .catch(err => { console.error('Autosave failed', err); setAutosaveError(true); return false; });
  // leaving cancels the pending autosave, so save first; stay if that fails
  const showProjects = async () => { if (await saveNow()) setShowWelcome(true); };
  useEffect(() => {
      if (showWelcome) return;
      const timer = setTimeout(() => {
          void saveNow();
      }, AUTOSAVE_DELAY_MS);
      return () => clearTimeout(timer);
  }, [showWelcome, projectId, projectMetadata, projectParts, pages, activePageId, models]);

  const handleSelectIds = (ids: string[], multi: boolean) => {
      if (multi) {
          setSelectedIds(prev => {
              const next = new Set(prev);
              ids.forEach(id => next.has(id) ? next.delete(id) : next.add(id));
              return next;
          });
      } else {
          setSelectedIds(new Set(ids));
      }
  };

  const handleUpdateItem = (type: 'instance' | 'connection' | 'zone' | 'text' | 'comment', id: string, updates: Partial<any>) => {
      performCheckpoint();
      if (type === 'instance') {
          setInstances(prev => prev.map(i => i.id === id ? { ...i, ...updates } : i));
      } else if (type === 'connection') {
          setConnections(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
      } else if (type === 'zone') {
          setZones(prev => prev.map(z => z.id === id ? { ...z, ...updates } : z));
      } else if (type === 'text') {
          setTextNodes(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));
      } else if (type === 'comment') {
          setComments(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
      }
  };

  const handleGroupSelected = () => {
      if (selectedIds.size < 2) return;
      performCheckpoint();
      const newGroupId = crypto.randomUUID();
      
      setInstances(prev => prev.map(i => selectedIds.has(i.id) ? { ...i, groupId: newGroupId } : i));
      setZones(prev => prev.map(z => selectedIds.has(z.id) ? { ...z, groupId: newGroupId } : z));
      setTextNodes(prev => prev.map(t => selectedIds.has(t.id) ? { ...t, groupId: newGroupId } : t));
      setComments(prev => prev.map(c => selectedIds.has(c.id) ? { ...c, groupId: newGroupId } : c));
  };

  const handleUngroupSelected = () => {
      performCheckpoint();
      setInstances(prev => prev.map(i => selectedIds.has(i.id) ? { ...i, groupId: undefined } : i));
      setZones(prev => prev.map(z => selectedIds.has(z.id) ? { ...z, groupId: undefined } : z));
      setTextNodes(prev => prev.map(t => selectedIds.has(t.id) ? { ...t, groupId: undefined } : t));
      setComments(prev => prev.map(c => selectedIds.has(c.id) ? { ...c, groupId: undefined } : c));
  };

  const handleSaveBlockAsTemplate = async () => {
      if (selectedIds.size === 0) return;
      
      // 1. Calculate Bounding Box of Selection
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      
      instances.forEach(i => { if(selectedIds.has(i.id)) { 
          const t = projectParts.find(temp => temp.id === i.templateId);
          const w = i.width || t?.width || 100;
          const h = i.height || t?.height || 100;
          minX = Math.min(minX, i.x); minY = Math.min(minY, i.y);
          maxX = Math.max(maxX, i.x + w); maxY = Math.max(maxY, i.y + h);
      }});
      
      textNodes.forEach(t => { if(selectedIds.has(t.id)) {
          const w = t.content.length * (t.fontSize / 1.5);
          const h = t.fontSize;
          minX = Math.min(minX, t.x); minY = Math.min(minY, t.y);
          maxX = Math.max(maxX, t.x + w); maxY = Math.max(maxY, t.y + h);
      }});

      zones.forEach(z => { if(selectedIds.has(z.id)) {
          minX = Math.min(minX, z.x); minY = Math.min(minY, z.y);
          maxX = Math.max(maxX, z.x + z.width); maxY = Math.max(maxY, z.y + z.height);
      }});

      // Include connections in bounds
      const wiring = withJunctions(instances, projectParts, activePage.junctions);
      connections.forEach(conn => {
          if (selectedIds.has(conn.fromInstanceId) && selectedIds.has(conn.toInstanceId)) {
              const fromInst = wiring.instances.find(i => i.id === conn.fromInstanceId);
              const toInst = wiring.instances.find(i => i.id === conn.toInstanceId);
              const fromTemp = wiring.templates.find(t => t.id === fromInst?.templateId);
              const toTemp = wiring.templates.find(t => t.id === toInst?.templateId);

              if (fromInst && toInst && fromTemp && toTemp) {
                  const p1 = getPortPosition(fromInst, fromTemp, conn.fromPortId);
                  const p2 = getPortPosition(toInst, toTemp, conn.toPortId);

                  minX = Math.min(minX, p1.x, p2.x);
                  minY = Math.min(minY, p1.y, p2.y);
                  maxX = Math.max(maxX, p1.x, p2.x);
                  maxY = Math.max(maxY, p1.y, p2.y);

                  if (conn.controlPoints) {
                      conn.controlPoints.forEach(cp => {
                          minX = Math.min(minX, cp.x);
                          minY = Math.min(minY, cp.y);
                          maxX = Math.max(maxX, cp.x);
                          maxY = Math.max(maxY, cp.y);
                      });
                  }
              }
          }
      });
      
      if (minX === Infinity) return;
      
      // Add padding
      const padding = 20;
      minX -= padding; minY -= padding; maxX += padding; maxY += padding;
      const width = maxX - minX;
      const height = maxY - minY;

      // 2. Capture Canvas
      const element = document.getElementById('canvas-export-area');
      if (!element) {
          alert(i18n.t('alerts.noCanvas'));
          return;
      }

      try {
          const canvas = await html2canvas(element as HTMLElement, {
              x: minX,
              y: minY, 
              width: width, 
              height: height,
              scale: 2, 
              backgroundColor: null, 
              useCORS: true,
              ignoreElements: (el: Element) => el.classList.contains('no-print')
          });
          
          const imageUrl = canvas.toDataURL('image/png');
          const name = prompt(i18n.t('prompts.blockName'), i18n.t('prompts.blockDefault'));
          if (!name) return;

          const newTemplate: ProductTemplate = {
              id: crypto.randomUUID(),
              name: name,
              imageUrl: imageUrl,
              width: width,
              height: height,
              physicalWidth: width / projectMetadata.pixelScale,
              ports: [], 
              isBlock: true 
          };
          
          setTemplates(prev => [...prev, newTemplate]);
          alert(i18n.t('alerts.blockSaved'));

      } catch (e) {
          console.error("Block save failed", e);
          alert(i18n.t('alerts.generic'));
      }
  };

  const handleAutoRoute = () => {
      performCheckpoint();
      const obstacles = instances.map(inst => getInstanceRect(inst, projectParts));
      const wiring = withJunctions(instances, projectParts, activePage.junctions);

      const newConnections = connections.map(conn => {
          const fromInst = wiring.instances.find(i => i.id === conn.fromInstanceId);
          const toInst = wiring.instances.find(i => i.id === conn.toInstanceId);
          const fromTemp = wiring.templates.find(t => t.id === fromInst?.templateId);
          const toTemp = wiring.templates.find(t => t.id === toInst?.templateId);

          if (!fromInst || !toInst || !fromTemp || !toTemp) return conn;

          const start = getPortPosition(fromInst, fromTemp, conn.fromPortId);
          const end = getPortPosition(toInst, toTemp, conn.toPortId);
          const startNormal = getPortNormal(fromInst, fromTemp, conn.fromPortId);
          const endNormal = getPortNormal(toInst, toTemp, conn.toPortId);

          const points = findSmartPath(start, end, startNormal, endNormal, obstacles);

          return { 
              ...conn, 
              shape: 'orthogonal' as const,
              controlPoints: points,
              cornerRadius: 10
          };
      });
      setConnections(newConnections);
  };

  const handleDeleteSelected = () => {
      if (selectedIds.size === 0) return;
      performCheckpoint();
      setInstances(prev => prev.filter(i => !selectedIds.has(i.id)));
      setTextNodes(prev => prev.filter(t => !selectedIds.has(t.id)));
      setZones(prev => prev.filter(z => !selectedIds.has(z.id)));
      setComments(prev => prev.filter(c => !selectedIds.has(c.id)));
      // parts take their own branches; a selected junction then joins (2 branches) or drops them
      const junctions = activePage.junctions ?? [];
      const partIds = new Set(instances.filter(i => selectedIds.has(i.id)).map(i => i.id));
      let wires = connections.filter(c => !partIds.has(c.fromInstanceId) && !partIds.has(c.toInstanceId));
      for (const j of junctions) if (selectedIds.has(j.id)) wires = removeJunction(j.id, wires, { x: j.x, y: j.y });
      setWiring(wires, junctions.filter(j => !selectedIds.has(j.id)));
      setSelectedIds(new Set());
  };

  const handleCopyInstance = () => { if (selectedInstanceId) { const inst = instances.find(i => i.id === selectedInstanceId); if (inst) setClipboardInstance(inst); } };
  const handlePasteInstance = () => { if (clipboardInstance) { performCheckpoint(); const newId = crypto.randomUUID(); const offset = 30; const newInst = { ...clipboardInstance, id: newId, x: clipboardInstance.x + offset, y: clipboardInstance.y + offset }; setInstances(prev => [...prev, newInst]); setSelectedIds(new Set([newId])); } };



  const handleDeleteTemplate = (templateId: string) => {
      setTemplates(prev => prev.filter(t => t.id !== templateId));
  };

  const handleSaveTemplate = (template: ProductTemplate) => {
    performCheckpoint();
    if (editingTemplate && [...templates, ...projectParts].some(t => t.id === template.id)) {
        updatePart(template.id, () => template);
        setProjectParts(prev => refreshVariant(prev, template.id));
        const variants = variantsOf(template);
        setPages(prevPages => prevPages.map(page => ({
            ...page,
            instances: page.instances.map(inst => {
              if (inst.templateId === template.id) return { ...inst, width: template.width, height: template.height };
              const variant = variants.find(v => v.id === inst.templateId);
              return variant ? { ...inst, width: variant.width, height: variant.height } : inst;
            })
        })));
    } else {
        setTemplates(prev => [...prev, template]);
    }
    setIsEditorOpen(false);
    setEditingTemplate(null);
  };
  
  const handleEditTemplate = (templateId: string) => {
      // a sheet part showing its port view is edited as the part it comes from
      const template = projectParts.find(t => t.id === baseId(templateId));
      if (template) { setEditingTemplate(template); setIsEditorOpen(true); }
  };
  
  const handleExportLibrary = () => {
      const blob = new Blob([JSON.stringify(templates)], { type: 'application/json' });
      downloadBlob(blob, `weave_library_${new Date().toISOString().slice(0,10)}.json`);
  };
  
  const handleImportLibrary = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (evt) => {
          try {
              const parsed = JSON.parse(evt.target?.result as string);
              // Accept a full library (array) or a single exported template (object)
              const imported = Array.isArray(parsed) ? parsed : (parsed && parsed.id && Array.isArray(parsed.ports) ? [parsed] : null);
              if (imported) {
                  if (confirm(i18n.t('prompts.mergeLibrary'))) {
                      const newTemplates = [...templates];
                      imported.forEach((imp: ProductTemplate) => { if (!newTemplates.find(t => t.id === imp.id)) newTemplates.push(imp); });
                      setTemplates(newTemplates);
                  } else {
                      setTemplates(imported);
                  }
                  alert(i18n.t('alerts.libraryLoaded'));
              } else { alert(i18n.t('alerts.badFormat')); }
          } catch (err) { console.error("Import Error", err); alert(i18n.t('alerts.unreadable')); }
      };
      reader.readAsText(file);
      if (libraryInputRef.current) libraryInputRef.current.value = '';
  };
  
  const handleExtractParts = (parts: any[]) => {
      setProjectMetadata(prev => ({ ...prev, externalParts: [...(prev.externalParts || []), ...parts] }));
  };

  /** Name, category, manufacturer and tags of a part, in the library and in the open project. */
  const handleUpdateInfo = (id: string, patch: { name: string; category?: string; manufacturer?: string; tags?: string[] }) => {
    const clean = { name: patch.name, category: patch.category?.trim() || undefined, manufacturer: patch.manufacturer?.trim() || undefined, tags: patch.tags?.length ? patch.tags : undefined };
    const put = (t: ProductTemplate) => (baseId(t.id) === id ? { ...t, ...clean } : t);
    setTemplates(prev => prev.map(put));
    setProjectParts(prev => prev.map(put));
  };

  /** A port edited on the sheet: only that port changes in the library copy. */
  const handleTemplateUpdate = (updatedTemplate: ProductTemplate) => {
    const base = baseId(updatedTemplate.id);
    const before = projectParts.find(t => t.id === updatedTemplate.id)?.ports ?? [];
    const changed = new Map(updatedTemplate.ports.filter(p => !before.includes(p)).map(p => [p.id, p]));
    // the position belongs to the picture, so only the other fields of a changed port go to the part
    const merge = (t: ProductTemplate) => ({ ...t, ports: t.ports.map(p => { const c = changed.get(p.id); return c ? { ...c, x: p.x, y: p.y, portOnly: p.portOnly } : p; }) });
    setProjectParts(prev => refreshVariant(prev.map(t => (t.id === base ? merge(t) : t.id === updatedTemplate.id ? updatedTemplate : t)), base));
    setTemplates(prev => prev.map(t => t.id === base ? merge(t) : t));
  };

  /** Shows a part on a sheet as its normal picture (`main`) or as one of its other views. */
  const handleSetView = (instanceId: string, view: string) => {
    const inst = instances.find(i => i.id === instanceId);
    const base = inst && (projectParts.find(t => t.id === baseId(inst.templateId)) ?? templates.find(t => t.id === baseId(inst.templateId)));
    const target = base && (view === 'main' ? base : viewVariant(base, view));
    if (!inst || !base || !target || target.id === inst.templateId) return;
    performCheckpoint();
    setProjectParts(prev => {
      const put = (list: ProductTemplate[], t: ProductTemplate) => (list.some(p => p.id === t.id) ? list.map(p => (p.id === t.id ? t : p)) : [...list, t]);
      return put(put(prev, base), target);
    });
    setInstances(prev => prev.map(i => (i.id === instanceId ? { ...i, templateId: target.id, height: (i.width ?? target.width) * target.height / target.width } : i)));
  };

  /** Another view of a part beside it: the same device, so it keeps the device's number and is not listed again. */
  const handleAddView = (instanceId: string, viewId: string) => {
    const inst = instances.find(i => i.id === instanceId);
    const base = inst && (projectParts.find(t => t.id === baseId(inst.templateId)) ?? templates.find(t => t.id === baseId(inst.templateId)));
    const view = base && viewVariant(base, viewId);
    if (!inst || !base || !view) return;
    performCheckpoint();
    const width = inst.width ?? base.width;
    setProjectParts(prev => {
      const put = (list: ProductTemplate[], t: ProductTemplate) => (list.some(p => p.id === t.id) ? list.map(p => (p.id === t.id ? t : p)) : [...list, t]);
      return put(put(prev, base), view);
    });
    setInstances(prev => [...prev, { id: crypto.randomUUID(), templateId: view.id, x: inst.x + width + 60, y: inst.y, width, height: width * view.height / view.width, viewOf: inst.id }]);
  };

  const addToCanvas = (templateId: string, position?: { x: number, y: number }) => {
    performCheckpoint();
    const kind = shapeKindOf(templateId);
    const template = projectParts.find(t => t.id === templateId) ?? templates.find(t => t.id === templateId) ?? (kind ? shapeTemplate(kind) : undefined);
    if (template) {
      // a shape is not in any library: the project gets it when it is first used
      if (kind && !projectParts.some(t => t.id === templateId)) setProjectParts(prev => (prev.some(t => t.id === templateId) ? prev : [...prev, template]));
      const newInstance: ProductInstance = {
        id: crypto.randomUUID(),
        templateId,
        x: position ? position.x : 100 + (instances.length * 50),
        y: position ? position.y : 100 + (instances.length * 50),
        width: template.width,
        height: template.height,
        labelConfig: { visible: true, fontSize: 14, color: '#ffffff', backgroundColor: '#000000', position: 'bottom' }
      };
      setInstances([...instances, newInstance]);
    }
  };

  /** One shape per row of a table, in a grid below what is on the sheet. */
  const handleShapesFromTable = (table: DataTable, kind: ShapeKind, text: string, columns: number): BulkResult => {
    const result = shapesFromTable(table, kind, text, { x: 100, y: Math.max(0, ...instances.map(i => i.y + (i.height ?? 0) + 80)) || 100 }, columns);
    if (!result.shapes.length) return result;
    performCheckpoint();
    const id = SHAPE_PREFIX + kind;
    setProjectParts(prev => (prev.some(t => t.id === id) ? prev : [...prev, shapeTemplate(kind)]));
    setInstances(prev => [...prev, ...result.shapes]);
    setSelectedIds(new Set(result.shapes.map(s => s.id)));
    return result;
  };

  const handleRemovePortFromInstance = (templateId: string, portId: string) => {
      performCheckpoint();
      updatePart(baseId(templateId), t => ({ ...t, ports: t.ports.filter(p => p.id !== portId) }));
      setProjectParts(prev => refreshVariant(prev, baseId(templateId)));
      setConnections(prev => prev.filter(c => c.fromPortId !== portId && c.toPortId !== portId));
  };
  
  const handleDuplicateInstance = () => { if (selectedInstanceId) { const inst = instances.find(i => i.id === selectedInstanceId); if (inst) { performCheckpoint(); const newId = crypto.randomUUID(); const offset = 30; const newInst = { ...inst, id: newId, x: inst.x + offset, y: inst.y + offset }; setInstances(prev => [...prev, newInst]); setSelectedIds(new Set([newId])); } } }
  
  const updateInstanceLabelConfig = (key: string, value: any) => {
      if (!selectedInstanceId) return;
      performCheckpoint();
      setInstances((prev) => prev.map(inst => {
        if (inst.id === selectedInstanceId) {
             const oldConfig = inst.labelConfig || { visible: true, fontSize: 14, color: '#FFFFFF', backgroundColor: '#000000', position: 'bottom' };
             return { ...inst, labelConfig: { ...oldConfig, [key]: value } as any }; 
        }
        return inst;
      }));
  };

  const handleRescaleAll = (newPixelScale: number) => {
      performCheckpoint();
      setPages(prevPages => prevPages.map(page => ({
          ...page,
          instances: page.instances.map(inst => {
            const temp = projectParts.find(t => t.id === inst.templateId);
            if (temp && temp.physicalWidth && temp.physicalWidth > 0) {
                const newWidth = temp.physicalWidth * newPixelScale;
                const aspectRatio = temp.width / temp.height;
                const newHeight = newWidth / aspectRatio;
                return { ...inst, width: newWidth, height: newHeight };
            } return inst;
          })
      })));
      
      const rescale = (temp: ProductTemplate) => {
          if (temp.physicalWidth && temp.physicalWidth > 0) {
               const newWidth = temp.physicalWidth * newPixelScale;
               const aspectRatio = temp.width / temp.height;
               const newHeight = newWidth / aspectRatio;
               return { ...temp, width: newWidth, height: newHeight };
          } return temp;
      };
      setProjectParts(prev => prev.map(rescale));
      setTemplates(prev => prev.map(rescale));
  };

  const runAnalysis = async () => {
    setIsAnalyzing(true);
    setAnalysisResult(null);
    try {
      setAnalysisResult(await analyzeSchematic(appSettings.geminiApiKey, instances, connections, projectParts, activePage.junctions));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const requestClear = () => setIsClearModalOpen(true);

  const handleClearConfirm = () => {
      performCheckpoint();
      updateActivePage({ instances: [], connections: [], zones: [], textNodes: [], comments: [], junctions: [], portCards: [] });
      setSelectedIds(new Set()); setAnalysisResult(null); setIsClearModalOpen(false);
  }

  const downloadBlob = (blob: Blob | null, filename: string) => {
      if(!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = filename;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Moves a page to a new position (sheet numbers and document numbers follow the order). */
  const handleMovePage = (id: string, toIndex: number) => {
      const from = pages.findIndex(p => p.id === id);
      const to = Math.max(0, Math.min(pages.length - 1, toIndex));
      if (from < 0 || from === to) return;
      performCheckpoint();
      setPages(prev => {
          const next = [...prev];
          const [moved] = next.splice(from, 1);
          next.splice(to, 0, moved);
          return next.map((p, i) => ({ ...p, order: i + 1 }));
      });
  };

  /** The workspace follows the open page; picking one opens a page of that kind. */
  const showWorkspace = (workspace: 'schematic' | 'parts' | 'drawing') => {
      const page = pages.find(p => !!p.drawing === (workspace === 'drawing'));
      if (workspace === 'parts' || !page) { setIsModelsOpen(true); return; }
      setIsModelsOpen(false);
      setActivePageId(page.id);
      setSelectedIds(new Set());
  };

  /** Exports every page, in page order, to one PDF (page size = paper size, one sheet per page). */
  const handleCreateDrawing = async (model: ProjectModel) => {
      const g = await getGeometry(model.step);
      const lang = docLanguageOf(projectMetadata);
      const page: Page = {
          ...createNewPage(pages.length + 1, lang),
          name: documentT(lang)('drawing.pageName', { name: model.name }),
          hideBom: true,
          drawing: createDrawing(model.id, g, paperMm(projectMetadata.paperSize, projectMetadata.orientation), projectMetadata.projection ?? 'first'),
      };
      performCheckpoint();
      setPages(prev => [...prev, page]);
      setActivePageId(page.id);
      setSelectedIds(new Set());
      setIsModelsOpen(false);
  };

  const handleCreateAssemblyDrawing = async (assembly: string) => {
      const whole = groupModels(models).assemblies.find(a => a.name === assembly)?.whole;
      if (!whole) return;
      const g = await getGeometry(whole.step);
      const geometries = [];
      for (const p of assemblyParts(models, assembly)) geometries.push(await getGeometry(p.model.step));
      const lang = docLanguageOf(projectMetadata);
      const page: Page = {
          ...createNewPage(pages.length + 1, lang),
          name: documentT(lang)('drawing.assemblyPageName', { name: assembly }),
          hideBom: true,
          drawing: createAssemblyDrawing(whole.id, assembly, g, geometries, paperMm(projectMetadata.paperSize, projectMetadata.orientation), projectMetadata.projection ?? 'first'),
      };
      performCheckpoint();
      setPages(prev => [...prev, page]);
      setActivePageId(page.id);
      setSelectedIds(new Set());
      setIsModelsOpen(false);
  };

  /** Computes every drawing before an export; false when the user cancels because something is wrong on a sheet. */
  const prepareDrawings = async (list: Page[]) => {
      let sound = true;
      for (const { drawing: d } of list) {
          if (!d) continue;
          const model = models.find(m => m.id === d.modelId);
          if (!model) { sound = false; continue; }
          const g = await getGeometry(model.step);
          const cuts = new Map<string, SectionGeometry>();
          for (const s of d.sections ?? []) {
              const cut = await getSection(model.step, s);
              if (cut.faces.length === 0) sound = false;
              cuts.set(s.letter, cut);
          }
          if (d.dimensions.some(dim => dimensionLabel(dim, dimensionGeometry(g, dim.on ? cuts.get(dim.on) : undefined)) === null)) sound = false;
          if (d.exploded) {
              // computed here so every sheet is complete when the export shows it
              try {
                  const parts = assemblyParts(models, d.exploded.assembly);
                  const geometries = [];
                  for (const p of parts) geometries.push(await getGeometry(p.model.step));
                  if (parts.length) await getExploded(movedParts(d.exploded, g, parts, geometries));
                  else sound = false;
              } catch (error) {
                  console.error('Exploded view failed', error);
                  sound = false;
              }
          }
      }
      return sound || confirm(i18n.t('drawing.exportWarn'));
  };

  /** `forAgent` returns the bytes instead of downloading, and throws instead of showing a dialog. */
  const handleExportPdf = async (forAgent = false) => {
      if (pdfBusy) return;
      try {
          if (!await prepareDrawings(pages)) return;
      } catch (err) {
          console.error('PDF export failed', err);
          if (forAgent) throw err;
          alert(i18n.t('alerts.pdfFailed'));
          return;
      }
      setPdfBusy(true);
      const prevTheme = appSettings.theme;
      const prevSelection = new Set(selectedIds);
      const prevLegendCollapsed = isLegendCollapsed;
      const prevActive = activePageId;
      const prevGrid = isGridView;
      try {
          setAppSettings(prev => ({ ...prev, theme: 'light' }));
          setSelectedIds(new Set()); setIsLegendCollapsed(false); setIsGridView(false);
          const dims = PAPER_DIMENSIONS[projectMetadata.paperSize];
          const portrait = projectMetadata.orientation === 'portrait';
          const wMm = portrait ? dims.h : dims.w, hMm = portrait ? dims.w : dims.h;
          const finalW = wMm * projectMetadata.pixelScale, finalH = hMm * projectMetadata.pixelScale;
          const scale = Math.min(1.5, 6000 / Math.max(finalW, finalH));
          const vector = canPrintVectorPdf();
          const images: PdfPageImage[] = [];
          const vectorParts: Uint8Array[] = [];
          for (let i = 0; i < pages.length; i++) {
              setActivePageId(pages[i].id);
              await new Promise(r => setTimeout(r, i === 0 ? 900 : 600));
              const element = document.getElementById('canvas-export-area');
              if (!element) throw new Error(i18n.t('alerts.noCanvas'));
              if (vector) {
                  vectorParts.push(await printSheetToPdf(element as HTMLElement, { widthMm: wMm, heightMm: hMm, pixelScale: projectMetadata.pixelScale }));
                  continue;
              }
              const canvas = await html2canvas(element as HTMLElement, {
                  scale, useCORS: true, allowTaint: true, backgroundColor: '#ffffff',
                  width: finalW, height: finalH, x: 0, y: 0, windowWidth: finalW, windowHeight: finalH,
                  ignoreElements: (el: Element) => el.classList.contains('no-print'),
                  onclone: (doc: Document) => {
                      const c = doc.getElementById('canvas-export-area');
                      if (c) { (c as HTMLElement).style.transform = 'none'; (c as HTMLElement).style.width = `${finalW}px`; (c as HTMLElement).style.height = `${finalH}px`; }
                  },
              });
              const blob: Blob | null = await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.92));
              if (!blob) throw new Error(i18n.t('alerts.pageImageFailed'));
              images.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), widthPx: canvas.width, heightPx: canvas.height, widthMm: wMm, heightMm: hMm });
          }
          const meta = { title: projectMetadata.projectName, author: projectMetadata.preparedBy || projectMetadata.companyName };
          const pdf = vector ? await mergePdfs(vectorParts, meta) : buildPdf(images, { ...meta, creator: 'Weave' });
          const base = fileSafeDocNo(projectMetadata, 1).replace(/-\d\d(?=_Rev)/, '') || 'Weave';
          if (forAgent) return { pdf: pdf as Uint8Array, name: `${base}.pdf` };
          downloadBlob(new Blob([pdf as BlobPart], { type: 'application/pdf' }), `${base}.pdf`);
      } catch (err) {
          console.error('PDF export failed', err);
          if (forAgent) throw err;
          alert(i18n.t('alerts.pdfFailed'));
      } finally {
          setActivePageId(prevActive);
          setAppSettings(prev => ({ ...prev, theme: prevTheme }));
          setSelectedIds(prevSelection); setIsLegendCollapsed(prevLegendCollapsed); setIsGridView(prevGrid);
          setPdfBusy(false);
      }
  };

  const handleExportImage = async () => {
      try {
          if (!await prepareDrawings([activePage])) return;
      } catch (err) {
          console.error('Export failed', err);
          alert(i18n.t('alerts.imageFailed'));
          return;
      }
      const prevTheme = appSettings.theme;
      const prevSelection = new Set(selectedIds);
      const prevLegendCollapsed = isLegendCollapsed;
      
      // Temporarily force light theme for export if needed, or keep current
      setAppSettings(prev => ({...prev, theme: 'light'})); 
      setSelectedIds(new Set()); setIsLegendCollapsed(false); 
      await new Promise(resolve => setTimeout(resolve, 800));
      
      const element = document.getElementById('canvas-export-area');
      
      if (element) {
          try {
              // Determine full paper size dimensions
              // Note: We need to ensure we capture the full paper area, not just the visible viewport
              // The element 'canvas-export-area' is transformed (scaled/panned), so we might need to temporarily reset transform
              // But html2canvas onclone allows us to modify the clone.
              
              // Calculate expected dimensions based on metadata
              const paperW = projectMetadata ? PAPER_DIMENSIONS[projectMetadata.paperSize].w * projectMetadata.pixelScale : 2000;
              const paperH = projectMetadata ? PAPER_DIMENSIONS[projectMetadata.paperSize].h * projectMetadata.pixelScale : 1500;
              const finalW = projectMetadata?.orientation === 'portrait' ? paperH : paperW;
              const finalH = projectMetadata?.orientation === 'portrait' ? paperW : paperH;

              const canvas = await html2canvas(element as HTMLElement, {
                  scale: 2, // High resolution
                  useCORS: true, 
                  allowTaint: true, 
                  backgroundColor: '#ffffff', 
                  width: finalW,
                  height: finalH,
                  x: 0,
                  y: 0,
                  windowWidth: finalW,
                  windowHeight: finalH,
                  ignoreElements: (el: Element) => el.classList.contains('no-print'),
                  onclone: (clonedDoc: Document) => { 
                      const clonedEl = clonedDoc.getElementById('canvas-export-area');
                      if (clonedEl) {
                          // Reset transform to ensure full capture at 0,0
                          (clonedEl as HTMLElement).style.transform = 'none'; 
                          (clonedEl as HTMLElement).style.width = `${finalW}px`;
                          (clonedEl as HTMLElement).style.height = `${finalH}px`;
                      }
                  }
              });
              const now = new Date();
              const dateStr = now.toISOString().slice(0, 10).replace(/-/g, ''); 
              const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, ''); 
              const filenameBase = `${(activePage.drawingNo ? activePage.drawingNo.trim().replace(/\s+/g, '_').replace(/[\\/:*?"<>|]/g, '') : fileSafeDocNo(projectMetadata, pages.indexOf(activePage) + 1)) || 'Weave'}_${dateStr}_${timeStr}_${activePage.name.replace(/\s/g, '_')}`;
              canvas.toBlob((blob: Blob | null) => downloadBlob(blob, `${filenameBase}.png`));
          } catch (err) { console.error("Export failed", err); alert(i18n.t('alerts.imageFailed')); }
      } else { alert(i18n.t('alerts.noExportArea')); }
      
      setAppSettings(prev => ({...prev, theme: prevTheme})); 
      setSelectedIds(prevSelection); setIsLegendCollapsed(prevLegendCollapsed);
  };

  const handleSaveProject = () => {
      const projectData = { version: '2.0', timestamp: new Date().toISOString(), metadata: projectMetadata, templates: usedParts(pages, projectParts), pages, activePageId, models };
      // Blob instead of a data: URI — embedded product images easily exceed URL length limits.
      const blob = new Blob([JSON.stringify(projectData)], { type: 'application/json' });
      downloadBlob(blob, `${fileSafeDocNo(projectMetadata, 1) || 'Project'}.weave`);
  };

  useAgentCalls(async (name, args) => {
      if (showWelcome) throw new Error('open a project in Weave first');
      if (pdfBusy) throw new Error('Weave is exporting a PDF; try again');
      if (name === 'export_pdf') return handleExportPdf(true);
      if (name === 'undo') {
          if (!canUndo) throw new Error('nothing to undo');
          flushSync(handleUndo);
          return { ok: true };
      }
      const paper = paperMm(projectMetadata.paperSize, projectMetadata.orientation);
      const out = runTool({
          pages, activePageId, projectName: projectMetadata.projectName,
          templates: [...projectParts, ...templates],
          paper: { width: paper[0] * projectMetadata.pixelScale, height: paper[1] * projectMetadata.pixelScale },
      }, name, args);
      flushSync(() => {
          if (out.pages) { performCheckpoint(); setPages(out.pages); }
          if (out.activePageId) { setActivePageId(out.activePageId); setSelectedIds(new Set()); }
      });
      return out.result;
  });

  useAppShortcuts({
      sheetHidden: isModelsOpen,
      selectedIds,
      instances,
      setInstances,
      setTextNodes,
      setZones,
      setComments,
      handleRedo,
      handleUndo,
      handleCopyInstance,
      handlePasteInstance: drawing ? () => {} : handlePasteInstance,
      handleUngroupSelected,
      handleGroupSelected,
      handleDeleteSelected,
      performCheckpoint,
      selectedInstanceId: selectedInstanceId as string | null,
      clipboardInstance,
      handleSaveBlockAsTemplate,
      handleAutoRoute,
      handleSaveProject,
      onSetCanvasMode: drawing ? () => {} : setActiveTool
  });

  /** Replaces the open document. Returns false if `data` is not a Weave project. */
  const applyProjectData = (data: any, id: string = crypto.randomUUID()): boolean => {
      if (!data || !Array.isArray(data.templates) || !areTemplates(data.templates)) return false;
      let rawPages: unknown[];
      if (Array.isArray(data.pages) && data.pages.length > 0) {
          rawPages = data.pages;
      } else {
          // Legacy single-page format (or empty project)
          const legacyPage = createNewPage(1, docLanguageOf(data.metadata || {}));
          const { instances, connections, zones, textNodes, comments } = data;
          rawPages = [{ ...legacyPage, ...JSON.parse(JSON.stringify({ instances, connections, zones, textNodes, comments })) }];
      }
      let nextPages = readPages(rawPages);
      if (!nextPages) return false;
      const nextActive = nextPages.some(p => p.id === data.activePageId) ? data.activePageId : nextPages[0].id;
      nextPages = nextPages.map(p => p.drawing && !isPageDrawing(p.drawing) ? { ...p, drawing: undefined } : p);
      setPages(nextPages);
      setActivePageId(nextActive);
      setModels(Array.isArray(data.models) ? data.models.filter(isProjectModel) : []);
      setProjectParts(data.templates);
      setIsModelsOpen(false);
      const stored = data.metadata || {};
      setProjectMetadata({ ...createMetadata(docLanguageOf(stored)), ...stored });
      setProjectId(id);
      setSelectedIds(new Set());
      setAnalysisResult(null);
      clearHistory();
      return true;
  };

  const shared = useMemo(() => ({ pages, parts: projectParts, meta: projectMetadata, models }), [pages, projectParts, projectMetadata, models]);
  const collab = useCollab({
      shared,
      set: { pages: setPages, parts: setProjectParts, meta: setProjectMetadata, models: setModels },
      // a guest gets the host's project as a new project, so its own stays as it was
      load: p => { applyProjectData({ version: '2.0', metadata: p.meta, templates: p.parts, pages: p.pages, models: p.models }); setShowWelcome(false); setIsCollabOpen(false); },
  });
  inSession.current = collab.active;

  const readProjectFile = (file: File) => {
      const reader = new FileReader();
      reader.onload = (evt) => {
          try {
              const data = JSON.parse(evt.target?.result as string);
              if (!applyProjectData(data)) { alert(i18n.t('alerts.badProject')); return; }
              setShowWelcome(false);
          } catch (err) { console.error("Load Error", err); alert(i18n.t('alerts.unreadable')); }
      };
      reader.onerror = () => alert(i18n.t('alerts.unreadable'));
      reader.readAsText(file);
  };

  const handleLoadProject = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (e.target) e.target.value = '';
      if (!file) return;
      if (!confirm(i18n.t('prompts.closeProject'))) return;
      readProjectFile(file);
  };

  const handleCreateNewProject = async () => {
      // a saved page template chosen for new projects; storage trouble must not block a new project
      const store = await loadPageTemplates().catch(() => undefined);
      const settings = store?.list.find(p => p.id === store.defaultId)?.settings;
      const metadata = createMetadata(settings?.docLanguage ?? appLanguage());
      applyProjectData({ templates: [], metadata: { ...metadata, ...structuredClone(settings) } });
      setShowWelcome(false);
  };

  const handleOpenRecent = async (project: RecentProject) => {
      try {
          const stored = await loadProject(project.id);
          if (!stored || !applyProjectData(stored.data, stored.id)) {
              alert(i18n.t('alerts.recentMissing'));
              return;
          }
          setShowWelcome(false);
      } catch (err) {
          console.error("Recent load failed", err);
          alert(i18n.t('alerts.openFailed'));
      }
  };
  
  const handleAddPage = () => {
      performCheckpoint();
      const newPage = createNewPage(pages.length + 1, docLanguageOf(projectMetadata));
      setPages([...pages, newPage]);
      setActivePageId(newPage.id);
  };

  const handleDuplicatePage = (id: string) => {
      const page = pages.find(p => p.id === id);
      if(!page) return;
      performCheckpoint();
      const newPage = {
          ...JSON.parse(JSON.stringify(page)), 
          id: crypto.randomUUID(),
          name: documentT(docLanguageOf(projectMetadata))('doc.defaults.pageCopy', { name: page.name }),
          drawingNo: undefined,
          order: pages.length + 1
      };
      setPages([...pages, newPage]);
      setActivePageId(newPage.id);
  };

  const handleRemovePage = (id: string) => {
      if(pages.length <= 1) return;
      performCheckpoint();
      let newActiveId = activePageId;
      if (activePageId === id) {
          const index = pages.findIndex(p => p.id === id);
          if (index > 0) {
              newActiveId = pages[index - 1].id;
          } else {
              newActiveId = pages[index + 1].id;
          }
      }
      const newPages = pages.filter(p => p.id !== id);
      setPages(newPages);
      setActivePageId(newActiveId);
  };
  
  const handleSetPageHideBom = (id: string, hide: boolean) => {
      performCheckpoint();
      setPages(prev => prev.map(p => p.id === id ? { ...p, hideBom: hide } : p));
  };

  const handleSetPageDrawingNo = (id: string, value: string) => {
      performCheckpoint();
      setPages(prev => prev.map(p => p.id === id ? { ...p, drawingNo: value.trim() || undefined } : p));
  };

  const handleRenamePage = (id: string, newName: string) => {
      setPages(prev => prev.map(p => p.id === id ? { ...p, name: newName } : p));
  };

  return (
    <DocumentLanguageProvider value={docLanguageOf(projectMetadata)}>
    <TooltipProvider>
    <RibbonSlot.Provider value={ribbonSlot}>
    <PropertiesSlot.Provider value={propertiesSlot}>
    <UpdateBanner />
    <div className="flex flex-col h-screen w-full bg-ink text-alabaster overflow-hidden font-sans select-none transition-colors duration-300 relative">
         {showWelcome && (
             <WelcomeScreen
                onNewProject={handleCreateNewProject}
                onOpenProject={readProjectFile}
                onOpenRecent={handleOpenRecent}
                onSettings={() => setIsAppSettingsOpen(true)}
                onClose={() => setShowWelcome(false)}
             />
         )}
         {autosaveError && (
             <div role="alert" className="fixed bottom-16 right-4 z-[300] rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white shadow-lg no-print">
                 {i18n.t('alerts.autosaveFailed')}
             </div>
         )}
         {libraryError && (
             <div role="alert" className="fixed bottom-28 right-4 z-[300] rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white shadow-lg no-print">
                 {i18n.t('alerts.librarySaveFailed')}
             </div>
         )}
         <Toolbar 
             parts={isModelsOpen}
             sheetPanel={sheetPanel}
             onSheetPanel={p => { setSheetPanel(p); if (p) setSelectedIds(new Set()); }}
                         handleUndo={handleUndo} handleRedo={handleRedo}
                         canUndo={canUndo && !isModelsOpen && !collab.active} canRedo={canRedo && !isModelsOpen && !collab.active}
                         openTableShapes={(projectMetadata.dataTables?.length ?? 0) > 0 && !drawing ? () => setIsTableShapesOpen(true) : undefined}
                         openCollab={collab.available ? () => setIsCollabOpen(true) : undefined} collabCount={collab.active ? collab.peers.length : 0}
                         isAnalyzing={isAnalyzing} runAnalysis={runAnalysis}
                         handleAutoRoute={handleAutoRoute} hasConnections={connections.length > 0}
                         requestClear={requestClear} handleExportImage={handleExportImage} handleExportPdf={() => void handleExportPdf()} pdfBusy={pdfBusy}
                         theme={appSettings.theme} setTheme={(t) => setAppSettings({...appSettings, theme: t})}
                         openShortcuts={() => setIsShortcutsOpen(true)}
                         openPinout={() => setIsPinoutOpen(true)}
                         openHistory={() => setIsHistoryOpen(true)}
                         openModels={Capacitor.isNativePlatform() ? undefined : () => setIsModelsOpen(true)}
         
                         selectedCount={selectedIds.size}
                         handleGroup={handleGroupSelected}
                         handleUngroup={handleUngroupSelected}
                         handleSaveBlock={handleSaveBlockAsTemplate}
                         projectName={projectMetadata.projectName}
             panel={panel}
             onPanel={setPanel}
             openSettings={() => setIsAppSettingsOpen(true)}
                         drawing={!!drawing}
                         showTools={!isGridView}
                         setSlot={setRibbonSlot}
                         onWorkspace={showWorkspace}
                     />
         <div className="flex-1 flex min-h-0 overflow-hidden relative">
            <LeftSidebar
                panel={panel}
                onPanel={setPanel}
                templates={templates}
                handleSaveProject={handleSaveProject}
                handleLoadProject={handleLoadProject}
                handleExportLibrary={handleExportLibrary}
                handleImportLibrary={handleImportLibrary}
                setIsEditorOpen={setIsEditorOpen}
                setEditingTemplate={setEditingTemplate}
                addToCanvas={addToCanvas}
                handleDeleteTemplate={handleDeleteTemplate}
                projectInputRef={projectInputRef}
                libraryInputRef={libraryInputRef}
                libraries={libraries}
                activeLibraryId={activeLibraryId}
                onSwitchLibrary={handleSwitchLibrary}
                onCreateLibrary={handleCreateLibrary}
                onDeleteLibrary={handleDeleteLibrary}
                onRenameLibrary={handleRenameLibrary}
                onUpdateTemplate={handleUpdateInfo}
                onShowProjects={showProjects}
                onAddProjectParts={() => setTemplates(prev => [...prev, ...missingFrom(prev, usedParts(pages, projectParts))])}
                onNumberBySpace={() => { performCheckpoint(); const m = numberBySpace(instances); setInstances(prev => prev.map(i => m.has(i.id) ? { ...i, number: m.get(i.id) } : i)); }}
                onResetNumbers={() => { performCheckpoint(); setInstances(prev => prev.map(i => i.number ? { ...i, number: undefined } : i)); }}
                onExportBOM={() => exportBOM(activePage.instances, projectParts, projectMetadata.projectName, projectMetadata.externalParts, docLanguageOf(projectMetadata))}
                onSingleExport={(template) => {
                    const blob = new Blob([JSON.stringify(template, null, 2)], { type: 'application/json' });
                    downloadBlob(blob, `${template.name.replace(/\s/g, '_')}.json`);
                }}
            />
            

      <div className="flex-1 relative h-full w-full overflow-hidden print:block print:h-auto print:w-auto print:overflow-visible">
          {isModelsOpen && (
              <React.Suspense fallback={null}>
                  <PartsWorkspace onClose={closeParts} models={models} onChange={setModels} theme={appSettings.theme}
                      usage={pages.reduce<Record<string, number>>((n, p) => p.drawing ? { ...n, [p.drawing.modelId]: (n[p.drawing.modelId] ?? 0) + 1 } : n, {})}
                      onCreateDrawing={handleCreateDrawing} onCreateAssemblyDrawing={handleCreateAssemblyDrawing}
                      incoming={droppedModel} onIncomingTaken={() => setDroppedModel(null)} pixelScale={projectMetadata.pixelScale}
                      onCreateTemplate={template => { setIsModelsOpen(false); setEditingTemplate(template); setIsEditorOpen(true); }} />
              </React.Suspense>
          )}
          <div className="absolute inset-0 z-0">
               {isModelsOpen ? null : isGridView ? (
                   <PageGrid 
                        pages={pages}
                        templates={projectParts}
                        activePageId={activePageId}
                        onSwitchPage={(id) => { setActivePageId(id); setIsGridView(false); }}
                        onRemovePage={handleRemovePage}
                        onDuplicatePage={handleDuplicatePage}
                        onMovePage={handleMovePage}
                        theme={appSettings.theme}
                   />
               ) : (
                   <Canvas 
                        instances={instances}
                        connections={connections}
                        templates={projectParts}
                        onSetView={handleSetView}
                        onAddView={handleAddView}
                        projectMetadata={drawing ? { ...projectMetadata, scale: scaleLabel(drawing.scale), technicalNotes: drawing.notes ?? '', drawingName: projectMetadata.drawingName || models.find(m => m.id === drawing.modelId)?.name || '' } : projectMetadata}
                        zones={zones}
                        textNodes={textNodes}
                        comments={comments}
                        selectedInstanceId={selectedInstanceId}
                        selectedIds={selectedIds} 
                        onSelectIds={handleSelectIds}
                        theme={appSettings.theme}
                        editingPortInfo={editingPortInfo}
                        onSetEditingPortInfo={setEditingPortInfo}
                        onInstancesChange={setInstances}
                        onConnectionsChange={setConnections}
                        onZonesChange={setZones}
                        onTextNodesChange={setTextNodes}
                        onCommentsChange={setComments}
                        junctions={activePage.junctions}
                        onJunctionsChange={setJunctions}
                        onWiringChange={setWiring}
                        portCards={activePage.portCards}
                        onPortCardsChange={setPortCards}
                        onTemplateChange={handleTemplateUpdate}
                        onEditMetadata={() => setIsSettingsOpen(true)}
                        onMetadataChange={(patch, opts) => {
                            if (!opts?.silent) performCheckpoint();
                            const { technicalNotes, scale: _sheetScale, ...rest } = patch; // a drawing's scale is its own
                            if (drawing && technicalNotes !== undefined) setDrawing({ ...drawing, notes: technicalNotes });
                            setProjectMetadata(prev => ({ ...prev, ...(drawing ? rest : patch) }));
                        }}
                        onRenameActivePage={(name) => handleRenamePage(activePageId, name)}
                        onUndoCheckpoint={performCheckpoint}
                        onSelectInstance={(id) => handleSelectIds(id ? [id] : [], false)}
                        onCopyInstance={(id) => { const inst = instances.find(i => i.id === id); if (inst) setClipboardInstance(inst); }}
                        onRemovePort={handleRemovePortFromInstance}
                        isLegendCollapsed={isLegendCollapsed}
                        onToggleLegend={setIsLegendCollapsed}
                        onEditTemplate={handleEditTemplate}
                        
                        onGroupSelected={handleGroupSelected}
                        onUngroupSelected={handleUngroupSelected}
                        onSaveBlock={handleSaveBlockAsTemplate}
                        
                        activePageName={activePage.name}
                        activePageDrawingNo={activePage.drawingNo}
                        activePageHideBom={activePage.hideBom ?? !!projectMetadata.hideBom}
                        onPageHideBomChange={(hide) => handleSetPageHideBom(activePageId, hide)}
                        onPageDrawingNoChange={(v) => handleSetPageDrawingNo(activePageId, v)}
                        activePageNumber={pages.findIndex(p => p.id === activePageId) + 1}
                        totalPages={pages.length}
                        activeTool={activeTool}
                        onSetActiveTool={setActiveTool}
                        onAddInstance={drawing ? undefined : addToCanvas}
                        drawingSheet={drawing && ((width, height) => (
                            <DrawingSheet
                                key={activePageId}
                                drawing={drawing}
                                model={models.find(m => m.id === drawing.modelId)}
                                parts={drawing.exploded ? assemblyParts(models, drawing.exploded.assembly) : undefined}
                                paper={paperMm(projectMetadata.paperSize, projectMetadata.orientation)}
                                width={width} height={height}
                                projection={projectMetadata.projection ?? 'first'}
                                onChange={setDrawing}
                                onCheckpoint={performCheckpoint}
                                onProjectionChange={projection => setProjectMetadata(prev => ({ ...prev, projection }))}
                            />
                        ))}
                    />
               )}
          </div>
          
          {!isGridView && !isModelsOpen && (
              <BrowserCard pages={pages} activePageId={activePageId} onSelectPage={id => { setActivePageId(id); setSelectedIds(new Set()); }}>
                  {!drawing && <RightSidebar part="layers"
                      selectedIds={selectedIds}
                      instances={instances}
                      templates={projectParts}
                      handleDeleteSelected={handleDeleteSelected}
                      setSelectedIds={setSelectedIds}
                      handleCopyInstance={handleCopyInstance}
                      handleDuplicateInstance={handleDuplicateInstance}
                      updateInstanceLabelConfig={updateInstanceLabelConfig}
                      handleRemovePortFromInstance={handleRemovePortFromInstance}
                      onSetView={handleSetView}
                      dataTables={projectMetadata.dataTables}
                      connections={connections}
                      zones={zones}
                      textNodes={textNodes}
                      comments={comments}
                      handleUpdateItem={handleUpdateItem} />}
              </BrowserCard>
          )}
          {!isGridView && !isModelsOpen && !drawing && (selectedIds.size > 1 || instances.some(i => selectedIds.has(i.id))) && (
              <PropertiesCard onClose={() => setSelectedIds(new Set())}>
                  <RightSidebar part="properties"
                      selectedIds={selectedIds}
                      instances={instances}
                      templates={projectParts}
                      handleDeleteSelected={handleDeleteSelected}
                      setSelectedIds={setSelectedIds}
                      handleCopyInstance={handleCopyInstance}
                      handleDuplicateInstance={handleDuplicateInstance}
                      updateInstanceLabelConfig={updateInstanceLabelConfig}
                      handleRemovePortFromInstance={handleRemovePortFromInstance}
                      onSetView={handleSetView}
                      dataTables={projectMetadata.dataTables}
                      connections={connections}
                      zones={zones}
                      textNodes={textNodes}
                      comments={comments}
                      handleUpdateItem={handleUpdateItem} />
              </PropertiesCard>
          )}

          <div ref={setPropertiesSlot} className="contents" />

          {sheetPanel && !isGridView && !isModelsOpen && selectedIds.size === 0 && (
              <PropertiesCard title={i18n.t(sheetPanel === 'title' ? 'sheet.titlePanel' : 'sheet.layoutPanel')} closeLabel={i18n.t('panels.close')} onClose={() => setSheetPanel(null)}>
                  <SheetPanel kind={sheetPanel} metadata={projectMetadata}
                      onChange={(patch, opts) => { if (!opts?.silent) performCheckpoint(); applyProjectSettings({ ...projectMetadata, ...patch }); }}
                      onCheckpoint={performCheckpoint} onEditFields={() => setIsSettingsOpen(true)}
                      onArrange={() => {
                          performCheckpoint();
                          setProjectMetadata(prev => ({ ...prev, titleBlockPos: undefined, bomPos: undefined }));
                          // a drawing sheet lays its views out again when it has no layout key
                          if (drawing) setPages(prev => prev.map(p => p.id === activePage.id && p.drawing ? { ...p, drawing: { ...p.drawing, laidOutFor: undefined } } : p));
                      }}
                      partsList={drawing ? undefined : { shown: !(activePage.hideBom ?? !!projectMetadata.hideBom), set: shown => handleSetPageHideBom(activePage.id, !shown) }} />
              </PropertiesCard>
          )}

          {!isModelsOpen && (
          <PageBar 
              pages={pages}
              activePageId={activePageId}
              onSwitchPage={setActivePageId}
              onAddPage={handleAddPage}
              onDuplicatePage={handleDuplicatePage}
              onRemovePage={handleRemovePage}
              onRenamePage={handleRenamePage}
              onMovePage={handleMovePage}
              onToggleGridView={() => setIsGridView(!isGridView)}
              isGridView={isGridView}
              theme={appSettings.theme}
          />
          )}
      </div>


      {inbox.notice && (
        <div role="status" className="fixed bottom-16 left-1/2 z-[200] -translate-x-1/2 rounded-lg border border-border bg-background px-4 py-2 text-sm shadow-lg">
          {inbox.notice}
        </div>
      )}


      {isTableShapesOpen && projectMetadata.dataTables?.length ? <TableShapesModal tables={projectMetadata.dataTables} onCreate={handleShapesFromTable} onClose={() => setIsTableShapesOpen(false)} /> : null}

      {isCollabOpen && <CollabModal status={collab.status} peers={collab.peers} info={collab.info}
        onHost={collab.host} onJoin={collab.join} onLeave={() => void collab.leave()} onClose={() => setIsCollabOpen(false)} />}

      <ModalManager
        projectMetadata={projectMetadata}
        setProjectMetadata={applyProjectSettings}
        appSettings={appSettings}
        setAppSettings={setAppSettings}
        templates={projectParts}
        pages={pages}
        activePageId={activePageId}
        pastStates={pastStates}
        snapshots={snapshots}
        onRestoreHistoryState={handleRestoreHistoryState}
        onCreateSnapshot={handleCreateSnapshot}
        isEditorOpen={isEditorOpen}
        setIsEditorOpen={setIsEditorOpen}
        editingTemplate={editingTemplate}
        setEditingTemplate={setEditingTemplate}
        onSaveTemplate={handleSaveTemplate}
        onExtractParts={handleExtractParts}
        isSettingsOpen={isSettingsOpen}
        setIsSettingsOpen={setIsSettingsOpen}
        isAppSettingsOpen={isAppSettingsOpen}
        setIsAppSettingsOpen={setIsAppSettingsOpen}
        isClearModalOpen={isClearModalOpen}
        setIsClearModalOpen={setIsClearModalOpen}
        onClearConfirm={handleClearConfirm}
        isShortcutsOpen={isShortcutsOpen}
        setIsShortcutsOpen={setIsShortcutsOpen}
        isPinoutOpen={isPinoutOpen}
        setIsPinoutOpen={setIsPinoutOpen}
        isHistoryOpen={isHistoryOpen}
        setIsHistoryOpen={setIsHistoryOpen}
        analysisResult={analysisResult}
        setAnalysisResult={setAnalysisResult}
        connections={connections}
        instances={instances}
        onRescaleAll={handleRescaleAll}
        performCheckpoint={performCheckpoint}
      />
      </div>
    </div>
    </PropertiesSlot.Provider>
    </RibbonSlot.Provider>
    </TooltipProvider>
    </DocumentLanguageProvider>
  );
}