import { diffLines, splitLines } from './lineDiff.ts';

/** Replaces `[start, end)` of the old text, in UTF-16 code units. */
export interface Replacement {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

// A formatter run rarely rewrites more lines; beyond that one replacement of
// the whole text is cheaper than the quadratic trace.
const MAX_CHANGED_LINES = 2000;

/**
 * Replaces only the lines that changed, so the editor keeps cursors,
 * selections, folds and markers elsewhere. Whole lines suffice: VS Code
 * narrows each edit to the characters that differ, but only below 100,000
 * characters per edit, so a single replacement of a long file would lose
 * them.
 */
export function computeReplacements(oldText: string, newText: string): Replacement[] {
  if (oldText === newText) return [];

  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);
  const hunks = diffLines(oldLines, newLines, MAX_CHANGED_LINES);
  if (hunks === undefined) return [{ start: 0, end: oldText.length, text: newText }];

  const offsets = lineOffsets(oldLines);
  return hunks.map((hunk) => ({
    start: offsetOf(offsets, hunk.oldStart),
    end: offsetOf(offsets, hunk.oldEnd),
    text: newLines.slice(hunk.newStart, hunk.newEnd).join(''),
  }));
}

/** Start offset of each line, plus the end of the last. */
function lineOffsets(lines: readonly string[]): number[] {
  const offsets = [0];
  let offset = 0;
  for (const line of lines) offsets.push((offset += line.length));
  return offsets;
}

function offsetOf(offsets: readonly number[], line: number): number {
  const offset = offsets[line];
  if (offset === undefined) throw new RangeError(`line ${line} is past the text`);
  return offset;
}
