import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { Feature, type Capabilities, type Failure, type FormatOutcome, type FormatRequest, type Formatter, type ProbeOutcome } from './formatter.ts';
import { parseMessages } from './messages.ts';
import { runProcess, type ProcessResult } from './runProcess.ts';

/** How to start perlier: which executable, with which environment. */
export interface PerlierCommand {
  readonly executable: string;
  readonly env: NodeJS.ProcessEnv;
}

const ExitCode = { formatted: 0, refused: 2 } as const;

/** What perlier's help says when it has a feature, with runs of whitespace as one space. */
const evidence: Record<Feature, string> = {
  stdin: '--stdin-filepath',
  ranges: '--range-start',
  severalRanges: '--range-end may be given more than once',
};

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ');
}

const utf8 = new TextDecoder('utf-8', { fatal: true });

/** Starts one perlier process per call. */
export class CliFormatter implements Formatter {
  readonly #command: PerlierCommand;
  readonly #timeoutMs: number;
  // Only a successful probe is kept: after a failure the user may install
  // perlier, and the next call should find it.
  #capabilities: Capabilities | undefined;

  constructor(command: PerlierCommand, timeoutMs: number) {
    this.#command = command;
    this.#timeoutMs = timeoutMs;
  }

  async probe(signal?: AbortSignal): Promise<ProbeOutcome> {
    if (this.#capabilities !== undefined) return { kind: 'probed', capabilities: this.#capabilities };

    const [version, help] = await Promise.all([this.#run(['--version'], homedir(), signal), this.#run(['--help'], homedir(), signal)]);
    if (version.kind !== 'exited') return this.#abnormal(version);
    if (help.kind !== 'exited') return this.#abnormal(help);
    if (version.code !== 0) return failed({ kind: 'crashed', detail: version.stderr.trim() || `--version exited with ${version.code}` });

    // perlier has no machine-readable capability list, but its help names
    // every option; a version without --help prints the usage on stderr.
    const usage = help.stdout.toString('utf8') + help.stderr;
    this.#capabilities = {
      version: version.stdout.toString('utf8').trim(),
      features: new Set(Object.values(Feature).filter((feature) => normalize(usage).includes(evidence[feature]))),
    };
    return { kind: 'probed', capabilities: this.#capabilities };
  }

  async format(request: FormatRequest): Promise<FormatOutcome> {
    // UTF-8 cannot carry an unpaired surrogate: it would come back as U+FFFD.
    if (!request.text.isWellFormed()) return failed({ kind: 'invalidText' });
    // A missing working folder makes spawn fail with ENOENT, which would
    // read as a missing perlier: a file whose folder was deleted while open.
    if (!existsSync(request.cwd)) return failed({ kind: 'crashed', detail: `the folder ${request.cwd} does not exist` });
    const probe = await this.probe(request.signal);
    if (probe.kind !== 'probed') return probe;
    const { version, features } = probe.capabilities;
    if (!features.has(Feature.stdin)) return failed({ kind: 'outdated', version, missing: Feature.stdin });
    const ranges = request.ranges ?? [];
    if (ranges.length > 0 && !features.has(Feature.ranges)) return failed({ kind: 'outdated', version, missing: Feature.ranges });
    if (ranges.length > 1 && !features.has(Feature.severalRanges)) return failed({ kind: 'outdated', version, missing: Feature.severalRanges });

    const args = ['--stdin-filepath', request.filePath];
    for (const { start, end } of ranges) args.push('--range-start', String(start), '--range-end', String(end));
    const result = await this.#run(args, request.cwd, request.signal, request.text);
    if (result.kind !== 'exited') return this.#abnormal(result);

    const messages = parseMessages(result.stderr);
    switch (result.code) {
      case ExitCode.formatted:
        try {
          return { kind: 'formatted', text: utf8.decode(result.stdout), messages };
        } catch {
          return failed({ kind: 'crashed', detail: 'perlier wrote output that is not UTF-8' });
        }
      case ExitCode.refused:
        return { kind: 'refused', messages };
      default:
        return failed({ kind: 'crashed', detail: result.stderr.trim() || `perlier exited with ${result.code}` });
    }
  }

  #run(args: readonly string[], cwd: string, signal: AbortSignal | undefined, stdin?: string): Promise<ProcessResult> {
    return runProcess({
      command: this.#command.executable,
      args,
      cwd,
      env: this.#command.env,
      timeoutMs: this.#timeoutMs,
      ...(stdin === undefined ? {} : { stdin }),
      ...(signal === undefined ? {} : { signal }),
    });
  }

  /** The outcome of a run that did not end with an exit code. */
  #abnormal(result: Exclude<ProcessResult, { kind: 'exited' }>): Extract<FormatOutcome, { kind: 'failed' | 'cancelled' }> {
    switch (result.kind) {
      case 'cancelled':
        return { kind: 'cancelled' };
      case 'timedOut':
        return failed({ kind: 'timedOut', timeoutMs: this.#timeoutMs });
      case 'killed':
        return failed({ kind: 'crashed', detail: `perlier was killed by ${result.signal}` });
      case 'spawnFailed':
        return result.error.code === 'ENOENT'
          ? failed({ kind: 'notFound', command: this.#command.executable })
          : failed({ kind: 'crashed', detail: `cannot start ${this.#command.executable}: ${result.error.message}` });
    }
  }
}

function failed(failure: Failure): { readonly kind: 'failed'; readonly failure: Failure } {
  return { kind: 'failed', failure };
}
