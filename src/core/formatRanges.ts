import { Feature, type CodePointRange, type FormatOutcome, type Formatter } from './formatter.ts';
import type { Message } from './messages.ts';
import { convertEol, detectEol } from './eol.ts';
import { toCodePointOffset } from './offsets.ts';

/** A range in UTF-16 code units, as the editor counts. */
export interface Utf16Range {
  readonly start: number;
  readonly end: number;
}

export interface DocumentRequest {
  readonly text: string;
  readonly filePath: string;
  readonly cwd: string;
  readonly signal?: AbortSignal;
}

/**
 * Formats the statements the ranges touch. A perlier that takes several
 * ranges does so in one run; an older one runs once per range, the last
 * first: a run changes nothing before the statements it touches, so the
 * offsets of the earlier ranges stay valid up to there.
 */
export async function formatRanges(formatter: Formatter, request: DocumentRequest, ranges: readonly Utf16Range[]): Promise<FormatOutcome> {
  const merged = merge(ranges);
  const [first, ...rest] = merged.map((range) => toCodePoints(request.text, range));
  if (first === undefined) return { kind: 'formatted', text: request.text, messages: [] };

  const probe = await formatter.probe(request.signal);
  if (probe.kind !== 'probed') return probe;
  if (rest.length === 0 || probe.capabilities.features.has(Feature.severalRanges)) {
    return formatter.format({ ...request, ranges: [first, ...rest] });
  }
  return formatOneByOne(formatter, request, merged);
}

async function formatOneByOne(formatter: Formatter, request: DocumentRequest, ranges: readonly Utf16Range[]): Promise<FormatOutcome> {
  // Runs continue in the document's line endings, or a switch of them
  // would move every offset; a switch in perlier's output applies at the end.
  const documentEol = detectEol(request.text);
  let formattedEol = documentEol;
  let text = request.text;
  let unchangedBefore = text.length;
  const messages = new Map<string, Message>();
  for (const range of [...ranges].reverse()) {
    // A range reaching into what a later run reformatted ends where that
    // began: up to the range, that run reformatted a statement touching both.
    const end = Math.min(range.end, unchangedBefore);
    if (end < range.end && end <= range.start) continue;

    const outcome = await formatter.format({ ...request, text, ranges: [toCodePoints(text, { start: range.start, end })] });
    if (outcome.kind !== 'formatted') return outcome;
    for (const message of outcome.messages) messages.set(message.text, message);
    formattedEol = detectEol(outcome.text) ?? formattedEol;
    const next = documentEol === undefined ? outcome.text : convertEol(outcome.text, documentEol);
    unchangedBefore = Math.min(unchangedBefore, commonPrefixLength(text, next));
    text = next;
  }
  if (formattedEol !== undefined && formattedEol !== documentEol) text = convertEol(text, formattedEol);
  return { kind: 'formatted', text, messages: [...messages.values()] };
}

function toCodePoints(text: string, range: Utf16Range): CodePointRange {
  return { start: toCodePointOffset(text, range.start), end: toCodePointOffset(text, range.end) };
}

/** Sorted ranges, with overlapping and touching ones joined: running one by one needs them apart. */
function merge(ranges: readonly Utf16Range[]): Utf16Range[] {
  const merged: { start: number; end: number }[] = [];
  for (const { start, end } of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last !== undefined && start <= last.end) last.end = Math.max(last.end, end);
    else merged.push({ start, end });
  }
  return merged;
}

function commonPrefixLength(a: string, b: string): number {
  const max = Math.min(a.length, b.length);
  let i = 0;
  while (i < max && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  return i;
}
