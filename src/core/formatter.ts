import type { Message } from './messages.ts';

/** What an editor needs from perlier and older versions lack. */
export const Feature = { stdin: 'stdin', ranges: 'ranges', severalRanges: 'severalRanges' } as const;
export type Feature = (typeof Feature)[keyof typeof Feature];

/** What a perlier install can do. */
export interface Capabilities {
  readonly version: string;
  readonly features: ReadonlySet<Feature>;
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
  /** Formats only the statements these touch; without, the whole file. */
  readonly ranges?: readonly [CodePointRange, ...CodePointRange[]];
  readonly signal?: AbortSignal;
}

export type Failure =
  | { readonly kind: 'notFound'; readonly command: string }
  | { readonly kind: 'timedOut'; readonly timeoutMs: number }
  | { readonly kind: 'crashed'; readonly detail: string }
  | { readonly kind: 'outdated'; readonly version: string; readonly missing: Feature }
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
