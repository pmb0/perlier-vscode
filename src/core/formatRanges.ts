import type { FormatOutcome, Formatter } from './formatter.ts';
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
 * perlier takes one range per run, so the ranges run one after another,
 * the last first: a run changes nothing before the statements it touches,
 * so the offsets of the earlier ranges stay valid up to there.
 */
export async function formatRanges(formatter: Formatter, request: DocumentRequest, ranges: readonly Utf16Range[]): Promise<FormatOutcome> {
  const probe = await formatter.probe(request.signal);
  if (probe.kind !== 'probed') return probe;
  if (!probe.capabilities.rangeFormatting) {
    return { kind: 'failed', failure: { kind: 'rangeUnsupported', version: probe.capabilities.version } };
  }

  // Runs continue in the document's line endings, or a switch of them
  // would move every offset; the last switch perlier made applies at the end.
  const documentEol = detectEol(request.text);
  let formattedEol = documentEol;
  let text = request.text;
  let unchangedBefore = text.length;
  const messages = new Map<string, Message>();
  for (const range of merge(ranges).reverse()) {
    // A range reaching into what a later run reformatted ends where that
    // began: up to the range, that run reformatted a statement touching both.
    const end = Math.min(range.end, unchangedBefore);
    if (end < range.end && end <= range.start) continue;

    const outcome = await formatter.format({
      ...request,
      text,
      range: { start: toCodePointOffset(text, range.start), end: toCodePointOffset(text, end) },
    });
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

/** Sorted ranges, with overlapping and touching ones joined: the chaining above needs them apart. */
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
