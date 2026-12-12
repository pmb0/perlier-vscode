import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeReplacements, type Replacement } from '../../src/core/replacements.ts';

function apply(text: string, replacements: readonly Replacement[]): string {
  let result = text;
  for (const { start, end, text: inserted } of [...replacements].reverse()) {
    result = result.slice(0, start) + inserted + result.slice(end);
  }
  return result;
}

describe('computeReplacements', () => {
  it('returns nothing for equal texts', () => {
    assert.deepEqual(computeReplacements('my $x = 1;\n', 'my $x = 1;\n'), []);
  });

  it('replaces only the lines that changed', () => {
    const before = 'my $a=1;\nmy $keep = 2;\nmy $b=3;\n';
    const after = 'my $a = 1;\nmy $keep = 2;\nmy $b = 3;\n';
    assert.deepEqual(computeReplacements(before, after), [
      { start: 0, end: 9, text: 'my $a = 1;\n' },
      { start: 23, end: 32, text: 'my $b = 3;\n' },
    ]);
  });

  it('inserts and deletes whole lines', () => {
    assert.deepEqual(computeReplacements('a;\nb;\n', 'a;\n\nb;\n'), [{ start: 3, end: 3, text: '\n' }]);
    assert.deepEqual(computeReplacements('a;\n\n\nb;\n', 'a;\n\nb;\n'), [{ start: 4, end: 5, text: '' }]);
  });

  it('keeps CRLF line endings whole', () => {
    assert.deepEqual(computeReplacements('a;\r\nb;\r\n', 'a;\nb;\r\n'), [{ start: 0, end: 4, text: 'a;\n' }]);
  });

  it('replaces everything past the edit budget', () => {
    const before = Array.from({ length: 2001 }, (_, i) => `${i};\n`).join('');
    const after = before.replaceAll(';', ' ;');
    assert.deepEqual(computeReplacements(before, after), [{ start: 0, end: before.length, text: after }]);
  });

  it('always turns the old text into the new one', () => {
    const random = seeded(42);
    const pieces = ['my $x', ' = ', '1;', '\n', '\r\n', '  ', '{', '}', '😀', 'ä', 'print', ''];
    const text = (): string => Array.from({ length: Math.floor(random() * 40) }, () => pieces[Math.floor(random() * pieces.length)]).join('');
    for (let round = 0; round < 2000; round++) {
      const before = text();
      const after = text();
      assert.equal(apply(before, computeReplacements(before, after)), after, JSON.stringify({ before, after }));
    }
  });
});

/** A deterministic random generator, so a failure can be reproduced (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
