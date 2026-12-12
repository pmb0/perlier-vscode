import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { CliFormatter } from '../../src/core/cliFormatter.ts';

// Checks the CLI contract against a real perlier: the one in $PERLIER, else
// the one on PATH. Skipped where there is none, unless $PERLIER names one.
const required = process.env['PERLIER'];
const executable = required ?? 'perlier';
const installed = required !== undefined || spawnSync(executable, ['--version']).status === 0;
const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'perlier-')));
const perlier = new CliFormatter({ executable, env: process.env }, 30_000);
const format = (text: string) => perlier.format({ text, filePath: join(cwd, 'x.pl'), cwd });

describe('perlier', { skip: !installed && `${executable} is not installed` }, () => {
  it('formats stdin', async () => {
    assert.deepEqual(await format('my $x={a=>1};\nprint  "ä😀" if $x;\n'), {
      kind: 'formatted',
      text: 'my $x = { a => 1 };\nprint "ä😀" if $x;\n',
      messages: [],
    });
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
});
