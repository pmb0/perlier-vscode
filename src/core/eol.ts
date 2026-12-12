import { computeReplacements, type Replacement } from './replacements.ts';

export const Eol = { lf: '\n', crlf: '\r\n' } as const;
export type Eol = (typeof Eol)[keyof typeof Eol];

export interface FormattingPlan {
  readonly replacements: readonly Replacement[];
  /** Set when perlier chose other line endings than the document has. */
  readonly eol?: Eol;
}

/**
 * The editor keeps one line ending per document, and perlier keeps a
 * file's line endings (in a mixed file, the first line's). Should its
 * output still end lines otherwise, diff in the document's line endings
 * and switch them with a separate edit, instead of reporting every line
 * as changed. VS Code may drop that edit when it formats a document
 * without an editor; the text is right all the same.
 */
export function planFormatting(documentText: string, documentEol: Eol, formatted: string): FormattingPlan {
  const formattedEol = detectEol(formatted);
  if (formattedEol === undefined || formattedEol === documentEol) {
    return { replacements: computeReplacements(documentText, formatted) };
  }
  return {
    replacements: computeReplacements(documentText, convertEol(formatted, documentEol)),
    eol: formattedEol,
  };
}

export function detectEol(text: string): Eol | undefined {
  const lf = text.indexOf('\n');
  if (lf === -1) return undefined;
  return lf > 0 && text[lf - 1] === '\r' ? Eol.crlf : Eol.lf;
}

export function convertEol(text: string, eol: Eol): string {
  return text.replace(/\r?\n/g, eol);
}
