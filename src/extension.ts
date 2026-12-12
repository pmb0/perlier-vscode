import * as vscode from 'vscode';
import { registerFormatCommands } from './vscode/commands.ts';
import { Formatters } from './vscode/formatters.ts';
import { PerlierFormattingProvider } from './vscode/provider.ts';
import { Reporter, SHOW_OUTPUT_COMMAND } from './vscode/reporter.ts';

// perlier reads the file's configuration and ignore files from disk, so
// it needs a real path: untitled and virtual documents are left alone.
const selector: vscode.DocumentSelector = { language: 'perl', scheme: 'file' };

export function activate(context: vscode.ExtensionContext): void {
  const reporter = new Reporter(selector);
  const formatters = new Formatters();
  const provider = new PerlierFormattingProvider(formatters, reporter);

  const showStatusOf = (editor: vscode.TextEditor | undefined): void => {
    if (editor === undefined || vscode.languages.match(selector, editor.document) === 0) return;
    try {
      const { formatter, origin } = formatters.forDocument(editor.document);
      formatter.probe().then(
        (outcome) => reporter.probed(outcome, origin),
        (error: unknown) => reporter.unexpected(error),
      );
    } catch (error) {
      reporter.unexpected(error);
    }
  };
  const restart = (): void => {
    formatters.clear();
    showStatusOf(vscode.window.activeTextEditor);
  };

  context.subscriptions.push(
    reporter,
    vscode.languages.registerDocumentFormattingEditProvider(selector, provider),
    vscode.languages.registerDocumentRangeFormattingEditProvider(selector, provider),
    registerFormatCommands(provider, reporter, selector),
    vscode.commands.registerCommand(SHOW_OUTPUT_COMMAND, () => reporter.showOutput()),
    vscode.commands.registerCommand('perlier.restart', restart),
    vscode.window.onDidChangeActiveTextEditor(showStatusOf),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('perlier')) restart();
    }),
  );
  showStatusOf(vscode.window.activeTextEditor);
}

export function deactivate(): void {}
