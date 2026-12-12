import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { dirname } from 'node:path';
import * as vscode from 'vscode';
import { CliFormatter } from '../core/cliFormatter.ts';
import type { Formatter } from '../core/formatter.ts';
import { resolveCommand, type CommandOrigin } from '../core/resolveCommand.ts';

export interface FormatTarget {
  readonly formatter: Formatter;
  readonly origin: CommandOrigin;
  readonly cwd: string;
}

/** One formatter per perlier install, so each is probed once. */
export class Formatters {
  readonly #byCommand = new Map<string, Formatter>();

  forDocument(document: vscode.TextDocument): FormatTarget {
    const folder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath;
    const config = vscode.workspace.getConfiguration('perlier', document.uri);
    const timeoutMs = setting(config, 'timeout', DEFAULT_TIMEOUT_MS, (value): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1000);
    const command = resolveCommand({
      configuredPath: setting(config, 'path', '', (value): value is string => typeof value === 'string'),
      workspaceFolder: folder,
      homeDirectory: homedir(),
      env: process.env,
      isExecutable,
    });

    const key = JSON.stringify([command.executable, command.env['PERL5LIB'], timeoutMs]);
    let formatter = this.#byCommand.get(key);
    if (formatter === undefined) {
      formatter = new CliFormatter(command, timeoutMs);
      this.#byCommand.set(key, formatter);
    }
    return { formatter, origin: command.origin, cwd: folder ?? dirname(document.uri.fsPath) };
  }

  /** Forgets every install and what it can do: after a change of settings, or on request after an upgrade. */
  clear(): void {
    this.#byCommand.clear();
  }
}

const DEFAULT_TIMEOUT_MS = 10_000;

/** A setting as the schema promises it: settings.json is edited by hand, so a wrong type falls back to the default. */
function setting<T>(config: vscode.WorkspaceConfiguration, key: string, fallback: T, isValid: (value: unknown) => value is T): T {
  const value = config.get<unknown>(key);
  return isValid(value) ? value : fallback;
}

function isExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}
