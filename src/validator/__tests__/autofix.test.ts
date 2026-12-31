import { describe, expect, it } from 'vitest';
import { parseBuildfile } from '../../parser';
import { validate } from '../index';
import {
  FIXABLE_RULE_IDS,
  applyAllFixes,
  applyFix,
  isFixable,
} from '../autofix';
import type { Diagnostic } from '../types';
import minimalBuild from '../../../samples/minimal.build?raw';

function firstDiag(source: string, ruleId: string): Diagnostic {
  const found = validate(parseBuildfile(source)).find(
    (d) => d.ruleId === ruleId,
  );
  if (!found) throw new Error(`no ${ruleId} in ${JSON.stringify(source)}`);
  return found;
}

describe('FIXABLE_RULE_IDS', () => {
  it('only R01, R06 and R27 are fixable', () => {
    expect([...FIXABLE_RULE_IDS].sort()).toEqual(['R01', 'R06', 'R27']);
    expect(isFixable({ ruleId: 'R01' } as Diagnostic)).toBe(true);
    expect(isFixable({ ruleId: 'R02' } as Diagnostic)).toBe(false);
    expect(isFixable({ ruleId: 'R28' } as Diagnostic)).toBe(false);
  });
});

describe('applyFix — R01 merge attribute groups', () => {
  it('merges two groups into one', () => {
    const src = '[uid=5] [gid=5] libc.so.6\n';
    expect(applyFix(src, firstDiag(src, 'R01'))).toBe(
      '[uid=5 gid=5] libc.so.6\n',
    );
  });

  it('merges three groups and keeps the comment', () => {
    const src = '[uid=5] [gid=5] [perms=0755] x # note\n';
    expect(applyFix(src, firstDiag(src, 'R01'))).toBe(
      '[uid=5 gid=5 perms=0755] x # note\n',
    );
  });

  it('merges groups on an attribute-only line', () => {
    const src = '[uid=5] [gid=5]\nlibc.so.6\n';
    expect(applyFix(src, firstDiag(src, 'R01'))).toBe(
      '[uid=5 gid=5]\nlibc.so.6\n',
    );
  });

  it('drops an empty group while merging', () => {
    const src = '[uid=5] [] x\n';
    expect(applyFix(src, firstDiag(src, 'R01'))).toBe('[uid=5] x\n');
  });

  it('is a no-op when already one group', () => {
    const src = '[uid=5 gid=5] libc.so.6\n';
    // No R01 diagnostic exists; applyFix with a foreign diagnostic is a no-op.
    expect(applyFix(src, firstDiag('[uid=5] [gid=5] x\n', 'R01'))).toBe(src);
  });
});

describe('applyFix — R06 space before #', () => {
  it('inserts a space before #', () => {
    const src = 'libc.so.6#the library\n';
    expect(applyFix(src, firstDiag(src, 'R06'))).toBe(
      'libc.so.6 #the library\n',
    );
  });

  it('is a no-op when the space is already there', () => {
    const src = 'libc.so.6 # the library\n';
    expect(applyAllFixes(src).source).toBe(src);
  });

  it('is a no-op for a comment-only line', () => {
    const src = '# just a comment\n';
    expect(applyAllFixes(src).source).toBe(src);
  });

  it('fixes a tight # on the closing } line of a block', () => {
    const src = '[virtual=x86_64,multiboot] boot = {\n  startup-x86\n}#note\n';
    expect(applyFix(src, firstDiag(src, 'R06'))).toBe(
      '[virtual=x86_64,multiboot] boot = {\n  startup-x86\n} #note\n',
    );
  });
});

describe('applyFix — R27 spaces around =', () => {
  it('removes spaces around = in one attribute', () => {
    const src = '[uid = 5] x\n';
    expect(applyFix(src, firstDiag(src, 'R27'))).toBe('[uid=5] x\n');
  });

  it('handles "= " and " =" variants', () => {
    expect(applyFix('[uid= 5] x\n', firstDiag('[uid= 5] x\n', 'R27'))).toBe(
      '[uid=5] x\n',
    );
    expect(applyFix('[uid =5] x\n', firstDiag('[uid =5] x\n', 'R27'))).toBe(
      '[uid=5] x\n',
    );
  });

  it('normalizes several attributes but keeps groups separate', () => {
    const src = '[uid = 5] [gid = 6] x\n';
    expect(applyFix(src, firstDiag(src, 'R27'))).toBe('[uid=5] [gid=6] x\n');
  });

  it('does not touch = in the file spec or in a comment', () => {
    expect(applyAllFixes('a=b\n').source).toBe('a=b\n');
    expect(applyAllFixes('x # a = b\n').source).toBe('x # a = b\n');
    expect(applyAllFixes('boot = {\n  startup-x86\n}\n').source).toBe(
      'boot = {\n  startup-x86\n}\n',
    );
  });

  it('is a no-op when = has no spaces', () => {
    const src = '[uid=5] x\n';
    expect(applyAllFixes(src).source).toBe(src);
  });

  it('fixing [uid = 5] also clears the derived R02/R03/R04 cluster', () => {
    const src = '[uid = 5] x\n';
    const before = validate(parseBuildfile(src)).map((d) => d.ruleId);
    expect(before).toContain('R27');
    expect(before).toContain('R02');
    expect(before).toContain('R03');
    const fixed = applyAllFixes(src).source;
    // The R02/R03/R04 cluster is gone; only the unrelated R24 warning
    // (no boot block) may remain.
    const ids = validate(parseBuildfile(fixed)).map((d) => d.ruleId);
    expect(ids).not.toContain('R02');
    expect(ids).not.toContain('R03');
    expect(ids).not.toContain('R04');
    expect(ids).not.toContain('R27');
  });
});

describe('applyAllFixes — long whitespace / bracket runs (linear scans)', () => {
  it('preserves long space/tab spacing before a comment while merging', () => {
    const spacing = ' \t'.repeat(500);
    const src = `[uid=5] [gid=5] x${spacing}# note\n`;
    expect(applyAllFixes(src).source).toBe(
      `[uid=5 gid=5] x${spacing}# note\n`,
    );
  });

  it('handles tab-separated groups and an indented line', () => {
    const src = '\t[uid=5]\t[gid=5]\tx\n';
    expect(applyAllFixes(src).source).toBe('\t[uid=5 gid=5] x\n');
  });

  it('leaves an unclosed second group alone except the closed one', () => {
    const src = '[uid = 5] [gid=6 x\n';
    expect(applyAllFixes(src).source).toBe('[uid=5] [gid=6 x\n');
  });

  it('removes long whitespace runs around = but keeps other spacing', () => {
    const run = ' \t'.repeat(500);
    const src = `[uid${run}=${run}5 gid = 6] x\n`;
    expect(applyAllFixes(src).source).toBe('[uid=5 gid=6] x\n');
  });

  it('keeps whitespace that does not touch an =', () => {
    const src = '[uid=5  gid=6] x\n';
    expect(applyAllFixes(src).source).toBe(src);
  });
});

describe('applyFix is rule-specific', () => {
  it('fixing R01 does not also normalize = spacing on that line', () => {
    const src = '[uid = 5] [gid = 6] x\n';
    expect(applyFix(src, firstDiag(src, 'R01'))).toBe(
      '[uid = 5 gid = 6] x\n',
    );
  });

  it('fixing R27 does not merge the groups on that line', () => {
    const src = '[uid = 5] [gid = 6] x\n';
    expect(applyFix(src, firstDiag(src, 'R27'))).toBe('[uid=5] [gid=6] x\n');
  });

  it('returns the source unchanged for a non-fixable diagnostic', () => {
    const src = '[nope=1] x\n';
    expect(applyFix(src, firstDiag(src, 'R02'))).toBe(src);
  });
});

describe('applyAllFixes', () => {
  it('fixes R01 + R06 + R27 on one line in a single pass', () => {
    const src = '[uid = 5] [gid = 6] x#note\n';
    const result = applyAllFixes(src);
    expect(result.source).toBe('[uid=5 gid=6] x #note\n');
    // R01 + two R27 (one per group) + R06.
    expect(result.fixedCount).toBe(4);
    expect(result.remainingFixable).toBe(0);
    // Only the unrelated R24 warning (no boot block) may remain.
    expect(
      validate(parseBuildfile(result.source)).filter((d) =>
        FIXABLE_RULE_IDS.has(d.ruleId),
      ),
    ).toEqual([]);
  });

  it('leaves semantic problems untouched', () => {
    for (const src of [
      '[nope=1] x\n', // R02 unknown attribute
      '[perms] x\n', // R03 bare value attribute
      '[type=] x\n', // R04 empty value
      '[uid=99999999999] x\n', // R11 out of range
      '[uid=5 uid=6] x\n', // R10 conflicting duplicate, one group
    ]) {
      const result = applyAllFixes(src);
      expect(result.source, src).toBe(src);
      expect(result.fixedCount).toBe(0);
    }
  });

  it('is a no-op on the clean minimal sample', () => {
    const result = applyAllFixes(minimalBuild);
    expect(result.source).toBe(minimalBuild);
    expect(result.fixedCount).toBe(0);
    expect(result.remainingFixable).toBe(0);
  });

  it('never touches { ... } block contents', () => {
    const src =
      '[uid = 5] [+script] init = {\n  a = b # c\n  echo "x#y"\n}\n';
    const result = applyAllFixes(src);
    expect(result.source).toBe(
      '[uid=5 +script] init = {\n  a = b # c\n  echo "x#y"\n}\n',
    );
    expect(result.remainingFixable).toBe(0);
  });

  it('fixes several lines at once and counts them', () => {
    const src = '[uid = 5] [gid = 6] a\nb#note\n[c = 1] d\n';
    const result = applyAllFixes(src);
    expect(result.source).toBe('[uid=5 gid=6] a\nb #note\n[c=1] d\n');
    // Line 1: R01 + two R27; line 2: R06; line 3: R27.
    expect(result.fixedCount).toBe(5);
    expect(result.remainingFixable).toBe(0);
  });
});
