import { attributeKind } from '../parser';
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

/** The first 10 validation rules (brief §2). Rules 11–25+ land 6–7 Des. */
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
