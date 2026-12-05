import { describe, expect, it } from 'vitest';
import { parseBuildfile } from '../../parser';
import { validate } from '../index';
import { RULES, elfMachineName } from '../rules';
import type { ValidateOptions } from '../types';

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
  it('has 28 rules (R01..R28)', () => {
    expect(RULES.length).toBe(28);
  });

  it('probes R27 and R28', () => {
    expect(ruleIds('[uid = 5] x\n')).toContain('R27');
    const elf = { elfMachine: () => 183 };
    expect(ruleIds('aarch64-binary\n', elf)).toContain('R28');
  });
});

describe('R27 spaces around = in an attribute group', () => {
  it('flags "uid = 5", "uid= 5" and "uid =5"', () => {
    for (const src of ['[uid = 5] x\n', '[uid= 5] x\n', '[uid =5] x\n']) {
      const found = ofRule(src, 'R27');
      expect(found, src).toHaveLength(1);
      expect(found[0].severity).toBe('error');
      expect(found[0].line).toBe(1);
    }
  });

  it('flags one diagnostic per offending group', () => {
    expect(ofRule('[uid = 5] [gid = 6] x\n', 'R27')).toHaveLength(2);
  });

  it('accepts = with no spaces', () => {
    expect(ruleIds('[uid=5 gid=6] x\n')).not.toContain('R27');
    expect(ruleIds('[+script] x\n')).not.toContain('R27');
  });

  it('does not flag = in the file spec or in a comment', () => {
    expect(ruleIds('a=b\n')).not.toContain('R27');
    expect(ruleIds('boot = {\n  startup-x86\n}\n')).not.toContain('R27');
    expect(ruleIds('x # a = b\n')).not.toContain('R27');
    expect(ruleIds('[uid=5] x # a = b\n')).not.toContain('R27');
  });

  it('does not flag = inside an inline block body', () => {
    const src = '[+script] init = {\n  a = b\n}\n';
    expect(ruleIds(src)).not.toContain('R27');
  });
});

describe('R28 binary built for the wrong CPU', () => {
  const x86_64 = { elfMachine: () => 62 };
  const aarch64 = { elfMachine: () => 183 };
  const x86 = { elfMachine: () => 3 };
  const notElf = { elfMachine: () => null };

  it('flags an AArch64 binary', () => {
    const found = ofRule('some-binary\n', 'R28', aarch64);
    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe('error');
    expect(found[0].message).toContain('AArch64');
    expect(found[0].message).toContain('some-binary');
  });

  it('flags a 32-bit x86 binary', () => {
    const found = ofRule('some-binary\n', 'R28', x86);
    expect(found).toHaveLength(1);
    expect(found[0].message).toContain('Intel 80386');
  });

  it('accepts an x86-64 binary', () => {
    expect(ruleIds('some-binary\n', x86_64)).not.toContain('R28');
  });

  it('stays silent for a non-ELF file', () => {
    expect(ruleIds('readme.txt\n', notElf)).not.toContain('R28');
  });

  it('stays silent with no resolver (browser)', () => {
    expect(ruleIds('some-binary\n')).not.toContain('R28');
  });

  it('does not check inline blocks', () => {
    let calls = 0;
    const counting = {
      elfMachine: () => {
        calls += 1;
        return 183;
      },
    };
    expect(
      ruleIds('[+script] init = {\n  echo hi\n}\n', counting),
    ).not.toContain('R28');
    expect(calls).toBe(0);
  });

  it('checks mapped specs by their host path', () => {
    const seen: string[] = [];
    const recording = {
      elfMachine: (hostPath: string) => {
        seen.push(hostPath);
        return 183;
      },
    };
    expect(ofRule('target=/host/lib.so\n', 'R28', recording)).toHaveLength(1);
    expect(seen).toEqual(['/host/lib.so']);
  });
});

describe('elfMachineName', () => {
  it('names known CPUs and falls back to the number', () => {
    expect(elfMachineName(62)).toBe('x86-64');
    expect(elfMachineName(183)).toBe('AArch64');
    expect(elfMachineName(3)).toContain('80386');
    expect(elfMachineName(999)).toContain('999');
  });
});
