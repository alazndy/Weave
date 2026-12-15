import React from 'react';
import {
  Undo2, Redo2, Sparkles, Route, Trash2, ImageDown, PanelBottom, LayoutTemplate,
  Moon, Sun, HelpCircle, Users, Table2, TableProperties, History,
  Group, Ungroup, PackagePlus, FileText, Box, ChevronDown, LayoutGrid, FolderOpen, Settings,
} from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { useTranslation } from 'react-i18next';
import { GROUP, RibbonButton, RibbonGroup } from './Ribbon';

import type { SheetPanelKind } from './SheetPanel';
interface ToolbarProps {
  handleUndo: () => void;
  handleRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  isAnalyzing: boolean;
  runAnalysis: () => void;
  handleAutoRoute: () => void;
  hasConnections: boolean;
  requestClear: () => void;
  handleExportImage: () => void;
  handleExportPdf?: () => void;
  pdfBusy?: boolean;
  theme: 'light' | 'dark';
  setTheme: (t: 'light' | 'dark') => void;
  openShortcuts: () => void;
  openPinout?: () => void;
  openHistory?: () => void;
  /** Only the desktop app can host or join a live session. */
  openCollab?: () => void;
  /** Offered when the project has a data table. */
  openTableShapes?: () => void;
  collabCount?: number;
  openModels?: () => void;
  /** The 3D Part workspace is open; it puts its own tools in the ribbon. */
  parts: boolean;
  sheetPanel: SheetPanelKind | null;
  onSheetPanel: (panel: SheetPanelKind | null) => void;
  projectName: string;
  panel: 'library' | 'project' | null;
  onPanel: (panel: 'library' | 'project' | null) => void;
  openSettings: () => void;
  /** A drawing page is open: the wiring tools are not offered. */
  drawing: boolean;
  onWorkspace: (workspace: 'schematic' | 'parts' | 'drawing') => void;
  /** Hidden in the page overview. */
  showTools: boolean;
  setSlot: (element: HTMLElement | null) => void;
  selectedCount?: number;
  handleGroup?: () => void;
  handleUngroup?: () => void;
  handleSaveBlock?: () => void;
}

/** The app bar and, under it, the tool ribbon of the open workspace. */
export const Toolbar: React.FC<ToolbarProps> = ({
  handleUndo, handleRedo, canUndo, canRedo,
  isAnalyzing, runAnalysis,
  handleAutoRoute, hasConnections,
  requestClear, handleExportImage, handleExportPdf, pdfBusy,
  theme, setTheme,
  openShortcuts, openPinout, openHistory, openCollab, openTableShapes, collabCount = 0, openModels, parts, sheetPanel, onSheetPanel,
  projectName, panel, onPanel, openSettings, drawing, onWorkspace, showTools, setSlot,
  selectedCount = 0, handleGroup, handleUngroup, handleSaveBlock,
}) => {
  const { t } = useTranslation();
  const bar = 'rounded-md p-1.5 hover:bg-accent disabled:opacity-35';

  return (
    <header className="no-print relative z-30 shrink-0 border-b border-border bg-background text-foreground">
      <div className="flex items-center gap-1 border-b border-border px-2 py-1">
        {([['library', LayoutGrid, t('left.library')], ['project', FolderOpen, t('left.project')]] as const).map(([id, Icon, label]) => (
          <button key={id} type="button" aria-pressed={panel === id} onClick={() => onPanel(panel === id ? null : id)}
            className={`${bar} flex items-center gap-1.5 px-2 text-xs font-medium aria-pressed:bg-accent`}>
            <Icon size={16} aria-hidden /> {label}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <button type="button" className={bar} onClick={handleUndo} disabled={!canUndo} aria-label={t('undo')} title={t('undo')}><Undo2 size={16} /></button>
        <button type="button" className={bar} onClick={handleRedo} disabled={!canRedo} aria-label={t('redo')} title={t('redo')}><Redo2 size={16} /></button>
        <span className="mx-2 truncate text-sm font-medium">{projectName}</span>
        <span className="flex-1" />
        {openCollab && (
          <button type="button" className={`${bar} flex items-center gap-1 text-xs font-medium`} onClick={openCollab} data-testid="collab-open" aria-label={t('collab.title')} title={t('collab.title')}>
            <Users size={16} />{collabCount > 0 && <span className="text-teal-500">{collabCount}</span>}
          </button>
        )}
        <button type="button" className={bar} onClick={openShortcuts} aria-label={t('shortcuts')} title={t('shortcuts')}><HelpCircle size={16} /></button>
        <button type="button" className={bar} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label={theme === 'dark' ? t('appSettings.lightMode') : t('appSettings.darkMode')}
          title={theme === 'dark' ? t('appSettings.lightMode') : t('appSettings.darkMode')}>
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <LanguageSwitcher />
        <button type="button" className={bar} onClick={openSettings} aria-label={t('left.appSettings')} title={t('left.appSettings')}><Settings size={16} /></button>
      </div>
      {showTools && (
        <div data-testid="ribbon" className="flex flex-wrap items-stretch px-1 max-md:flex-nowrap max-md:overflow-x-auto">
          <div style={{ order: 0 }} className="flex items-center border-r border-border px-2">
            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-1 rounded-md border border-border px-2 py-1.5 text-xs font-bold uppercase hover:bg-accent" title={t('ribbon.workspace')}>
                {t(parts ? 'ribbon.parts' : drawing ? 'ribbon.drawing' : 'ribbon.schematic')} <ChevronDown size={14} aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onSelect={() => onWorkspace('schematic')}>{t('ribbon.schematic')}</DropdownMenuItem>
                {openModels && <DropdownMenuItem onSelect={() => onWorkspace('parts')}>{t('ribbon.parts')}</DropdownMenuItem>}
                <DropdownMenuItem onSelect={() => onWorkspace('drawing')}>{t('ribbon.drawing')}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div ref={setSlot} className="contents" />
          {!drawing && !parts && (
            <RibbonGroup name={t('ribbon.modify')} order={GROUP.modify}>
              <RibbonButton icon={Route} text={t('ribbon.autoRoute')} label={t('autoRoute')} onClick={handleAutoRoute} disabled={!hasConnections} />
              <RibbonButton icon={Group} text={t('ribbon.group')} label={t('group')} onClick={handleGroup} disabled={selectedCount < 2} />
              <RibbonButton icon={Ungroup} text={t('ribbon.ungroup')} label={t('ungroup')} onClick={handleUngroup} disabled={selectedCount === 0} />
              <RibbonButton icon={PackagePlus} text={t('ribbon.saveBlock')} label={t('saveBlock')} onClick={handleSaveBlock} disabled={selectedCount === 0} />
              <RibbonButton icon={Trash2} text={t('ribbon.clear')} label={t('clearScene')} onClick={requestClear} />
            </RibbonGroup>
          )}
          {!parts && <RibbonGroup name={t('ribbon.check')} order={GROUP.check}>
            {!drawing && <RibbonButton icon={Sparkles} text={t('ribbon.ai')} label={t('aiAnalysis')} onClick={runAnalysis} disabled={isAnalyzing} />}
            {openPinout && !drawing && <RibbonButton icon={TableProperties} text={t('ribbon.pinMap')} label={t('pinMap')} onClick={openPinout} />}
            {openTableShapes && !drawing && <RibbonButton icon={Table2} text={t('ribbon.tableShapes')} label={t('bulk.title')} onClick={openTableShapes} />}
            {openHistory && <RibbonButton icon={History} text={t('history')} onClick={openHistory} />}
          </RibbonGroup>}
          {openModels && !parts && (
            <RibbonGroup name={t('ribbon.model')} order={GROUP.models}>
              <RibbonButton icon={Box} text={t('ribbon.models')} label={t('models3d.title')} onClick={openModels} />
            </RibbonGroup>
          )}
          {!parts && <RibbonGroup name={t('ribbon.page')} order={GROUP.page}>
            {([['title', PanelBottom, t('sheet.titleBlock'), t('sheet.titlePanel')], ['layout', LayoutTemplate, t('sheet.layout'), t('sheet.layoutPanel')]] as const).map(([id, Icon, text, label]) => (
              <RibbonButton key={id} icon={Icon} text={text} label={label} active={sheetPanel === id} onClick={() => onSheetPanel(sheetPanel === id ? null : id)} />
            ))}
          </RibbonGroup>}
          {!parts && <RibbonGroup name={t('ribbon.output')} order={GROUP.output}>
            {handleExportPdf && (
              <RibbonButton icon={FileText} text={pdfBusy ? 'PDF…' : 'PDF'} label={t('toolbar.exportPdf')} onClick={handleExportPdf} disabled={pdfBusy} />
            )}
            <RibbonButton icon={ImageDown} text={t('ribbon.image')} label={t('exportImage')} title={t('exportImage')} onClick={handleExportImage} />
          </RibbonGroup>}
        </div>
      )}
    </header>
  );
};
