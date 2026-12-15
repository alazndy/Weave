import React from 'react';
import { useTranslation } from 'react-i18next';
import { DataTable, ProductInstance, ProductTemplate, Connection, Zone, TextNode, Comment, connectorLabel } from '../../types';
import { Trash2, CircuitBoard, Copy, ClipboardCopy, Type, Eye, EyeOff, Zap, Lock, Unlock, Box, MessageSquare } from 'lucide-react';
import { cn } from "@/lib/utils";
import { baseId, isVectorPicture, viewIdOf, viewLabel, viewsOf } from '../../utils/portView';
import { SHAPES } from '../../utils/shapes';
import { rowOf } from '../../utils/dataTable';

// shadcn/ui components
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface RightSidebarProps {
  part: 'properties' | 'layers';
  selectedIds: Set<string>;
  instances: ProductInstance[];
  templates: ProductTemplate[];
  handleDeleteSelected: () => void;
  setSelectedIds: (ids: Set<string>) => void;
  handleCopyInstance: () => void;
  handleDuplicateInstance: () => void;
  updateInstanceLabelConfig: (key: string, value: any) => void;
  handleRemovePortFromInstance: (templateId: string, portId: string) => void;
  onSetView?: (instanceId: string, view: string) => void;
  dataTables?: DataTable[];

  connections?: Connection[];
  zones?: Zone[];
  textNodes?: TextNode[];
  comments?: Comment[];
  handleUpdateItem?: (type: 'instance' | 'connection' | 'zone' | 'text' | 'comment', id: string, updates: Partial<any>) => void;
}

export const RightSidebar: React.FC<RightSidebarProps> = ({
  part,
  selectedIds,
  instances,
  templates,
  handleDeleteSelected,
  setSelectedIds,
  handleCopyInstance,
  handleDuplicateInstance,
  updateInstanceLabelConfig,
  handleRemovePortFromInstance,
  onSetView,
  dataTables,
  connections = [],
  zones = [],
  textNodes = [],
  comments = [],
  handleUpdateItem
}) => {
  const { t } = useTranslation();
  
  const selectedInstanceId = selectedIds.size === 1 ? Array.from(selectedIds)[0] : null;
  const selectedInstance = instances.find(i => i.id === selectedInstanceId);
  const selectedTemplate = selectedInstance ? templates.find(t => t.id === selectedInstance.templateId) : null;

  const toggleLock = (type: 'instance' | 'connection' | 'zone' | 'text' | 'comment', id: string, current: boolean) => {
      if(handleUpdateItem) handleUpdateItem(type, id, { locked: !current });
  };

  const toggleHide = (type: 'instance' | 'connection' | 'zone' | 'text' | 'comment', id: string, current: boolean) => {
      if(handleUpdateItem) handleUpdateItem(type, id, { hidden: !current });
  };

  if (part === 'layers') {
    return (
      <ScrollArea className="flex-1">
                <div className="p-4 space-y-4">
                     <Accordion type="multiple" defaultValue={["instances", "connections", "others"]} className="w-full">
                        
                        {/* INSTANCES */}
                        <AccordionItem value="instances">
                            <AccordionTrigger className="hover:no-underline py-2">
                                <span className="flex items-center gap-2 text-xs font-bold uppercase text-muted-foreground">
                                    <Box className="h-3.5 w-3.5" /> {t('right.devices', { total: instances.length })}
                                </span>
                            </AccordionTrigger>
                            <AccordionContent className="space-y-1 pt-1">
                                {instances.length === 0 && <div className="text-xs text-muted-foreground px-2 italic">{t('right.noDevices')}</div>}
                                {instances.map(inst => {
                                    const template = templates.find(temp => temp.id === inst.templateId);
                                    const isSelected = selectedIds.has(inst.id);
                                    return (
                                        <div 
                                            key={inst.id} 
                                            className={cn(
                                                "flex items-center justify-between p-2 rounded-md border text-sm transition-colors cursor-pointer",
                                                isSelected ? "bg-accent border-primary/30 text-accent-foreground" : "bg-card border-transparent hover:bg-muted"
                                            )}
                                            onClick={() => setSelectedIds(new Set([inst.id]))}
                                        >
                                            <div className="flex items-center gap-2 truncate flex-1">
                                                <div className={cn("w-2 h-2 rounded-full", isSelected ? "bg-primary" : "bg-muted-foreground/30")} />
                                                <span className={cn("truncate font-medium", inst.hidden && "text-muted-foreground line-through decoration-muted-foreground/50 opacity-50")}>
                                                    {template?.name || t('right.unknownDevice')}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-0.5">
                                                <Button 
                                                    variant="ghost" size="icon" className="h-6 w-6" 
                                                    onClick={(e) => { e.stopPropagation(); toggleHide('instance', inst.id, !!inst.hidden); }}
                                                >
                                                    {inst.hidden ? <EyeOff className="h-3 w-3 text-muted-foreground" /> : <Eye className="h-3 w-3 text-muted-foreground" />}
                                                </Button>
                                                <Button 
                                                    variant="ghost" size="icon" className="h-6 w-6"
                                                    onClick={(e) => { e.stopPropagation(); toggleLock('instance', inst.id, !!inst.locked); }}
                                                >
                                                    {inst.locked ? <Lock className="h-3 w-3 text-orange-500" /> : <Unlock className="h-3 w-3 text-muted-foreground" />}
                                                </Button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </AccordionContent>
                        </AccordionItem>

                        {/* CONNECTIONS */}
                        <AccordionItem value="connections">
                            <AccordionTrigger className="hover:no-underline py-2">
                                 <span className="flex items-center gap-2 text-xs font-bold uppercase text-muted-foreground">
                                    <CircuitBoard className="h-3.5 w-3.5" /> {t('right.connections', { total: connections.length })}
                                </span>
                            </AccordionTrigger>
                            <AccordionContent className="space-y-1 pt-1">
                                {connections.length === 0 && <div className="text-xs text-muted-foreground px-2 italic">{t('right.noConnections')}</div>}
                                {connections.map(conn => (
                                    <div 
                                        key={conn.id} 
                                        className="flex items-center justify-between p-2 rounded-md border border-transparent hover:bg-muted text-sm transition-colors group"
                                    >
                                        <div className="flex items-center gap-2 truncate flex-1">
                                            <div className="w-2 h-2 rounded-full" style={{ backgroundColor: conn.color || '#6366f1' }}></div>
                                            <span className={cn("truncate font-mono text-xs", conn.hidden && "opacity-50")}>{conn.label || conn.id.slice(0,6)}</span>
                                        </div>
                                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                             <Button 
                                                variant="ghost" size="icon" className="h-6 w-6" 
                                                onClick={() => toggleHide('connection', conn.id, !!conn.hidden)}
                                            >
                                                {conn.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                            </Button>
                                            <Button 
                                                variant="ghost" size="icon" className="h-6 w-6"
                                                onClick={() => toggleLock('connection', conn.id, !!conn.locked)}
                                            >
                                                {conn.locked ? <Lock className="h-3 w-3 text-orange-500" /> : <Unlock className="h-3 w-3" />}
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                            </AccordionContent>
                        </AccordionItem>
                        
                         {/* OTHERS (Zones, Text, Comments) */}
                         <AccordionItem value="others">
                            <AccordionTrigger className="hover:no-underline py-2">
                                 <span className="flex items-center gap-2 text-xs font-bold uppercase text-muted-foreground">
                                    <Type className="h-3.5 w-3.5" /> {t('right.annotations', { total: zones.length + textNodes.length + comments.length })}
                                </span>
                            </AccordionTrigger>
                            <AccordionContent className="space-y-1 pt-1">
                                {[...zones, ...textNodes, ...comments].length === 0 && <div className="text-xs text-muted-foreground px-2 italic">{t('right.noAnnotations')}</div>}
                                
                                {zones.map(z => (
                                    <div key={z.id} className="flex items-center justify-between p-2 rounded-md border border-transparent hover:bg-muted text-sm transition-colors cursor-pointer" onClick={() => setSelectedIds(new Set([z.id]))}>
                                        <div className="flex items-center gap-2 truncate">
                                            <Badge variant="secondary" className="text-[9px] px-1 h-4">{t('right.zoneBadge')}</Badge>
                                            <span className={cn("truncate", z.hidden && "opacity-50")}>{z.label}</span>
                                        </div>
                                        <div className="flex items-center gap-0.5">
                                            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => {e.stopPropagation(); toggleHide('zone', z.id, !!z.hidden)}}>{z.hidden ? <EyeOff className="h-3 w-3"/>:<Eye className="h-3 w-3"/>}</Button>
                                        </div>
                                    </div>
                                ))}
                                
                                {textNodes.map(node => (
                                    <div key={node.id} className="flex items-center justify-between p-2 rounded-md border border-transparent hover:bg-muted text-sm transition-colors cursor-pointer" onClick={() => setSelectedIds(new Set([node.id]))}>
                                        <div className="flex items-center gap-2 truncate">
                                            <Badge variant="secondary" className="text-[9px] px-1 h-4">{t('right.textBadge')}</Badge>
                                            <span className={cn("truncate", node.hidden && "opacity-50")}>{node.content}</span>
                                        </div>
                                        <div className="flex items-center gap-0.5">
                                             <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => {e.stopPropagation(); toggleHide('text', node.id, !!node.hidden)}}>{node.hidden ? <EyeOff className="h-3 w-3"/>:<Eye className="h-3 w-3"/>}</Button>
                                        </div>
                                    </div>
                                ))}

                                {comments.map(c => (
                                     <div key={c.id} className="flex items-center justify-between p-2 rounded-md border border-transparent hover:bg-muted text-sm transition-colors cursor-pointer" onClick={() => setSelectedIds(new Set([c.id]))}>
                                        <div className="flex items-center gap-2 truncate">
                                            <MessageSquare className="h-3 w-3 text-yellow-500" />
                                            <span className={cn("truncate text-muted-foreground", c.hidden && "opacity-50")}>{c.content || t('right.empty')}</span>
                                        </div>
                                        <div className="flex items-center gap-0.5">
                                            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => {e.stopPropagation(); toggleHide('comment', c.id, !!c.hidden)}}>{c.hidden ? <EyeOff className="h-3 w-3"/>:<Eye className="h-3 w-3"/>}</Button>
                                        </div>
                                    </div>
                                ))}
                            </AccordionContent>
                         </AccordionItem>

                     </Accordion>
                </div>
            </ScrollArea>
    );
  }
  return (
          <ScrollArea className="flex-1">
                <div className="p-4 space-y-6">
                    
                    {selectedIds.size > 1 ? (
                        // MULTI SELECTION
                        <div className="space-y-4">
                            <Card className="bg-primary/5 border-primary/20">
                                <CardContent className="p-4 flex items-center justify-between">
                                    <div>
                                        <p className="font-bold text-primary">{t('right.itemsSelected', { total: selectedIds.size })}</p>
                                        <p className="text-xs text-muted-foreground">{t('right.useActions')}</p>
                                    </div>
                                </CardContent>
                            </Card>
                            <Button 
                                variant="destructive" 
                                className="w-full" 
                                onClick={handleDeleteSelected}
                            >
                                <Trash2 className="mr-2 h-4 w-4" /> {t('right.deleteSelected')}
                            </Button>
                        </div>
                    ) : selectedInstance && selectedTemplate ? (
                        // SINGLE INSTANCE SELECTION
                        <div className="space-y-6">
                            <Card className="border-border">
                                <CardHeader className="p-4 pb-2">
                                    <div className="flex justify-between items-start">
                                        <CardTitle className="text-base font-bold">{selectedTemplate.shape ? t(`shapes.kind.${selectedTemplate.shape}`) : selectedTemplate.name}</CardTitle>
                                    </div>
                                    {!selectedTemplate.shape && <div className="flex gap-2 mt-1">
                                         <Badge variant="outline" className="text-[10px] font-mono">{selectedTemplate.modelNumber || t('right.noModel')}</Badge>
                                    </div>}
                                </CardHeader>
                                <CardContent className="p-4 pt-0">
                                     <div className="grid grid-cols-2 gap-2 mt-4">
                                        <Button variant="outline" size="sm" onClick={handleCopyInstance}>
                                            <Copy className="mr-2 h-3.5 w-3.5" /> {t('right.copy')}
                                        </Button>
                                        <Button variant="outline" size="sm" onClick={handleDuplicateInstance}>
                                            <ClipboardCopy className="mr-2 h-3.5 w-3.5" /> {t('right.duplicate')}
                                        </Button>
                                     </div>
                                </CardContent>
                            </Card>

                            {!selectedTemplate.shape && <>
                            <Separator />

                            {/* COMPONENT NUMBER */}
                            <div className="space-y-2">
                                <Label htmlFor="component-number" className="text-xs uppercase text-muted-foreground font-bold">{t('right.componentNumber')}</Label>
                                <input
                                    id="component-number"
                                    key={selectedInstance.id}
                                    defaultValue={selectedInstance.number ?? ''}
                                    placeholder={t('right.automatic', { number: instances.findIndex(i => i.id === selectedInstance.id) + 1 })}
                                    maxLength={12}
                                    onBlur={(e) => { const v = e.target.value.trim(); if (v !== (selectedInstance.number ?? '')) handleUpdateItem?.('instance', selectedInstance.id, { number: v || undefined }); }}
                                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                                    className="w-full h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none focus:border-primary"
                                />
                                <p className="text-[10px] text-muted-foreground">{t('right.componentNumberHint')}</p>
                            </div>

                            <Separator />

                            {/* LABEL SETTINGS */}
                            <div className="space-y-4">
                                <div className="flex items-center justify-between">
                                    <Label className="uppercase text-xs font-bold text-muted-foreground flex items-center gap-2">
                                        <Type className="h-3 w-3" /> {t('right.labelSettings')}
                                    </Label>
                                     <Button 
                                        variant="ghost" 
                                        size="sm" 
                                        className="h-6 px-2"
                                        onClick={() => updateInstanceLabelConfig('visible', !selectedInstance.labelConfig?.visible)}
                                    >
                                        {selectedInstance.labelConfig?.visible ? <Eye className="h-3.5 w-3.5 mr-1" /> : <EyeOff className="h-3.5 w-3.5 mr-1" />}
                                        {selectedInstance.labelConfig?.visible ? t('right.visible') : t('right.hidden')}
                                    </Button>
                                </div>

                                {selectedInstance.labelConfig?.visible !== false && (
                                    <div className="space-y-4 p-3 border rounded-lg bg-muted/20">
                                        
                                        <div className="space-y-2">
                                            <Label className="text-xs">{t('right.position')}</Label>
                                            <Tabs 
                                                value={selectedInstance.labelConfig?.position || 'bottom'} 
                                                onValueChange={(v) => updateInstanceLabelConfig('position', v)}
                                                className="w-full"
                                            >
                                                <TabsList className="grid w-full grid-cols-3 h-8">
                                                    <TabsTrigger value="top" className="text-xs">{t('right.top')}</TabsTrigger>
                                                    <TabsTrigger value="center" className="text-xs">{t('right.center')}</TabsTrigger>
                                                    <TabsTrigger value="bottom" className="text-xs">{t('right.bottom')}</TabsTrigger>
                                                </TabsList>
                                            </Tabs>
                                        </div>

                                        <div className="space-y-3">
                                            <div className="flex justify-between items-center">
                                                <Label className="text-xs">{t('right.fontSize')}</Label>
                                                <span className="text-xs text-muted-foreground tabular-nums">{selectedInstance.labelConfig?.fontSize || 14}px</span>
                                            </div>
                                            <Slider 
                                                value={[selectedInstance.labelConfig?.fontSize || 14]} 
                                                min={8} max={48} step={1}
                                                onValueChange={(vals) => updateInstanceLabelConfig('fontSize', vals[0])}
                                            />
                                        </div>

                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <Label className="text-xs">{t('right.textColor')}</Label>
                                                <div className="flex items-center gap-2">
                                                    <input 
                                                        type="color" 
                                                        value={selectedInstance.labelConfig?.color || '#ffffff'}
                                                        onChange={(e) => updateInstanceLabelConfig('color', e.target.value)}
                                                        className="w-8 h-8 rounded cursor-pointer border-none bg-transparent"
                                                    />
                                                    <span className="text-xs font-mono text-muted-foreground uppercase">{selectedInstance.labelConfig?.color?.slice(0,7)}</span>
                                                </div>
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label className="text-xs">{t('right.background')}</Label>
                                                <div className="flex items-center gap-2">
                                                    <input 
                                                        type="color" 
                                                        value={selectedInstance.labelConfig?.backgroundColor || '#000000'}
                                                        onChange={(e) => updateInstanceLabelConfig('backgroundColor', e.target.value)}
                                                        className="w-8 h-8 rounded cursor-pointer border-none bg-transparent"
                                                    />
                                                    <span className="text-xs font-mono text-muted-foreground uppercase">{selectedInstance.labelConfig?.backgroundColor?.slice(0,7)}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                            </>}

                            <Separator />

                            {/* VIEW: a part with a port picture can show either */}
                            {(() => {
                                const base = templates.find(x => x.id === baseId(selectedTemplate.id));
                                const views = base ? viewsOf(base) : [];
                                if (!base || !views.length || !onSetView || !selectedInstance || selectedInstance.viewOf) return null;
                                const onPortView = selectedTemplate.id !== base.id;
                                const here = viewIdOf(selectedTemplate.id);
                                const missing = onPortView ? base.ports.length - selectedTemplate.ports.length : base.ports.filter(p => p.portOnly).length;
                                return (
                                    <div data-testid="view-picker">
                                        <Label className="uppercase text-xs font-bold text-muted-foreground mb-3 block">{t('portView.label')}</Label>
                                        <div className="flex gap-2">
                                            {[{ id: 'main', label: t('portView.main') }, ...views.map((v, i) => ({ id: v.id, label: viewLabel(t, v, i) }))].map(v => (
                                                <Button key={v.id} type="button" size="sm" variant={v.id === here ? 'default' : 'outline'} aria-pressed={v.id === here}
                                                    onClick={() => onSetView(selectedInstance.id, v.id)}>{v.label}</Button>
                                            ))}
                                        </div>
                                        {missing > 0 && <p className="mt-2 text-xs text-muted-foreground">{t('portView.missing', { count: missing })}</p>}
                                    </div>
                                );
                            })()}

                            {selectedTemplate.shape && selectedTemplate.shape in SHAPES && handleUpdateItem && (
                                <div data-testid="shape-form" className="space-y-3">
                                    <Label className="uppercase text-xs font-bold text-muted-foreground block">{t('shapes.section')}</Label>
                                    <textarea key={selectedInstance.id} aria-label={t('shapes.text')} placeholder={t('shapes.text')} defaultValue={selectedInstance.text ?? ''} rows={3}
                                        onBlur={e => { if (e.target.value !== (selectedInstance.text ?? '')) handleUpdateItem('instance', selectedInstance.id, { text: e.target.value || undefined }); }}
                                        className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm" />
                                    <div className="flex items-center gap-4 text-xs">
                                        {(['fill', 'stroke'] as const).map(key => (
                                            <label key={key} className="flex items-center gap-2">
                                                <input type="color" aria-label={t(key === 'fill' ? 'shapes.fill' : 'shapes.line')} value={selectedInstance[key] ?? (key === 'fill' ? '#ffffff' : '#18181b')}
                                                    onChange={e => handleUpdateItem('instance', selectedInstance.id, { [key]: e.target.value })} className="h-8 w-8 cursor-pointer rounded border-none bg-transparent" />
                                                {t(key === 'fill' ? 'shapes.fill' : 'shapes.line')}
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {dataTables && dataTables.length > 0 && handleUpdateItem && (() => {
                                const table = dataTables.find(x => x.id === selectedInstance.data?.table);
                                const row = rowOf(dataTables, selectedInstance);
                                const keys = table ? [...new Set(table.rows.map(r => r[table.keyColumn]))] : [];
                                const select = 'w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm';
                                return (
                                    <div data-testid="data-binding" className="space-y-3">
                                        <Label className="uppercase text-xs font-bold text-muted-foreground block">{t('data.section')}</Label>
                                        <select aria-label={t('data.table')} className={select} value={table?.id ?? ''}
                                            onChange={e => handleUpdateItem('instance', selectedInstance.id, { data: e.target.value ? { table: e.target.value, key: '' } : undefined })}>
                                            <option value="">{t('data.none')}</option>
                                            {dataTables.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                                        </select>
                                        {table && (
                                            <select aria-label={t('data.row')} className={select} value={selectedInstance.data?.key ?? ''}
                                                onChange={e => handleUpdateItem('instance', selectedInstance.id, {
                                                    data: { table: table.id, key: e.target.value },
                                                    // a bound shape with no text of its own shows the key
                                                    ...(selectedTemplate.shape && !selectedInstance.text && e.target.value ? { text: `{${table.columns[table.keyColumn]}}` } : {}),
                                                })}>
                                                <option value="">{t('data.pickRow')}</option>
                                                {keys.map(k => <option key={k} value={k}>{k}</option>)}
                                            </select>
                                        )}
                                        {row && (
                                            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                                                {Object.entries(row).map(([c, v]) => <React.Fragment key={c}><dt className="text-muted-foreground">{c}</dt><dd className="truncate">{v}</dd></React.Fragment>)}
                                            </dl>
                                        )}
                                        {!selectedTemplate.shape && (
                                            <textarea key={selectedInstance.id} aria-label={t('data.label')} placeholder={t('data.label')} defaultValue={selectedInstance.text ?? ''} rows={2}
                                                onBlur={e => { if (e.target.value !== (selectedInstance.text ?? '')) handleUpdateItem('instance', selectedInstance.id, { text: e.target.value || undefined }); }}
                                                className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm" />
                                        )}
                                        <p className="text-[11px] text-muted-foreground">{t('data.tokenHint')}</p>
                                    </div>
                                );
                            })()}

                            {/* PORTS */}
                            {!selectedTemplate.shape && <div>
                                <Label className="uppercase text-xs font-bold text-muted-foreground mb-3 block">{t('right.ports')}</Label>
                                <div className="border rounded-lg overflow-hidden">
                                     <div className="p-4 bg-muted/30 border-b flex justify-center">
                                         <img src={selectedTemplate.imageUrl} alt={selectedTemplate.name} className={cn("h-20 object-contain mix-blend-multiply dark:mix-blend-normal", isVectorPicture(selectedTemplate.imageUrl) && "drawing-dark")}/>
                                     </div>
                                     <div className="divide-y text-sm">
                                        {selectedTemplate.ports.map(port => (
                                            <div key={port.id} className="p-3 flex justify-between items-center hover:bg-muted/50 transition-colors group">
                                                <div className="flex items-center gap-3 overflow-hidden">
                                                    <div className={cn(
                                                        "w-2.5 h-2.5 rounded-full ring-2 ring-offset-1 ring-offset-background",
                                                        port.type === 'input' ? 'bg-blue-500 ring-blue-200' : 
                                                        port.type === 'output' ? 'bg-red-500 ring-red-200' : 'bg-orange-500 ring-orange-200'
                                                    )} />
                                                    <div className="flex flex-col min-w-0">
                                                        <span className="font-medium truncate">{port.label}</span>
                                                        <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                                                            {port.isPower && <Zap className="h-3 w-3 text-yellow-500 fill-yellow-500" />}
                                                            <span className="truncate">{connectorLabel(port.connectorType, t)}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                                <Button 
                                                    variant="ghost" 
                                                    size="icon" 
                                                    className="h-8 w-8 text-muted-foreground hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                                                    onClick={() => handleRemovePortFromInstance(selectedTemplate.id, port.id)}
                                                    aria-label={t('right.removePort')} title={t('right.removePort')}
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        ))}
                                     </div>
                                </div>
                            </div>}

                        </div>
                    ) : (
                        // NO SELECTION STATE
                        <div className="flex flex-col items-center justify-center py-20 text-center text-muted-foreground">
                            <div className="w-16 h-16 rounded-2xl bg-muted/50 flex items-center justify-center mb-4">
                                <CircuitBoard className="h-8 w-8 opacity-50" />
                            </div>
                            <h3 className="font-semibold text-lg mb-1">{t('right.noSelection')}</h3>
                            <p className="text-sm max-w-[200px]">{t('right.noSelectionHint')}</p>
                        </div>
                    )}
                </div>
            </ScrollArea>
  );
};
