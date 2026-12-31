import { parseBuildfile } from '../parser';
import { validateDocument } from './rules';
import type { Diagnostic } from './types';

/** Auto-fix for safe syntactic mistakes (added 6 Dec 2026).
 *
 * Only three kinds of fix are ever applied, and only on buildfile syntax
 * lines — never inside `{ ... }` block contents (script/file text), and
 * never to anything semantic:
 *
 * - R01: several attribute groups on one line → merge into one group.
 * - R06: `#` comment with no space before it → insert one space.
 * - R27: spaces around `=` inside an attribute group → remove them
 *   (`[uid = 5]` → `[uid=5]`).
 *
 * Everything else (unknown attribute, wrong value, missing file, boot
 * order, sonames, …) is semantic and is left for the author. A fix
 * never changes a file path, a value, or a comment's text — only
 * whitespace and bracket grouping.
 */

/** Rule ids a Fix button / "Fix all" may touch. */
export const FIXABLE_RULE_IDS: ReadonlySet<string> = new Set([
  'R01',
  'R06',
  'R27',
]);

export function isFixable(diagnostic: Diagnostic): boolean {
  return FIXABLE_RULE_IDS.has(diagnostic.ruleId);
}

/** Split a physical line into code / whitespace-before-`#` / comment.
 *  The first `#` starts the comment, matching the tokenizer. */
function splitComment(line: string): {
  code: string;
  hashSpacing: string;
  comment: string | null;
} {
  const hash = line.indexOf('#');
  if (hash < 0) return { code: line, hashSpacing: '', comment: null };
  // Linear scan for the trailing space/tab run (a regex anchored at the
  // end can backtrack super-linearly on long whitespace runs).
  let codeEnd = hash;
  while (codeEnd > 0 && (line[codeEnd - 1] === ' ' || line[codeEnd - 1] === '\t')) {
    codeEnd--;
  }
  return {
    code: line.slice(0, codeEnd),
    hashSpacing: line.slice(codeEnd, hash),
    comment: line.slice(hash),
  };
}

/** Leading `[...]` groups of a code fragment: the whitespace prefix,
 *  each group's inner text, and the remainder (file spec). Returns null
 *  when the line does not start with a bracket group. */
function splitLeadingGroups(code: string): {
  prefix: string;
  groups: string[];
  rest: string;
} | null {
  // Linear scan equivalent to /^(\s*)((?:\[[^\]]*\]\s*)+)/ — the regex
  // form backtracks super-linearly on long runs of groups/whitespace.
  let i = 0;
  while (i < code.length && /\s/.test(code[i])) i++;
  const prefix = code.slice(0, i);
  const groups: string[] = [];
  while (code[i] === '[') {
    const close = code.indexOf(']', i + 1);
    if (close < 0) break;
    groups.push(code.slice(i + 1, close));
    i = close + 1;
    while (i < code.length && /\s/.test(code[i])) i++;
  }
  if (groups.length === 0) return null;
  return { prefix, groups, rest: code.slice(i) };
}

/** Rebuild a code fragment from a prefix, group contents and remainder. */
function rebuildCode(
  prefix: string,
  contents: string[],
  rest: string,
): string {
  const body = `${prefix}[${contents.join(' ')}]`;
  return rest === '' ? body : `${body} ${rest}`;
}

/** Merge several leading attribute groups into one (R01).
 *  `[uid=5] [gid=5] x` → `[uid=5 gid=5] x`. Empty groups (`[]`) carry
 *  nothing and are dropped by the merge. No-op otherwise. */
function mergeAttributeGroups(line: string): string {
  const { code, hashSpacing, comment } = splitComment(line);
  const split = splitLeadingGroups(code);
  if (!split || split.groups.length < 2) return line;
  const merged = split.groups
    .map((g) => g.trim())
    .filter((g) => g !== '')
    .join(' ');
  if (merged === '') return line;
  return rebuildCode(split.prefix, [merged], split.rest) +
    hashSpacing +
    (comment ?? '');
}

/** Drop whitespace adjacent to any `=` in one group, in linear time.
 *  Equivalent to removing whitespace around every `=`; the regex
 *  form backtracks
 *  super-linearly on long whitespace runs; whitespace not touching an
 *  `=` is kept exactly. */
function removeEqualsSpacing(group: string): string {
  let out = '';
  let pendingWhitespace = '';
  for (const ch of group) {
    if (/\s/.test(ch)) {
      pendingWhitespace += ch;
      continue;
    }
    // Buffered whitespace survives only between two non-`=` characters.
    if (ch !== '=' && !out.endsWith('=')) out += pendingWhitespace;
    pendingWhitespace = '';
    out += ch;
  }
  // Trailing whitespace: kept unless it followed an `=`.
  if (!out.endsWith('=')) out += pendingWhitespace;
  return out;
}

/** Remove spaces around `=` inside leading attribute groups (R27).
 *  `[uid = 5]` → `[uid=5]`. Only the groups are touched: `=` in the
 *  file spec (`boot = {`, `target=host`) and in comments is left alone.
 *  No-op when no group has a spaced `=`. */
function normalizeEqualsSpacing(line: string): string {
  const { code, hashSpacing, comment } = splitComment(line);
  const split = splitLeadingGroups(code);
  if (!split) return line;
  const normalized = split.groups.map(removeEqualsSpacing);
  if (normalized.join('|') === split.groups.join('|')) return line;
  // Keep each group separate — merging groups is the R01 fix, not this
  // one. A line with two groups stays two groups here.
  const body =
    split.prefix +
    normalized.map((g) => `[${g}]`).join(' ') +
    (split.rest === '' ? '' : ` ${split.rest}`);
  return body + hashSpacing + (comment ?? '');
}

/** Insert one space before `#` when it directly follows code (R06).
 *  `x#note` → `x #note`. No-op when there is already a space/tab, when
 *  `#` is at column 0 (a comment-only line), or when there is no `#`. */
function spaceBeforeComment(line: string): string {
  const hash = line.indexOf('#');
  if (hash <= 0) return line;
  const prev = line[hash - 1];
  if (prev === ' ' || prev === '\t') return line;
  return line.slice(0, hash) + ' ' + line.slice(hash);
}

/** The closing line of a `{ ... }` block with a tight `#`: `}#note`.
 *  Only a line that is exactly `}` plus a comment is syntax; anything
 *  else is left alone. */
const CLOSING_TIGHT_HASH = /^(\s*\})(#.*)$/;

function fixClosingLine(line: string): string {
  const m = CLOSING_TIGHT_HASH.exec(line);
  if (!m) return line;
  return `${m[1]} ${m[2]}`;
}

/** The full safe pipeline for one syntax line: normalize `=` spacing,
 *  merge groups, then space before `#` — in that order, so a line with
 *  several fixable issues comes out clean in one pass. */
function fixSyntaxLine(line: string): string {
  let out = normalizeEqualsSpacing(line);
  out = mergeAttributeGroups(out);
  out = spaceBeforeComment(out);
  return out;
}

function fixLineForRule(line: string, ruleId: string): string {
  switch (ruleId) {
    case 'R01':
      return mergeAttributeGroups(line);
    case 'R06':
      return spaceBeforeComment(line);
    case 'R27':
      return normalizeEqualsSpacing(line);
    default:
      return line;
  }
}

/** Apply the fix for one diagnostic to the source. Returns the source
 *  unchanged when the diagnostic is not fixable, its line is not found,
 *  or the transform is a no-op. */
export function applyFix(source: string, diagnostic: Diagnostic): string {
  if (!isFixable(diagnostic)) return source;
  const doc = parseBuildfile(source);
  const logical = doc.lines.find((l) => l.line === diagnostic.line);
  if (!logical) return source;
  const physical = source.split('\n');
  const firstIdx = logical.line - 1;
  const fixed = fixLineForRule(physical[firstIdx] ?? '', diagnostic.ruleId);
  if (fixed !== physical[firstIdx]) {
    physical[firstIdx] = fixed;
    return physical.join('\n');
  }
  // R06 on the closing `}` line of a block: the `#` lives there, not on
  // the opening line. Only the closing line itself is syntax; the script
  // contents between the braces are never touched.
  if (diagnostic.ruleId === 'R06' && logical.inInlineBlock) {
    const count = logical.raw.split('\n').length;
    const lastIdx = firstIdx + count - 1;
    const fixedLast = fixClosingLine(physical[lastIdx] ?? '');
    if (fixedLast !== physical[lastIdx]) {
      physical[lastIdx] = fixedLast;
      return physical.join('\n');
    }
  }
  return source;
}

export interface ApplyAllResult {
  /** The source after all safe fixes. */
  source: string;
  /** How many fixable diagnostics the input had. */
  fixedCount: number;
  /** How many fixable diagnostics remain after the fixes (0 when every
   *  fixable issue was resolved). */
  remainingFixable: number;
}

/** Apply every safe fix in the buildfile at once. Lines without a
 *  fixable diagnostic are left byte-identical, including `{ ... }`
 *  block contents. */
export function applyAllFixes(source: string): ApplyAllResult {
  const doc = parseBuildfile(source);
  const fixable = validateDocument(doc).filter(isFixable);
  if (fixable.length === 0) {
    return { source, fixedCount: 0, remainingFixable: 0 };
  }
  const linesToFix = new Set(fixable.map((d) => d.line));
  const physical = source.split('\n');
  for (const logical of doc.lines) {
    if (!linesToFix.has(logical.line)) continue;
    const idx = logical.line - 1;
    physical[idx] = fixSyntaxLine(physical[idx] ?? '');
    if (logical.inInlineBlock) {
      const count = logical.raw.split('\n').length;
      const lastIdx = idx + count - 1;
      physical[lastIdx] = fixClosingLine(physical[lastIdx] ?? '');
    }
  }
  const nextSource = physical.join('\n');
  const remaining = validateDocument(parseBuildfile(nextSource)).filter(
    isFixable,
  ).length;
  return { source: nextSource, fixedCount: fixable.length, remainingFixable: remaining };
}
