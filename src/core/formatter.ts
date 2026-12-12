import type { Message } from './messages.ts';

/** What a perlier install can do; versions before 1.2.0 lack ranges. */
export interface Capabilities {
  readonly version: string;
  readonly rangeFormatting: boolean;
}

/** A range in Unicode code points: start inclusive, end exclusive. */
export interface CodePointRange {
  readonly start: number;
  readonly end: number;
}

export interface FormatRequest {
  readonly text: string;
  /** Selects the configuration and ignore files; the file is not read. */
  readonly filePath: string;
  /** Where perlier runs: the workspace folder, so relative paths resolve as on the command line. */
  readonly cwd: string;
  readonly range?: CodePointRange;
  readonly signal?: AbortSignal;
}

export type Failure =
  | { readonly kind: 'notFound'; readonly command: string }
  | { readonly kind: 'timedOut'; readonly timeoutMs: number }
  | { readonly kind: 'crashed'; readonly detail: string }
  | { readonly kind: 'rangeUnsupported'; readonly version: string }
  | { readonly kind: 'invalidText' };

export type FormatOutcome =
  | { readonly kind: 'formatted'; readonly text: string; readonly messages: readonly Message[] }
  | { readonly kind: 'refused'; readonly messages: readonly Message[] }
  | { readonly kind: 'failed'; readonly failure: Failure }
  | { readonly kind: 'cancelled' };

export type ProbeOutcome =
  | { readonly kind: 'probed'; readonly capabilities: Capabilities }
  | { readonly kind: 'failed'; readonly failure: Failure }
  | { readonly kind: 'cancelled' };

/**
 * The process layer: one perlier run per call today, a long-running
 * server later, behind the same contract.
 */
export interface Formatter {
  probe(signal?: AbortSignal): Promise<ProbeOutcome>;
  format(request: FormatRequest): Promise<FormatOutcome>;
}
