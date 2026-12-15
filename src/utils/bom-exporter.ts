import { ExternalPart, ProductInstance, ProductTemplate } from "../types";
import { isExtraView } from "./numbering";
import i18n, { documentT, type Language } from "../i18n";

export interface BomRow {
    name: string;
    modelNumber: string;
    description: string;
    quantity: number;
    manufacturer?: string;
    category?: string;
}

/** Groups placed devices by template and appends manually listed external parts. */
export const buildBOM = (
    instances: ProductInstance[],
    templates: ProductTemplate[],
    externalParts: ExternalPart[] = [],
    language: Language = "tr"
): BomRow[] => {
    const byTemplate = new Map<string, BomRow>();

    instances.forEach(inst => {
        const template = templates.find(t => t.id === inst.templateId);
        if (!template || template.isBlock || template.shape || isExtraView(inst, instances)) return; // blocks are visual groups, not purchasable parts
        const row = byTemplate.get(template.id) ?? {
            name: template.name,
            modelNumber: template.modelNumber || "",
            description: template.description || "",
            quantity: 0,
            manufacturer: template.manufacturer,
            category: template.category,
        };
        row.quantity += 1;
        byTemplate.set(template.id, row);
    });

    const rows = Array.from(byTemplate.values()).sort((a, b) => a.name.localeCompare(b.name, language));
    externalParts.forEach(part => rows.push({ name: part.name, modelNumber: "", description: documentT(language)("doc.csv.externalPart"), quantity: part.count }));
    return rows;
};

const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

export const bomToCSV = (rows: BomRow[], language: Language = "tr"): string => {
    const td = documentT(language);
    // the two columns appear only when some part has the information, so old lists keep their shape
    const extra = rows.some(r => r.manufacturer || r.category);
    const headers = [td("doc.csv.product"), td("doc.csv.model"), ...(extra ? [td("doc.csv.manufacturer"), td("doc.csv.category")] : []), td("doc.csv.description"), td("doc.csv.qty")];
    return [headers, ...rows.map(r => [r.name, r.modelNumber, ...(extra ? [r.manufacturer ?? "", r.category ?? ""] : []), r.description, r.quantity])]
        .map(r => r.map(csvCell).join(","))
        .join("\r\n");
};

export const exportBOM = (
    instances: ProductInstance[],
    templates: ProductTemplate[],
    projectName: string,
    externalParts: ExternalPart[] = [],
    language: Language = "tr"
) => {
    const rows = buildBOM(instances, templates, externalParts, language);
    if (rows.length === 0) {
        alert(i18n.t("alerts.noBomItems"));
        return;
    }
    // Leading BOM so Excel opens Turkish characters correctly.
    const blob = new Blob(["﻿" + bomToCSV(rows, language)], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${projectName.replace(/[\\/:*?"<>|]/g, '_')}_BOM_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};
