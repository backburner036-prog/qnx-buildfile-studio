import { attributeKind } from './attributes';
import { tokenizeLine } from './tokenizer';
import type {
  BuildfileAttribute,
  BuildfileDocument,
  BuildfileLine,
  FileSpec,
} from './types';

/** Parse one attribute token as written, e.g. `+script`, `-compress`,
 *  `uid=5`, `virtual=x86_64,multiboot`, or a bare name like `perms`. */
export function parseAttributeToken(raw: string): BuildfileAttribute {
  let sign: '+' | '-' | null = null;
  let rest = raw;
  if (rest.startsWith('+') || rest.startsWith('-')) {
    sign = rest[0] as '+' | '-';
    rest = rest.slice(1);
  }
  const eq = rest.indexOf('=');
  if (eq >= 0) {
    return {
      name: rest.slice(0, eq),
      kind: 'value',
      sign,
      value: rest.slice(eq + 1),
      raw,
    };
  }
  return { name: rest, kind: 'boolean', sign, value: null, raw };
}

/** Parse the file-specification text of one (logical) line.
 *  Forms: `path`, `target_path=host_path`, `target_path = { contents }`. */
export function parseFileSpec(
  fileSpecRaw: string,
  inlineContents: string | null,
): FileSpec | null {
  const text = fileSpecRaw.trim();
  if (text === '' && inlineContents === null) return null;

  if (inlineContents !== null) {
    // `target = { ... }` — the target is whatever precedes the `{`.
    const brace = text.indexOf('{');
    let target = brace >= 0 ? text.slice(0, brace).trim() : text;
    if (target.endsWith('=')) target = target.slice(0, -1).trim();
    return {
      kind: 'inline',
      targetPath: target,
      hostPath: null,
      inlineContents,
    };
  }

  const eq = text.indexOf('=');
  if (eq >= 0) {
    return {
      kind: 'mapped',
      targetPath: text.slice(0, eq).trim(),
      hostPath: text.slice(eq + 1).trim(),
      inlineContents: null,
    };
  }
  if (text === '') return null;
  return {
    kind: 'path',
    targetPath: text,
    hostPath: null,
    inlineContents: null,
  };
}

function countChar(text: string, ch: string): number {
  let n = 0;
  for (const c of text) if (c === ch) n += 1;
  return n;
}

/** Parse a whole buildfile into a document of logical lines.
 *
 * Multi-line `{ ... }` blocks are joined into one logical line whose
 * `line` is the opening line number. Inside a block, only a line that is
 * exactly `}` (modulo whitespace/comment) closes the block — braces inside
 * block contents (e.g. `${VAR}` in a script) are not counted, matching
 * canonical buildfile style.
 */
export function parseBuildfile(source: string): BuildfileDocument {
  const physicalLines = source.split(/\r?\n/);
  // A trailing newline terminates the last line; it is not an extra line.
  if (source.endsWith('\n') && physicalLines.length > 1) {
    physicalLines.pop();
  }
  const lines: BuildfileLine[] = [];

  let inBlock = false;
  let blockLines: string[] = [];
  let blockStart = 1;

  /** Flush the accumulated `{ ... }` block as one logical line.
   *
   *  `terminated` is true when the block was closed by a `}` line, false
   *  at EOF (unterminated — kept as one line so the validator can report
   *  it instead of the parser crashing).
   *
   *  Inline contents run from just after `{` on the opening line's code
   *  (a trailing comment there stays a comment, it does not leak into the
   *  contents) through the lines before the closing `}` line — or to EOF
   *  for unterminated blocks, so their contents are not silently lost.
   *  The recorded comment is the closing line's when it has one, else
   *  the opening line's. */
  const flushBlock = (terminated: boolean): void => {
    const joined = blockLines.join('\n');
    const first = tokenizeLine(blockLines[0], false);
    const last = tokenizeLine(blockLines[blockLines.length - 1], false);
    const firstBrace = first.code.indexOf('{');
    const head = firstBrace >= 0 ? first.code.slice(firstBrace + 1) : '';
    const bodyLines = terminated ? blockLines.slice(1, -1) : blockLines.slice(1);
    const inlineContents = [head, ...bodyLines].join('\n');
    const attributeGroups = first.groups.map((group) =>
      group
        .trim()
        .split(/\s+/)
        .filter((token) => token !== '')
        .map(parseAttributeToken),
    );
    lines.push({
      line: blockStart,
      raw: joined,
      attributeGroups,
      fileSpec: parseFileSpec(first.fileSpecRaw, inlineContents),
      comment: last.comment ?? first.comment,
      commentNeedsSpace: first.commentNeedsSpace || last.commentNeedsSpace,
      inInlineBlock: true,
    });
    blockLines = [];
    inBlock = false;
  };

  physicalLines.forEach((physical, index) => {
    const lineNo = index + 1;

    if (inBlock) {
      blockLines.push(physical);
      const tok = tokenizeLine(physical, false);
      if (tok.code.trim() === '}') flushBlock(true);
      return;
    }

    const tok = tokenizeLine(physical, false);
    const opens =
      countChar(tok.code, '{') - countChar(tok.code, '}');
    if (opens > 0) {
      // A `{ ... }` block starts here; accumulate until the `}` line.
      inBlock = true;
      blockStart = lineNo;
      blockLines = [physical];
      return;
    }

    // Single-line inline block: `target = { contents }` opens and closes
    // on the same line (balanced braces, `=` right before the `{`).
    // A brace inside a host path (`target=/x/{y}`) is not an inline
    // block — the text before `{` must end with `=`.
    const spec = tok.fileSpecRaw;
    const braceOpen = spec.indexOf('{');
    const braceClose =
      braceOpen >= 0 ? spec.indexOf('}', braceOpen + 1) : -1;
    const beforeBrace = braceOpen >= 0 ? spec.slice(0, braceOpen).trim() : '';
    if (braceOpen >= 0 && braceClose > braceOpen && beforeBrace.endsWith('=')) {
      const attributeGroups = tok.groups.map((group) =>
        group
          .trim()
          .split(/\s+/)
          .filter((token) => token !== '')
          .map(parseAttributeToken),
      );
      lines.push({
        line: lineNo,
        raw: physical,
        attributeGroups,
        fileSpec: parseFileSpec(
          spec.slice(0, braceOpen),
          spec.slice(braceOpen + 1, braceClose),
        ),
        comment: tok.comment,
        commentNeedsSpace: tok.commentNeedsSpace,
        inInlineBlock: false,
      });
      return;
    }

    const attributeGroups = tok.groups.map((group) =>
      group
        .trim()
        .split(/\s+/)
        .filter((token) => token !== '')
        .map(parseAttributeToken),
    );
    lines.push({
      line: lineNo,
      raw: physical,
      attributeGroups,
      fileSpec: parseFileSpec(tok.fileSpecRaw, null),
      comment: tok.comment,
      commentNeedsSpace: tok.commentNeedsSpace,
      inInlineBlock: false,
    });
  });

  // Unterminated block at EOF — keep it as one logical line anyway so the
  // validator can report it instead of the parser crashing.
  if (inBlock) flushBlock(false);

  return { source, lines };
}

/** Convenience: the declared kind of an attribute name. */
export { attributeKind };
