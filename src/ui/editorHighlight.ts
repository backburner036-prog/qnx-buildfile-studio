/** Pure highlight + autocomplete logic for the buildfile editor.
 *
 * Kept dependency-free and React-free so it can be unit-tested with
 * vitest (no jsdom). The component in `Editor.tsx` only renders the
 * segments this module produces and wires the autocomplete dropdown.
 *
 * Highlight model per line (outside an inline `{ ... }` block):
 *   `[attr ...] file_spec  # comment`
 * - attribute names inside `[...]` known to mkifs → `attribute`
 *   (unknown names → `attrUnknown`, so typos stand out),
 * - the `=value` part of a value attribute → `attrValue`,
 * - `#` to end of line → `comment`,
 * - the file spec (`path` or `target=host`) → `fileSpec`,
 * - brackets / braces / `=` → `punct`.
 * Lines inside an inline block are script/file text, not buildfile
 * syntax, so the whole line is one `inline` segment.
 */

export type HighlightKind =
  | 'attribute'
  | 'attrUnknown'
  | 'attrValue'
  | 'comment'
  | 'fileSpec'
  | 'inline'
  | 'punct'
  | 'plain';

export interface HighlightSegment {
  text: string;
  kind: HighlightKind;
}

/** Attribute names mkifs accepts (QNX SDP 8.0, Utilities Reference).
 *  Duplicated here as a plain list so this module stays independent of
 *  the parser internals; the set must match `KNOWN_ATTRIBUTES` from the
 *  frozen parser API — the test below asserts that. */
export const ATTRIBUTE_NAMES: readonly string[] = [
  'autolink',
  'bigendian',
  'cd',
  'chain',
  'code',
  'compress',
  'data',
  'dperms',
  'filter',
  'followlink',
  'gid',
  'image',
  'keeplinked',
  'linker',
  'module',
  'optional',
  'perms',
  'physical',
  'prefix',
  'ram',
  'raw',
  'script',
  'search',
  'type',
  'uid',
  'virtual',
];

const KNOWN = new Set(ATTRIBUTE_NAMES);

const push = (
  out: HighlightSegment[],
  text: string,
  kind: HighlightKind,
): void => {
  if (text.length > 0) out.push({ text, kind });
};

/** Highlight one physical line. `inInlineBlock` is true when the line is
 *  inside a `{ ... }` inline block (its contents are script/file text). */
export function highlightLine(
  line: string,
  inInlineBlock: boolean,
): HighlightSegment[] {
  const out: HighlightSegment[] = [];
  if (inInlineBlock) {
    push(out, line, 'inline');
    return out;
  }

  // Split off the comment: the first `#` starts it.
  let code = line;
  let comment: string | null = null;
  const hash = line.indexOf('#');
  if (hash >= 0) {
    code = line.slice(0, hash);
    comment = line.slice(hash);
  }

  // Attribute groups lead the line: `[ ... ] [ ... ] file_spec`.
  let rest = code;
  let leadingWs = '';
  const ws = /^[ \t]*/.exec(rest);
  if (ws) {
    leadingWs = ws[0];
    rest = rest.slice(leadingWs.length);
  }
  push(out, leadingWs, 'plain');

  while (rest.startsWith('[')) {
    const close = rest.indexOf(']');
    if (close < 0) break; // Unterminated '[' — validator reports it;
    // leave it in the file spec so it is still visible.
    push(out, '[', 'punct');
    highlightGroup(out, rest.slice(1, close));
    push(out, ']', 'punct');
    rest = rest.slice(close + 1);
    const gap = /^[ \t]*/.exec(rest);
    if (gap) {
      push(out, gap[0], 'plain');
      rest = rest.slice(gap[0].length);
    }
  }

  highlightFileSpec(out, rest);
  if (comment !== null) push(out, comment, 'comment');
  return out;
}

/** Highlight the tokens inside one `[...]` group (without the brackets).
 *  Tokens are separated by whitespace. A comma separates two tokens only
 *  when what follows it is a known attribute name (e.g. `[uid=5,gid=5]`);
 *  otherwise the comma belongs to the value (`virtual=x86_64,multiboot`). */
function highlightGroup(out: HighlightSegment[], group: string): void {
  // Keep separators verbatim so segments reconstruct the line exactly.
  const parts = group.split(/([ \t]+)/);
  for (const part of parts) {
    if (part === '') continue;
    if (/^[ \t]+$/.test(part)) {
      push(out, part, 'plain');
      continue;
    }
    highlightToken(out, part);
  }
}

/** Highlight one attribute token, splitting at commas that start a new
 *  known attribute (see highlightGroup). */
function highlightToken(out: HighlightSegment[], token: string): void {
  let rest = token;
  while (rest !== '') {
    const comma = rest.indexOf(',');
    if (comma >= 0) {
      const suffix = rest.slice(comma + 1);
      const m = /^([+-]?)([A-Za-z0-9_]+)(=.*)?$/.exec(suffix);
      if (m && KNOWN.has(m[2])) {
        highlightSingleToken(out, rest.slice(0, comma));
        push(out, ',', 'plain');
        rest = suffix;
        continue;
      }
    }
    highlightSingleToken(out, rest);
    rest = '';
  }
}

/** Highlight a single attribute token: optional +/- prefix, name,
 *  optional =value. */
function highlightSingleToken(out: HighlightSegment[], token: string): void {
  const m = /^([+-]?)([A-Za-z0-9_]+)(=(.*))?$/.exec(token);
  if (!m) {
    push(out, token, 'attrUnknown');
    return;
  }
  const [, sign, name, , value] = m;
  if (sign) push(out, sign, 'punct');
  push(out, name, KNOWN.has(name) ? 'attribute' : 'attrUnknown');
  if (value !== undefined) {
    push(out, '=', 'punct');
    push(out, value, 'attrValue');
  }
}

/** Highlight the file-spec remainder (`path`, `target=host`, or `name = {`). */
function highlightFileSpec(out: HighlightSegment[], rest: string): void {
  if (rest === '') return;
  // Braces delimit an inline block: `boot = {` / `}`.
  const brace = rest.search(/[{}]/);
  if (brace >= 0) {
    highlightFileSpec(out, rest.slice(0, brace));
    push(out, rest[brace], 'punct');
    highlightFileSpec(out, rest.slice(brace + 1));
    return;
  }
  const eq = rest.indexOf('=');
  if (eq >= 0) {
    push(out, rest.slice(0, eq), 'fileSpec');
    push(out, '=', 'punct');
    push(out, rest.slice(eq + 1), 'fileSpec');
    return;
  }
  push(out, rest, 'fileSpec');
}

/** Highlight a whole source, tracking inline `{ ... }` blocks across lines.
 *  Brace tracking is a highlight heuristic (a `{` after `=` opens a block,
 *  a `}` closes it); the parser remains the source of truth for syntax. */
export function highlightSource(source: string): HighlightSegment[][] {
  const lines = source.split('\n');
  let inBlock = false;
  return lines.map((line) => {
    const segments = highlightLine(line, inBlock);
    if (!inBlock && /(^|[^#])\{/.test(line)) inBlock = true;
    if (inBlock && /(^|[^#])\}/.test(line)) inBlock = false;
    return segments;
  });
}

export interface AutocompleteState {
  /** The attribute-name fragment being typed (without +/- prefix). */
  prefix: string;
  /** Suggestions, filtered by prefix, alphabetical. */
  suggestions: string[];
  /** Index in `value` where the fragment starts (after +/-). */
  fragmentStart: number;
  /** Index in `value` where the fragment ends (== cursor). */
  fragmentEnd: number;
}

/** Attribute-name suggestions for the caret position, or null when the
 *  caret is not inside a `[...]` group typing an attribute name.
 *  Returns null after `=` (a value is being typed, not a name). */
export function getAttributeSuggestions(
  value: string,
  cursor: number,
): AutocompleteState | null {
  const before = value.slice(0, cursor);
  const open = before.lastIndexOf('[');
  if (open < 0) return null;
  // A `]` between `[` and the caret means the group already closed.
  if (before.indexOf(']', open) >= 0) return null;
  const inside = before.slice(open + 1);
  // Current token: after the last whitespace/comma inside the group.
  const sep = Math.max(inside.lastIndexOf(' '), inside.lastIndexOf('\t'), inside.lastIndexOf(','));
  const token = inside.slice(sep + 1);
  if (token.includes('=')) return null; // typing a value, not a name
  const sign = token.startsWith('+') || token.startsWith('-') ? token[0] : '';
  const prefix = token.slice(sign.length);
  if (!/^[A-Za-z0-9_]*$/.test(prefix)) return null;
  const fragmentStart = open + 1 + sep + 1 + sign.length;
  const lower = prefix.toLowerCase();
  const suggestions = ATTRIBUTE_NAMES.filter((name) =>
    name.startsWith(lower),
  );
  if (suggestions.length === 0) return null;
  return { prefix, suggestions, fragmentStart, fragmentEnd: cursor };
}

/** Replace the typed fragment with the chosen suggestion. */
export function applySuggestion(
  value: string,
  cursor: number,
  suggestion: string,
): { value: string; cursor: number } {
  const state = getAttributeSuggestions(value, cursor);
  if (!state) return { value, cursor };
  const next =
    value.slice(0, state.fragmentStart) +
    suggestion +
    value.slice(state.fragmentEnd);
  return { value: next, cursor: state.fragmentStart + suggestion.length };
}
