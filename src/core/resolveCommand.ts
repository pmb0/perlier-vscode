import { delimiter, isAbsolute, join, resolve } from 'node:path';
import type { PerlierCommand } from './cliFormatter.ts';

export const CommandOrigin = { setting: 'setting', project: 'project', path: 'path' } as const;
export type CommandOrigin = (typeof CommandOrigin)[keyof typeof CommandOrigin];

export interface ResolvedCommand extends PerlierCommand {
  readonly origin: CommandOrigin;
}

export interface CommandContext {
  /** The `perlier.path` setting; empty when unset. */
  readonly configuredPath: string;
  readonly workspaceFolder: string | undefined;
  readonly homeDirectory: string;
  readonly env: NodeJS.ProcessEnv;
  readonly isExecutable: (path: string) => boolean;
}

/**
 * Which perlier formats a file: the configured one, else the project's own
 * install, else the one on PATH. Like a project's node_modules for Prettier,
 * a Carton install in `local/` pins the version the project formats with.
 */
export function resolveCommand(context: CommandContext): ResolvedCommand {
  const configured = context.configuredPath.trim();
  if (configured !== '') {
    return { executable: expandPath(configured, context), env: context.env, origin: CommandOrigin.setting };
  }

  if (context.workspaceFolder !== undefined) {
    const local = join(context.workspaceFolder, 'local');
    const executable = join(local, 'bin', 'perlier');
    if (context.isExecutable(executable)) {
      // Carton installs the modules beside the script, outside @INC.
      const lib = join(local, 'lib', 'perl5');
      const inherited = context.env['PERL5LIB'];
      const PERL5LIB = inherited === undefined || inherited === '' ? lib : `${lib}${delimiter}${inherited}`;
      return { executable, env: { ...context.env, PERL5LIB }, origin: CommandOrigin.project };
    }
  }

  return { executable: 'perlier', env: context.env, origin: CommandOrigin.path };
}

/** A bare name is looked up on PATH; a relative path is taken from the workspace folder. */
function expandPath(path: string, context: CommandContext): string {
  if (path === '~' || path.startsWith('~/')) return join(context.homeDirectory, path.slice(1));
  if (isAbsolute(path) || !/[/\\]/.test(path) || context.workspaceFolder === undefined) return path;
  return resolve(context.workspaceFolder, path);
}
