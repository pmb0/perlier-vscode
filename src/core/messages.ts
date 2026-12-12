export const Severity = { error: 'error', warn: 'warn', note: 'note' } as const;
export type Severity = (typeof Severity)[keyof typeof Severity];

export interface Message {
  readonly severity: Severity;
  readonly text: string;
}

const tagged = /^\[(error|warn)\] (.*)$/;

/**
 * Reads perlier's stderr: each message starts with `[error]` or `[warn]`,
 * and untagged lines continue the message before them, as when B::Deparse
 * explains a failure over several lines.
 */
export function parseMessages(stderr: string): Message[] {
  const messages: { severity: Severity; text: string }[] = [];
  for (const line of stderr.split(/\r?\n/)) {
    const match = tagged.exec(line);
    const last = messages.at(-1);
    if (match !== null) {
      messages.push({ severity: match[1] === 'warn' ? Severity.warn : Severity.error, text: match[2] ?? '' });
    } else if (last !== undefined) {
      last.text += `\n${line}`;
    } else if (line.trim() !== '') {
      // Perl, not perlier, wrote this: a warning of the code's BEGIN
      // blocks, or why perlier did not start.
      messages.push({ severity: Severity.note, text: line });
    }
  }
  return messages.map(({ severity, text }) => ({ severity, text: text.trimEnd() }));
}
