import { describe, expect, it } from 'vitest';
import { parseBuildfile } from '../../parser';
import { validate } from '../index';
import { RULES } from '../rules';
import type { ValidateOptions } from '../types';
import r11 from './fixtures/r11.build?raw';
import r12 from './fixtures/r12.build?raw';
import r13 from './fixtures/r13.build?raw';
import r14 from './fixtures/r14.build?raw';
import r15 from './fixtures/r15.build?raw';
import r16 from './fixtures/r16.build?raw';
import r17 from './fixtures/r17.build?raw';
import r18 from './fixtures/r18.build?raw';
import r19 from './fixtures/r19.build?raw';
import r20 from './fixtures/r20.build?raw';
import r21 from './fixtures/r21.build?raw';
import r22 from './fixtures/r22.build?raw';
import r23 from './fixtures/r23.build?raw';
import r24 from './fixtures/r24.build?raw';
import r25 from './fixtures/r25.build?raw';
import r26 from './fixtures/r26.build?raw';
import minimalBuild from '../../../samples/minimal.build?raw';
import networkingBuild from '../../../samples/networking.build?raw';
import scriptDemoBuild from '../../../samples/script-demo.build?raw';

function diags(source: string, options: ValidateOptions = {}) {
  return validate(parseBuildfile(source), options);
}

function ruleIds(source: string, options: ValidateOptions = {}) {
  return diags(source, options).map((d) => d.ruleId);
}

function ofRule(source: string, ruleId: string, options: ValidateOptions = {}) {
  return diags(source, options).filter((d) => d.ruleId === ruleId);
}

describe('validator rule count', () => {
  it('has at least 25 rules', () => {
    expect(RULES.length).toBeGreaterThanOrEqual(25);
  });

  it('has a unique rule id per rule position (R01..R26 in order)', () => {
    // Each rule reports its own id; probe with inputs that trigger one rule.
    const probes: Array<[string, string]> = [
      ['[uid=5] [gid=5] x', 'R01'],
      ['[nope=1] x', 'R02'],
      ['[+compress=1] x', 'R03'],
      ['[type=] x', 'R04'],
      ['[+script] x.so.1', 'R05'],
      ['x#nospace', 'R06'],
      ['a\\\n', 'R08'],
      ['[] x', 'R09'],
      ['[uid=1 uid=2] x', 'R10'],
      ['[uid=99999999999] x', 'R11'],
      ['[gid=99999999999] x', 'R12'],
      ['[perms=888] x', 'R13'],
      ['[type=weird] x=y', 'R14'],
      ['boot = {\n  startup-x86\n', 'R15'],
      ['', 'R16'],
      ['[+script]\nx\n', 'R17'],
      ['x\nx\n', 'R18'],
      ['[+script] init = {\n}\n', 'R19'],
      ['target=\n', 'R20'],
      ['= /host/path\n', 'R21'],
      ['[type=link] mylink\n', 'R22'],
      ['[virtual=x86_64,winboot] boot = {\n  startup-x86\n}\n', 'R23'],
      ['libc.so.1\n', 'R24'],
      [
        '[virtual=x86_64,multiboot] boot = {\n  startup-x86\n}\n[virtual=x86_64,multiboot] boot = {\n  startup-x86\n}\n',
        'R25',
      ],
      ['x\n[uid=5]\n', 'R26'],
    ];
    for (const [src, id] of probes) {
      expect(ruleIds(src), `probe for ${id}`).toContain(id);
    }
  });
});

describe('R11 uid range', () => {
  it('flags out-of-range and non-numeric uid (fixture)', () => {
    const found = ofRule(r11, 'R11');
    expect(found).toHaveLength(2);
    expect(found[0].severity).toBe('error');
    expect(found[0].line).toBe(1);
    expect(found[1].line).toBe(2);
  });

  it('accepts numeric uid in range and "*"', () => {
    expect(ruleIds('[uid=0 gid=0] x\n[uid=1000] y\n[uid=*] z\n')).not.toContain('R11');
    expect(ruleIds('[uid=4294967295] x\n')).not.toContain('R11');
  });

  it('flags a negative uid', () => {
    expect(ofRule('[uid=-1] x\n', 'R11')).toHaveLength(1);
  });
});

describe('R12 gid range', () => {
  it('flags out-of-range and non-numeric gid (fixture)', () => {
    const found = ofRule(r12, 'R12');
    expect(found).toHaveLength(2);
    expect(found.map((d) => d.line)).toEqual([1, 2]);
  });

  it('accepts numeric gid in range and "*"', () => {
    expect(ruleIds('[gid=0] x\n[gid=100] y\n[gid=*] z\n')).not.toContain('R12');
  });
});

describe('R13 perms/dperms octal', () => {
  it('flags non-octal and ls-style perms (fixture)', () => {
    const found = ofRule(r13, 'R13');
    expect(found).toHaveLength(3);
    expect(found.map((d) => d.line)).toEqual([1, 2, 3]);
  });

  it('accepts 3-4 digit octal, "*" and symbolic modes', () => {
    const src =
      '[perms=0755] a\n[perms=755] b\n[dperms=4755] c\n[perms=*] d\n[dperms=u=rwx,go=rx] e\n[perms=a+rx] f\n';
    expect(ruleIds(src)).not.toContain('R13');
  });
});

describe('R14 type value', () => {
  it('flags unknown type values (fixture)', () => {
    const found = ofRule(r14, 'R14');
    expect(found).toHaveLength(2);
    expect(found[0].message).toContain('symlink');
  });

  it('accepts link, fifo, file and dir', () => {
    const src =
      '[type=link] a=b\n[type=fifo] c\n[type=file] d\n[type=dir] e\n';
    expect(ruleIds(src)).not.toContain('R14');
  });
});

describe('R15 unterminated inline block', () => {
  it('flags a block never closed by "}" (fixture)', () => {
    const found = ofRule(r15, 'R15');
    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe('error');
    expect(found[0].line).toBe(1);
  });

  it('accepts a terminated block', () => {
    const src = '[virtual=x86_64,multiboot] boot = {\n  startup-x86\n}\n';
    expect(ruleIds(src)).not.toContain('R15');
  });

  it('accepts a single-line inline block', () => {
    expect(ruleIds('hello.sh = { echo hi }\n')).not.toContain('R15');
  });

  it('flags a single-line block opened but never closed (fix-loop ronde 1)', () => {
    const found = ofRule('boot = {\n', 'R15');
    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe('error');
    expect(found[0].line).toBe(1);
    // Same without a trailing newline.
    expect(ofRule('boot = {', 'R15')).toHaveLength(1);
  });

  it('flags a single-line opener whose only "}" is inside a comment', () => {
    expect(ofRule('boot = { # }\n', 'R15')).toHaveLength(1);
  });
});

describe('R16 buildfile without files', () => {
  it('flags a comment-only buildfile (fixture)', () => {
    const found = ofRule(r16, 'R16');
    expect(found).toHaveLength(1);
    expect(found[0].line).toBe(1);
  });

  it('flags an empty buildfile', () => {
    expect(ofRule('', 'R16')).toHaveLength(1);
  });

  it('accepts a buildfile with at least one file', () => {
    expect(ruleIds('libc.so.1\n')).not.toContain('R16');
  });
});

describe('R17 +script on an attribute-only line', () => {
  it('warns when +script applies to all following files (fixture)', () => {
    const found = ofRule(r17, 'R17');
    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe('warning');
    expect(found[0].line).toBe(1);
  });

  it('accepts +script on the same line as a script file', () => {
    expect(ruleIds('[+script] init = {\n  echo hi\n}\n')).not.toContain('R17');
  });
});

describe('R18 duplicate target path', () => {
  it('flags the second entry for the same target (fixture)', () => {
    const found = ofRule(r18, 'R18');
    expect(found).toHaveLength(1);
    expect(found[0].line).toBe(2);
    expect(found[0].message).toContain('libc.so.1');
  });

  it('accepts distinct targets and distinct host paths for one target via mapping', () => {
    expect(ruleIds('a\nb\nc=d\n')).not.toContain('R18');
  });
});

describe('R19 empty +script block', () => {
  it('flags a +script inline block with no contents (fixture)', () => {
    const found = ofRule(r19, 'R19');
    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe('error');
  });

  it('accepts a +script block with commands', () => {
    expect(ruleIds('[+script] init = {\n  echo hi\n}\n')).not.toContain('R19');
  });

  it('does not flag a non-script empty inline file', () => {
    expect(ruleIds('hello.sh = {\n}\n')).not.toContain('R19');
  });
});

describe('R20 mapped spec without host path', () => {
  it('flags "target=" with nothing after the equals sign (fixture)', () => {
    const found = ofRule(r20, 'R20');
    expect(found).toHaveLength(1);
    expect(found[0].line).toBe(1);
  });

  it('accepts a mapped spec with a host path', () => {
    expect(ruleIds('target=/host/path\n')).not.toContain('R20');
  });
});

describe('R21 mapped spec without target path', () => {
  it('flags "= /host/path" with nothing before the equals sign (fixture)', () => {
    const found = ofRule(r21, 'R21');
    expect(found).toHaveLength(1);
    expect(found[0].line).toBe(1);
  });

  it('accepts a mapped spec with a target path', () => {
    expect(ruleIds('target=/host/path\n')).not.toContain('R21');
  });
});

describe('R22 type=link without a mapping', () => {
  it('flags [type=link] on a plain path (fixture)', () => {
    const found = ofRule(r22, 'R22');
    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe('error');
  });

  it('accepts [type=link] with a target=host mapping', () => {
    expect(ruleIds('[type=link] /bin/sh=/bin/ksh\n')).not.toContain('R22');
  });
});

describe('R23 virtual cpu/bootfile', () => {
  it('flags an unknown bootfile name (fixture)', () => {
    const found = ofRule(r23, 'R23');
    expect(found).toHaveLength(1);
    expect(found[0].message).toContain('winboot');
  });

  it('flags an unknown cpu type', () => {
    const src = '[virtual=sparc,elf] boot = {\n  startup-x\n}\n';
    const found = ofRule(src, 'R23');
    expect(found).toHaveLength(1);
    expect(found[0].message).toContain('sparc');
  });

  it('accepts documented cpu/bootfile pairs', () => {
    const src =
      '[virtual=x86_64,multiboot] boot = {\n  startup-x86\n}\n[virtual=aarch64le,elf] boot2 = {\n  startup-aarch64\n}\n';
    expect(ruleIds(src)).not.toContain('R23');
  });

  it('accepts a bare bootfile name with no cpu', () => {
    const src = '[virtual=elf] boot = {\n  startup-x\n}\n';
    expect(ruleIds(src)).not.toContain('R23');
  });

  it('strips surrounding quotes, even long quote runs', () => {
    const quotes = '"'.repeat(200);
    const ok = `[virtual=${quotes}x86_64,multiboot${quotes}] boot = {\n  startup-x86\n}\n`;
    expect(ruleIds(ok)).not.toContain('R23');
    const bad = `[virtual=${quotes}winboot${quotes}] boot = {\n  startup-x86\n}\n`;
    const found = ofRule(bad, 'R23');
    expect(found).toHaveLength(1);
    expect(found[0].message).toContain('winboot');
  });
});

describe('R24 missing boot block', () => {
  it('warns when there is no boot block and no virtual attribute (fixture)', () => {
    const found = ofRule(r24, 'R24');
    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe('warning');
  });

  it('accepts a buildfile with a boot block', () => {
    expect(ruleIds(minimalBuild)).not.toContain('R24');
  });
});

describe('R25 duplicate boot block', () => {
  it('flags the second boot block (fixture)', () => {
    const found = ofRule(r25, 'R25');
    expect(found).toHaveLength(1);
    expect(found[0].line).toBe(4);
  });

  it('accepts a single boot block', () => {
    expect(ruleIds(minimalBuild)).not.toContain('R25');
  });
});

describe('R26 trailing attribute-only line', () => {
  it('warns when attributes on their own line apply to no file (fixture)', () => {
    const found = ofRule(r26, 'R26');
    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe('warning');
    expect(found[0].line).toBe(2);
  });

  it('accepts an attribute-only line followed by files', () => {
    expect(ruleIds('[uid=5]\nlibc.so.1\n')).not.toContain('R26');
  });

  it('stays silent when the buildfile has no files at all — R16 owns that case (fix-loop ronde 1)', () => {
    expect(ruleIds('[uid=5]\n')).toEqual(['R16']);
    expect(ruleIds('[uid=5]')).toEqual(['R16']);
    expect(ofRule('[uid=5]\n[uid=6]\n', 'R26')).toHaveLength(0);
  });
});

describe('validator robustness', () => {
  it('does not crash on empty, garbage or truncated input', () => {
    for (const src of ['', ' ', '# only a comment\n', '[[[', '[', '{', '}', 'uid=5', '[uid=', '[+script', 'boot = {', '=']) {
      expect(() => diags(src)).not.toThrow();
    }
  });

  it('reports no diagnostics at all for the shipped samples', () => {
    for (const sample of [minimalBuild, networkingBuild, scriptDemoBuild]) {
      expect(diags(sample)).toEqual([]);
    }
  });

  it('every diagnostic carries ruleId, severity, line, message, why and fix', () => {
    const found = diags('[uid=abc] [gid=xyz] [perms=99] [type=nope] x\n');
    expect(found.length).toBeGreaterThan(0);
    for (const d of found) {
      expect(d.ruleId).toMatch(/^R\d+$/);
      expect(['error', 'warning']).toContain(d.severity);
      expect(d.line).toBeGreaterThanOrEqual(1);
      expect(d.message.length).toBeGreaterThan(0);
      expect(d.why.length).toBeGreaterThan(0);
      expect(d.fix.length).toBeGreaterThan(0);
    }
  });
});
