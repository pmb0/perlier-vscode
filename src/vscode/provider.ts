import * as vscode from 'vscode';
import { Eol, planFormatting } from '../core/eol.ts';
import { formatRanges } from '../core/formatRanges.ts';
import type { Formatters } from './formatters.ts';
import type { Reporter } from './reporter.ts';

/**
 * Formats with perlier and answers with the smallest edits. It never
 * throws and never returns a partial result: on any failure the document
 * stays as it is, so saving goes on.
 */
export class PerlierFormattingProvider implements vscode.DocumentFormattingEditProvider, vscode.DocumentRangeFormattingEditProvider {
  readonly #formatters: Formatters;
  readonly #reporter: Reporter;

  constructor(formatters: Formatters, reporter: Reporter) {
    this.#formatters = formatters;
    this.#reporter = reporter;
  }

  provideDocumentFormattingEdits(document: vscode.TextDocument, _options: vscode.FormattingOptions, token: vscode.CancellationToken): Promise<vscode.TextEdit[]> {
    return this.edits(document, undefined, token);
  }

  provideDocumentRangeFormattingEdits(document: vscode.TextDocument, range: vscode.Range, _options: vscode.FormattingOptions, token: vscode.CancellationToken): Promise<vscode.TextEdit[]> {
    return this.edits(document, [range], token);
  }

  provideDocumentRangesFormattingEdits(document: vscode.TextDocument, ranges: vscode.Range[], _options: vscode.FormattingOptions, token: vscode.CancellationToken): Promise<vscode.TextEdit[]> {
    return this.edits(document, ranges, token);
  }

  /** The edits that format the document, or the statements the ranges touch; none on any failure. */
  async edits(document: vscode.TextDocument, ranges: readonly vscode.Range[] | undefined, token: vscode.CancellationToken): Promise<vscode.TextEdit[]> {
    const abort = new AbortController();
    const cancellation = token.onCancellationRequested(() => abort.abort());
    this.#reporter.busy(true);
    try {
      const { formatter, cwd } = this.#formatters.forDocument(document);
      const version = document.version;
      const started = performance.now();
      const request = { text: document.getText(), filePath: document.uri.fsPath, cwd, signal: abort.signal };
      const outcome =
        ranges === undefined
          ? await formatter.format(request)
          : await formatRanges(
              formatter,
              request,
              ranges.map((range) => ({ start: document.offsetAt(range.start), end: document.offsetAt(range.end) })),
            );
      this.#reporter.formatted(outcome, document.fileName, performance.now() - started);
      if (outcome.kind !== 'formatted' || token.isCancellationRequested || document.version !== version) return [];

      const plan = planFormatting(request.text, document.eol === vscode.EndOfLine.CRLF ? Eol.crlf : Eol.lf, outcome.text);
      const edits = plan.replacements.map((replacement) =>
        vscode.TextEdit.replace(new vscode.Range(document.positionAt(replacement.start), document.positionAt(replacement.end)), replacement.text),
      );
      if (plan.eol !== undefined) {
        edits.push(vscode.TextEdit.setEndOfLine(plan.eol === Eol.crlf ? vscode.EndOfLine.CRLF : vscode.EndOfLine.LF));
      }
      return edits;
    } catch (error) {
      this.#reporter.unexpected(error);
      return [];
    } finally {
      cancellation.dispose();
      this.#reporter.busy(false);
    }
  }
}
