
import React, { useMemo } from 'react';
import { instanceNumber, isExtraView } from '../../utils/numbering';
import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDocumentT } from '../../i18nDocument';
import { ProductInstance, ProductTemplate, ExternalPart } from '../../types';

interface BOMTableProps {
    instances: ProductInstance[];
    templates: ProductTemplate[];
    externalParts: ExternalPart[];
    theme: 'light' | 'dark';
    /** When given, a delete button appears on hover. */
    onHide?: () => void;
}

export const BOMTable: React.FC<BOMTableProps> = ({ instances, templates, externalParts, theme, onHide }) => {
    const { t } = useTranslation();
    const td = useDocumentT();
    // Aggregation Logic
    const bomData = useMemo(() => {
        const map = new Map<string, { name: string, model: string, maker: string, count: number, refs: string[] }>();

        // 1. Count Canvas Instances
        instances.forEach((inst, idx) => {
            const template = templates.find(temp => temp.id === inst.templateId);
            if (template && !template.shape && !isExtraView(inst, instances)) {
                const key = template.modelNumber ? `${template.name}-${template.modelNumber}` : template.name;
                const existing = map.get(key);
                if (existing) {
                    existing.count++;
                    existing.refs.push(instanceNumber(inst, idx));
                } else {
                    map.set(key, { name: template.name, model: template.modelNumber || '-', maker: template.manufacturer || '', count: 1, refs: [instanceNumber(inst, idx)] });
                }
            }
        });

        // 2. Add External Parts
        externalParts.forEach(part => {
            const key = `EXT-${part.name}`;
            map.set(key, { name: part.name, model: '-', maker: '', count: part.count, refs: [] });
        });

        return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
    }, [instances, templates, externalParts]);

    if (bomData.length === 0) return null;
    const showMaker = bomData.some(i => i.maker);

    // Styles
    const borderColor = theme === 'light' ? '#000000' : '#52525b';
    const textColor = theme === 'light' ? '#000000' : '#e4e4e7';
    const bgColor = theme === 'light' ? '#ffffff' : '#18181b';
    const headerBg = theme === 'light' ? '#f4f4f5' : '#27272a';

    return (
        <div 
            className={`group/bom relative w-full max-w-[600px] z-10 print-bom select-none ${onHide ? 'pointer-events-auto' : 'pointer-events-none'}`}
            data-testid="bom-table"
            style={{ 
                borderColor: borderColor,
                color: textColor,
                backgroundColor: bgColor,
                borderWidth: '2px',
                borderStyle: 'solid'
            }}
        >
            {onHide && (
                <button type="button" aria-label={t('bomTable.remove')} title={t('bomTable.remove')}
                    onClick={(e) => { e.stopPropagation(); onHide(); }}
                    className="absolute -top-2 -right-2 z-50 hidden group-hover/bom:flex p-1 rounded-md bg-red-600 text-white shadow-lg no-print">
                    <Trash2 size={13} />
                </button>
            )}
            {/* Header */}
            <div className="flex border-b-2" style={{ borderColor: borderColor, backgroundColor: headerBg }}>
                <div className="w-12 p-1 border-r flex items-center justify-center font-bold text-[10px]" style={{ borderColor: borderColor }}>{td('doc.bom.no')}</div>
                <div className="flex-1 p-1 border-r flex items-center font-bold text-[10px]" style={{ borderColor: borderColor }}>{td('doc.bom.name')}</div>
                <div className="w-24 p-1 border-r flex items-center font-bold text-[10px]" style={{ borderColor: borderColor }}>{td('doc.bom.model')}</div>
                {showMaker && <div className="w-24 p-1 border-r flex items-center font-bold text-[10px]" style={{ borderColor: borderColor }}>{td('doc.bom.manufacturer')}</div>}
                <div className="w-28 shrink-0 p-1 border-r flex items-center font-bold text-[10px]" style={{ borderColor: borderColor }}>{td('doc.bom.ref')}</div>
                <div className="w-16 p-1 flex items-center justify-center font-bold text-[10px]">{td('doc.bom.qty')}</div>
            </div>

            {/* Rows */}
            <div className="flex flex-col">
                {bomData.map((item, index) => (
                    <div key={index} className="flex border-b last:border-b-0 items-stretch" style={{ borderColor: borderColor }}>
                        <div className="w-12 p-1 border-r flex items-center justify-center text-[10px] font-bold" style={{ borderColor: borderColor }}>{index + 1}</div>
                        <div className="flex-1 min-w-0 p-1 border-r flex items-center text-[10px] font-medium break-words" style={{ borderColor: borderColor }}>{item.name}</div>
                        <div className="w-24 shrink-0 p-1 border-r flex items-center text-[10px] font-mono break-all" style={{ borderColor: borderColor }}>{item.model}</div>
                        {showMaker && <div className="w-24 shrink-0 p-1 border-r flex items-center text-[10px] break-words" style={{ borderColor: borderColor }} data-testid="bom-maker">{item.maker || '-'}</div>}
                        <div className="w-28 shrink-0 p-1 border-r flex items-center text-[10px] font-mono break-words" style={{ borderColor: borderColor }} data-testid="bom-refs">{item.refs.join(', ') || '-'}</div>
                        <div className="w-16 p-1 flex items-center justify-center text-[10px] font-bold">{item.count}</div>
                    </div>
                ))}
            </div>
        </div>
    );
};
