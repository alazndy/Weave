import React, { useState, useMemo } from "react";
import { isVectorPicture } from '../../utils/portView';
import { group, matches, valuesOf, type GroupBy, type PartInfo } from '../../utils/libraryInfo';
import { PartInfoFields } from '../editor/PartInfoFields';
import { PremiumModal } from '../ui/PremiumModal';
import { SHAPE_KINDS, SHAPES, SHAPE_PREFIX } from '../../utils/shapes';
import { useTranslation } from 'react-i18next';
import {
  ProductTemplate,
  LibraryMetadata,
} from "../../types";
import {
  Cable, Save, FolderOpen, Download, FileUp, Plus, Trash2, Edit2,
  BookPlus, ChevronDown, Search, Tag, Box, Shapes, Cpu, MoreVertical, PackagePlus, LayoutList
} from "lucide-react";
import { cn } from "@/lib/utils";

// shadcn/ui components
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

interface LeftSidebarProps {
  /** The open tab, or null when the panel is closed. */
  panel: 'library' | 'project' | null;
  onPanel: (panel: 'library' | 'project' | null) => void;
  templates: ProductTemplate[];
  handleSaveProject: () => void;
  handleLoadProject: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleExportLibrary: () => void;
  handleImportLibrary: (e: React.ChangeEvent<HTMLInputElement>) => void;
  setIsEditorOpen: (open: boolean) => void;
  setEditingTemplate: (t: ProductTemplate | null) => void;
  addToCanvas: (id: string) => void;
  handleDeleteTemplate: (id: string) => void;
  onAddProjectParts: () => void;
  onShowProjects: () => void;
  projectInputRef: React.RefObject<HTMLInputElement | null>;
  libraryInputRef: React.RefObject<HTMLInputElement | null>;

  // Library Management
  libraries?: LibraryMetadata[];
  activeLibraryId?: string;
  onSwitchLibrary?: (id: string) => void;
  onCreateLibrary?: (name: string) => void;
  onDeleteLibrary?: (id: string) => void;
  onRenameLibrary?: (id: string, name: string) => void;

  // New
  onExportBOM?: () => void;
  onNumberBySpace?: () => void;
  onResetNumbers?: () => void;
  onSingleExport?: (template: ProductTemplate) => void;
  /** Changes the name and the category, manufacturer and tags of a library part. */
  onUpdateTemplate?: (id: string, patch: { name: string } & PartInfo) => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  panel,
  onPanel,
  templates,
  handleSaveProject,
  handleLoadProject,
  handleExportLibrary,
  handleImportLibrary,
  setIsEditorOpen,
  setEditingTemplate,
  addToCanvas,
  handleDeleteTemplate,
  onAddProjectParts,
  onShowProjects,
  projectInputRef,
  libraryInputRef,
  libraries = [],
  activeLibraryId,
  onSwitchLibrary,
  onCreateLibrary,
  onDeleteLibrary,
  onRenameLibrary,
  onExportBOM, onNumberBySpace, onResetNumbers,
  onSingleExport, onUpdateTemplate,
}) => {
  const { t } = useTranslation();
  const isOpen = panel !== null;
  const [isRenamingLib, setIsRenamingLib] = useState(false);
  const [tempLibName, setTempLibName] = useState("");

  const activeLib = libraries.find((l) => l.id === activeLibraryId);

  const startRename = () => {
    if (activeLib) {
      setTempLibName(activeLib.name);
      setIsRenamingLib(true);
    }
  };

  const saveRename = () => {
    if (activeLib && tempLibName && onRenameLibrary) {
      onRenameLibrary(activeLib.id, tempLibName);
      setIsRenamingLib(false);
    }
  };

  const createNew = () => {
    const name = prompt(t('sidebar.newLibraryName'));
    if (name && onCreateLibrary) onCreateLibrary(name);
  };

  // Explicitly filter templates with memoization to ensure freshness
  const [query, setQuery] = useState('');
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [groupBy, setGroupBy] = useState<GroupBy>('none');
  const [infoOf, setInfoOf] = useState<ProductTemplate | null>(null);
  const [draft, setDraft] = useState<{ name: string } & PartInfo>({ name: '' });
  const known = useMemo(() => ({ categories: valuesOf(templates, 'category'), manufacturers: valuesOf(templates, 'manufacturer') }), [templates]);
  const allTags = useMemo(() => valuesOf(templates, 'tags'), [templates]);

  const { components, blocks } = useMemo(() => {
    const shown = templates.filter(item => matches(item, query, tagFilter));
    return {
      components: shown.filter((item) => !item.isBlock),
      blocks: shown.filter((item) => !!item.isBlock),
    };
  }, [templates, query, tagFilter]);
  const componentGroups = useMemo(() => group(components, groupBy), [components, groupBy]);

  const renderTemplateCard = (template: ProductTemplate) => (
    <div
      key={template.id}
      draggable={true}
      onDragStart={(e) => {
        e.dataTransfer.setData("application/weave-template", template.id);
        e.dataTransfer.effectAllowed = "copy";
      }}
      onClick={() => addToCanvas(template.id)}
      className="group relative bg-card border border-border rounded-xl p-2.5 cursor-grab active:cursor-grabbing hover:border-primary/50 hover:bg-accent/50 hover:shadow-lg transition-all duration-200 active:scale-95 overflow-hidden"
      title={template.name}
    >
      <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-all duration-200 translate-x-2 group-hover:translate-x-0 z-20">
         <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-6 w-6 bg-background/80 hover:bg-background">
                    <MoreVertical className="h-3 w-3" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent onClick={(e) => e.stopPropagation()}>
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setEditingTemplate(template); setIsEditorOpen(true); }}>
                    <Edit2 className="h-3.5 w-3.5 mr-2" /> {t('sidebar.edit')}
                </DropdownMenuItem>
                {onUpdateTemplate && (
                  <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setInfoOf(template); setDraft({ name: template.name, category: template.category, manufacturer: template.manufacturer, tags: template.tags }); }}>
                      <Tag className="h-3.5 w-3.5 mr-2" /> {t('partInfo.edit')}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onSingleExport?.(template); }}>
                    <Download className="h-3.5 w-3.5 mr-2" /> {t('left.exportOne')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem 
                    className="text-red-500 focus:text-red-500"
                    onClick={(e) => { 
                        e.stopPropagation(); 
                        if (confirm(t('left.confirmDelete'))) handleDeleteTemplate(template.id); 
                    }}
                >
                    <Trash2 className="h-3.5 w-3.5 mr-2" /> {t('sidebar.delete')}
                </DropdownMenuItem>
            </DropdownMenuContent>
         </DropdownMenu>
      </div>

      <div className="aspect-square w-full bg-muted/20 rounded-lg mb-3 p-2 flex items-center justify-center overflow-hidden border border-dashed border-border/50 group-hover:border-primary/20 transition-colors">
        {template.imageUrl ? (
          <img
            src={template.imageUrl}
            alt={template.name}
            className={`w-full h-full object-contain filter drop-shadow-sm ${isVectorPicture(template.imageUrl) ? 'drawing-dark' : ''}`}
          />
        ) : (
          <Cpu aria-hidden className="h-10 w-10 text-muted-foreground/40" data-testid="template-placeholder" />
        )}
      </div>
      <p className="text-xs text-center truncate font-semibold text-foreground/80 group-hover:text-foreground transition-colors px-1">
        {template.name}
      </p>
      {(template.manufacturer || template.category) && (
        <p className="text-[10px] text-center truncate text-muted-foreground px-1">{[template.manufacturer, template.category].filter(Boolean).join(' · ')}</p>
      )}

      {template.isBlock ? (
        <div className="absolute top-2 left-2">
          <span className="text-[10px] font-bold text-orange-500 bg-background/80 px-1.5 py-0.5 rounded border border-orange-500/20 flex items-center gap-1 shadow-sm backdrop-blur-sm">
            <Box size={8} /> {t('sidebar.block')}
          </span>
        </div>
      ) : (
        <div className="absolute top-2 left-2">
          <span className="text-[10px] font-bold text-muted-foreground bg-background/80 px-1.5 py-0.5 rounded border border-border group-hover:border-primary/20 group-hover:text-primary transition-colors shadow-sm backdrop-blur-sm">
            {template.ports.length} P
          </span>
        </div>
      )}
    </div>
  );

  return (
    <>
    <div
      className={cn(
        "relative h-full transition-all duration-300 ease-in-out flex flex-col z-30 no-print bg-background/95 backdrop-blur-xl border-r border-border shadow-2xl",
        isOpen ? "w-80 translate-x-0" : "w-0 -translate-x-full overflow-hidden opacity-0 invisible"
      )}
    >
        {/* Header Section */}
        <div className="p-4 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-primary/10 p-1.5 rounded-lg">
                <Cable className="w-5 h-5 text-primary" />
            </div>
            <h1 className="font-bold text-lg tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-foreground to-foreground/70">
                {t(panel === 'project' ? 'left.project' : 'left.library')}
            </h1>
          </div>
          <Button variant="ghost" size="icon" onClick={() => onPanel(null)} className="h-8 w-8" aria-label={t('panels.close')}>
              <ChevronDown className="h-4 w-4 rotate-90" />
          </Button>
        </div>

        <div data-testid="side-panel" className="flex-1 flex flex-col overflow-hidden">
            {panel !== 'project' && <div className="flex-1 flex flex-col overflow-hidden">
                
                {/* Library Selector */}
                <div className="px-4 py-3 space-y-3 border-b border-border bg-muted/5">
                    <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">
                            {t('left.currentLibrary')}
                        </Label>
                        <div className="flex gap-1">
                             <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-6 w-6" onClick={startRename} aria-label={t('left.renameLibrary')}>
                                        <Edit2 className="h-3 w-3" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent>{t('left.renameLibrary')}</TooltipContent>
                             </Tooltip>
                             <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-6 w-6" onClick={createNew} aria-label={t('left.newLibrary')}>
                                        <BookPlus className="h-3 w-3" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent>{t('left.newLibrary')}</TooltipContent>
                             </Tooltip>
                             <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-6 w-6 hover:text-destructive"
                                        onClick={() => activeLibraryId && onDeleteLibrary?.(activeLibraryId)}
                                        disabled={libraries.length <= 1}
                                        aria-label={t('left.deleteLibrary')}
                                    >
                                        <Trash2 className="h-3 w-3" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent>{t('left.deleteLibrary')}</TooltipContent>
                             </Tooltip>
                        </div>
                    </div>

                    {isRenamingLib ? (
                        <div className="flex gap-2">
                            <Input 
                                value={tempLibName} 
                                onChange={(e) => setTempLibName(e.target.value)} 
                                className="h-8" 
                                autoFocus
                            />
                            <Button size="sm" onClick={saveRename}>{t('left.save')}</Button>
                        </div>
                    ) : (
                        <Select 
                            value={activeLibraryId} 
                            onValueChange={(val) => onSwitchLibrary?.(val)}
                        >
                            <SelectTrigger className="h-8">
                                <SelectValue placeholder={t('left.selectLibrary')} />
                            </SelectTrigger>
                            <SelectContent>
                                {libraries.map((lib) => (
                                    <SelectItem key={lib.id} value={lib.id}>{lib.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    )}
                </div>

                {/* Find and sort the parts */}
                <div className="space-y-2 border-b border-border px-4 py-3" data-testid="library-filter">
                    <div className="relative">
                        <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                        <Input value={query} onChange={e => setQuery(e.target.value)} placeholder={t('partInfo.search')} aria-label={t('partInfo.search')} className="h-8 pl-7 text-xs" />
                    </div>
                    <div className="flex items-center gap-1 text-xs text-muted-foreground" role="group" aria-label={t('partInfo.groupBy')}>
                        <span className="mr-1">{t('partInfo.groupBy')}</span>
                        {(['none', 'category', 'manufacturer'] as const).map(g => (
                            <button key={g} type="button" aria-pressed={groupBy === g} onClick={() => setGroupBy(g)}
                                className="rounded-md border border-border px-2 py-0.5 hover:bg-accent aria-pressed:bg-accent aria-pressed:font-bold aria-pressed:text-foreground">
                                {t(g === 'none' ? 'partInfo.noGroup' : `partInfo.${g}`)}
                            </button>
                        ))}
                    </div>
                    {allTags.length > 0 && (
                        <div className="flex flex-wrap gap-1" data-testid="tag-filter">
                            {allTags.map(tag => {
                                const on = tagFilter.includes(tag);
                                return <button key={tag} type="button" aria-pressed={on} onClick={() => setTagFilter(on ? tagFilter.filter(x => x !== tag) : [...tagFilter, tag])}
                                    className={cn('rounded-full border px-2 py-0.5 text-[10px]', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:bg-accent')}>{tag}</button>;
                            })}
                        </div>
                    )}
                </div>

                {/* Library Content */}
                <ScrollArea className="flex-1 px-4">
                     <div className="py-4 space-y-4">
                        <Accordion type="multiple" defaultValue={["shapes", "components", "blocks"]} className="w-full">
                            
                            <AccordionItem value="shapes" className="border-b-0">
                                <AccordionTrigger className="py-2 hover:no-underline">
                                    <span className="flex items-center gap-2 text-sm font-semibold">
                                        <Shapes className="h-4 w-4 text-muted-foreground" />
                                        {t('shapes.title')}
                                    </span>
                                </AccordionTrigger>
                                <AccordionContent className="pt-2">
                                    <div className="grid grid-cols-4 gap-2" data-testid="shape-palette">
                                        {SHAPE_KINDS.map(kind => (
                                            <button key={kind} type="button" draggable title={t(`shapes.kind.${kind}`)} aria-label={t(`shapes.kind.${kind}`)}
                                                onDragStart={e => { e.dataTransfer.setData("application/weave-template", SHAPE_PREFIX + kind); e.dataTransfer.effectAllowed = "copy"; }}
                                                onClick={() => addToCanvas(SHAPE_PREFIX + kind)}
                                                className="flex aspect-square items-center justify-center rounded-lg border border-border bg-muted/20 p-1.5 hover:border-primary/50 hover:bg-muted/40">
                                                <svg viewBox="0 0 100 100" className="h-full w-full text-foreground"><path d={SHAPES[kind].d} fill="none" stroke="currentColor" strokeWidth={5} strokeLinejoin="round" /></svg>
                                            </button>
                                        ))}
                                    </div>
                                </AccordionContent>
                            </AccordionItem>

                            <AccordionItem value="components" className="border-b-0 mt-4">
                                <AccordionTrigger className="py-2 hover:no-underline">
                                    <span className="flex items-center gap-2 text-sm font-semibold">
                                        <Cpu className="h-4 w-4 text-muted-foreground" />
                                        {t('sidebar.components')} 
                                        <span className="ml-1 text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">
                                            {components.length}
                                        </span>
                                    </span>
                                </AccordionTrigger>
                                <AccordionContent className="pt-2">
                                     {components.length === 0 ? (
                                        <div className="py-6 text-center text-xs text-muted-foreground bg-muted/20 rounded-xl border border-dashed">
                                            {t('left.noComponents')}
                                        </div>
                                     ) : componentGroups.map(g => (
                                        <div key={g.name} className="mb-3" data-testid="part-group">
                                            {groupBy !== 'none' && <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{g.name || t('partInfo.none')} <span className="font-normal">({g.parts.length})</span></p>}
                                            <div className="grid grid-cols-2 gap-2">{g.parts.map(renderTemplateCard)}</div>
                                        </div>
                                     ))}
                                </AccordionContent>
                            </AccordionItem>

                            <AccordionItem value="blocks" className="border-b-0 mt-4">
                                <AccordionTrigger className="py-2 hover:no-underline">
                                    <span className="flex items-center gap-2 text-sm font-semibold">
                                        <Box className="h-4 w-4 text-orange-500" />
                                        {t('sidebar.blocksGroups')}
                                        <span className="ml-1 text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">
                                            {blocks.length}
                                        </span>
                                    </span>
                                </AccordionTrigger>
                                <AccordionContent className="pt-2">
                                    <div className="grid grid-cols-2 gap-2">
                                        {blocks.length === 0 ? (
                                            <div className="col-span-2 py-6 text-center text-xs text-muted-foreground bg-muted/20 rounded-xl border border-dashed">
                                                {t('left.noBlocks')}
                                            </div>
                                        ) : (
                                            blocks.map(renderTemplateCard)
                                        )}
                                    </div>
                                </AccordionContent>
                            </AccordionItem>

                        </Accordion>
                     </div>
                </ScrollArea>
                
                {/* Library Actions Footer */}
                <div className="p-3 border-t border-border bg-muted/10 grid grid-cols-3 gap-2">
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button variant="outline" size="sm" onClick={handleExportLibrary} className="w-full h-8" aria-label={t('left.downloadLibrary')}>
                                <Download className="h-3.5 w-3.5" />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent>{t('left.downloadLibrary')}</TooltipContent>
                    </Tooltip>
                    
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button variant="outline" size="sm" onClick={() => libraryInputRef.current?.click()} className="w-full h-8" aria-label={t('left.importLibrary')}>
                                <FileUp className="h-3.5 w-3.5" />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent>{t('left.importLibrary')}</TooltipContent>
                    </Tooltip>
                    
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button variant="default" size="sm" onClick={() => { setIsEditorOpen(true); setEditingTemplate(null); }} className="w-full h-8" aria-label={t('left.newComponent')}>
                                <Plus className="h-3.5 w-3.5" />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent>{t('left.newComponent')}</TooltipContent>
                    </Tooltip>
                    
                    <input type="file" ref={libraryInputRef} onChange={handleImportLibrary} accept=".json" className="hidden" />
                </div>
            </div>}

            {/* --- PROJECT TAB --- */}
            {panel === 'project' && <div className="flex-1 flex flex-col overflow-hidden">
                <ScrollArea className="flex-1 px-4 py-4">
                    <div className="space-y-6">
                        
                        {/* File Actions */}
                        <div className="space-y-2">
                            <Label className="text-xs uppercase text-muted-foreground font-bold">{t('left.projectFile')}</Label>
                            <Button onClick={onShowProjects} variant="outline" className="w-full h-9 justify-start" size="sm">
                                <LayoutList className="mr-2 h-3.5 w-3.5" /> {t('left.projects')}
                            </Button>
                            <div className="grid grid-cols-2 gap-2">
                                <Button onClick={handleSaveProject} variant="outline" className="h-9 justify-start" size="sm">
                                    <Save className="mr-2 h-3.5 w-3.5" /> {t('left.save')}
                                </Button>
                                <Button onClick={() => projectInputRef.current?.click()} variant="outline" className="h-9 justify-start" size="sm">
                                    <FolderOpen className="mr-2 h-3.5 w-3.5" /> {t('left.open')}
                                </Button>
                            </div>
                            <input type="file" ref={projectInputRef} onChange={handleLoadProject} accept=".weave,.json" className="hidden" />
                        </div>

                        <Separator />

                        {(onNumberBySpace || onResetNumbers) && (
                            <>
                                <div className="space-y-2" data-testid="numbering-section">
                                    <Label className="text-xs uppercase text-muted-foreground font-bold">{t('left.numbering')}</Label>
                                    <p className="text-[10px] text-muted-foreground">{t('left.numberingHint')}</p>
                                    {onNumberBySpace && (
                                        <Button onClick={onNumberBySpace} variant="outline" size="sm" className="w-full justify-start h-8 text-xs" title={t('left.numberByPositionHint')}>
                                            {t('left.numberByPosition')}
                                        </Button>
                                    )}
                                    {onResetNumbers && (
                                        <Button onClick={onResetNumbers} variant="ghost" size="sm" className="w-full justify-start h-8 text-xs" title={t('left.resetNumbersHint')}>
                                            {t('left.resetNumbers')}
                                        </Button>
                                    )}
                                </div>
                                <Separator />
                            </>
                        )}

                        {/* Export & Integrations */}
                        <div className="space-y-2">
                            <Label className="text-xs uppercase text-muted-foreground font-bold">{t('left.exports')}</Label>
                            <Button onClick={onAddProjectParts} variant="ghost" className="w-full justify-start h-8 text-xs">
                                <PackagePlus className="mr-2 h-3.5 w-3.5" /> {t('left.addProjectParts')}
                            </Button>
                            {onExportBOM && (
                                <Button onClick={onExportBOM} variant="ghost" className="w-full justify-start h-8 text-orange-700 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-950/30">
                                    <FileUp className="mr-2 h-3.5 w-3.5" /> {t('left.exportBom')}
                                </Button>
                            )}
                        </div>

                    </div>
                </ScrollArea>
            </div>}
        </div>

    </div>
    {infoOf && (
      <PremiumModal isOpen title={t('partInfo.edit')} onClose={() => setInfoOf(null)} width="max-w-md"
        footer={<button type="button" className="rounded-lg bg-white/10 px-4 py-2 text-sm font-bold text-white hover:bg-white/20" disabled={!draft.name.trim()}
          onClick={() => { onUpdateTemplate?.(infoOf.id, { ...draft, name: draft.name.trim() }); setInfoOf(null); }}>{t('left.save')}</button>}>
        <div className="flex flex-col gap-4">
          <div>
            <label htmlFor="part-info-name" className="mb-2 block text-xs font-bold uppercase tracking-widest text-zinc-400">{t('partInfo.name')}</label>
            <input id="part-info-name" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-black/20 px-4 py-2.5 text-sm text-white outline-none focus:border-paprika/50" />
          </div>
          <PartInfoFields info={draft} known={known} onChange={i => setDraft({ ...draft, ...i })} />
        </div>
      </PremiumModal>
    )}
    </>
  );
};
