import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { diffLines, splitLines } from '../../src/core/lineDiff.ts';
import { detectEol, Eol, planFormatting } from '../../src/core/eol.ts';
import { parseMessages } from '../../src/core/messages.ts';
import { toCodePointOffset } from '../../src/core/offsets.ts';
import { resolveCommand, type CommandContext } from '../../src/core/resolveCommand.ts';

describe('toCodePointOffset', () => {
  it('counts a character outside the BMP once', () => {
    const text = 'a😀b';
    assert.deepEqual(
      [0, 1, 3, 4].map((offset) => toCodePointOffset(text, offset)),
      [0, 1, 2, 3],
    );
  });

  it('counts the high half of a split pair as one', () => {
    assert.equal(toCodePointOffset('😀', 1), 1);
  });

  it('clamps offsets outside the text', () => {
    assert.deepEqual([toCodePointOffset('ab', -1), toCodePointOffset('ab', 9)], [0, 2]);
  });

  it('counts umlauts like ASCII', () => {
    assert.equal(toCodePointOffset('äöü;', 3), 3);
  });
});

describe('splitLines and diffLines', () => {
  it('splits keeping terminators', () => {
    assert.deepEqual(splitLines('a\r\nb\n\nc'), ['a\r\n', 'b\n', '\n', 'c']);
    assert.deepEqual(splitLines(''), []);
  });

  it('finds the changed lines', () => {
    assert.deepEqual(diffLines(['a', 'b', 'c', 'd'], ['a', 'x', 'c', 'd', 'e'], 10), [
      { oldStart: 1, oldEnd: 2, newStart: 1, newEnd: 2 },
      { oldStart: 4, oldEnd: 4, newStart: 4, newEnd: 5 },
    ]);
  });

  it('gives up past the edit budget', () => {
    assert.equal(diffLines(['a', 'b', 'c'], ['x', 'y', 'z'], 2), undefined);
  });
});

describe('planFormatting', () => {
  it('diffs in the document line endings and switches them apart', () => {
    assert.deepEqual(planFormatting('a=1;\r\nb;\r\n', Eol.crlf, 'a = 1;\nb;\n'), {
      replacements: [{ start: 0, end: 6, text: 'a = 1;\r\n' }],
      eol: Eol.lf,
    });
  });

  it('keeps the line endings when perlier does', () => {
    assert.deepEqual(planFormatting('a=1;\n', Eol.lf, 'a = 1;\n'), { replacements: [{ start: 0, end: 5, text: 'a = 1;\n' }] });
  });

  it('detects line endings', () => {
    assert.deepEqual([detectEol('a\r\nb\n'), detectEol('a\nb\r\n'), detectEol('a;')], [Eol.crlf, Eol.lf, undefined]);
  });
});

describe('parseMessages', () => {
  it('joins untagged lines to the message before them', () => {
    assert.deepEqual(parseMessages('[error] x.pl: refused\nB::Deparse said:\n  details\n[warn] x.pl:3: left as written\n'), [
      { severity: 'error', text: 'x.pl: refused\nB::Deparse said:\n  details' },
      { severity: 'warn', text: 'x.pl:3: left as written' },
    ]);
  });

  it('takes untagged output before any message as a note', () => {
    assert.deepEqual(parseMessages("Can't locate Perlier.pm in @INC\r\n"), [{ severity: 'note', text: "Can't locate Perlier.pm in @INC" }]);
  });
});

describe('resolveCommand', () => {
  const context = (overrides: Partial<CommandContext>): CommandContext => ({
    configuredPath: '',
    workspaceFolder: '/work/app',
    homeDirectory: '/home/user',
    env: { PATH: '/usr/bin' },
    isExecutable: () => false,
    ...overrides,
  });

  it('prefers the setting', () => {
    assert.deepEqual(resolveCommand(context({ configuredPath: ' ~/bin/perlier ', isExecutable: () => true })), {
      executable: '/home/user/bin/perlier',
      env: { PATH: '/usr/bin' },
      origin: 'setting',
    });
  });

  it('takes a relative setting from the workspace folder and a bare name from PATH', () => {
    assert.equal(resolveCommand(context({ configuredPath: 'tools/perlier' })).executable, '/work/app/tools/perlier');
    assert.equal(resolveCommand(context({ configuredPath: 'perlier-dev' })).executable, 'perlier-dev');
  });

  it('runs a Carton install with its modules', () => {
    const resolved = resolveCommand(
      context({ env: { PERL5LIB: '/opt/lib' }, isExecutable: (path) => path === '/work/app/local/bin/perlier' }),
    );
    assert.deepEqual(resolved, {
      executable: '/work/app/local/bin/perlier',
      env: { PERL5LIB: '/work/app/local/lib/perl5:/opt/lib' },
      origin: 'project',
    });
  });

  it('falls back to PATH', () => {
    assert.deepEqual(resolveCommand(context({ workspaceFolder: undefined })), {
      executable: 'perlier',
      env: { PATH: '/usr/bin' },
      origin: 'path',
    });
  });
});
