/** Lines `[oldStart, oldEnd)` of the old text become `[newStart, newEnd)` of the new. */
export interface Hunk {
  readonly oldStart: number;
  readonly oldEnd: number;
  readonly newStart: number;
  readonly newEnd: number;
}

/**
 * Myers' O((N+M)·D) diff over lines. Returns undefined when more than
 * `maxEditLength` lines differ: the trace grows with D², and for such a
 * rewrite a finer diff saves the editor little.
 */
export function diffLines(oldLines: readonly string[], newLines: readonly string[], maxEditLength: number): Hunk[] | undefined {
  const ids = new Map<string, number>();
  const intern = (line: string): number => {
    let id = ids.get(line);
    if (id === undefined) ids.set(line, (id = ids.size));
    return id;
  };
  const a = oldLines.map(intern);
  const b = newLines.map(intern);

  const trace = forwardTrace(a, b, maxEditLength);
  return trace === undefined ? undefined : backtrack(trace, a.length, b.length);
}

/** Splits text into lines that keep their terminator, so they join back losslessly. */
export function splitLines(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

/** `trace[d][k + d]` is the furthest x on diagonal k after d edits. */
function forwardTrace(a: readonly number[], b: readonly number[], maxD: number): Int32Array[] | undefined {
  const n = a.length;
  const m = b.length;
  const offset = maxD + 1;
  const v = new Int32Array(2 * maxD + 3);
  const trace: Int32Array[] = [];

  for (let d = 0; d <= maxD; d++) {
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && at(v, offset + k - 1) < at(v, offset + k + 1));
      let x = down ? at(v, offset + k + 1) : at(v, offset + k - 1) + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        trace.push(v.slice(offset - d, offset + d + 1));
        return trace;
      }
    }
    trace.push(v.slice(offset - d, offset + d + 1));
  }
  return undefined;
}

function backtrack(trace: readonly Int32Array[], n: number, m: number): Hunk[] {
  const hunks: Hunk[] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d > 0; d--) {
    const previous = trace[d - 1];
    if (previous === undefined) throw new Error('diff trace is shorter than its edit length');
    const k = x - y;
    const furthest = (diagonal: number): number => at(previous, diagonal + d - 1);
    const down = k === -d || (k !== d && furthest(k - 1) < furthest(k + 1));
    const previousK = down ? k + 1 : k - 1;
    const previousX = furthest(previousK);
    const previousY = previousX - previousK;
    // The edit leaves (previousX, previousY); a snake of equal lines follows it.
    prepend(hunks, down
      ? { oldStart: previousX, oldEnd: previousX, newStart: previousY, newEnd: previousY + 1 }
      : { oldStart: previousX, oldEnd: previousX + 1, newStart: previousY, newEnd: previousY });
    x = previousX;
    y = previousY;
  }
  return hunks;
}

/** Adds an edit before the others, merged with the first if they touch. */
function prepend(hunks: Hunk[], edit: Hunk): void {
  const first = hunks[0];
  if (first !== undefined && edit.oldEnd === first.oldStart && edit.newEnd === first.newStart) {
    hunks[0] = { oldStart: edit.oldStart, oldEnd: first.oldEnd, newStart: edit.newStart, newEnd: first.newEnd };
  } else {
    hunks.unshift(edit);
  }
}

function at(array: Int32Array, index: number): number {
  const value = array[index];
  if (value === undefined) throw new RangeError(`diff index ${index} out of bounds`);
  return value;
}
