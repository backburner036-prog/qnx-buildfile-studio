/** Line-level tokenizer for QNX buildfiles.
 *
 * Splits one physical line into: attribute groups (`[...]`), the remaining
 * file-specification text, and the `#` comment. Lines inside a `{ ... }`
 * inline block are passed through verbatim — their contents are script or
 * file text, not buildfile syntax.
 */

export interface TokenizedLine {
  /** Raw contents of each `[...]` group found, in order. */
  groups: string[];
  /** The code part of the line (before any `#` comment). */
  code: string;
  /** Text after the first `#`, if any (without the `#`). */
  comment: string | null;
  /** True when `#` was NOT preceded by a space (and not at column 0).
   *  The mkifs docs require a space between a command and the `#`. */
  commentNeedsSpace: boolean;
  /** Remainder after attribute groups are removed (the file spec text). */
  fileSpecRaw: string;
}

export function tokenizeLine(raw: string, inInlineBlock: boolean): TokenizedLine {
  if (inInlineBlock) {
    return {
      groups: [],
      code: raw,
      comment: null,
      commentNeedsSpace: false,
      fileSpecRaw: raw,
    };
  }

  // Split off the comment: the first `#` starts it.
  let code = raw;
  let comment: string | null = null;
  let commentNeedsSpace = false;
  const hash = raw.indexOf('#');
  if (hash >= 0) {
    code = raw.slice(0, hash);
    comment = raw.slice(hash + 1).trim();
    commentNeedsSpace =
      hash > 0 && raw[hash - 1] !== ' ' && raw[hash - 1] !== '\t';
  }

  // Attribute groups lead the line: `[ ... ] [ ... ] file_spec`.
  const groups: string[] = [];
  let rest = code.trimStart();
  while (rest.startsWith('[')) {
    const close = rest.indexOf(']');
    if (close < 0) break; // Unterminated '[' — leave it in the file spec;
    // the validator reports it via the unknown/malformed path.
    groups.push(rest.slice(1, close));
    rest = rest.slice(close + 1).trimStart();
  }

  return {
    groups,
    code,
    comment,
    commentNeedsSpace,
    // Trailing whitespace before a `#` (or end of line) is not part of
    // the file spec: `sh # x` must tokenize to `sh`, not `sh `.
    fileSpecRaw: rest.trim(),
  };
}
