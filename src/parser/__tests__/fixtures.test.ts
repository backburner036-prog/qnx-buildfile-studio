/** Fixture tests: all 5 buildfiles must parse to the correct AST —
 *  structure is asserted, not just "does not throw". */
import { describe, expect, it } from 'vitest';
import { parseBuildfile } from '../index';
import minimalBuild from '../../../samples/minimal.build?raw';
import networkingBuild from '../../../samples/networking.build?raw';
import scriptDemoBuild from '../../../samples/script-demo.build?raw';
import complexAttributesBuild from './fixtures/complex-attributes.build?raw';
import inlineScriptBuild from './fixtures/inline-script.build?raw';

describe('fixture: samples/minimal.build', () => {
  it('parses boot + init blocks and plain paths with correct AST', () => {
    const doc = parseBuildfile(minimalBuild);
    expect(doc.lines).toHaveLength(19);

    const boot = doc.lines[7];
    expect(boot.line).toBe(8);
    expect(boot.attributeGroups).toHaveLength(1);
    expect(boot.attributeGroups[0][0]).toMatchObject({
      name: 'virtual',
      kind: 'value',
      value: 'x86_64,multiboot',
    });
    expect(boot.fileSpec).toMatchObject({
      kind: 'inline',
      targetPath: 'boot',
    });
    expect(boot.fileSpec?.inlineContents).toContain('startup-x86 -D 8250');
    expect(boot.fileSpec?.inlineContents).toContain('procnto-smp-instr');
    expect(boot.inInlineBlock).toBe(true);

    const init = doc.lines[9];
    expect(init.line).toBe(13);
    expect(init.attributeGroups[0][0]).toMatchObject({
      name: 'script',
      kind: 'boolean',
      sign: '+',
    });
    expect(init.fileSpec).toMatchObject({ kind: 'inline', targetPath: 'init' });
    expect(init.fileSpec?.inlineContents).toContain('devc-con -n4');
    expect(init.fileSpec?.inlineContents).toContain('waitfor /dev/con1');

    const paths = doc.lines.slice(11).map((l) => l.fileSpec?.targetPath);
    expect(paths).toEqual([
      'libc.so.6',
      'libm.so.3',
      'ldqnx-64.so.2',
      'devc-con',
      'sh',
      'libsecpol.so.1',
      'libgcc_s.so.1',
      'devc-ser8250',
    ]);
    for (const l of doc.lines.slice(11)) {
      expect(l.fileSpec?.kind).toBe('path');
    }
  });
});

describe('fixture: samples/networking.build', () => {
  it('parses boot + networking init block and plain paths', () => {
    const doc = parseBuildfile(networkingBuild);
    expect(doc.lines).toHaveLength(66);

    const boot = doc.lines[26];
    expect(boot.fileSpec).toMatchObject({ kind: 'inline', targetPath: 'boot' });
    expect(boot.fileSpec?.inlineContents).toContain('startup-x86');

    const init = doc.lines[28];
    expect(init.fileSpec).toMatchObject({ kind: 'inline', targetPath: 'init' });
    expect(init.fileSpec?.inlineContents).toContain(
      'io-sock -d /proc/boot/devs-vtnet_pci.so',
    );
    expect(init.fileSpec?.inlineContents).toContain('dhcpcd -b vtnet0');
    expect(init.fileSpec?.inlineContents).toContain(
      'ifconfig vtnet0 10.0.2.15 up',
    );

    const paths = doc.lines.slice(35).map((l) => l.fileSpec?.targetPath);
    expect(paths).toEqual([
      'libc.so.6',
      'libm.so.3',
      'libsocket.so.4',
      'libslog2.so.1',
      'libqcrypto.so.1.0',
      'qcrypto-openssl-3.so',
      'libcrypto.so.3',
      'libz.so.2',
      'libexpat.so.2',
      'libjail.so.1',
      'ldqnx-64.so.2',
      'devc-con',
      'devc-ser8250',
      'slogger2',
      'pci-server',
      '/lib/dll/pci/pci_server-buscfg-generic.so',
      'random',
      'devr-virtio.so',
      'io-sock',
      'ifconfig',
      'dhcpcd',
      'sh',
      'libsecpol.so.1',
      'libgcc_s.so.1',
      'libqh.so.1',
      'libpci.so.3.0',
      'devs-vtnet_pci.so',
      '/var',
      '/var/db',
      '/var/run',
      '/var/run/dhcpcd',
    ]);
  });
});

describe('fixture: samples/script-demo.build', () => {
  it('parses boot, init script and an inline file block', () => {
    const doc = parseBuildfile(scriptDemoBuild);
    expect(doc.lines).toHaveLength(23);

    const boot = doc.lines[8];
    expect(boot.fileSpec).toMatchObject({ kind: 'inline', targetPath: 'boot' });

    const init = doc.lines[10];
    expect(init.attributeGroups[0][0]).toMatchObject({
      name: 'script',
      sign: '+',
    });
    expect(init.fileSpec).toMatchObject({ kind: 'inline', targetPath: 'init' });
    expect(init.fileSpec?.inlineContents).toContain('sh /proc/boot/hello.sh');

    const hello = doc.lines[13];
    expect(hello.line).toBe(27);
    expect(hello.attributeGroups).toHaveLength(0);
    expect(hello.comment).toBeNull();
    expect(hello.fileSpec).toMatchObject({
      kind: 'inline',
      targetPath: 'hello.sh',
    });
    expect(hello.fileSpec?.inlineContents).toContain(
      'echo "Hello from inside the QNX image."',
    );

    const paths = doc.lines.slice(15).map((l) => l.fileSpec?.targetPath);
    expect(paths).toEqual([
      'libc.so.6',
      'libm.so.3',
      'ldqnx-64.so.2',
      'devc-con',
      'devc-ser8250',
      'sh',
      'libsecpol.so.1',
      'libgcc_s.so.1',
    ]);
  });
});

describe('fixture: complex-attributes.build', () => {
  it('parses complex attributes and multiple groups', () => {
    const doc = parseBuildfile(complexAttributesBuild);
    expect(doc.lines).toHaveLength(10);

    // Attribute-only line: applies to subsequent files.
    const attrOnly = doc.lines[3];
    expect(attrOnly.line).toBe(4);
    expect(attrOnly.fileSpec).toBeNull();
    expect(attrOnly.attributeGroups[0].map((a) => a.name)).toEqual([
      'uid',
      'gid',
    ]);
    expect(attrOnly.attributeGroups[0][0].value).toBe('0');

    // Value attributes incl. perms + type, mapped target=host.
    const mapped = doc.lines[5];
    expect(mapped.fileSpec).toEqual({
      kind: 'mapped',
      targetPath: 'libc.so.1',
      hostPath: '/lib/x86_64/libc.so.1',
      inlineContents: null,
    });
    expect(mapped.attributeGroups[0].map((a) => a.raw)).toEqual([
      'uid=5',
      'gid=5',
      'perms=0755',
      'type=link',
    ]);

    // Two groups on one line, both recorded in order.
    const init = doc.lines[6];
    expect(init.attributeGroups).toHaveLength(2);
    expect(init.attributeGroups[0].map((a) => a.raw)).toEqual([
      '+script',
      '-compress',
    ]);
    expect(init.attributeGroups[1].map((a) => a.raw)).toEqual(['+optional']);
    expect(init.fileSpec).toMatchObject({ kind: 'inline', targetPath: 'init' });
    expect(init.fileSpec?.inlineContents).toContain('echo "booting ${IMAGE}"');

    // Comma-separated value attribute.
    const boot = doc.lines[7];
    expect(boot.attributeGroups[0][0]).toMatchObject({
      name: 'virtual',
      value: 'x86_64,multiboot',
    });
    expect(boot.fileSpec?.targetPath).toBe('boot');

    // commentNeedsSpace: # without a preceding space.
    const noSpace = doc.lines[8];
    expect(noSpace.fileSpec?.targetPath).toBe('devc-con');
    expect(noSpace.comment).toBe('tanpa spasi sebelum pagar');
    expect(noSpace.commentNeedsSpace).toBe(true);

    const withSpace = doc.lines[9];
    expect(withSpace.fileSpec?.targetPath).toBe('sh');
    expect(withSpace.comment).toBe('dengan spasi');
    expect(withSpace.commentNeedsSpace).toBe(false);
  });
});

describe('fixture: inline-script.build', () => {
  it('parses inline script blocks with comments and ${VAR}', () => {
    const doc = parseBuildfile(inlineScriptBuild);
    expect(doc.lines).toHaveLength(9);

    const init = doc.lines[3];
    expect(init.line).toBe(4);
    expect(init.attributeGroups[0][0]).toMatchObject({
      name: 'script',
      sign: '+',
    });
    expect(init.fileSpec).toMatchObject({ kind: 'inline', targetPath: 'init' });
    expect(init.fileSpec?.inlineContents).toContain('echo "home is ${HOME}"');
    expect(init.fileSpec?.inlineContents).toContain(
      'display_msg "user ${USER} on ${HOSTNAME}"',
    );
    expect(init.fileSpec?.inlineContents).toContain(
      'if [ -n "${DEBUG}" ]; then',
    );
    // Closing line carries a trailing comment, recorded on the block line.
    expect(init.comment).toBe('akhir blok init');

    const hello = doc.lines[6];
    expect(hello.line).toBe(13);
    expect(hello.attributeGroups).toHaveLength(0);
    expect(hello.fileSpec).toMatchObject({
      kind: 'inline',
      targetPath: 'hello.sh',
    });
    expect(hello.fileSpec?.inlineContents).toContain(
      'echo "Hello ${NAME:-world}"',
    );
    expect(hello.fileSpec?.inlineContents).toContain('echo "path ${PATH}"');

    expect(doc.lines[8].fileSpec?.targetPath).toBe('libc.so.1');
  });
});
