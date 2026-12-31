import { attributeKind, tokenizeLine } from '../parser';
import type { BuildfileDocument } from '../parser';
import type { Diagnostic, ValidateOptions } from './types';

type Rule = (
  doc: BuildfileDocument,
  options: ValidateOptions,
) => Diagnostic[];

function diag(
  ruleId: string,
  severity: Diagnostic['severity'],
  line: number,
  message: string,
  why: string,
  fix: string,
): Diagnostic {
  return { ruleId, severity, line, message, why, fix };
}

/** R01 — several attribute tokens must share ONE bracket group.
 *  `[uid=5 gid=5]` is correct; `[uid=5] [gid=5]` is not. */
const ruleMultipleGroups: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    if (line.attributeGroups.length > 1) {
      out.push(
        diag(
          'R01',
          'error',
          line.line,
          'Multiple attribute groups on one line',
          'mkifs reads attributes from a single pair of square brackets per line; a second group is not part of the same attribute set.',
          'Merge all attributes into one bracket group, e.g. [uid=5 gid=5] instead of [uid=5] [gid=5].',
        ),
      );
    }
  }
  return out;
};

/** R02 — attribute name is not in the mkifs set (QNX SDP 8.0). */
const ruleUnknownAttribute: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    for (const group of line.attributeGroups) {
      for (const attr of group) {
        if (attr.name !== '' && attributeKind(attr.name) === 'unknown') {
          out.push(
            diag(
              'R02',
              'error',
              line.line,
              `Unknown attribute "${attr.name}"`,
              'mkifs defines 26 attributes; an unknown name is a typo or an attribute from a different tool (mkefs/mkqnx6fsimg have different sets).',
              'Check the spelling against the mkifs attribute list, or remove the attribute.',
            ),
          );
        }
      }
    }
  }
  return out;
};

/** R03 — boolean attribute written with a value, or value attribute
 *  written bare: `[+script=x]` and `[perms]` are both wrong. */
const ruleBooleanValueMisuse: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    for (const group of line.attributeGroups) {
      for (const attr of group) {
        const expected = attributeKind(attr.name);
        if (expected === 'boolean' && attr.value !== null) {
          out.push(
            diag(
              'R03',
              'error',
              line.line,
              `Boolean attribute "${attr.name}" must not have a value`,
              'Boolean attributes only take a + or - prefix; a value after = is not valid mkifs syntax.',
              `Write [${attr.sign ?? '+'}${attr.name}] with no =value.`,
            ),
          );
        }
        if (expected === 'value' && attr.value === null) {
          out.push(
            diag(
              'R03',
              'error',
              line.line,
              `Value attribute "${attr.name}" needs a value`,
              'Value attributes are written name=value; a bare name leaves mkifs with nothing to apply.',
              `Write [${attr.name}=...] with a value, e.g. [perms=0755].`,
            ),
          );
        }
      }
    }
  }
  return out;
};

/** R04 — value attribute with an empty value: `type=`, `uid=`, `perms=`. */
const ruleEmptyValue: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    for (const group of line.attributeGroups) {
      for (const attr of group) {
        if (attr.kind === 'value' && attr.value === '') {
          out.push(
            diag(
              'R04',
              'error',
              line.line,
              `Attribute "${attr.name}=" has no value`,
              'An empty value is not a valid setting and mkifs cannot guess what was meant.',
              `Give ${attr.name} a value, or remove the attribute.`,
            ),
          );
        }
      }
    }
  }
  return out;
};

/** R05 — `+script` on something that is clearly not a script (heuristic).
 *  Canonical use is an inline script block (`[+script] init = { ... }`)
 *  or a script file. A library/object file is neither. Warning, not error:
 *  the rule is a heuristic and the author may know better. */
const NON_SCRIPT_SUFFIX = /\.(so|o|a|dll)(\.\d+)*$/;

const ruleScriptOnNonScript: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    const hasScript = line.attributeGroups.some((group) =>
      group.some((attr) => attr.name === 'script' && attr.sign === '+'),
    );
    if (!hasScript || !line.fileSpec) continue;
    if (line.fileSpec.kind === 'inline') continue;
    const target = line.fileSpec.targetPath;
    if (NON_SCRIPT_SUFFIX.test(target)) {
      out.push(
        diag(
          'R05',
          'warning',
          line.line,
          `"+script" applied to "${target}", which looks like a binary, not a script`,
          '+script marks a file as part of the boot script; applying it to a library or object file is almost always a mistake.',
          'Remove +script, or apply it to the init script block / a real script file instead.',
        ),
      );
    }
  }
  return out;
};

/** R06 — `#` comment not preceded by a space. The mkifs docs require a
 *  space between a buildfile command and the `#`. */
const ruleCommentNeedsSpace: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    if (line.commentNeedsSpace) {
      out.push(
        diag(
          'R06',
          'error',
          line.line,
          'Comment "#" must be preceded by a space',
          'mkifs requires a space between a buildfile command and the pound sign; without it the line may not parse as intended.',
          'Add a space before #, e.g. "libc.so.1 # the C library".',
        ),
      );
    }
  }
  return out;
};

/** R07 — referenced host file not found. Only runs when the caller
 *  supplies a `fileExists` resolver (Node/CLI); skipped in the browser. */
const ruleFileNotFound: Rule = (doc, options) => {
  const out: Diagnostic[] = [];
  const fileExists = options.fileExists;
  if (!fileExists) return out;
  for (const line of doc.lines) {
    const spec = line.fileSpec;
    if (!spec || spec.kind === 'inline') continue;
    const hostPath = spec.kind === 'mapped' ? spec.hostPath : spec.targetPath;
    if (hostPath && !fileExists(hostPath)) {
      out.push(
        diag(
          'R07',
          'error',
          line.line,
          `Host file not found: "${hostPath}"`,
          'mkifs searches MKIFS_PATH and the ${QNX_TARGET}/${PROCESSOR}/... paths for files in the buildfile; a missing file fails the build.',
          'Check the spelling/path, add a [search=...] attribute, set MKIFS_PATH, or use an absolute host path.',
        ),
      );
    }
  }
  return out;
};

/** R08 — backslash line continuation. mkifs does not support it. */
const ruleBackslashContinuation: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    if (line.inInlineBlock) continue;
    const physical = line.raw.split('\n');
    physical.forEach((part, index) => {
      if (part.trimEnd().endsWith('\\')) {
        out.push(
          diag(
            'R08',
            'error',
            line.line + index,
            'Backslash line continuation is not supported',
            'You cannot use a backslash (\\) to break long lines into smaller pieces in a buildfile.',
            'Keep the entry on one line, or split it into several entries.',
          ),
        );
      }
    });
  }
  return out;
};

/** R09 — empty attribute brackets `[]`. */
const ruleEmptyBrackets: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    if (line.attributeGroups.some((group) => group.length === 0)) {
      out.push(
        diag(
          'R09',
          'error',
          line.line,
          'Empty attribute brackets "[]"',
          'An empty bracket group carries no attributes and is a leftover or typo.',
          'Remove the empty [] or fill it with attributes.',
        ),
      );
    }
  }
  return out;
};

/** R10 — same attribute twice in one group with different values/signs,
 *  e.g. `[uid=1 uid=2]` or `[+compress -compress]`. */
const ruleConflictingDuplicate: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    for (const group of line.attributeGroups) {
      const seen = new Map<string, string>();
      for (const attr of group) {
        if (attr.name === '') continue;
        const key = `${attr.sign ?? ''}${attr.name}=${attr.value ?? ''}`;
        const prev = seen.get(attr.name);
        if (prev !== undefined && prev !== key) {
          out.push(
            diag(
              'R10',
              'error',
              line.line,
              `Conflicting duplicate attribute "${attr.name}" in one group`,
              'Two different settings for the same attribute in one bracket group contradict each other; which one mkifs applies is not something to rely on.',
              'Keep only one setting for the attribute.',
            ),
          );
          break;
        }
        seen.set(attr.name, key);
      }
    }
  }
  return out;
};

/** R11 — uid is not `*` and not a number in the QNX uid_t range
 *  (0–4294967295, 32-bit unsigned). Non-numeric or out-of-range ids
 *  cannot be stored in the image. */
const MAX_ID = 4294967295;

function isValidId(value: string): boolean {
  if (value === '*') return true;
  if (!/^\d+$/.test(value)) return false;
  const digits = value.replace(/^0+/, '') || '0';
  if (digits.length > 10) return false;
  return Number(digits) <= MAX_ID;
}

function ruleIdRange(name: 'uid' | 'gid', ruleId: 'R11' | 'R12'): Rule {
  return (doc) => {
    const out: Diagnostic[] = [];
    for (const line of doc.lines) {
      for (const group of line.attributeGroups) {
        for (const attr of group) {
          if (attr.name !== name || attr.value === null || attr.value === '') {
            continue;
          }
          if (!isValidId(attr.value)) {
            out.push(
              diag(
                ruleId,
                'error',
                line.line,
                `Invalid ${name} "${attr.value}"`,
                `${name} must be a number from 0 to ${MAX_ID}, or * to take the id from the host file; anything else cannot be stored in the image.`,
                `Write [${name}=0] .. [${name}=${MAX_ID}], or [${name}=*].`,
              ),
            );
          }
        }
      }
    }
    return out;
  };
}

const ruleUidRange = ruleIdRange('uid', 'R11');
const ruleGidRange = ruleIdRange('gid', 'R12');

/** R13 — perms/dperms is not `*`, not a 3–4 digit octal number, and not
 *  a symbolic mode string ([who]op perms, comma-separated). mkifs
 *  accepts a chmod-style number, `*` (host permissions), or a symbolic
 *  mode like `u=rwx,go=rx`; anything else (e.g. `888`, `rwxr-xr-x`)
 *  is not a mode mkifs understands. */
const SYMBOLIC_MODE =
  /^([ugoa]*[-+=][rwxstg]+)(,([ugoa]*[-+=][rwxstg]+))*$/;

const rulePermsOctal: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    for (const group of line.attributeGroups) {
      for (const attr of group) {
        if (
          (attr.name !== 'perms' && attr.name !== 'dperms') ||
          attr.value === null ||
          attr.value === ''
        ) {
          continue;
        }
        const value = attr.value;
        const ok =
          value === '*' ||
          /^[0-7]{3,4}$/.test(value) ||
          SYMBOLIC_MODE.test(value);
        if (!ok) {
          out.push(
            diag(
              'R13',
              'error',
              line.line,
              `Invalid ${attr.name} "${value}"`,
              `${attr.name} must be a 3- or 4-digit octal number (e.g. 0755), * for the host file's permissions, or a symbolic mode like u=rwx,go=rx.`,
              `Write [${attr.name}=0755], [${attr.name}=*], or a symbolic mode such as [${attr.name}=u=rwx,go=rx].`,
            ),
          );
        }
      }
    }
  }
  return out;
};

/** R14 — type= is not one of the four mkifs file types
 *  (QNX SDP 8.0 mkifs reference): link, fifo, file, dir. */
const KNOWN_TYPES: ReadonlySet<string> = new Set([
  'link',
  'fifo',
  'file',
  'dir',
]);

const ruleTypeValue: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    for (const group of line.attributeGroups) {
      for (const attr of group) {
        if (attr.name !== 'type' || attr.value === null || attr.value === '') {
          continue;
        }
        if (!KNOWN_TYPES.has(attr.value)) {
          out.push(
            diag(
              'R14',
              'error',
              line.line,
              `Unknown file type "${attr.value}"`,
              'mkifs only knows four file types: link (symbolic link), fifo (named pipe), file (regular file, the default) and dir (directory).',
              'Write [type=link], [type=fifo], [type=file] or [type=dir].',
            ),
          );
        }
      }
    }
  }
  return out;
};

/** R15 — `{ ... }` inline block never closed by a `}`.
 *  The parser keeps an unterminated block as one logical line (so the
 *  validator can report it instead of crashing); a terminated block's
 *  last physical line is exactly `}` (modulo comment), and a complete
 *  single-line block ends with `}` on the same line. A lone opener
 *  such as `boot = {` has neither, so it is unterminated too. */
const ruleUnterminatedBlock: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    if (!line.inInlineBlock) continue;
    const physical = line.raw.split('\n');
    const last = tokenizeLine(physical[physical.length - 1], false);
    const closed =
      physical.length >= 2
        ? last.code.trim() === '}'
        : last.code.trim().endsWith('}');
    if (!closed) {
      out.push(
        diag(
          'R15',
          'error',
          line.line,
          'Inline block opened here is never closed',
          'An inline file or script block must end with a line containing only }. Without it mkifs swallows the rest of the buildfile into the block.',
          'Add a closing } on its own line at the end of the block.',
        ),
      );
    }
  }
  return out;
};

/** R16 — the buildfile contains no files at all (empty, or only
 *  comments / attribute-only lines). mkifs would build an empty image. */
const ruleNoFiles: Rule = (doc) => {
  const hasFile = doc.lines.some((line) => line.fileSpec !== null);
  if (hasFile) return [];
  return [
    diag(
      'R16',
      'error',
      1,
      'Buildfile contains no files',
      'A buildfile with no file entries produces an empty image with nothing to boot or run.',
      'Add at least one file entry, e.g. a boot block, an init script and the libraries it needs.',
    ),
  ];
};

/** R17 — `+script` on a line of its own. Attributes on their own line
 *  apply to ALL subsequent files, so this marks every file after it
 *  as part of the boot script. Warning: the author may have meant to
 *  scope it, but the usual intent is a single script file. */
const ruleScriptAlone: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    if (line.fileSpec !== null) continue;
    const hasScript = line.attributeGroups.some((group) =>
      group.some((attr) => attr.name === 'script' && attr.sign === '+'),
    );
    if (hasScript) {
      out.push(
        diag(
          'R17',
          'warning',
          line.line,
          '"+script" on its own line applies to every following file',
          'An attribute on a line by itself modifies all subsequent files, so every file after this line would be treated as part of the boot script.',
          'Move +script onto the same line as the script file, e.g. [+script] init = { ... }.',
        ),
      );
    }
  }
  return out;
};

/** R18 — the same target path is listed twice. mkifs reports an error
 *  for duplicate entries (unless the +dupignore attribute is in effect,
 *  which this validator's attribute set does not include). */
const ruleDuplicateTarget: Rule = (doc) => {
  const out: Diagnostic[] = [];
  const seen = new Set<string>();
  for (const line of doc.lines) {
    const spec = line.fileSpec;
    if (!spec) continue;
    if (seen.has(spec.targetPath)) {
      out.push(
        diag(
          'R18',
          'error',
          line.line,
          `Duplicate target path "${spec.targetPath}"`,
          'Two entries for the same target path contradict each other; mkifs refuses to build an image with duplicate entries.',
          'Keep only one entry for this target path, or give the second file a different target.',
        ),
      );
    } else {
      seen.add(spec.targetPath);
    }
  }
  return out;
};

/** R19 — a `+script` inline block with no commands in it. An empty
 *  boot script runs nothing; the block is almost certainly a leftover
 *  or a paste that lost its body. */
const ruleEmptyScriptBlock: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    const spec = line.fileSpec;
    if (!spec || spec.kind !== 'inline') continue;
    const hasScript = line.attributeGroups.some((group) =>
      group.some((attr) => attr.name === 'script' && attr.sign === '+'),
    );
    if (hasScript && (spec.inlineContents ?? '').trim() === '') {
      out.push(
        diag(
          'R19',
          'error',
          line.line,
          `"+script" block "${spec.targetPath}" is empty`,
          'A script file with no commands does nothing at boot; the script body is probably missing.',
          'Add the boot commands inside the { ... } block, or remove the empty script.',
        ),
      );
    }
  }
  return out;
};

/** R20 — mapped spec with an empty host path (`target=`). */
const ruleEmptyHostPath: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    const spec = line.fileSpec;
    if (spec && spec.kind === 'mapped' && spec.hostPath === '') {
      out.push(
        diag(
          'R20',
          'error',
          line.line,
          `Mapped file "${spec.targetPath}" has no host path`,
          'A target=host mapping needs a host file to copy; with nothing after the = mkifs has nothing to put in the image.',
          `Write ${spec.targetPath}=<host path>, or drop the = and list the file by name.`,
        ),
      );
    }
  }
  return out;
};

/** R21 — mapped spec with an empty target path (`= host`). */
const ruleEmptyTargetPath: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    const spec = line.fileSpec;
    if (spec && spec.kind === 'mapped' && spec.targetPath === '') {
      out.push(
        diag(
          'R21',
          'error',
          line.line,
          'Mapped file has no target path',
          'A target=host mapping needs a target path in the image; with nothing before the = mkifs does not know where to put the file.',
          `Write <target path>=${spec.hostPath ?? '<host path>'}.`,
        ),
      );
    }
  }
  return out;
};

/** R22 — `type=link` without a target=host mapping. A link entry must
 *  say what it points at (`[type=link] mylink=/real/path`); a bare
 *  path has no link target. */
const ruleLinkNeedsMapping: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    const spec = line.fileSpec;
    if (!spec) continue;
    const isLink = line.attributeGroups.some((group) =>
      group.some((attr) => attr.name === 'type' && attr.value === 'link'),
    );
    if (isLink && spec.kind !== 'mapped') {
      out.push(
        diag(
          'R22',
          'error',
          line.line,
          `Symbolic link "${spec.targetPath}" has no link target`,
          'A [type=link] entry creates a symbolic link, which needs a target to point at; a plain path or inline contents cannot be a link target.',
          `Write [type=link] ${spec.targetPath}=<path the link points to>.`,
        ),
      );
    }
  }
  return out;
};

/** R23 — virtual= names an unknown CPU type or bootfile. Format
 *  (QNX SDP 8.0 mkifs reference): virtual=[cpu,]bootfile [filter_args];
 *  bootfiles are binary, bios, elf, kpi, multiboot, raw, srec, uefi.
 *  Only the first whitespace-separated token is checked (the rest is
 *  filter arguments). */
const KNOWN_CPUS: ReadonlySet<string> = new Set([
  'aarch64le',
  'armle',
  'ppcbe',
  'x86',
  'x86_64',
]);

const KNOWN_BOOTFILES: ReadonlySet<string> = new Set([
  'binary',
  'bios',
  'elf',
  'kpi',
  'multiboot',
  'raw',
  'srec',
  'uefi',
]);

const ruleVirtualValue: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    for (const group of line.attributeGroups) {
      for (const attr of group) {
        if (attr.name !== 'virtual' || attr.value === null || attr.value === '') {
          continue;
        }
        // Strip surrounding quotes with a linear scan; the regex form
        // (/^"+|"+$/g) backtracks super-linearly on long quote runs.
        const rawToken = attr.value.split(/\s+/)[0];
        let tokenStart = 0;
        let tokenEnd = rawToken.length;
        while (tokenStart < tokenEnd && rawToken[tokenStart] === '"') {
          tokenStart++;
        }
        while (tokenEnd > tokenStart && rawToken[tokenEnd - 1] === '"') {
          tokenEnd--;
        }
        const firstToken = rawToken.slice(tokenStart, tokenEnd);
        const parts = firstToken.split(/[,/]/);
        const bootfile = parts.length > 1 ? parts[1] : parts[0];
        const cpu = parts.length > 1 ? parts[0] : null;
        if (cpu !== null && !KNOWN_CPUS.has(cpu)) {
          out.push(
            diag(
              'R23',
              'error',
              line.line,
              `Unknown CPU type "${cpu}" in virtual=`,
              'The CPU in virtual= must be one mkifs knows (aarch64le, armle, ppcbe, x86, x86_64); an unknown CPU makes mkifs look for the wrong bootfile and search paths.',
              'Write a known CPU, e.g. [virtual=x86_64,multiboot] or [virtual=aarch64le,elf].',
            ),
          );
        }
        if (!KNOWN_BOOTFILES.has(bootfile)) {
          out.push(
            diag(
              'R23',
              'error',
              line.line,
              `Unknown bootfile "${bootfile}" in virtual=`,
              'The bootfile in virtual= must be one of binary, bios, elf, kpi, multiboot, raw, srec or uefi; mkifs appends .boot to it and searches MKIFS_PATH for it.',
              'Write a known bootfile, e.g. [virtual=x86_64,multiboot] or [virtual=aarch64le,elf].',
            ),
          );
        }
      }
    }
  }
  return out;
};

/** R24 — no boot image block anywhere (no inline block named boot /
 *  .boot / .bootstrap and no virtual= attribute). A bootable image
 *  needs a bootstrap section; warning, because a buildfile fragment
 *  pulled in with [+include] may legitimately lack one. */
const BOOT_NAMES: ReadonlySet<string> = new Set([
  'boot',
  '.boot',
  '.bootstrap',
]);

function hasBootBlock(doc: BuildfileDocument): boolean {
  for (const line of doc.lines) {
    const spec = line.fileSpec;
    if (spec && spec.kind === 'inline' && BOOT_NAMES.has(spec.targetPath)) {
      return true;
    }
    for (const group of line.attributeGroups) {
      if (group.some((attr) => attr.name === 'virtual')) return true;
    }
  }
  return false;
}

const ruleNoBootBlock: Rule = (doc) => {
  if (hasBootBlock(doc)) return [];
  if (!doc.lines.some((line) => line.fileSpec !== null)) return [];
  return [
    diag(
      'R24',
      'warning',
      1,
      'No boot image block found',
      'A bootable image needs a bootstrap section ([virtual=...] boot = { startup-... procnto ... }); without one the image has no kernel to start.',
      'Add a boot block, e.g. [virtual=x86_64,multiboot] boot = { startup-x86 procnto-smp-instr }.',
    ),
  ];
};

/** R25 — more than one boot image block. Only one bootstrap section
 *  can start the image; a second one is a copy-paste leftover. */
const ruleDuplicateBootBlock: Rule = (doc) => {
  const out: Diagnostic[] = [];
  let seenBoot = false;
  for (const line of doc.lines) {
    const spec = line.fileSpec;
    if (!spec || spec.kind !== 'inline' || !BOOT_NAMES.has(spec.targetPath)) {
      continue;
    }
    if (seenBoot) {
      out.push(
        diag(
          'R25',
          'error',
          line.line,
          `Second boot block "${spec.targetPath}"`,
          'An image has exactly one bootstrap section; a second boot block is a duplicate that mkifs cannot use as a second entry point.',
          'Keep only one boot block and delete the duplicate.',
        ),
      );
    } else {
      seenBoot = true;
    }
  }
  return out;
};

/** R26 — attributes on a line of their own with no file after them.
 *  They modify "all subsequent files" — but there are none, so the
 *  setting is silently lost. Warning: harmless in a fragment, but
 *  usually a misplaced line. */
const ruleTrailingAttributes: Rule = (doc) => {
  const out: Diagnostic[] = [];
  const lastFileIndex = doc.lines.reduce(
    (last, line, index) => (line.fileSpec !== null ? index : last),
    -1,
  );
  // No file at all: R16 owns that case, so R26 stays silent instead
  // of double-reporting the same buildfile.
  if (lastFileIndex < 0) return [];
  doc.lines.forEach((line, index) => {
    if (line.fileSpec !== null) return;
    if (line.attributeGroups.length === 0) return;
    if (index > lastFileIndex) {
      out.push(
        diag(
          'R26',
          'warning',
          line.line,
          'Attributes on their own line apply to no file',
          'Attributes on a line by themselves modify all subsequent files, but no file follows this line, so the setting is silently dropped.',
          'Move the attributes onto the file they belong to, or add the files they should apply to after this line.',
        ),
      );
    }
  });
  return out;
};

/** R27 — spaces around `=` inside an attribute group: `[uid = 5]`.
 *  mkifs reads each attribute as a single token; a space splits
 *  `uid = 5` into three tokens, which the validator then misreads as a
 *  bare value attribute (R03) plus unknown attributes (R02) — one
 *  confusing cluster for a single typo. Only `=` inside `[...]` groups
 *  is checked: `boot = {` and `target=host` in the file spec, and `=`
 *  inside a `#` comment, are not attributes and stay silent. One
 *  diagnostic per offending group. Safe auto-fix: remove the spaces
 *  (see src/validator/autofix.ts). */
const ruleSpacesAroundEquals: Rule = (doc) => {
  const out: Diagnostic[] = [];
  for (const line of doc.lines) {
    // Attribute groups live on the first physical line (for `{ ... }`
    // blocks that is the opening line; the rest is block contents).
    const firstPhysical = line.raw.split('\n')[0];
    const tok = tokenizeLine(firstPhysical, false);
    for (const group of tok.groups) {
      if (/\s=|=\s/.test(group)) {
        out.push(
          diag(
            'R27',
            'error',
            line.line,
            `Spaces around "=" in attribute group "[${group.trim()}]"`,
            'mkifs reads each attribute as one token; "uid = 5" splits into three tokens, so mkifs sees a bare "uid" and a stray "5", not uid=5.',
            'Remove the spaces around =, e.g. [uid=5]. The editor\'s Fix button does this for you.',
          ),
        );
      }
    }
  }
  return out;
};

/** R28 — a binary file entry built for the wrong CPU. Only runs when the
 *  caller supplies an `elfMachine` resolver (Node/CLI); skipped in the
 *  browser. The QEMU target in this project is x86_64 (e_machine 62):
 *  an AArch64 (183) or 32-bit x86 (3) binary in the image builds fine
 *  with mkifs and then silently fails to run anything. */
const ELF_MACHINE_NAMES: Readonly<Record<number, string>> = {
  3: 'Intel 80386 (x86, 32-bit)',
  8: 'MIPS',
  20: 'PowerPC',
  21: 'PowerPC 64-bit',
  40: 'ARM',
  43: 'RISC-V',
  62: 'x86-64',
  183: 'AArch64',
};

export function elfMachineName(machine: number): string {
  return ELF_MACHINE_NAMES[machine] ?? `unknown CPU (e_machine ${machine})`;
}

const ruleWrongCpuElf: Rule = (doc, options) => {
  const out: Diagnostic[] = [];
  const elfMachine = options.elfMachine;
  if (!elfMachine) return out;
  for (const line of doc.lines) {
    const spec = line.fileSpec;
    if (!spec || spec.kind === 'inline') continue;
    const hostPath = spec.kind === 'mapped' ? spec.hostPath : spec.targetPath;
    if (!hostPath) continue;
    const machine = elfMachine(hostPath);
    if (machine === null || machine === 62) continue;
    out.push(
      diag(
        'R28',
        'error',
        line.line,
        `Binary "${hostPath}" is built for ${elfMachineName(machine)}, not x86-64`,
        'mkifs copies the file into the image without checking its CPU, so a wrong-CPU binary builds fine and then fails to run (or is never started) on the x86_64 target.',
        'Replace it with an x86_64 build of the same file, or drop the entry.',
      ),
    );
  }
  return out;
};

/** The first 10 validation rules (brief §2); R11–R26 added 4–6 Des
 *  (validator track T2-A). Values checked against the QNX SDP 8.0
 *  mkifs Utilities Reference: type ∈ {link, fifo, file, dir};
 *  uid/gid are `*` or a 32-bit number; virtual=[cpu,]bootfile. */
export const RULES: Rule[] = [
  ruleMultipleGroups,
  ruleUnknownAttribute,
  ruleBooleanValueMisuse,
  ruleEmptyValue,
  ruleScriptOnNonScript,
  ruleCommentNeedsSpace,
  ruleFileNotFound,
  ruleBackslashContinuation,
  ruleEmptyBrackets,
  ruleConflictingDuplicate,
  ruleUidRange,
  ruleGidRange,
  rulePermsOctal,
  ruleTypeValue,
  ruleUnterminatedBlock,
  ruleNoFiles,
  ruleScriptAlone,
  ruleDuplicateTarget,
  ruleEmptyScriptBlock,
  ruleEmptyHostPath,
  ruleEmptyTargetPath,
  ruleLinkNeedsMapping,
  ruleVirtualValue,
  ruleNoBootBlock,
  ruleDuplicateBootBlock,
  ruleTrailingAttributes,
  ruleSpacesAroundEquals,
  ruleWrongCpuElf,
];

/** Run all rules over a parsed document, sorted by line, then rule id. */
export function validateDocument(
  doc: BuildfileDocument,
  options: ValidateOptions = {},
): Diagnostic[] {
  const found: Diagnostic[] = [];
  for (const rule of RULES) found.push(...rule(doc, options));
  found.sort((a, b) => a.line - b.line || a.ruleId.localeCompare(b.ruleId));
  return found;
}
