/** Pure logic for the image visualizer: turn a parsed buildfile document
 *  into a grouped image tree (bootstrap vs. the rest) plus counts.
 *
 *  ASSUMPTIONS — bootstrap vs. rest (documented here because mkifs itself
 *  does not label files this way; the split is a UI judgement call):
 *    - bootstrap = the files the kernel needs before anything else can
 *      run: the `boot` image (carries a `virtual` attribute), the `init`
 *      script (carries `+script`), any file whose target is `boot` or
 *      `init`, and kernel/startup binaries named `startup-*` / `procnto*`.
 *    - rest = every other file in the image (libraries, drivers, shells,
 *      inline files such as hello.sh — an inline file is baked into the
 *      image, but it is still just a regular file, not bootstrap).
 *
 *  ATTRIBUTE CARRY-FORWARD — the parser records only the attributes
 *  written on each line, but mkifs grammar says a bracket group on a line
 *  of its own applies to all subsequent files. So a standalone attribute
 *  line is carried forward here: its attributes apply to every following
 *  file until another standalone group replaces them; attributes written
 *  on the file's own line win over carried ones with the same name.
 *
 *  SIZE — host file sizes are NOT available in the browser, so no size is
 *  ever invented here. The summary reports file counts and a per-group
 *  breakdown only; the UI labels the gap explicitly (size estimates
 *  need the host files, via the --analyze companion script). */
import type { BuildfileAttribute, BuildfileDocument } from '../parser';

export type ImageGroup = 'bootstrap' | 'rest';

export interface ImageEntry {
  /** Target path inside the image. */
  targetPath: string;
  /** Host path for mapped specs (`target=host`); null otherwise. */
  hostPath: string | null;
  /** 'path' | 'mapped' | 'inline', as parsed. */
  kind: 'path' | 'mapped' | 'inline';
  /** 1-based line number of the file in the buildfile. */
  line: number;
  /** Value of the `perms` attribute, e.g. "0755"; null when not set. */
  perms: string | null;
  /** Value of the `uid` attribute; null when not set. */
  uid: string | null;
  /** Value of the `gid` attribute; null when not set. */
  gid: string | null;
  /** True when the file carries the `+script` attribute. */
  isScript: boolean;
  /** True when the file is an inline `{ ... }` block. */
  isInline: boolean;
  group: ImageGroup;
}

export interface ImageSummary {
  /** Total files in the image. */
  total: number;
  bootstrapCount: number;
  restCount: number;
  inlineCount: number;
  mappedCount: number;
  pathCount: number;
  scriptCount: number;
}

export interface ImageTree {
  bootstrap: ImageEntry[];
  rest: ImageEntry[];
  summary: ImageSummary;
}

function valueOf(
  attrs: BuildfileAttribute[],
  name: string,
): string | null {
  const attr = attrs.find((a) => a.name === name);
  return attr?.value ?? null;
}

function hasBoolean(
  attrs: BuildfileAttribute[],
  name: string,
  sign: '+' | '-',
): boolean {
  return attrs.some(
    (a) => a.name === name && a.kind === 'boolean' && a.sign === sign,
  );
}

/** Bootstrap test — see the module docstring for the reasoning. */
export function isBootstrapFile(
  attrs: BuildfileAttribute[],
  targetPath: string,
): boolean {
  if (hasBoolean(attrs, 'script', '+')) return true;
  if (valueOf(attrs, 'virtual') !== null) return true;
  const base = targetPath.split('/').pop() ?? targetPath;
  if (base === 'boot' || base === 'init') return true;
  if (base.startsWith('startup-') || base.startsWith('procnto')) return true;
  return false;
}

/** Build the grouped image tree from a parsed document. */
export function buildImageTree(doc: BuildfileDocument): ImageTree {
  const bootstrap: ImageEntry[] = [];
  const rest: ImageEntry[] = [];

  // Attributes from standalone lines, carried forward to later files.
  let carried: BuildfileAttribute[] = [];

  for (const line of doc.lines) {
    const own = line.attributeGroups.flat();
    if (line.fileSpec === null) {
      // Standalone attribute line: replaces the carried set (mkifs: the
      // group applies to all subsequent files).
      if (own.length > 0) carried = own;
      continue;
    }
    // Own attributes win over carried ones with the same name.
    const carriedNames = new Set(own.map((a) => a.name));
    const effective = [
      ...carried.filter((a) => !carriedNames.has(a.name)),
      ...own,
    ];
    const spec = line.fileSpec;
    const entry: ImageEntry = {
      targetPath: spec.targetPath,
      hostPath: spec.hostPath,
      kind: spec.kind,
      line: line.line,
      perms: valueOf(effective, 'perms'),
      uid: valueOf(effective, 'uid'),
      gid: valueOf(effective, 'gid'),
      isScript: hasBoolean(effective, 'script', '+'),
      isInline: spec.kind === 'inline',
      group: isBootstrapFile(effective, spec.targetPath)
        ? 'bootstrap'
        : 'rest',
    };
    if (entry.group === 'bootstrap') bootstrap.push(entry);
    else rest.push(entry);
  }

  const all = [...bootstrap, ...rest];
  const summary: ImageSummary = {
    total: all.length,
    bootstrapCount: bootstrap.length,
    restCount: rest.length,
    inlineCount: all.filter((e) => e.kind === 'inline').length,
    mappedCount: all.filter((e) => e.kind === 'mapped').length,
    pathCount: all.filter((e) => e.kind === 'path').length,
    scriptCount: all.filter((e) => e.isScript).length,
  };
  return { bootstrap, rest, summary };
}
