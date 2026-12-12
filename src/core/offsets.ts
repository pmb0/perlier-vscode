/**
 * perlier counts range offsets in Unicode code points, VS Code in UTF-16
 * code units: a character outside the BMP is one code point but two units.
 */
export function toCodePointOffset(text: string, utf16Offset: number): number {
  const end = Math.min(Math.max(utf16Offset, 0), text.length);
  let codePoints = 0;
  for (let i = 0; i < end; i++) {
    codePoints++;
    if (isHighSurrogate(text.charCodeAt(i)) && i + 1 < end && isLowSurrogate(text.charCodeAt(i + 1))) {
      i++;
    }
  }
  return codePoints;
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}
