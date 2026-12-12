import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { CliFormatter } from '../../src/core/cliFormatter.ts';
import { Feature } from '../../src/core/formatter.ts';

const fake = join(process.cwd(), 'test', 'fixtures', 'fake-perlier');
const cwd = realpathSync(tmpdir());

function formatter(options: { executable?: string; timeoutMs?: number; env?: NodeJS.ProcessEnv } = {}): CliFormatter {
  return new CliFormatter({ executable: options.executable ?? fake, env: { ...process.env, ...options.env } }, options.timeoutMs ?? 5000);
}

const format = (text: string, cli = formatter()) => cli.format({ text, filePath: join(cwd, 'x.pl'), cwd });

describe('CliFormatter', () => {
  it('returns the formatted text with its messages', async () => {
    assert.deepEqual(await format('my  $x =  "ä😀";  # WARN\n'), {
      kind: 'formatted',
      text: 'my $x = "ä😀"; # WARN\n',
      messages: [{ severity: 'warn', text: 'x.pl:1: left as written' }],
    });
  });

  it('passes the file path, the ranges and the folder', async () => {
    const cli = formatter();
    const outcome = await cli.format({ text: 'ARGS', filePath: '/p/x.pl', cwd, ranges: [{ start: 1, end: 4 }, { start: 6, end: 8 }] });
    assert.ok(outcome.kind === 'formatted');
    assert.deepEqual(JSON.parse(outcome.text), {
      args: ['--stdin-filepath', '/p/x.pl', '--range-start', '1', '--range-end', '4', '--range-start', '6', '--range-end', '8'],
      cwd,
    });
  });

  it('reports a refusal with its messages and never its output', async () => {
    assert.deepEqual(await format('REFUSE'), {
      kind: 'refused',
      messages: [{ severity: 'error', text: 'x.pl: refused: cannot prove it\nB::Deparse said no' }],
    });
  });

  it('reports other exit codes as a crash', async () => {
    assert.deepEqual(await format('CRASH'), { kind: 'failed', failure: { kind: 'crashed', detail: "Can't locate Perlier.pm in @INC" } });
  });

  it('rejects output that is not UTF-8', async () => {
    assert.deepEqual(await format('NOT_UTF8'), { kind: 'failed', failure: { kind: 'crashed', detail: 'perlier wrote output that is not UTF-8' } });
  });

  it('tells a missing folder from a missing perlier', async () => {
    assert.deepEqual(await formatter().format({ text: '1;', filePath: '/gone/x.pl', cwd: '/gone' }), {
      kind: 'failed',
      failure: { kind: 'crashed', detail: 'the folder /gone does not exist' },
    });
  });

  it('reports a missing executable', async () => {
    assert.deepEqual(await format('1;', formatter({ executable: '/nonexistent/perlier' })), {
      kind: 'failed',
      failure: { kind: 'notFound', command: '/nonexistent/perlier' },
    });
  });

  it('stops a run that takes too long', async () => {
    assert.deepEqual(await format('HANG', formatter({ timeoutMs: 300 })), { kind: 'failed', failure: { kind: 'timedOut', timeoutMs: 300 } });
  });

  it('stops a run whose descendant keeps the output open', async () => {
    const started = Date.now();
    assert.deepEqual(await format('FORK', formatter({ timeoutMs: 300 })), { kind: 'failed', failure: { kind: 'timedOut', timeoutMs: 300 } });
    assert.ok(Date.now() - started < 2000);
  });

  it('refuses text that UTF-8 cannot carry', async () => {
    assert.deepEqual(await format('"\ud800";'), { kind: 'failed', failure: { kind: 'invalidText' } });
  });

  it('stops a run when cancelled', async () => {
    const abort = new AbortController();
    const outcome = formatter().format({ text: 'HANG', filePath: 'x.pl', cwd, signal: abort.signal });
    setTimeout(() => abort.abort(), 100);
    assert.deepEqual(await outcome, { kind: 'cancelled' });
  });

  it('probes version and range support, and keeps the result', async () => {
    const cli = formatter({ env: { FAKE_PERLIER_RANGES: 'no', FAKE_PERLIER_SEVERAL_RANGES: 'no' } });
    const expected = { kind: 'probed', capabilities: { version: '9.9.9', features: new Set([Feature.stdin]) } };
    assert.deepEqual(await cli.probe(), expected);
    assert.deepEqual(await cli.probe(), expected);
    assert.deepEqual(await formatter().probe(), {
      kind: 'probed',
      capabilities: { version: '9.9.9', features: new Set([Feature.stdin, Feature.ranges, Feature.severalRanges]) },
    });
  });

  it('refuses to run a perlier that cannot read stdin', async () => {
    assert.deepEqual(await format('1;', formatter({ env: { FAKE_PERLIER_STDIN: 'no' } })), {
      kind: 'failed',
      failure: { kind: 'outdated', version: '9.9.9', missing: Feature.stdin },
    });
  });

  it('refuses a range when perlier cannot format ranges', async () => {
    const cli = formatter({ env: { FAKE_PERLIER_RANGES: 'no', FAKE_PERLIER_SEVERAL_RANGES: 'no' } });
    assert.deepEqual(await cli.format({ text: '1;', filePath: 'x.pl', cwd, ranges: [{ start: 0, end: 1 }] }), {
      kind: 'failed',
      failure: { kind: 'outdated', version: '9.9.9', missing: Feature.ranges },
    });
  });

  it('refuses several ranges when perlier takes one only', async () => {
    const cli = formatter({ env: { FAKE_PERLIER_SEVERAL_RANGES: 'no' } });
    const ranges = [{ start: 0, end: 1 }, { start: 2, end: 3 }] as const;
    assert.deepEqual(await cli.format({ text: '1;', filePath: 'x.pl', cwd, ranges }), {
      kind: 'failed',
      failure: { kind: 'outdated', version: '9.9.9', missing: Feature.severalRanges },
    });
  });

  it('probes again after a failure', async () => {
    const outcome = await formatter({ executable: '/nonexistent/perlier' }).probe();
    assert.deepEqual(outcome, { kind: 'failed', failure: { kind: 'notFound', command: '/nonexistent/perlier' } });
  });
});
