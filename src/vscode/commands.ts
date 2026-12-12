import * as vscode from 'vscode';
import type { PerlierFormattingProvider } from './provider.ts';
import type { Reporter } from './reporter.ts';

export const Command = {
  formatDocument: 'perlier.formatDocument',
  formatSelection: 'perlier.formatSelection',
} as const;

/**
 * Format with perlier whichever formatter the editor is set to, as
 * Prettier's commands do: to try perlier in a project that keeps another.
 */
export function registerFormatCommands(provider: PerlierFormattingProvider, reporter: Reporter, selector: vscode.DocumentSelector): vscode.Disposable {
  const run = async (rangesOf: (editor: vscode.TextEditor) => readonly vscode.Range[] | undefined): Promise<void> => {
    const editor = vscode.window.activeTextEditor;
    if (editor === undefined || vscode.languages.match(selector, editor.document) === 0) {
      void vscode.window.showInformationMessage('perlier formats Perl files that are on disk; open one first.');
      return;
    }
    const { document } = editor;
    const version = document.version;
    try {
      const ranges = rangesOf(editor);
      const edits = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Window, title: 'perlier', cancellable: true },
        (_progress, token) => provider.edits(document, ranges, token),
      );
      if (edits.length === 0) return;
      // Edits for another version would land in the wrong places; a closed
      // document would be opened again, unsaved.
      if (document.version !== version || document.isClosed) {
        void vscode.window.showInformationMessage('The file changed while perlier ran; run the command again.');
        return;
      }
      const edit = new vscode.WorkspaceEdit();
      edit.set(document.uri, edits);
      if (!(await vscode.workspace.applyEdit(edit))) {
        void vscode.window.showWarningMessage('VS Code did not apply perlier\'s changes, e.g. because the file is read-only.');
      }
    } catch (error) {
      reporter.unexpected(error);
    }
  };

  return vscode.Disposable.from(
    vscode.commands.registerCommand(Command.formatDocument, () => run(() => undefined)),
    // An empty selection stands for its line, as in VS Code's Format Selection.
    vscode.commands.registerCommand(Command.formatSelection, () =>
      run((editor) => editor.selections.map((selection) => (selection.isEmpty ? editor.document.lineAt(selection.active.line).range : selection))),
    ),
  );
}
