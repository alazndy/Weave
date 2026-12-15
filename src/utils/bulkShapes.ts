import type { DataTable, ProductInstance } from '../types';
import { SHAPE_PREFIX, shapeTemplate, type ShapeKind } from './shapes';

/** One run makes at most this many shapes; a page with more is no diagram any more. */
export const MAX_BULK = 300;

export interface BulkResult { shapes: ProductInstance[]; skipped: number; capped: boolean }

const distinctRows = (table: DataTable) => {
  const seen = new Set<string>();
  return table.rows.filter(r => {
    const key = r[table.keyColumn];
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** How many shapes a run would make. */
export const bulkCount = (table: DataTable) => Math.min(distinctRows(table).length, MAX_BULK);

/**
 * One shape per row of a table, in a grid. Each shape is bound to its row, so the text follows the table
 * when it is refreshed. Rows with an empty or repeated key cannot be told apart and are skipped.
 */
export function shapesFromTable(
  table: DataTable, kind: ShapeKind, text: string, origin: { x: number; y: number }, columns: number,
): BulkResult {
  const { width, height } = shapeTemplate(kind);
  const rows = distinctRows(table);
  const used = rows.slice(0, MAX_BULK);
  const across = Math.max(1, Math.floor(columns));
  const gap = 40;
  return {
    skipped: table.rows.length - rows.length,
    capped: rows.length > MAX_BULK,
    shapes: used.map((row, i) => ({
      id: crypto.randomUUID(),
      templateId: SHAPE_PREFIX + kind,
      x: origin.x + (i % across) * (width + gap),
      y: origin.y + Math.floor(i / across) * (height + gap),
      width, height, text,
      data: { table: table.id, key: row[table.keyColumn] },
    })),
  };
}
