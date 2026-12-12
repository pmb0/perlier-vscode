import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { CliFormatter } from '../../src/core/cliFormatter.ts';
import { Feature } from '../../src/core/formatter.ts';

// Checks the CLI contract against a real perlier: the one in $PERLIER, else
// the one on PATH. Skipped where there is none, unless $PERLIER names one.
const required = process.env['PERLIER'];
const executable = required ?? 'perlier';
const installed = required !== undefined || spawnSync(executable, ['--version']).status === 0;
const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'perlier-')));
const perlier = new CliFormatter({ executable, env: process.env }, 30_000);
const format = (text: string) => perlier.format({ text, filePath: join(cwd, 'x.pl'), cwd });

describe('perlier', { skip: !installed && `${executable} is not installed` }, () => {
  // perlier's layout changes between versions; the contract does not.
  it('formats stdin, keeping non-ASCII text', async () => {
    const first = await format('my $x={a=>1};\nprint  "ä😀" if $x;\n');
    assert.ok(first.kind === 'formatted');
    assert.notEqual(first.text, 'my $x={a=>1};\nprint  "ä😀" if $x;\n');
    assert.match(first.text, /ä😀/);
    assert.deepEqual(await format(first.text), first);
  });

  it('refuses code that does not compile', async () => {
    const outcome = await format('my $x = ;\n');
    assert.ok(outcome.kind === 'refused');
    assert.match(outcome.messages[0]?.text ?? '', /x\.pl: refused: .*syntax error/);
  });

  it('reports its version', async () => {
    const outcome = await perlier.probe();
    assert.ok(outcome.kind === 'probed');
    assert.match(outcome.capabilities.version, /^\d+\.\d+\.\d+/);
  });

  it('formats only the statements the ranges touch', async (t) => {
    const probe = await perlier.probe();
    assert.ok(probe.kind === 'probed');
    if (!probe.capabilities.features.has(Feature.severalRanges)) return t.skip('this perlier takes no several ranges');

    const text = 'my $a=1;\nmy $b=2;\nmy $c=3;\n';
    const outcome = await perlier.format({ text, filePath: join(cwd, 'x.pl'), cwd, ranges: [{ start: 9, end: 12 }, { start: 25, end: 26 }] });
    assert.ok(outcome.kind === 'formatted');
    const [first, ...rest] = outcome.text.split('\n');
    assert.equal(first, 'my $a=1;');
    assert.notDeepEqual(rest, ['my $b=2;', 'my $c=3;', '']);
  });
});
