import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Feature, type CodePointRange, type FormatOutcome, type FormatRequest, type Formatter, type ProbeOutcome } from '../../src/core/formatter.ts';
import { formatRanges } from '../../src/core/formatRanges.ts';

/**
 * Formats like perlier's range mode: every statement (here: line) that
 * touches the range has its runs of spaces collapsed; with `eol`, every
 * line ending is switched, which perlier does not do, but might again.
 */
class LineFormatter implements Formatter {
  readonly runs: (readonly CodePointRange[])[] = [];
  readonly #eol: string | undefined;
  readonly #severalRanges: boolean;

  constructor(options: { eol?: string; severalRanges?: boolean } = {}) {
    this.#eol = options.eol;
    this.#severalRanges = options.severalRanges ?? false;
  }

  probe(): Promise<ProbeOutcome> {
    return Promise.resolve({ kind: 'probed', capabilities: { version: '1.2.0', features: new Set(this.#severalRanges ? [Feature.ranges, Feature.severalRanges] : [Feature.ranges]) } });
  }

  format(request: FormatRequest): Promise<FormatOutcome> {
    const ranges = request.ranges ?? [{ start: 0, end: Infinity }];
    this.runs.push(ranges);
    let start = 0;
    const lines = request.text.split('\n').map((line) => {
      const lineStart = start;
      start += [...line].length + 1;
      const touches = ranges.some((range) => lineStart < range.end && range.start < lineStart + [...line].length + 1);
      const formatted = touches ? line.replace(/ {2,}/g, ' ') : line;
      return this.#eol === undefined ? formatted : formatted.replace(/\r$/, '');
    });
    return Promise.resolve({ kind: 'formatted', text: lines.join(this.#eol ?? '\n'), messages: [] });
  }
}

const request = (text: string) => ({ text, filePath: '/p/x.pl', cwd: '/p' });

describe('formatRanges', () => {
  it('passes all ranges to one run when perlier takes several', async () => {
    const formatter = new LineFormatter({ severalRanges: true });
    const outcome = await formatRanges(formatter, request('a  ;\nb  ;\nc  😀;\n'), [
      { start: 12, end: 15 },
      { start: 0, end: 2 },
      { start: 1, end: 3 },
    ]);
    assert.deepEqual(outcome, { kind: 'formatted', text: 'a ;\nb  ;\nc 😀;\n', messages: [] });
    assert.deepEqual(formatter.runs, [[{ start: 0, end: 3 }, { start: 12, end: 14 }]]);
  });

  it('formats the ranges from the last to the first, in code points', async () => {
    const formatter = new LineFormatter();
    const text = 'a  😀;\nb  ;\nc  ;\nd  ;\n';
    const outcome = await formatRanges(formatter, request(text), [
      { start: 0, end: 2 },
      { start: 13, end: 15 },
    ]);
    assert.deepEqual(outcome, { kind: 'formatted', text: 'a 😀;\nb  ;\nc ;\nd  ;\n', messages: [] });
    assert.deepEqual(formatter.runs, [[{ start: 12, end: 14 }], [{ start: 0, end: 2 }]]);
  });

  it('clips a range that reaches into what a later range reformatted', async () => {
    const formatter = new LineFormatter();
    const outcome = await formatRanges(formatter, request('a  ;\nb  x  ;\n'), [
      { start: 0, end: 8 },
      { start: 10, end: 11 },
    ]);
    assert.deepEqual(outcome, { kind: 'formatted', text: 'a ;\nb x ;\n', messages: [] });
    assert.deepEqual(formatter.runs, [[{ start: 10, end: 11 }], [{ start: 0, end: 7 }]]);
  });

  it('joins overlapping ranges', async () => {
    const formatter = new LineFormatter();
    const outcome = await formatRanges(formatter, request('a  ;\nb   ;\nc  ;\n'), [
      { start: 0, end: 15 },
      { start: 6, end: 7 },
    ]);
    assert.deepEqual(outcome, { kind: 'formatted', text: 'a ;\nb ;\nc ;\n', messages: [] });
    assert.deepEqual(formatter.runs, [[{ start: 0, end: 15 }]]);
  });

  it('chains in the document line endings and applies the last switch at the end', async () => {
    const formatter = new LineFormatter({ eol: '\n' });
    const outcome = await formatRanges(formatter, request('a  ;\r\nb  ;\r\nc  ;\r\n'), [
      { start: 0, end: 2 },
      { start: 12, end: 14 },
    ]);
    assert.deepEqual(outcome, { kind: 'formatted', text: 'a ;\nb  ;\nc ;\n', messages: [] });
    assert.deepEqual(formatter.runs, [[{ start: 12, end: 14 }], [{ start: 0, end: 2 }]]);
  });
});
