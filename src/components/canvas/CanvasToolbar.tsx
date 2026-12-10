
import React from 'react';
import { useTranslation } from 'react-i18next';
import { GROUP, InRibbon, RibbonButton, RibbonGroup } from '../layout/Ribbon';
import { MousePointer2, Hand, Move, BoxSelect, Square, Type, Magnet, MessageSquare, Scaling, Cable } from 'lucide-react';

export type ActiveTool = 'cursor' | 'pan' | 'move' | 'scale' | 'zone' | 'text' | 'select-box' | 'comment' | 'manual-route';

interface CanvasToolbarProps {
    activeTool: ActiveTool;
    setActiveTool: (t: ActiveTool) => void;
    isGridSnapEnabled: boolean;
    setIsGridSnapEnabled: (e: boolean) => void;
}

export const CanvasToolbar: React.FC<CanvasToolbarProps> = ({
    activeTool, setActiveTool, isGridSnapEnabled, setIsGridSnapEnabled,
}) => {
    const { t } = useTranslation();
    const tool = (id: ActiveTool, icon: typeof Hand, text: string, title: string, label?: string) => (
        <RibbonButton icon={icon} text={text} title={title} label={label} active={activeTool === id} onClick={() => setActiveTool(id)} />
    );

    return (
        <InRibbon>
            <RibbonGroup name={t('ribbon.create')} order={GROUP.create}>
                {tool('manual-route', Cable, t('ribbon.cable'), t('tools.manualRoute'))}
                {tool('zone', Square, t('ribbon.zone'), t('tools.zone'))}
                {tool('text', Type, t('ribbon.text'), t('tools.text'))}
                {tool('comment', MessageSquare, t('ribbon.comment'), t('tools.comment'))}
            </RibbonGroup>
            <RibbonGroup name={t('ribbon.select')} order={GROUP.create}>
                {tool('cursor', MousePointer2, t('ribbon.cursor'), t('tools.select'))}
                {tool('pan', Hand, t('tools.pan'), t('tools.panHint'), t('tools.pan'))}
                {tool('move', Move, t('ribbon.move'), t('tools.move'))}
                {tool('scale', Scaling, t('ribbon.scale'), t('tools.scale'))}
                {tool('select-box', BoxSelect, t('ribbon.boxSelect'), t('tools.boxSelect'))}
                <RibbonButton icon={Magnet} text={t('ribbon.snap')} title={t('tools.gridSnap')} active={isGridSnapEnabled} onClick={() => setIsGridSnapEnabled(!isGridSnapEnabled)} />
            </RibbonGroup>
        </InRibbon>
    );
};
