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
