import { Move } from 'lucide-react';
import { dragOnSheet } from '../../utils/sheetLayout';
import type { SheetPos } from '../../types';

export interface SheetMove { start: () => void; to: (pos: SheetPos) => void }

interface Props {
  testId: string;
  label: string;
  move?: SheetMove;
  /** Corner of the handle; the title block and the parts list sit on top of each other, so theirs differ. */
  handle: string;
  children: React.ReactNode;
}

/** A sheet block with a drag handle; the block is the wrapper's first child. */
export const Movable = ({ testId, label, move, handle, children }: Props) => (
  <div className="relative flex w-full justify-end">
    {children}
    {move && (
      <button type="button" data-testid={testId} aria-label={label} title={label}
        onPointerDown={e => {
          e.preventDefault(); e.stopPropagation();
          const block = e.currentTarget.parentElement!.firstElementChild as HTMLElement;
          dragOnSheet(e, block, move.start, move.to);
        }}
        className={`absolute ${handle} z-[70] p-1 rounded-full bg-blue-600 text-white shadow-lg cursor-move opacity-40 hover:opacity-100 pointer-events-auto no-print`}>
        <Move size={12} />
      </button>
    )}
  </div>
);
