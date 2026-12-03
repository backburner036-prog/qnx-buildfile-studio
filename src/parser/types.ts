/** AST types for QNX buildfiles (mkifs grammar, QNX SDP 8.0).
 *
 * Verified grammar (QNX docs, mkifs Utilities Reference):
 *   each line is `[attributes] file_specification`, both optional;
 *   `#` starts a comment (must be preceded by a space);
 *   no backslash line continuation;
 *   attributes in one bracket group apply to that line's file, or — on a
 *   line of their own — to all subsequent files.
 */

export type AttributeKind = 'boolean' | 'value';

export interface BuildfileAttribute {
  /** Attribute name without +/- prefix, e.g. "script", "uid", "type". */
  name: string;
  kind: AttributeKind;
  /** '+' or '-' for boolean attributes; null for value attributes. */
  sign: '+' | '-' | null;
  /** Value for value attributes, e.g. "5" for uid=5; null otherwise. */
  value: string | null;
  /** Raw text as written, e.g. "+script" or "uid=5". */
  raw: string;
}

export type FileSpecKind = 'path' | 'mapped' | 'inline';

export interface FileSpec {
  kind: FileSpecKind;
  /** Target path inside the image. */
  targetPath: string;
  /** Host path for mapped specs (`target=host`); null otherwise. */
  hostPath: string | null;
  /** Inline contents for `target = { ... }` blocks; null otherwise. */
  inlineContents: string | null;
}

export interface BuildfileLine {
  /** 1-based line number of the first physical line (for diagnostics). */
  line: number;
  /** The line exactly as written (multi-line for `{ ... }` blocks). */
  raw: string;
  /** Attribute groups found on this line, in order. An empty array means
   *  the group was written as `[]` (flagged by validator rule R09). */
  attributeGroups: BuildfileAttribute[][];
  /** File specification on this line, if any. */
  fileSpec: FileSpec | null;
  /** Comment text after `#`, if any (without the `#`). */
  comment: string | null;
  /** True when `#` was NOT preceded by a space (validator rule R06). */
  commentNeedsSpace: boolean;
  /** True when this line is (part of) a multi-line `{ ... }` inline block. */
  inInlineBlock: boolean;
}

export interface BuildfileDocument {
  /** The full source text the document was parsed from. */
  source: string;
  lines: BuildfileLine[];
}
