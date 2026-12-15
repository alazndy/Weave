import React, { useState, useRef, MouseEvent, useEffect, useLayoutEffect } from 'react';
import type { PartInfo } from '../utils/libraryInfo';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import { PortDetailDialog } from './modals/PortDetailDialog';
import { PortDefinition, ProductTemplate, ConnectorType, PortFlowType, ExternalPart } from '../types';
import { X, Edit2, Plus, Zap, Trash2, ArrowDownToLine, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Save, Upload } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import { extractPartListFromImage, missingKeyMessage } from '../services/geminiService';
import { EditorSidebar } from './editor/EditorSidebar';
import { VectorPdfEditor } from './editor/VectorPdfEditor';
import { newViewId, viewLabel, viewsOf } from '../utils/portView';
import { ARROW_DIRECTION, isVector, readVectorPage, svgSize, type Direction, type VectorDoc } from '../utils/pdfVector';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  newRecipe, rotateRecipe, cropRecipe, addStroke, effectiveCrop, renderPdfRecipe,
  WORK_LONG_SIDE, FINAL_LONG_SIDE, MAX_WORK_SCALE, MAX_FINAL_SCALE,
  type PdfRecipe, type PdfSource, type Point,
} from '../utils/pdfRecipe';

// The worker is bundled with the app (no CDN), so PDFs also open offline in the desktop build.
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/** One undo step: the working image, plus the PDF recipe that produced it (PDFs only). */
interface EditStep { img: string; recipe?: PdfRecipe }

/** A picture of the part besides the main one, while it is edited: `pos` is where each port lies on it, in percent. */
interface EditorView { id: string; name?: string; image: string; ratio: number; pos: Record<string, { x: number; y: number }> }

interface ProductEditorProps {
  initialTemplate?: ProductTemplate | null; 
  onSave: (template: ProductTemplate) => void;
  onExtractParts: (parts: ExternalPart[]) => void;
  onCancel: () => void;
  pixelScale?: number; 
  geminiApiKey?: string;
}

type EditorMode = 'upload' | 'vector' | 'preprocess' | 'ports';
type ToolType = 'select' | 'eraser' | 'scan' | 'measure';

export const ProductEditor: React.FC<ProductEditorProps> = ({ initialTemplate, onSave, onExtractParts, onCancel, pixelScale = 2, geminiApiKey }) => {
  const { t } = useTranslation();
  const [mode, setMode] = useState<EditorMode>('upload');
  const [vectorDoc, setVectorDoc] = useState<VectorDoc | null>(null);
  const [name, setName] = useState('');
  const [modelNumber, setModelNumber] = useState('');
  const [info, setInfo] = useState<PartInfo>({});
  const [description, setDescription] = useState('');
  
  const [visualWidth, setVisualWidth] = useState(200); 
  const [physicalWidth, setPhysicalWidth] = useState(100); 

  const [rawImage, setRawImage] = useState<string | null>(null); 
  const [processedImage, setProcessedImage] = useState<string | null>(null); 
  
  const [editHistory, setEditHistory] = useState<EditStep[]>([]);
  const [historyStep, setHistoryStep] = useState(-1);

  const [ports, setPorts] = useState<PortDefinition[]>([]);
  // other pictures of the part (connector side, back...): the ports are the part's, each picture says where they lie
  const [views, setViews] = useState<EditorView[]>([]);
  const [tab, setTab] = useState('main');
  const [placingId, setPlacingId] = useState<string | null>(null);
  const [editingPortId, setEditingPortId] = useState<string | null>(null);
  const [hoveredPortId, setHoveredPortId] = useState<string | null>(null);

  const [tempPortLabel, setTempPortLabel] = useState('Port 1');
  const [tempPortType, setTempPortType] = useState<PortFlowType>('bidirectional');
  const [tempConnectorType, setTempConnectorType] = useState<ConnectorType>('generic');
  const [tempDirection, setTempDirection] = useState<'top'|'bottom'|'left'|'right'>('bottom'); 
  const [tempIsPower, setTempIsPower] = useState(false);
  const [tempIsGround, setTempIsGround] = useState(false); 
  const [tempPowerType, setTempPowerType] = useState<'AC' | 'DC'>('DC');
  const [tempVoltage, setTempVoltage] = useState('');
  const [tempAmperage, setTempAmperage] = useState('');
  const [tempCustomColor, setTempCustomColor] = useState(''); 
  
  const imageRef = useRef<HTMLImageElement>(null);

  // --- PREPROCESS STATE ---
  const canvasRef = useRef<HTMLCanvasElement>(null); 
  const overlayRef = useRef<HTMLCanvasElement>(null); 
  const loadedImageRef = useRef<HTMLImageElement | null>(null); 
  const [tool, setTool] = useState<ToolType>('select');
  const [selection, setSelection] = useState<{x: number, y: number, w: number, h: number} | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [startPos, setStartPos] = useState<{x: number, y: number} | null>(null);
  
  const [eraserSize, setEraserSize] = useState(20);
  const [mousePos, setMousePos] = useState<{x: number, y: number} | null>(null);
  
  const [measurementLine, setMeasurementLine] = useState<{start: {x: number, y: number}, end: {x: number, y: number}} | null>(null);
  const [showMeasureInput, setShowMeasureInput] = useState(false);
  const [measuredLengthMm, setMeasuredLengthMm] = useState('');

  const [isScanning, setIsScanning] = useState(false);
  const [scannedParts, setScannedParts] = useState<ExternalPart[] | null>(null);

  // --- INITIALIZATION FOR EDITING ---
  useEffect(() => {
    if (initialTemplate) {
        setName(initialTemplate.name);
        setModelNumber(initialTemplate.modelNumber || '');
        setInfo({ category: initialTemplate.category, manufacturer: initialTemplate.manufacturer, tags: initialTemplate.tags });
        setDescription(initialTemplate.description || '');
        setProcessedImage(initialTemplate.imageUrl);
        setPorts(initialTemplate.ports);
        setViews(viewsOf(initialTemplate).map(v => ({ id: v.id, name: v.name, image: v.imageUrl, ratio: v.height / v.width, pos: v.positions })));
        
        if (initialTemplate.physicalWidth) {
            setPhysicalWidth(initialTemplate.physicalWidth);
            setVisualWidth(Math.round(initialTemplate.physicalWidth * pixelScale));
        } else {
            setVisualWidth(initialTemplate.width);
            setPhysicalWidth(parseFloat((initialTemplate.width / pixelScale).toFixed(1)));
        }
        
        // Only skip to ports if we actually have an image
        if (initialTemplate.imageUrl) {
            setMode('ports');
        } else {
            setMode('upload');
        }
    }
  }, [initialTemplate, pixelScale]);

  useEffect(() => {
      if (mode === 'ports' && processedImage && !initialTemplate) {
          if (physicalWidth === 100) { 
             const initPx = 200;
             setVisualWidth(initPx);
             setPhysicalWidth(parseFloat((initPx / pixelScale).toFixed(1)));
          } else {
              setVisualWidth(Math.round(physicalWidth * pixelScale));
          }
      }
  }, [mode, processedImage, pixelScale, initialTemplate]);

  const handlePhysicalWidthChange = (valStr: string) => {
      const val = parseFloat(valStr);
      setPhysicalWidth(val);
      if (!isNaN(val)) {
          setVisualWidth(Math.round(val * pixelScale));
      }
  };

  const handleVisualWidthChange = (valStr: string) => {
      const val = parseFloat(valStr);
      setVisualWidth(val);
      if (!isNaN(val) && pixelScale > 0) {
          setPhysicalWidth(parseFloat((val / pixelScale).toFixed(1)));
      }
  };

  // PDF source and its current non-destructive recipe (null while editing a plain image).
  const pdfSrcRef = useRef<PdfSource | null>(null);
  const recipeRef = useRef<PdfRecipe | null>(null);
  const strokePtsRef = useRef<Point[]>([]);
  const draggingRef = useRef(false); // mouse-up also fires on mouse-leave: handle each drag once

  // Port editor popover: rendered in a portal above everything and positioned next to its
  // port marker, always kept fully inside the window (never behind a panel or clipped).
  const popoverRef = useRef<HTMLDivElement>(null);
  const [popoverPos, setPopoverPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const placePopover = () => {
    const pop = popoverRef.current;
    const marker = editingPortId ? document.querySelector<HTMLElement>(`[data-port-marker="${editingPortId}"]`) : null;
    if (!pop || !marker) return;
    const a = marker.getBoundingClientRect();
    const M = 8, GAP = 14;
    const vw = window.innerWidth, vh = window.innerHeight;
    const pw = pop.offsetWidth, ph = Math.min(pop.scrollHeight, vh - 2 * M);
    const clampX = (x: number) => Math.min(Math.max(M, x), vw - pw - M);
    const clampY = (y: number) => Math.min(Math.max(M, y), vh - ph - M);
    const cx = a.left + a.width / 2, cy = a.top + a.height / 2;
    // Preferred placements (right, left, below, above). Each is clamped into the window; the
    // first one that does not cover the marker wins, otherwise the least-overlapping one.
    const candidates = [
      { left: a.right + GAP, top: cy - ph / 2 },
      { left: a.left - GAP - pw, top: cy - ph / 2 },
      { left: cx - pw / 2, top: a.bottom + GAP },
      { left: cx - pw / 2, top: a.top - GAP - ph },
    ].map(c => ({ left: clampX(c.left), top: clampY(c.top) }));
    const overlap = (c: { left: number; top: number }) => {
      const ox = Math.min(c.left + pw, a.right + 6) - Math.max(c.left, a.left - 6);
      const oy = Math.min(c.top + ph, a.bottom + 6) - Math.max(c.top, a.top - 6);
      return ox > 0 && oy > 0 ? ox * oy : 0;
    };
    const best = candidates.find(c => overlap(c) === 0)
      ?? candidates.reduce((m, c) => (overlap(c) < overlap(m) ? c : m), candidates[0]);
    const next = { left: Math.round(best.left), top: Math.round(best.top), maxHeight: vh - 2 * M };
    setPopoverPos(prev => prev && prev.left === next.left && prev.top === next.top && prev.maxHeight === next.maxHeight ? prev : next);
  };
  // Re-place after every render (the form grows when power fields appear) and on resize.
  useLayoutEffect(() => { if (editingPortId) placePopover(); });
  useEffect(() => {
    if (!editingPortId) { setPopoverPos(null); return; }
    window.addEventListener('resize', placePopover);
    return () => window.removeEventListener('resize', placePopover);
  }, [editingPortId]);

  const addToHistory = (imageData: string, recipe?: PdfRecipe) => {
      const newHistory = editHistory.slice(0, historyStep + 1);
      newHistory.push({ img: imageData, recipe });
      setEditHistory(newHistory);
      setHistoryStep(newHistory.length - 1);
  };

  const handleUndo = () => {
      if (historyStep > 0) {
          const prevIndex = historyStep - 1;
          setHistoryStep(prevIndex);
          setRawImage(editHistory[prevIndex].img);
          if (editHistory[prevIndex].recipe) recipeRef.current = editHistory[prevIndex].recipe!;
      }
  };

  const handleRedo = () => {
      if (historyStep < editHistory.length - 1) {
          const nextIndex = historyStep + 1;
          setHistoryStep(nextIndex);
          setRawImage(editHistory[nextIndex].img);
          if (editHistory[nextIndex].recipe) recipeRef.current = editHistory[nextIndex].recipe!;
      }
  };

  useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
          if (mode !== 'preprocess') return;
          
          const target = e.target as HTMLElement;
          if (target.tagName === 'INPUT') return;

          if (e.ctrlKey || e.metaKey) {
              if (e.key.toLowerCase() === 'z') {
                  e.preventDefault();
                  e.stopPropagation(); 
                  if (e.shiftKey) {
                      handleRedo();
                  } else {
                      handleUndo();
                  }
              } else if (e.key.toLowerCase() === 'y') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleRedo();
              }
          }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, historyStep, editHistory]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type === 'application/pdf') {
      try {
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer, isEvalSupported: false /* CVE-2024-4367: a PDF font can inject code */, disableFontFace: true,
          // letters of fonts the PDF does not carry come from these files
          standardFontDataUrl: new URL('standard_fonts/', document.baseURI).href }).promise;
        const page = await pdf.getPage(1);
        const vp = page.getViewport({ scale: 1 });
        const src: PdfSource = { page, w0: vp.width, h0: vp.height };
        const recipe = newRecipe();
        const dataUrl = await renderPdfRecipe(src, recipe, WORK_LONG_SIDE, MAX_WORK_SCALE);
        pdfSrcRef.current = src;
        recipeRef.current = recipe;
        setRawImage(dataUrl);
        setEditHistory([{ img: dataUrl, recipe }]);
        setHistoryStep(0);
        // a page that cannot be taken apart (a scan, or anything unexpected) is edited as pixels
        const doc = await readVectorPage(page).catch(error => { console.error('PDF objects not read', error); return null; });
        const usable = doc && isVector(doc) ? doc : null;
        setVectorDoc(usable);
        setMode(usable ? 'vector' : 'preprocess');
      } catch (err) {
        console.error("PDF Error", err);
        alert(t('editor.pdfError'));
      }
    } else {
      const reader = new FileReader();
      reader.onloadend = () => {
        const dataUrl = reader.result as string;
        pdfSrcRef.current = null;
        recipeRef.current = null;
        setRawImage(dataUrl);
        setEditHistory([{ img: dataUrl }]);
        setHistoryStep(0);
        setMode('preprocess');
      };
      reader.readAsDataURL(file);
    }
  };

  useEffect(() => {
    if (mode === 'preprocess' && rawImage) {
      const img = new Image();
      img.onload = () => {
        loadedImageRef.current = img;
        
        if (canvasRef.current) {
            canvasRef.current.width = img.width;
            canvasRef.current.height = img.height;
            const ctx = canvasRef.current.getContext('2d');
            if (ctx) {
                ctx.clearRect(0, 0, img.width, img.height);
                ctx.drawImage(img, 0, 0);
            }
        }

        if (overlayRef.current) {
            overlayRef.current.width = img.width;
            overlayRef.current.height = img.height;
        }

        renderOverlayRef.current();
      };
      img.src = rawImage;
    }
  }, [mode, rawImage]);

  const renderOverlayRef = useRef<() => void>(() => {});
  const renderOverlay = () => {
    if (!overlayRef.current) return;
    const canvas = overlayRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if ((tool === 'select' || tool === 'scan') && selection) {
        ctx.strokeStyle = '#14b8a6'; 
        ctx.lineWidth = 2 / (canvas.width / canvas.offsetWidth || 1); 
        ctx.setLineDash([5, 5]);
        ctx.strokeRect(selection.x, selection.y, selection.w, selection.h);
        
        ctx.fillStyle = 'rgba(20, 184, 166, 0.2)';
        ctx.fillRect(selection.x, selection.y, selection.w, selection.h);
        ctx.setLineDash([]);
    }

    if (tool === 'measure' && measurementLine) {
        ctx.strokeStyle = '#f97316'; 
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(measurementLine.start.x, measurementLine.start.y);
        ctx.lineTo(measurementLine.end.x, measurementLine.end.y);
        ctx.stroke();

        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(measurementLine.start.x, measurementLine.start.y, 4, 0, Math.PI*2);
        ctx.arc(measurementLine.end.x, measurementLine.end.y, 4, 0, Math.PI*2);
        ctx.fill();
    }

    if (tool === 'eraser' && mousePos) {
        // Ring + centre dot stay visible while pressing/dragging and on any background:
        // dark outline under a bright ring, line widths measured in screen pixels.
        const rect = canvas.getBoundingClientRect();
        const px = rect.width > 0 ? canvas.width / rect.width : 1;
        ctx.save();
        ctx.beginPath();
        ctx.arc(mousePos.x, mousePos.y, eraserSize, 0, Math.PI * 2);
        ctx.fillStyle = isDragging ? 'rgba(239, 68, 68, 0.18)' : 'rgba(255, 255, 255, 0.12)';
        ctx.fill();
        ctx.lineWidth = 5 * px;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
        ctx.stroke();
        ctx.lineWidth = 2.5 * px;
        ctx.strokeStyle = isDragging ? '#f87171' : '#ffffff';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(mousePos.x, mousePos.y, 3 * px, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 1.5 * px;
        ctx.strokeStyle = '#000000';
        ctx.stroke();
        ctx.restore();
    }
  };

  renderOverlayRef.current = renderOverlay;
  useEffect(() => {
      renderOverlay();
  }, [selection, measurementLine, tool, isDragging, mousePos, eraserSize]);

  const rotateImage = async (degrees: number) => {
    if (pdfSrcRef.current && recipeRef.current) {
      // Vector PDF: rotate the recipe and re-render the page (crop and erasures follow).
      const recipe = rotateRecipe(pdfSrcRef.current, recipeRef.current, degrees > 0 ? 90 : -90);
      const dataUrl = await renderPdfRecipe(pdfSrcRef.current, recipe, WORK_LONG_SIDE, MAX_WORK_SCALE);
      recipeRef.current = recipe;
      setRawImage(dataUrl);
      addToHistory(dataUrl, recipe);
      setSelection(null);
      setMeasurementLine(null);
      return;
    }
    if (!loadedImageRef.current) return;
    
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = loadedImageRef.current;

    canvas.width = img.height;
    canvas.height = img.width;
    
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((degrees * Math.PI) / 180);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    
    const newDataUrl = canvas.toDataURL();
    setRawImage(newDataUrl);
    addToHistory(newDataUrl); 
    setSelection(null);
    setMeasurementLine(null);
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = overlayRef.current; 
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    draggingRef.current = true;
    setIsDragging(true);
    setStartPos({ x, y });
    setMousePos({ x, y });

    if (tool === 'select' || tool === 'scan') {
        setSelection({ x, y, w: 0, h: 0 });
    } else if (tool === 'measure') {
        setMeasurementLine({ start: {x, y}, end: {x, y} });
        setShowMeasureInput(false);
    } else if (tool === 'eraser') {
        strokePtsRef.current = [{ x, y }];
        if (canvasRef.current) {
            const ctx = canvasRef.current.getContext('2d');
            if (ctx) {
                ctx.fillStyle = 'white';
                ctx.beginPath();
                ctx.arc(x, y, eraserSize, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!overlayRef.current) return;
    const canvas = overlayRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const currentX = (e.clientX - rect.left) * scaleX;
    const currentY = (e.clientY - rect.top) * scaleY;
    
    setMousePos({ x: currentX, y: currentY });

    if (!isDragging || !startPos) return;

    if (tool === 'select' || tool === 'scan') {
        setSelection({
            x: Math.min(startPos.x, currentX),
            y: Math.min(startPos.y, currentY),
            w: Math.abs(currentX - startPos.x),
            h: Math.abs(currentY - startPos.y)
        });
    } else if (tool === 'measure') {
        setMeasurementLine(prev => prev ? { ...prev, end: { x: currentX, y: currentY } } : null);
    } else if (tool === 'eraser') {
        strokePtsRef.current.push({ x: currentX, y: currentY });
        if (canvasRef.current) {
            const ctx = canvasRef.current.getContext('2d');
            if (ctx) {
                ctx.fillStyle = 'white';
                ctx.beginPath();
                ctx.arc(currentX, currentY, eraserSize, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }
  };

  const handleCanvasMouseUp = (e?: React.MouseEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setIsDragging(false);
    const ov = overlayRef.current;
    if (e && ov) {
        const r = ov.getBoundingClientRect();
        setMousePos({ x: (e.clientX - r.left) * (ov.width / r.width), y: (e.clientY - r.top) * (ov.height / r.height) });
    }
    
    if (tool === 'eraser' && canvasRef.current) {
        const newDataUrl = canvasRef.current.toDataURL();
        setRawImage(newDataUrl);
        if (pdfSrcRef.current && recipeRef.current && strokePtsRef.current.length > 0) {
            // Remember the stroke in page units so it is re-applied after every crop/rotation.
            const src = pdfSrcRef.current;
            const pxPerUnit = canvasRef.current.width / effectiveCrop(src, recipeRef.current).w;
            const recipe = addStroke(src, recipeRef.current, strokePtsRef.current, eraserSize, pxPerUnit);
            recipeRef.current = recipe;
            addToHistory(newDataUrl, recipe);
        } else {
            addToHistory(newDataUrl);
        }
        strokePtsRef.current = [];
        
        const newImg = new Image();
        newImg.onload = () => {
            loadedImageRef.current = newImg;
        };
        newImg.src = newDataUrl;

    } else if (tool === 'measure' && measurementLine) {
        const dx = measurementLine.end.x - measurementLine.start.x;
        const dy = measurementLine.end.y - measurementLine.start.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 5) {
            setShowMeasureInput(true);
        } else {
            setMeasurementLine(null);
        }
    }
  };
  
  const handleCanvasMouseLeave = () => {
      handleCanvasMouseUp();
      setMousePos(null);
  }

  const applyCalibration = () => {
      if (!measurementLine || !overlayRef.current || !measuredLengthMm) return;
      
      const mm = parseFloat(measuredLengthMm);
      if (isNaN(mm) || mm <= 0) return;

      const dx = measurementLine.end.x - measurementLine.start.x;
      const dy = measurementLine.end.y - measurementLine.start.y;
      const pxDistance = Math.sqrt(dx * dx + dy * dy);

      const totalImageWidthPx = overlayRef.current.width;
      const calculatedPhysicalWidth = (totalImageWidthPx * mm) / pxDistance;

      setPhysicalWidth(parseFloat(calculatedPhysicalWidth.toFixed(1)));
      
      setMeasurementLine(null);
      setShowMeasureInput(false);
      setMeasuredLengthMm('');
      setTool('select'); 
      alert(t('editor.calibrated', { width: calculatedPhysicalWidth.toFixed(1) }));
  };

  const applyCrop = async () => {
      if (!selection || !loadedImageRef.current || selection.w < 10 || selection.h < 10) return;

      if (pdfSrcRef.current && recipeRef.current && canvasRef.current) {
          // Vector PDF: crop the recipe and render the page again for the cropped area,
          // so the result is sharp instead of an enlarged bitmap. Erasures are re-applied.
          const src = pdfSrcRef.current;
          const pxPerUnit = canvasRef.current.width / effectiveCrop(src, recipeRef.current).w;
          const recipe = cropRecipe(src, recipeRef.current, selection, pxPerUnit);
          const dataUrl = await renderPdfRecipe(src, recipe, WORK_LONG_SIDE, MAX_WORK_SCALE);
          recipeRef.current = recipe;
          setRawImage(dataUrl);
          addToHistory(dataUrl, recipe);
          setSelection(null);
          return;
      }
      
      const tempCanvas = document.createElement('canvas');
      const img = loadedImageRef.current;
      
      tempCanvas.width = selection.w;
      tempCanvas.height = selection.h;
      
      const ctx = tempCanvas.getContext('2d');
      if (!ctx) return;
      
      ctx.drawImage(img, selection.x, selection.y, selection.w, selection.h, 0, 0, selection.w, selection.h);
      
      const newDataUrl = tempCanvas.toDataURL();
      setRawImage(newDataUrl);
      addToHistory(newDataUrl); 
      setSelection(null);
  };
  
  const performScan = async () => {
      if (!selection || !loadedImageRef.current || selection.w < 10 || selection.h < 10) return;
      setIsScanning(true);
      setScannedParts(null);
      
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = selection.w;
      tempCanvas.height = selection.h;
      const ctx = tempCanvas.getContext('2d');
      const img = loadedImageRef.current;

      if (ctx) {
          ctx.drawImage(img, selection.x, selection.y, selection.w, selection.h, 0, 0, selection.w, selection.h);
          const imageBase64 = tempCanvas.toDataURL('image/png');
          try {
              const parts = await extractPartListFromImage(geminiApiKey, imageBase64);
              setScannedParts(parts);
          } catch (e) {
              alert(e instanceof Error && e.message === missingKeyMessage() ? e.message : t('editor.scanFailed'));
          }
      }
      setIsScanning(false);
  };
  
  const confirmScannedParts = () => {
      if(scannedParts) {
          onExtractParts(scannedParts);
          setScannedParts(null);
          setSelection(null);
          alert(t('editor.partsAdded', { total: scannedParts.length }));
      }
  }

  const finishPreprocessing = async () => {
      if (pdfSrcRef.current && recipeRef.current) {
          // Final export is rendered from the vector page at high resolution.
          try {
              const hi = await renderPdfRecipe(pdfSrcRef.current, recipeRef.current, FINAL_LONG_SIDE, MAX_FINAL_SCALE);
              setProcessedImage(hi);
              setMode('ports');
          } catch (err) {
              console.error('PDF export failed', err);
              alert(t('editor.pdfError'));
          }
          return;
      }
      if (loadedImageRef.current) {
          const tempCanvas = document.createElement('canvas');
          const img = loadedImageRef.current;
          tempCanvas.width = img.width;
          tempCanvas.height = img.height;
          
          const ctx = tempCanvas.getContext('2d');
          if (ctx) {
              ctx.drawImage(img, 0, 0);
              setProcessedImage(tempCanvas.toDataURL());
              setMode('ports');
          }
      } else if (canvasRef.current) {
          setProcessedImage(canvasRef.current.toDataURL());
          setMode('ports');
      }
  };

  const handleImageClick = (e: MouseEvent<HTMLImageElement>) => {
    if (!imageRef.current) return;

    if (editingPortId) {
      setEditingPortId(null);
      const num = ports.length + 1;
      setTempPortLabel(`Port ${num}`);
      setTempIsPower(false);
      setTempIsGround(false);
      setTempVoltage('');
      setTempAmperage('');
      setTempCustomColor('');
      setTempDirection('bottom');
      return;
    }

    const rect = imageRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;

    if (placingId) { // a port that is not on this view yet is put here
      if (onPortTab) setViewPos(placingId, { x, y });
      else setPorts(list => list.map(p => (p.id === placingId ? { ...p, x, y, portOnly: false } : p)));
      setActivePortId(placingId);
      setPlacingId(null);
      return;
    }

    const newPort: PortDefinition = {
      id: crypto.randomUUID(),
      label: tempPortLabel,
      type: tempPortType,
      connectorType: tempConnectorType,
      direction: tempDirection,
      isPower: tempIsPower,
      isGround: tempIsGround,
      powerType: tempIsPower ? tempPowerType : undefined,
      voltage: tempIsPower ? tempVoltage : undefined,
      amperage: tempIsPower ? tempAmperage : undefined,
      customColor: tempCustomColor || undefined,
      ...(onPortTab ? { x: 50, y: 50, portOnly: true } : { x, y }),
    };
    if (onPortTab) setViewPos(newPort.id, { x, y });

    setPorts([...ports, newPort]);
    setActivePortId(newPort.id);
    
    const num = parseInt(tempPortLabel.replace(/\D/g, '')) || 0;
    setTempPortLabel(`Port ${num + 1}`);
  };

  // Arrow keys turn the port being edited, else the one last placed or pointed at.
  const [activePortId, setActivePortId] = useState<string | null>(null);
  useEffect(() => {
    if (mode !== 'ports') return;
    const onKey = (e: KeyboardEvent) => {
      const direction: Direction | undefined = ARROW_DIRECTION[e.key];
      const id = editingPortId ?? activePortId;
      if (!direction || !id || detailOpen || (e.target as HTMLElement).closest('input, textarea, select')) return;
      e.preventDefault();
      e.stopPropagation();
      setPorts(list => list.map(p => (p.id === id ? { ...p, direction } : p)));
      if (editingPortId) setTempDirection(direction);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const startEditingPort = (port: PortDefinition) => {
    setActivePortId(port.id);
    setEditingPortId(port.id);
    setTempPortLabel(port.label);
    setTempPortType(port.type);
    setTempConnectorType(port.connectorType);
    setTempDirection(port.direction || 'bottom');
    setTempIsPower(port.isPower || false);
    setTempIsGround(port.isGround || false);
    setTempPowerType(port.powerType || 'DC');
    setTempVoltage(port.voltage || '');
    setTempAmperage(port.amperage || '');
    setTempCustomColor(port.customColor || '');
  };

  const [detailOpen, setDetailOpen] = useState(false);
  const editingPort = ports.find(p => p.id === editingPortId);

  const updatePort = () => {
    if (!editingPortId) return;

    setPorts(ports.map(p => {
      if (p.id === editingPortId) {
        return {
          ...p,
          label: tempPortLabel,
          type: tempPortType,
          connectorType: tempConnectorType,
          direction: tempDirection,
          isPower: tempIsPower,
          isGround: tempIsGround,
          powerType: tempIsPower ? tempPowerType : undefined,
          voltage: tempIsPower ? tempVoltage : undefined,
          amperage: tempIsPower ? tempAmperage : undefined,
          customColor: tempCustomColor || undefined
        };
      }
      return p;
    }));

    setEditingPortId(null);
    const num = ports.length + 1;
    setTempPortLabel(`Port ${num}`);
    setTempIsPower(false);
    setTempIsGround(false);
    setTempVoltage('');
    setTempAmperage('');
    setTempCustomColor('');
    setTempDirection('bottom');
  };

  const cancelEditing = () => {
    setEditingPortId(null);
    const num = ports.length + 1;
    setTempPortLabel(`Port ${num}`);
    setTempIsPower(false);
    setTempIsGround(false);
    setTempVoltage('');
    setTempAmperage('');
    setTempCustomColor('');
    setTempDirection('bottom');
  };

  const removePort = (id: string) => {
    setPorts(ports.filter(p => p.id !== id));
    setViews(list => list.map(v => { const { [id]: _gone, ...rest } = v.pos; return { ...v, pos: rest }; }));
    if (editingPortId === id) {
      cancelEditing();
    }
  };

  const handleAutoGenerateModel = () => {
      const n = name.replace(/[^a-zA-Z0-9]/g, '').substring(0, 3).toUpperCase() || 'GEN';
      const d = description.replace(/[^a-zA-Z0-9]/g, '').substring(0, 3).toUpperCase() || 'DSC';
      const r = Math.floor(100 + Math.random() * 900); 
      setModelNumber(`${n}-${d}-${r}`);
  };

  const handleSave = () => {
    if (!name || !processedImage) return;
    
    let width = visualWidth;
    let height = visualWidth;

    if (imageRef.current) {
       const aspect = imageRef.current.naturalWidth / imageRef.current.naturalHeight;
       height = width / aspect;
    }

    const newTemplate: ProductTemplate = {
      ...(initialTemplate || {}), // Preserve existing properties like envInventoryId
      id: initialTemplate ? initialTemplate.id : crypto.randomUUID(),
      name,
      modelNumber,
      description,
      category: info.category?.trim() || undefined,
      manufacturer: info.manufacturer?.trim() || undefined,
      tags: info.tags?.length ? info.tags : undefined,
      imageUrl: processedImage,
      width,
      height,
      physicalWidth: physicalWidth,
      ports,
      portView: undefined,
      views: views.length ? views.map(v => ({
        id: v.id, name: v.name?.trim() || undefined, imageUrl: v.image, width, height: width * v.ratio,
        positions: Object.fromEntries(Object.entries(v.pos).filter(([id]) => ports.some(p => p.id === id))),
      })) : undefined,
    };
    onSave(newTemplate);
  };

  const getConnectorShapeClass = (type: ConnectorType) => {
    if (type.includes('select')) return 'rounded-sm rotate-45';
    if (type.includes('4-pin') || type.includes('sensor') || type.includes('mdr')) return 'rounded-sm';
    return 'rounded-full';
  };
  
  const getDirectionIcon = (dir?: string) => {
      switch(dir) {
          case 'top': return <ChevronUp size={12} className="text-white drop-shadow-md" />;
          case 'bottom': return <ChevronDown size={12} className="text-white drop-shadow-md" />;
          case 'left': return <ChevronLeft size={12} className="text-white drop-shadow-md" />;
          case 'right': return <ChevronRight size={12} className="text-white drop-shadow-md" />;
          default: return null;
      }
  };

  const current = views.find(v => v.id === tab);
  const onPortTab = !!current;
  const portPos = current?.pos ?? {};
  const setViewPos = (portId: string, at: { x: number; y: number }) => setViews(list => list.map(v => (v.id === tab ? { ...v, pos: { ...v.pos, [portId]: at } } : v)));
  const shownPorts = ports.filter(p => (onPortTab ? portPos[p.id] : !p.portOnly));
  const at = (p: PortDefinition) => (onPortTab ? portPos[p.id] : p);
  const unplaced = ports.filter(p => !shownPorts.includes(p));
  const switchTab = (next: string) => { setTab(next); setEditingPortId(null); setPlacingId(null); };
  const labelOf = (v: EditorView, i: number) => viewLabel(t, { id: v.id, name: v.name, imageUrl: '', width: 0, height: 0, positions: {} }, i);

  /** A picture of the part from a file: a new view with no port on it yet. */
  const addViewPicture = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      const img = new window.Image();
      img.onload = () => {
        const id = views.some(v => v.id === 'port') ? newViewId() : 'port';
        setViews(list => [...list, { id, image: url, ratio: img.naturalHeight / img.naturalWidth || 1, pos: {} }]);
        switchTab(id);
      };
      img.src = url;
    };
    reader.readAsDataURL(file);
  };

  const modalSizeClass = mode === 'upload' 
    ? 'w-full max-w-4xl h-[600px]' 
    : 'w-auto h-auto max-w-[98vw] max-h-[98vh] min-w-[1200px] h-[90vh]'; 

  return (
    <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-[110] p-6 backdrop-blur-md animate-in fade-in duration-300">
      <div className={`glass-panel rounded-3xl flex flex-col shadow-2xl overflow-hidden relative transition-all duration-300 border border-white/20 ${modalSizeClass}`}>
        
        <div className="p-5 border-b border-white/10 flex justify-between items-center bg-white/[0.03] backdrop-blur-3xl shrink-0">
          <h2 className="text-2xl font-black bg-gradient-to-r from-teal-400 to-cyan-400 bg-clip-text text-transparent flex items-center gap-3 drop-shadow-sm">
            {initialTemplate ? <Edit2 className="w-7 h-7 text-teal-400"/> : <Plus className="w-7 h-7 text-teal-400" />} 
            {t(mode === 'upload' ? 'editor.titleUpload' : mode === 'preprocess' || mode === 'vector' ? 'editor.titlePreprocess' : initialTemplate ? 'editor.titleEdit' : 'editor.titlePorts')}
          </h2>
          <div className="flex items-center gap-4">
               {mode === 'ports' && (
                  <button 
                  onClick={handleSave}
                  className="px-6 py-2.5 bg-white text-black hover:bg-zinc-200 rounded-xl font-bold flex items-center gap-2 shadow-lg shadow-white/10 transition-all active:scale-95"
                  >
                  <Save size={18} />
                  {t('common.save')}
                  </button>
              )}
            <button onClick={onCancel} className="p-2 hover:bg-white/10 rounded-full text-zinc-400 hover:text-white transition-colors" title={t('common.close')} aria-label={t('common.close')}>
                <X className="w-6 h-6" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* the object editor has its own tools and needs the width */}
          {mode !== 'vector' && <EditorSidebar 
              mode={mode}
              name={name} setName={setName}
              description={description} setDescription={setDescription}
              modelNumber={modelNumber} setModelNumber={setModelNumber}
              info={info} setInfo={setInfo}
              handleAutoGenerateModel={handleAutoGenerateModel}
              visualWidth={visualWidth} handleVisualWidthChange={handleVisualWidthChange}
              physicalWidth={physicalWidth} handlePhysicalWidthChange={handlePhysicalWidthChange}
              pixelScale={pixelScale}
              handleFileChange={handleFileChange}
              handleUndo={handleUndo}
              handleRedo={handleRedo}
              historyStep={historyStep}
              editHistoryLength={editHistory.length}
              rotateImage={rotateImage}
              tool={tool} setTool={setTool}
              eraserSize={eraserSize} setEraserSize={setEraserSize}
              showMeasureInput={showMeasureInput}
              measuredLengthMm={measuredLengthMm} setMeasuredLengthMm={setMeasuredLengthMm}
              applyCalibration={applyCalibration}
              selection={selection}
              applyCrop={applyCrop}
              isScanning={isScanning}
              performScan={performScan}
              scannedParts={scannedParts}
              confirmScannedParts={confirmScannedParts}
              finishPreprocessing={finishPreprocessing}
              setMode={setMode}
              setRawImage={setRawImage}
              initialTemplate={initialTemplate}
          />}

          {/* Right: Interactive Area */}
          <div className="flex-1 bg-black/40 relative overflow-hidden flex items-center justify-center p-8">
             <div className="absolute inset-0 bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:24px_24px] pointer-events-none opacity-[0.03]"></div>
             
             {mode === 'upload' && (
                 <div className="text-zinc-500 flex flex-col items-center pointer-events-none text-center max-w-md">
                     <div className="w-24 h-24 bg-white/5 rounded-full flex items-center justify-center mb-6">
                         <Upload className="w-10 h-10 opacity-30"/>
                     </div>
                     <p className="text-xl font-bold text-white mb-2">{t('editor.startUpload')}</p>
                     <p className="text-sm font-medium">{t('editor.startHint')}</p>
                 </div>
             )}

             {mode === 'vector' && vectorDoc && (
                 <VectorPdfEditor doc={vectorDoc} onRaster={() => setMode('preprocess')}
                     onDone={({ imageUrl, widthMm, ports: marked, views: others }) => {
                         setProcessedImage(imageUrl);
                         const make = ({ x, y, dir }: { x: number; y: number; dir: Direction }, i: number, onPortView: boolean): PortDefinition => ({
                             id: crypto.randomUUID(), label: `Port ${ports.length + i + 1}`, type: 'bidirectional', connectorType: 'generic', direction: dir,
                             ...(onPortView ? { x: 50, y: 50, portOnly: true } : { x, y }),
                         });
                         const onMain = marked.map((m, i) => make(m, i, false));
                         let count = marked.length;
                         const made = others.map(o => o.ports.map(m => ({ made: make(m, count++, true), m })));
                         setPorts(list => [...list, ...onMain, ...made.flat().map(o => o.made)]);
                         setViews(others.map((o, i) => ({
                             id: i === 0 ? 'port' : newViewId(), image: o.imageUrl, ratio: (svgSize(o.imageUrl)?.height ?? 1) / (svgSize(o.imageUrl)?.width ?? 1),
                             pos: Object.fromEntries(made[i].map(x => [x.made.id, { x: x.m.x, y: x.m.y }])),
                         })));
                         setTab('main');
                         setTempPortLabel(`Port ${ports.length + count + 1}`);
                         if (widthMm) setPhysicalWidth(widthMm);
                         setMode('ports');
                     }} />
             )}
             {mode === 'preprocess' && rawImage && (
                 <div className="relative shadow-2xl border border-white/10 rounded-lg overflow-hidden ring-1 ring-white/5 backdrop-blur-sm">
                     {/* Layer 1: Base Image */}
                     <canvas 
                        ref={canvasRef}
                        className="block max-h-[calc(85vh-80px)] max-w-[calc(90vw-26rem)] object-contain bg-zinc-900"
                     />
                     {/* Layer 2: UI Overlay (Tools) */}
                     <canvas
                        ref={overlayRef}
                        onMouseDown={handleCanvasMouseDown}
                        onMouseMove={handleCanvasMouseMove}
                        onMouseUp={handleCanvasMouseUp}
                        onMouseLeave={handleCanvasMouseLeave}
                        className={`absolute top-0 left-0 w-full h-full object-contain ${tool === 'eraser' ? 'cursor-none' : tool === 'measure' ? 'cursor-crosshair' : 'cursor-crosshair'}`}
                     />
                 </div>
             )}

             {mode === 'ports' && (views.length > 0 || processedImage) && (
              <div data-testid="port-view-bar" className="absolute left-3 right-3 top-3 z-20 flex flex-wrap items-center gap-2">
                {views.length > 0 && [{ id: 'main' }, ...views].map((v, i) => (
                  <button key={v.id} type="button" aria-pressed={tab === v.id} onClick={() => switchTab(v.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${tab === v.id ? 'border-teal-400 bg-teal-500/20 text-teal-200' : 'border-white/10 text-zinc-400 hover:text-white'}`}>
                    {i === 0 ? t('portView.main') : labelOf(v as EditorView, i - 1)}
                  </button>
                ))}
                <label className="cursor-pointer rounded-lg border border-dashed border-white/20 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:text-white">
                  {t('portView.addPicture')}
                  <input type="file" accept="image/*" hidden aria-label={t('portView.addPicture')} onChange={e => { addViewPicture(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                {current && (
                  <>
                    <input aria-label={t('portView.name')} placeholder={t('portView.name')} value={current.name ?? ''} onChange={e => setViews(list => list.map(v => (v.id === tab ? { ...v, name: e.target.value } : v)))}
                      className="w-32 rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-white outline-none" />
                    <button type="button" className="rounded-lg border border-white/10 px-2 py-1.5 text-xs text-zinc-400 hover:text-red-300"
                      onClick={() => { setViews(list => list.filter(v => v.id !== tab)); switchTab('main'); }}>{t('portView.removeView')}</button>
                  </>
                )}
                {unplaced.length > 0 && views.length > 0 && <span className="ml-2 text-[11px] text-zinc-400">{t('portView.unplaced')}</span>}
                {views.length > 0 && unplaced.map(p => (
                  <button key={p.id} type="button" aria-pressed={placingId === p.id} onClick={() => { setEditingPortId(null); setPlacingId(placingId === p.id ? null : p.id); }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${placingId === p.id ? 'border-amber-400 bg-amber-400/20 text-amber-200' : 'border-white/15 text-zinc-300 hover:text-white'}`}>
                    {p.label}
                  </button>
                ))}
                {placingId && <span className="text-[11px] text-amber-300">{t('portView.place')}</span>}
              </div>
             )}

             {mode === 'ports' && processedImage && (
              <div className="relative shadow-2xl animate-in zoom-in-95 duration-500 group/image border border-white/10 rounded-xl ring-4 ring-black/20">
                <img 
                  ref={imageRef}
                  src={current ? current.image : processedImage} 
                  alt={t('editor.workArea')}
                  onClick={handleImageClick}
                  className="max-h-[calc(85vh-80px)] max-w-[calc(90vw-26rem)] object-contain bg-white block cursor-crosshair rounded-xl"
                  draggable={false}
                />
                {shownPorts.map(p => (
                  <div 
                    key={p.id}
                    data-port-marker={p.id}
                    data-direction={p.direction}
                    onClick={(e) => { e.stopPropagation(); startEditingPort(p); }}
                    onMouseEnter={() => { setHoveredPortId(p.id); setActivePortId(p.id); }}
                    onMouseLeave={() => setHoveredPortId(null)}
                    className={`absolute w-6 h-6 shadow-[0_4px_10px_rgba(0,0,0,0.3)] transform -translate-x-1/2 -translate-y-1/2 cursor-pointer z-10 flex items-center justify-center transition-all duration-300 ${getConnectorShapeClass(p.connectorType)} ${
                      editingPortId === p.id 
                        ? 'border-2 border-amber-400 ring-4 ring-amber-400/30 scale-125 z-50' 
                        : hoveredPortId === p.id
                            ? 'scale-125 z-40 border-2 border-white ring-4 ring-white/20'
                            : activePortId === p.id ? 'border-2 border-amber-400 hover:scale-110' : 'border-2 border-white/80 hover:scale-110'
                    }`}
                    style={{ 
                      left: `${at(p).x}%`, 
                      top: `${at(p).y}%`,
                      backgroundColor: p.customColor ? p.customColor : (p.isGround ? '#52525b' : (p.type === 'input' ? '#3b82f6' : p.type === 'output' ? '#ef4444' : '#14b8a6'))
                    }}
                    title={p.label}
                  >
                    <div className="w-1.5 h-1.5 bg-white/80 rounded-full shadow-inner"></div>
                    
                    <div className="absolute pointer-events-none opacity-100 drop-shadow-md">
                         {getDirectionIcon(p.direction)}
                    </div>
                    
                    {p.isPower && (
                        <div className={`absolute -top-3 -right-3 rounded-full p-1 shadow-lg z-30 border border-white/20 scale-75 ${p.isGround ? 'bg-zinc-800 text-white' : 'bg-amber-400 text-black'}`}>
                             {p.isGround ? <ArrowDownToLine size={12}/> : <Zap size={12} fill="currentColor" />}
                        </div>
                    )}
                    
                    {/* Tooltip on Hover */}
                    <div className={`absolute left-1/2 -translate-x-1/2 -bottom-8 bg-black/80 backdrop-blur text-white text-[10px] px-2 py-1 rounded whitespace-nowrap opacity-0 group-hover/port:opacity-100 pointer-events-none transition-opacity font-bold border border-white/10 ${hoveredPortId === p.id ? 'opacity-100' : ''}`}>
                        {p.label}
                    </div>
                  </div>
                ))}
            
            {/* Context Menu for Port Editing (portal: never clipped or covered by panels) */}
            {editingPortId && createPortal(
                <div 
                    ref={popoverRef}
                    data-testid="port-popover"
                    className="fixed z-[130] bg-zinc-900/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-[0_10px_40px_rgba(0,0,0,0.5)] p-4 w-72 overflow-y-auto"
                    style={{
                        left: popoverPos?.left ?? 0,
                        top: popoverPos?.top ?? 0,
                        maxHeight: popoverPos?.maxHeight,
                        visibility: popoverPos ? 'visible' : 'hidden',
                    }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="flex justify-between items-center mb-4 border-b border-white/10 pb-2">
                        <h4 className="font-bold text-white text-sm">{t('portDialog.title')}</h4>
                        <button onClick={cancelEditing} className="text-zinc-500 hover:text-white transition-colors"><X size={14}/></button>
                    </div>
                    
                    <div className="space-y-3">
                        <div>
                            <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1">{t('port.label')}</label>
                            <input 
                                type="text" 
                                value={tempPortLabel} 
                                onChange={e => setTempPortLabel(e.target.value)} 
                                className="w-full bg-black/40 border border-white/10 rounded-lg px-2 py-1.5 text-sm text-white focus:border-amber-500 outline-none font-medium"
                            />
                        </div>
                        
                        <div className="grid grid-cols-2 gap-2">
                             <div>
                                <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1">{t('portDialog.powerKind')}</label>
                                <select 
                                    value={tempPortType} 
                                    onChange={e => setTempPortType(e.target.value as any)}
                                    className="w-full bg-black/40 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:border-amber-500 outline-none"
                                >
                                    <option value="input">{t('editor.inputShort')}</option>
                                    <option value="output">{t('editor.outputShort')}</option>
                                    <option value="bidirectional">{t('port.bidirectional')}</option>
                                </select>
                             </div>
                             <div>
                                <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1">{t('editor.direction')}</label>
                                <select 
                                    value={tempDirection} 
                                    onChange={e => setTempDirection(e.target.value as any)}
                                    className="w-full bg-black/40 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:border-amber-500 outline-none"
                                >
                                    <option value="bottom">{t('editor.down')}</option>
                                    <option value="top">{t('editor.up')}</option>
                                    <option value="left">{t('editor.left')}</option>
                                    <option value="right">{t('editor.right')}</option>
                                </select>
                             </div>
                        </div>

                        <div className="flex gap-2 pt-1">
                             <label className={`flex-1 p-2 rounded-lg border cursor-pointer transition-all flex items-center justify-center gap-2 ${tempIsPower ? 'bg-amber-500/20 border-amber-500/50 text-amber-500 font-bold' : 'bg-black/20 border-white/10 text-zinc-500 hover:text-white'}`}>
                                 <input type="checkbox" checked={tempIsPower} onChange={e => setTempIsPower(e.target.checked)} className="hidden" />
                                 <Zap size={14} fill={tempIsPower ? "currentColor" : "none"}/> {t('port.power')}
                             </label>
                             <label className={`flex-1 p-2 rounded-lg border cursor-pointer transition-all flex items-center justify-center gap-2 ${tempIsGround ? 'bg-zinc-600/30 border-zinc-500 text-zinc-300 font-bold' : 'bg-black/20 border-white/10 text-zinc-500 hover:text-white'}`}>
                                 <input type="checkbox" checked={tempIsGround} onChange={e => setTempIsGround(e.target.checked)} className="hidden" />
                                 <ArrowDownToLine size={14}/> {t('editor.ground')}
                             </label>
                        </div>
                        
                        {tempIsPower && !tempIsGround && (
                            <div className="grid grid-cols-2 gap-2 animate-in fade-in">
                                <input 
                                    type="text" 
                                    placeholder={t('editor.voltagePlaceholder')} 
                                    value={tempVoltage} 
                                    onChange={e => setTempVoltage(e.target.value)}
                                    className="bg-black/40 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white outline-none focus:border-amber-500"
                                />
                                <input 
                                    type="text" 
                                    placeholder={t('editor.currentPlaceholder')} 
                                    value={tempAmperage} 
                                    onChange={e => setTempAmperage(e.target.value)}
                                    className="bg-black/40 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white outline-none focus:border-amber-500"
                                />
                            </div>
                        )}

                        <button type="button" onClick={() => setDetailOpen(true)} className="w-full rounded-lg border border-white/10 bg-black/30 py-2 text-xs font-bold text-zinc-300 hover:text-white">
                            {t('portDetail.open')}{editingPort?.detail ? ' ✓' : ''}
                        </button>
                        {detailOpen && editingPort && (
                            <PortDetailDialog title={tempPortLabel} connectorType={tempConnectorType} detail={editingPort.detail}
                                onSave={detail => { setPorts(list => list.map(p => p.id === editingPort.id ? { ...p, detail } : p)); setDetailOpen(false); }}
                                onCancel={() => setDetailOpen(false)} />
                        )}

                        <div className="flex gap-2 mt-4 pt-2 border-t border-white/10">
                            <button onClick={updatePort} className="flex-1 bg-amber-500 hover:bg-amber-400 text-black py-2 rounded-lg text-sm font-bold transition-transform active:scale-95 shadow-lg shadow-amber-500/20">
                                {t('common.save')}
                            </button>
                            <button onClick={() => removePort(editingPortId!)} className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/20 rounded-lg transition-colors">
                                <Trash2 size={18} />
                            </button>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            </div>
             )}
          </div>
        </div>
      </div>
    </div>
  );
};