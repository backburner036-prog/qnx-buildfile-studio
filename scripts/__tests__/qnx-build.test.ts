import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../qnx-build.mjs', import.meta.url));

/**
 * Hermetic subprocess tests for scripts/qnx-build.mjs.
 *
 * Each test gets its own temp dir (cwd) and its own `bin/` dir prepended to
 * PATH. The stub `mkifs` lives in that `bin/` dir, so the real PATH is never
 * touched and no real SDP is needed. Node is invoked by absolute path
 * (process.execPath) so PATH overrides cannot break the spawn itself.
 */
describe('scripts/qnx-build.mjs', () => {
  let dir: string;
  let binDir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'qnx-build-test-'));
    binDir = join(dir, 'bin');
    mkdirSync(binDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function cleanEnv(extra: Record<string, string | undefined> = {}) {
    return {
      ...process.env,
      QNX_TARGET: undefined,
      QNX_HOST: undefined,
      PROCESSOR: undefined,
      MKIFS_PATH: undefined,
      PATH: `${binDir}:/usr/bin:/bin`,
      ...extra,
    };
  }

  function run(args: string[], env: Record<string, string | undefined> = {}) {
    return spawnSync(process.execPath, [SCRIPT, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: cleanEnv(env),
    });
  }

  function writeStub(exitCode: number) {
    // Records its arguments to mkifs-args.log in the test cwd, then exits
    // with the requested code.
    const stub = [
      '#!/bin/sh',
      'echo "$@" >> mkifs-args.log',
      `exit ${exitCode}`,
      '',
    ].join('\n');
    const stubPath = join(binDir, 'mkifs');
    writeFileSync(stubPath, stub);
    chmodSync(stubPath, 0o755);
  }

  function stubLog() {
    const logPath = join(dir, 'mkifs-args.log');
    return existsSync(logPath) ? readFileSync(logPath, 'utf8').trim() : '';
  }

  function writeBuildfile(name = 'input.build') {
    writeFileSync(join(dir, name), '[image=0x100000]\n');
    return name;
  }

  it('--help prints usage and exits 0', () => {
    const r = run(['--help']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Usage:');
    expect(r.stdout).toContain('node scripts/qnx-build.mjs <buildfile> [output.ifs]');
  });

  it('-h prints usage and exits 0', () => {
    const r = run(['-h']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Usage:');
  });

  it('no arguments prints usage and exits 1', () => {
    const r = run([]);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('Usage:');
  });

  it('--check without mkifs reports SDP not found and exits 2', () => {
    const r = run(['--check']);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('QNX SDP 8.0 was not found on this machine.');
    expect(r.stderr).toContain('https://www.qnx.com/getqnx');
  });

  it('missing buildfile errors clearly and exits 1', () => {
    const r = run(['tidak-ada.build']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Buildfile not found: tidak-ada.build');
  });

  it('--check with a stub mkifs reports the environment and exits 0', () => {
    writeStub(0);
    const r = run(['--check'], {
      QNX_TARGET: '/opt/qnx/target',
      PROCESSOR: 'x86_64',
      MKIFS_PATH: '/opt/qnx/mkifs',
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Environment OK: mkifs is available.');
    expect(r.stdout).toContain(`mkifs: ${join(binDir, 'mkifs')}`);
    expect(r.stdout).toContain('QNX_TARGET: /opt/qnx/target');
    expect(r.stdout).toContain('PROCESSOR: x86_64');
    expect(r.stdout).toContain('MKIFS_PATH: /opt/qnx/mkifs');
  });

  it('--check finds mkifs under $QNX_HOST/usr/bin without PATH help', () => {
    const hostBin = join(dir, 'host', 'usr', 'bin');
    mkdirSync(hostBin, { recursive: true });
    const stubPath = join(hostBin, 'mkifs');
    writeFileSync(stubPath, '#!/bin/sh\nexit 0\n');
    chmodSync(stubPath, 0o755);
    const r = run(['--check'], {
      QNX_HOST: join(dir, 'host'),
      PATH: '/usr/bin:/bin',
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(`mkifs: ${stubPath}`);
  });

  it('--check ignores a mkifs reachable only via a relative PATH entry', () => {
    const stubPath = join(dir, 'mkifs');
    writeFileSync(stubPath, '#!/bin/sh\nexit 0\n');
    chmodSync(stubPath, 0o755);
    const r = run(['--check'], { PATH: '.:/usr/bin:/bin' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('QNX SDP 8.0 was not found');
  });

  it('--check ignores a mkifs in a world-writable PATH directory', () => {
    writeStub(0);
    chmodSync(binDir, 0o777);
    const r = run(['--check']);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('QNX SDP 8.0 was not found');
  });

  it('build succeeds via stub mkifs, prints the QEMU boot command, exits 0', () => {
    writeStub(0);
    const buildfile = writeBuildfile();
    const r = run([buildfile, 'out.ifs']);
    expect(r.status).toBe(0);
    expect(stubLog()).toBe('input.build out.ifs');
    expect(r.stdout).toContain('QNX_TARGET: (not set)');
    expect(r.stdout).toContain('PROCESSOR: (not set)');
    expect(r.stdout).toContain('MKIFS_PATH: (not set)');
    expect(r.stdout).toContain('Done: out.ifs');
    expect(r.stdout).toContain('qemu-system-x86_64');
    expect(r.stdout).toContain('-kernel out.ifs');
  });

  it('build without an output name defaults to output.ifs', () => {
    writeStub(0);
    const buildfile = writeBuildfile();
    const r = run([buildfile]);
    expect(r.status).toBe(0);
    expect(stubLog()).toBe('input.build output.ifs');
    expect(r.stdout).toContain('Done: output.ifs');
  });

  it('failing stub mkifs forwards its exit code', () => {
    writeStub(3);
    const buildfile = writeBuildfile();
    const r = run([buildfile, 'out.ifs']);
    expect(r.status).toBe(3);
    expect(stubLog()).toBe('input.build out.ifs');
    expect(r.stderr).toContain('mkifs exited with code 3');
  });
});

/** Minimal 64-bit ELF header with the given e_machine. */
function minimalElf(machine: number): Buffer {
  const buf = Buffer.alloc(64);
  buf.writeUInt8(0x7f, 0);
  buf.write('ELF', 1, 'ascii');
  buf.writeUInt8(2, 4); // 64-bit
  buf.writeUInt8(1, 5); // little-endian
  buf.writeUInt16LE(machine, 18);
  return buf;
}

describe('scripts/qnx-build.mjs --analyze', () => {
  let dir: string;
  let binDir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'qnx-analyze-test-'));
    binDir = join(dir, 'bin');
    mkdirSync(binDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function cleanEnv(extra: Record<string, string | undefined> = {}) {
    return {
      ...process.env,
      QNX_TARGET: undefined,
      QNX_HOST: undefined,
      PROCESSOR: undefined,
      MKIFS_PATH: undefined,
      PATH: `${binDir}:/usr/bin:/bin`,
      ...extra,
    };
  }

  function run(args: string[], env: Record<string, string | undefined> = {}) {
    return spawnSync(process.execPath, [SCRIPT, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: cleanEnv(env),
    });
  }

  function writeFixtureBuildfile() {
    // Real host files: an x86-64 ELF, an AArch64 ELF, a plain text file.
    writeFileSync(join(dir, 'app'), minimalElf(62));
    writeFileSync(join(dir, 'arm-app'), minimalElf(183));
    writeFileSync(join(dir, 'notes.txt'), 'hello\n');
    writeFileSync(join(dir, 'big.txt'), 'A'.repeat(10_000));
    writeFileSync(
      join(dir, 'input.build'),
      [
        '# a comment',
        '[uid=5 gid=5] app',
        '[+compress] big.txt',
        'notes.txt',
        '[+script] init = {',
        '  echo hi',
        '}',
        'arm-app',
        'ghost.bin',
        '',
      ].join('\n'),
    );
    return 'input.build';
  }

  function analyzeJson(buildfile: string, extraArgs: string[] = []) {
    const r = run(['--analyze', buildfile, '--json', ...extraArgs]);
    expect(r.status).toBe(0);
    return JSON.parse(r.stdout);
  }

  it('reports real sizes and ELF CPUs without needing mkifs', () => {
    const buildfile = writeFixtureBuildfile();
    // No stub mkifs is written and PATH has none: --analyze must not
    // need the SDP at all.
    const a = analyzeJson(buildfile);
    expect(a.buildfile).toBe(buildfile);
    expect(a.budgetBytes).toBe(16 * 1024 * 1024);
    expect(a.targetCpu).toBe('x86-64');
    expect(a.totals.files).toBe(6);
    expect(a.totals.missing).toBe(1);
    expect(a.overBudget).toBe(false);

    const byTarget = new Map(a.entries.map((e: any) => [e.target, e]));
    const app = byTarget.get('app');
    expect(app.exists).toBe(true);
    expect(app.size).toBe(64);
    expect(app.elfMachine).toBe(62);
    expect(app.elfName).toBe('x86-64');
    expect(app.compressedSize).toBeNull();

    const arm = byTarget.get('arm-app');
    expect(arm.elfMachine).toBe(183);
    expect(arm.elfName).toBe('AArch64');

    const notes = byTarget.get('notes.txt');
    expect(notes.size).toBe(6);
    expect(notes.elfMachine).toBeNull();

    const ghost = byTarget.get('ghost.bin');
    expect(ghost.exists).toBe(false);
    expect(ghost.size).toBeNull();

    const init = byTarget.get('init');
    expect(init.exists).toBe(true);
    expect(init.host).toBeNull();
    // Inline contents are [head, ...body].join('\n'); head is empty here,
    // so the contents start with the '\n' after the opening line.
    expect(init.size).toBe(Buffer.byteLength('\n  echo hi', 'utf8'));
  });

  it('estimates a compressed size for +compress entries', () => {
    const buildfile = writeFixtureBuildfile();
    const a = analyzeJson(buildfile);
    const big = a.entries.find((e: any) => e.target === 'big.txt');
    expect(big.size).toBe(10_000);
    expect(big.compressedSize).toBeGreaterThan(0);
    expect(big.compressedSize).toBeLessThan(10_000);
    expect(a.totals.estimatedBytes).toBeLessThan(a.totals.rawBytes);
  });

  it('flags a wrong-CPU binary in the human output', () => {
    const buildfile = writeFixtureBuildfile();
    const r = run(['--analyze', buildfile]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('arm-app');
    expect(r.stdout).toContain('AArch64');
    expect(r.stdout).toContain('WRONG CPU (want x86-64)');
    expect(r.stdout).toContain('MISSING');
    expect(r.stdout).toContain('WARNING: 1 file(s) not found');
  });

  it('warns and sets overBudget when the estimate exceeds --budget', () => {
    const buildfile = writeFixtureBuildfile();
    // The fixture's estimated size is ~190 B (big.txt compresses well),
    // so a 100-byte budget is over budget.
    const a = analyzeJson(buildfile, ['--budget', '100']);
    expect(a.budgetBytes).toBe(100);
    expect(a.overBudget).toBe(true);
    const r = run(['--analyze', buildfile, '--budget', '100']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('WARNING: estimated image size exceeds');
  });

  it('accepts --budget in bytes and megabytes', () => {
    const buildfile = writeFixtureBuildfile();
    expect(analyzeJson(buildfile, ['--budget', '16777216']).budgetBytes).toBe(
      16_777_216,
    );
    expect(analyzeJson(buildfile, ['--budget', '8M']).budgetBytes).toBe(
      8 * 1024 * 1024,
    );
  });

  it('resolves an absolute host path', () => {
    writeFileSync(join(dir, 'app'), minimalElf(62));
    writeFileSync(join(dir, 'input.build'), `app=${join(dir, 'app')}\n`);
    const a = analyzeJson('input.build');
    expect(a.entries[0].exists).toBe(true);
    expect(a.entries[0].elfMachine).toBe(62);
  });

  it('errors clearly without a buildfile, a missing buildfile, or a bad budget', () => {
    const noFile = run(['--analyze']);
    expect(noFile.status).toBe(1);
    expect(noFile.stderr).toContain('Usage:');

    const missing = run(['--analyze', 'tidak-ada.build']);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain('Buildfile not found: tidak-ada.build');

    const buildfile = writeFixtureBuildfile();
    const badBudget = run(['--analyze', buildfile, '--budget', 'abc']);
    expect(badBudget.status).toBe(1);
    expect(badBudget.stderr).toContain('Invalid --budget value');
  });
});
