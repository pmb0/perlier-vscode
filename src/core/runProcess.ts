import { spawn, type ChildProcess, type ChildProcessWithoutNullStreams } from 'node:child_process';

export interface ProcessRequest {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly stdin?: string;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
}

export type ProcessResult =
  | { readonly kind: 'exited'; readonly code: number; readonly stdout: Buffer; readonly stderr: string }
  | { readonly kind: 'killed'; readonly signal: NodeJS.Signals; readonly stderr: string }
  | { readonly kind: 'timedOut' }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'spawnFailed'; readonly error: NodeJS.ErrnoException };

const KILL_GRACE_MS = 2000;
// A process group lets a stop reach what the formatted code's BEGIN blocks
// forked, too. Windows has no process groups.
const ownGroup = process.platform !== 'win32';

/** Runs a command to its end; never rejects, every outcome is a result. */
export function runProcess(request: ProcessRequest): Promise<ProcessResult> {
  return new Promise((resolve) => {
    if (request.signal?.aborted) return resolve({ kind: 'cancelled' });

    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(request.command, request.args, {
        cwd: request.cwd,
        env: request.env ?? process.env,
        stdio: 'pipe',
        detached: ownGroup,
        windowsHide: true,
      });
    } catch (error) {
      // Invalid arguments throw instead of emitting 'error'.
      return resolve({ kind: 'spawnFailed', error: error instanceof Error ? error : new Error(String(error)) });
    }

    let settled = false;
    const settle = (result: ProcessResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', cancel);
      resolve(result);
    };
    // Settle at once instead of on 'close': a forked descendant may hold
    // the pipes open long after perlier itself has gone.
    const stop = (result: ProcessResult): void => {
      settle(result);
      terminate(child);
    };
    const cancel = (): void => stop({ kind: 'cancelled' });
    const timer = setTimeout(() => stop({ kind: 'timedOut' }), request.timeoutMs);
    request.signal?.addEventListener('abort', cancel, { once: true });

    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    // A process that exits before reading its input makes the write fail
    // with EPIPE; its exit status tells what happened.
    child.stdin.on('error', () => {});
    child.stdin.end(request.stdin ?? '', 'utf8');

    child.on('error', (error: NodeJS.ErrnoException) => settle({ kind: 'spawnFailed', error }));
    child.on('close', (code, signal) => {
      const errors = Buffer.concat(stderr).toString('utf8');
      if (code !== null) settle({ kind: 'exited', code, stdout: Buffer.concat(stdout), stderr: errors });
      else if (signal !== null) settle({ kind: 'killed', signal, stderr: errors });
    });
  });
}

function terminate(child: ChildProcess): void {
  const kill = (signal: NodeJS.Signals): void => {
    if (child.pid === undefined) return;
    try {
      if (ownGroup) process.kill(-child.pid, signal);
      else child.kill(signal);
    } catch {
      // The group is gone already.
    }
  };
  kill('SIGTERM');
  setTimeout(() => kill('SIGKILL'), KILL_GRACE_MS).unref();
}
