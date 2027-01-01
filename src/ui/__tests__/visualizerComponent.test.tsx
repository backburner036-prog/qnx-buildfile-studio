/**
 * Visualizer component tests (no jsdom — see hooksHarness.ts). The
 * component is hookless, so it is called as a plain function and its
 * hookless subcomponents are expanded during tree inspection. Input is
 * a real parsed buildfile, not a hand-built document stub.
 */
import { describe, expect, it } from 'vitest';
import { parseBuildfile } from '../../parser';
import { Visualizer } from '../Visualizer';
import { findByType, textOf } from './hooksHarness';

const SOURCE = `[virtual=x86_64,multiboot] boot = {
    startup-x86 -D 8250
    procnto-smp-instr
}
[+script] init = {
    display_msg "hi"
}
[+script perms=0755 uid=1 gid=2] bin/tool=host/tool
etc/motd = /etc/motd-host
hello.sh = {
    echo hi
}
libc.so.6
`;

function rows(tree: unknown): string[] {
  return findByType(tree, 'li', true).map((li) => textOf(li, true));
}

describe('Visualizer', () => {
  it('empty buildfile says there are no files yet', () => {
    const tree = Visualizer({ doc: parseBuildfile('# only a comment\n') });
    expect(textOf(tree, true)).toBe('No files in this buildfile yet.');
  });

  it('summarises counts and groups bootstrap before the rest', () => {
    const tree = Visualizer({ doc: parseBuildfile(SOURCE) });
    const text = textOf(tree, true);
    expect(text).toContain('Image contents');
    expect(text).toContain(
      '6 file(s): 3 bootstrap, 3 rest — 3 inline, 2 mapped, ' +
        '1 plain path(s), 2 script(s).',
    );
    expect(text).toContain('Bootstrap (3)');
    expect(text).toContain('Rest of the image (3)');
    // Honest about sizes: no invented numbers without host files.
    expect(text).toContain('no sizes are shown here');
    expect(text).toContain('node scripts/qnx-build.mjs --analyze');
  });

  it('rows carry host path, inline/script flags and attributes', () => {
    const tree = Visualizer({ doc: parseBuildfile(SOURCE) });
    expect(rows(tree)).toEqual([
      'boot (inline)',
      'init (inline, +script)',
      'bin/tool (← host/tool, +script, perms=0755, uid=1, gid=2)',
      'etc/motd (← /etc/motd-host)',
      'hello.sh (inline)',
      'libc.so.6',
    ]);
  });

  it('omits the script count and empty groups when there are none', () => {
    const tree = Visualizer({
      doc: parseBuildfile('libc.so.6\nsh\n'),
    });
    const text = textOf(tree, true);
    expect(text).toContain(
      '2 file(s): 0 bootstrap, 2 rest — 0 inline, 0 mapped, ' +
        '2 plain path(s).',
    );
    expect(text).not.toContain('script(s)');
    expect(text).not.toContain('Bootstrap (');
    expect(text).toContain('Rest of the image (2)');
    expect(rows(tree)).toEqual(['libc.so.6', 'sh']);
  });

  it('bootstrap-only image omits the rest group', () => {
    const tree = Visualizer({
      doc: parseBuildfile('[+script] init = {\n    echo hi\n}\n'),
    });
    const text = textOf(tree, true);
    expect(text).toContain('Bootstrap (1)');
    expect(text).not.toContain('Rest of the image');
    expect(rows(tree)).toEqual(['init (inline, +script)']);
  });
});
