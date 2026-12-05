/** Unit tests for the visualizer's pure logic (visualizerData.ts).
 *  React components are not tested here (no jsdom in this repo); the UI
 *  is proven via `npm run build` + the dev server instead. */
import { describe, expect, it } from 'vitest';
import { parseBuildfile } from '../../parser';
import { validate } from '../../validator';
import { TEMPLATES } from '../TemplatePicker';
import { buildImageTree, isBootstrapFile } from '../visualizerData';
import driverBuild from '../../../samples/driver.build?raw';
import minimalBuild from '../../../samples/minimal.build?raw';

const DOC_SOURCE = `[virtual=x86_64,multiboot] boot = {
    startup-x86 -D 8250
    procnto-smp-instr
}

[+script] init = {
    display_msg "hi"
}

[uid=0 gid=0] devc-con
[perms=0755] devnp-e1000.so
etc/motd = /etc/motd-host
hello.sh = {
    echo hi
}
libc.so.1
`;

describe('buildImageTree', () => {
  it('groups boot + init as bootstrap and the rest as rest', () => {
    const tree = buildImageTree(parseBuildfile(DOC_SOURCE));
    expect(tree.bootstrap.map((e) => e.targetPath)).toEqual([
      'boot',
      'init',
    ]);
    expect(tree.rest.map((e) => e.targetPath)).toEqual([
      'devc-con',
      'devnp-e1000.so',
      'etc/motd',
      'hello.sh',
      'libc.so.1',
    ]);
    expect(tree.summary).toMatchObject({
      total: 7,
      bootstrapCount: 2,
      restCount: 5,
      inlineCount: 3,
      mappedCount: 1,
      pathCount: 3,
      scriptCount: 1,
    });
  });

  it('reads perms/uid/gid and host path from attributes and specs', () => {
    const tree = buildImageTree(parseBuildfile(DOC_SOURCE));
    const con = tree.rest.find((e) => e.targetPath === 'devc-con')!;
    expect(con.uid).toBe('0');
    expect(con.gid).toBe('0');
    expect(con.perms).toBeNull();
    const driver = tree.rest.find((e) => e.targetPath === 'devnp-e1000.so')!;
    expect(driver.perms).toBe('0755');
    const motd = tree.rest.find((e) => e.targetPath === 'etc/motd')!;
    expect(motd.kind).toBe('mapped');
    expect(motd.hostPath).toBe('/etc/motd-host');
    const hello = tree.rest.find((e) => e.targetPath === 'hello.sh')!;
    expect(hello.kind).toBe('inline');
    expect(hello.isInline).toBe(true);
  });

  it('carries standalone attribute lines forward to later files', () => {
    const doc = parseBuildfile('[uid=5 gid=5]\ndevc-con\nsh\n');
    const tree = buildImageTree(doc);
    for (const entry of tree.rest) {
      expect(entry.uid).toBe('5');
      expect(entry.gid).toBe('5');
    }
  });

  it('lets a file-local attribute override a carried one', () => {
    const doc = parseBuildfile('[uid=5]\n[uid=7] devc-con\n');
    const tree = buildImageTree(doc);
    expect(tree.rest[0].uid).toBe('7');
  });

  it('classifies startup-/procnto-named files as bootstrap', () => {
    expect(
      isBootstrapFile([], 'startup-x86'),
    ).toBe(true);
    expect(
      isBootstrapFile([], 'procnto-smp-instr'),
    ).toBe(true);
    expect(isBootstrapFile([], 'sh')).toBe(false);
  });

  it('builds the tree for the minimal sample: boot + init bootstrap', () => {
    const tree = buildImageTree(parseBuildfile(minimalBuild));
    expect(tree.summary.total).toBe(10);
    expect(tree.bootstrap.map((e) => e.targetPath)).toEqual([
      'boot',
      'init',
    ]);
  });
});

describe('templates', () => {
  it('lists exactly 4 templates, driver included', () => {
    expect(TEMPLATES).toHaveLength(4);
    expect(TEMPLATES.map((t) => t.name)).toEqual([
      'Minimal boot',
      'Boot + networking',
      'Script demo',
      'Driver example',
    ]);
    for (const t of TEMPLATES) {
      expect(t.source.trim()).not.toBe('');
      expect(t.description.trim()).not.toBe('');
    }
  });

  it('driver template parses cleanly: 0 errors from validator R01–R10', () => {
    const driver = TEMPLATES.find((t) => t.name === 'Driver example')!;
    expect(driver.source).toBe(driverBuild);
    const doc = parseBuildfile(driver.source);
    const errors = validate(doc).filter((d) => d.severity === 'error');
    expect(errors).toEqual([]);
    const tree = buildImageTree(doc);
    expect(tree.summary.total).toBe(29);
    expect(tree.bootstrap.map((e) => e.targetPath)).toEqual([
      'boot',
      'init',
    ]);
    const driverEntry = tree.rest.find(
      (e) => e.targetPath === 'devs-vtnet_pci.so',
    )!;
    expect(driverEntry.perms).toBe('0755');
  });
});
