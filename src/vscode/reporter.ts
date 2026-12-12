import * as vscode from 'vscode';
import { Feature, type Failure, type FormatOutcome, type ProbeOutcome } from '../core/formatter.ts';
import { Severity, type Message } from '../core/messages.ts';
import type { CommandOrigin } from '../core/resolveCommand.ts';

export const SHOW_OUTPUT_COMMAND = 'perlier.showOutput';

const originLabel: Record<CommandOrigin, string> = {
  setting: 'from perlier.path',
  project: 'from local/bin',
  path: 'from PATH',
};

/**
 * Tells the user what perlier did, without getting in the way of saving:
 * the language status shows the last result, the output channel the
 * details, and a notification appears only for what needs action.
 */
export class Reporter implements vscode.Disposable {
  readonly #log: vscode.LogOutputChannel;
  readonly #status: vscode.LanguageStatusItem;
  readonly #notified = new Set<Failure['kind']>();

  constructor(selector: vscode.DocumentSelector) {
    this.#log = vscode.window.createOutputChannel('perlier', { log: true });
    this.#status = vscode.languages.createLanguageStatusItem('perlier', selector);
    this.#status.name = 'perlier';
    this.#status.text = 'perlier';
    this.#status.command = { title: 'Show Output', command: SHOW_OUTPUT_COMMAND };
  }

  showOutput(): void {
    this.#log.show(true);
  }

  busy(busy: boolean): void {
    this.#status.busy = busy;
  }

  probed(outcome: ProbeOutcome, origin: CommandOrigin): void {
    switch (outcome.kind) {
      case 'probed':
        this.#ok(`${outcome.capabilities.version}, ${originLabel[origin]}`);
        return;
      case 'failed':
        this.#failed(outcome.failure, false);
        return;
      case 'cancelled':
        return;
    }
  }

  /** `durationMs` goes to the log, to tell whether perlier's start-up is worth a server. */
  formatted(outcome: FormatOutcome, fileName: string, durationMs: number): void {
    this.#log.info(`${fileName}: ${outcome.kind} after ${Math.round(durationMs)} ms`);
    switch (outcome.kind) {
      case 'formatted':
        for (const message of outcome.messages) {
          if (message.severity === Severity.warn) this.#log.warn(message.text);
          else this.#log.info(message.text);
        }
        // perlier warns about parts it left as written, and about files it
        // no longer reads; the status says which, without a notification.
        const warning = outcome.messages.find((message) => message.severity === Severity.warn);
        if (warning !== undefined) {
          this.#problem(vscode.LanguageStatusSeverity.Warning, warning.text.split('\n', 1)[0] ?? warning.text);
        } else {
          this.#ok(`formatted ${baseName(fileName)}`);
        }
        return;
      case 'refused':
        this.#refused(outcome.messages, fileName);
        return;
      case 'failed':
        this.#failed(outcome.failure, true);
        return;
      case 'cancelled':
        return;
    }
  }

  unexpected(error: unknown): void {
    const detail = error instanceof Error ? (error.stack ?? error.message) : String(error);
    this.#log.error(`internal error: ${detail}`);
    this.#problem(vscode.LanguageStatusSeverity.Error, 'internal error, see output');
  }

  dispose(): void {
    this.#status.dispose();
    this.#log.dispose();
  }

  #refused(messages: readonly Message[], fileName: string): void {
    if (messages.length === 0) this.#log.error(`${fileName}: perlier refused to format it`);
    for (const message of messages) this.#log.error(message.text);
    const first = messages[0]?.text.split('\n', 1)[0] ?? 'refused';
    this.#problem(vscode.LanguageStatusSeverity.Error, `not formatted: ${first}`);
  }

  #failed(failure: Failure, notify: boolean): void {
    const summary = describe(failure);
    if (failure.kind === 'outdated' && failure.missing !== Feature.stdin) {
      this.#log.warn(summary);
      this.#problem(vscode.LanguageStatusSeverity.Warning, summary);
    } else {
      this.#log.error(summary);
      this.#problem(vscode.LanguageStatusSeverity.Error, summary);
    }
    if (!notify || !needsAction(failure) || this.#notified.has(failure.kind)) return;
    this.#notified.add(failure.kind);
    void vscode.window.showErrorMessage(summary, 'Show Output', 'Open Settings').then((choice) => {
      if (choice === 'Show Output') this.showOutput();
      if (choice === 'Open Settings') void vscode.commands.executeCommand('workbench.action.openSettings', 'perlier.');
    });
  }

  #ok(detail: string): void {
    this.#status.severity = vscode.LanguageStatusSeverity.Information;
    this.#status.text = 'perlier';
    this.#status.detail = detail;
  }

  #problem(severity: vscode.LanguageStatusSeverity, detail: string): void {
    this.#status.severity = severity;
    this.#status.text = severity === vscode.LanguageStatusSeverity.Error ? '$(error) perlier' : '$(warning) perlier';
    this.#status.detail = detail;
  }
}

function describe(failure: Failure): string {
  switch (failure.kind) {
    case 'notFound':
      return `perlier not found (${failure.command}). Install it with "cpanm Perlier" or set perlier.path.`;
    case 'timedOut':
      return `perlier took longer than ${failure.timeoutMs} ms. Raise perlier.timeout for big files.`;
    case 'crashed':
      return `perlier failed: ${failure.detail}`;
    case 'outdated':
      return failure.missing !== Feature.stdin
        ? `Range formatting needs perlier 1.2.0 or later; this is ${failure.version}.`
        : `Editors need perlier 1.2.0 or later; this is ${failure.version}. Update it with "cpanm Perlier".`;
    case 'invalidText':
      return 'The file holds an unpaired UTF-16 surrogate, which perlier cannot read.';
  }
}

/** Failures the user must fix, as opposed to a file perlier cannot format. */
function needsAction(failure: Failure): boolean {
  return failure.kind === 'notFound' || failure.kind === 'timedOut' || failure.kind === 'outdated';
}

function baseName(fileName: string): string {
  return fileName.split(/[/\\]/).at(-1) ?? fileName;
}
