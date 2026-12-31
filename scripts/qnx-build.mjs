#!/usr/bin/env node
/**
 * qnx-build.mjs — companion build script for QNX Buildfile Studio.
 *
 * Runs `mkifs` on a buildfile to produce a QNX boot image (.ifs).
 * Requires QNX SDP 8.0 installed on this machine (free non-commercial
 * licence via QNX Everywhere: https://www.qnx.com/getqnx).
 *
 * If the SDP is not installed, this script reports that clearly and exits
 * non-zero instead of failing with a cryptic error. The web app's parser
 * and validator do NOT need the SDP — only this build step does.
 *
 * Usage:
 *   node scripts/qnx-build.mjs <buildfile> [output.ifs]
 *   node scripts/qnx-build.mjs --check   # only check the environment
 *
 * Before running a build, source the SDP environment first:
 *   source ~/qnx800/qnxsdp-env.sh
 */
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
} from 'node:fs';
import { gzipSync } from 'node:zlib';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';

const SDP_SETUP_HINT = [
  'QNX SDP 8.0 was not found on this machine.',
  '',
  'To install it (free, non-commercial licence):',
  '  1. Request a licence at https://www.qnx.com/getqnx (myQNX account),',
  '     then accept and deploy it.',
  '  2. Install the QNX Software Center and install QNX SDP 8.0',
  '     (about 6.4 GB) plus the Quick Start Target Image for QEMU.',
  '  3. Source the environment before building:',
  '       source ~/qnx800/qnxsdp-env.sh',
  '',
  'The web app still works without the SDP — only this build step needs it.',
].join('\n');

/**
 * Resolve `mkifs` to an absolute path without trusting PATH blindly.
 *
 * Order: `$QNX_HOST/usr/bin` first (set by qnxsdp-env.sh, explicitly
 * configured by the user), then PATH entries that are absolute and not
 * writable by everyone — relative or empty entries (which mean the
 * current directory) and world-writable directories are skipped,
 * so a stray `mkifs` planted in the working directory or a shared temp
 * dir is never executed. The result is always spawned by absolute path.
 */
function findMkifs() {
  const isExecutableFile = (candidate) => {
    try {
      const stat = statSync(candidate);
      return stat.isFile() && (stat.mode & 0o111) !== 0;
    } catch {
      return false;
    }
  };

  const qnxHost = process.env.QNX_HOST;
  if (qnxHost && isAbsolute(qnxHost)) {
    const candidate = join(qnxHost, 'usr', 'bin', 'mkifs');
    if (isExecutableFile(candidate)) return candidate;
  }

  for (const entry of (process.env.PATH ?? '').split(delimiter)) {
    if (!entry || !isAbsolute(entry)) continue;
    let stat;
    try {
      stat = statSync(entry);
    } catch {
      continue;
    }
    if (!stat.isDirectory() || (stat.mode & 0o002) !== 0) continue;
    const candidate = join(entry, 'mkifs');
    if (isExecutableFile(candidate)) return candidate;
  }
  return null;
}

function printEnvironment(mkifsPath) {
  console.log(`mkifs: ${mkifsPath}`);
  console.log(`QNX_TARGET: ${process.env.QNX_TARGET ?? '(not set)'}`);
  console.log(`PROCESSOR: ${process.env.PROCESSOR ?? '(not set)'}`);
  console.log(`MKIFS_PATH: ${process.env.MKIFS_PATH ?? '(not set)'}`);
  if (!process.env.QNX_TARGET) {
    console.log(
      'Note: QNX_TARGET is usually set by sourcing qnxsdp-env.sh in the SDP install dir.',
    );
  }
}

function printUsage() {
  console.log('Usage:');
  console.log('  node scripts/qnx-build.mjs <buildfile> [output.ifs]');
  console.log('  node scripts/qnx-build.mjs --check   # only check the environment');
  console.log('  node scripts/qnx-build.mjs --analyze <buildfile> [--budget 16M] [--json]');
  console.log('    # report per-file host sizes, a compressed-size estimate and');
  console.log('    # the ELF CPU of each binary — no mkifs/SDP needed');
}

// ---------------------------------------------------------------------------
// --analyze: flash budget + ELF CPU check (no mkifs/SDP needed).
//
// Scans a buildfile the same way the web app's parser does (leading
// `[...]` groups, `target=host` mappings, `{ ... }` inline blocks),
// resolves each host file the way mkifs does (buildfile dir, cwd,
// MKIFS_PATH, $QNX_TARGET/$PROCESSOR), and reports sizes. The compressed
// estimate is gzip, not mkifs compression — it is labelled as an estimate.
// ---------------------------------------------------------------------------

const ELF_MACHINE_NAMES = {
  3: 'Intel 80386 (x86, 32-bit)',
  8: 'MIPS',
  20: 'PowerPC',
  21: 'PowerPC 64-bit',
  40: 'ARM',
  43: 'RISC-V',
  62: 'x86-64',
  183: 'AArch64',
};

function elfMachineName(machine) {
  return ELF_MACHINE_NAMES[machine] ?? `unknown CPU (e_machine ${machine})`;
}

/** Read e_machine from an ELF header, or null when the file is not ELF. */
function readElfMachine(filePath) {
  let fd;
  try {
    fd = openSync(filePath, 'r');
    const buf = Buffer.alloc(64);
    const n = readSync(fd, buf, 0, 64, 0);
    if (n < 20) return null;
    if (buf[0] !== 0x7f || buf[1] !== 0x45 || buf[2] !== 0x4c || buf[3] !== 0x46) {
      return null;
    }
    const littleEndian = buf[5] === 1;
    return littleEndian ? buf.readUInt16LE(18) : buf.readUInt16BE(18);
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Expand ${VAR} / $VAR from the environment (mkifs does this too). */
function expandEnvVars(text) {
  return text.replace(/\$\{([^}]+)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (_, braced, plain) => {
    const name = braced ?? plain;
    return process.env[name] ?? '';
  });
}

/** Scan a buildfile into file entries. Mirrors the web app parser's line
 *  handling; returns { line, target, host, compress, inlineContents }. */
function scanBuildfileEntries(text) {
  const physical = text.split(/\r?\n/);
  const entries = [];
  let inBlock = false;
  let blockStart = 0;
  let blockTarget = '';
  let blockCompress = false;
  let blockContents = [];

  for (let i = 0; i < physical.length; i++) {
    const raw = physical[i];
    const lineNo = i + 1;
    if (inBlock) {
      if (raw.trim() === '}') {
        entries.push({
          line: blockStart,
          target: blockTarget,
          host: null,
          compress: blockCompress,
          inlineContents: blockContents.join('\n'),
        });
        inBlock = false;
        blockContents = [];
      } else {
        blockContents.push(raw);
      }
      continue;
    }

    const hash = raw.indexOf('#');
    const code = hash >= 0 ? raw.slice(0, hash) : raw;
    let rest = code.trimStart();
    let groupsText = '';
    while (rest.startsWith('[')) {
      const close = rest.indexOf(']');
      if (close < 0) break;
      groupsText += rest.slice(0, close + 1) + ' ';
      rest = rest.slice(close + 1).trimStart();
    }
    const compress = /(?:^|[\s\[])\+compress(?:[\s\],]|$)/.test(groupsText);
    const spec = rest.trim();
    if (spec === '') continue;

    const brace = spec.indexOf('{');
    if (brace >= 0) {
      const before = spec.slice(0, brace).trim();
      if (before.endsWith('=')) {
        const target = before.slice(0, -1).trim();
        const closeBrace = spec.indexOf('}', brace + 1);
        if (closeBrace > brace) {
          entries.push({
            line: lineNo,
            target,
            host: null,
            compress,
            inlineContents: spec.slice(brace + 1, closeBrace),
          });
        } else {
          inBlock = true;
          blockStart = lineNo;
          blockTarget = target;
          blockCompress = compress;
          blockContents = [spec.slice(brace + 1)];
        }
        continue;
      }
    }

    const eq = spec.indexOf('=');
    if (eq >= 0) {
      entries.push({
        line: lineNo,
        target: spec.slice(0, eq).trim(),
        host: spec.slice(eq + 1).trim(),
        compress,
        inlineContents: null,
      });
    } else {
      entries.push({
        line: lineNo,
        target: spec,
        host: null,
        compress,
        inlineContents: null,
      });
    }
  }

  if (inBlock) {
    entries.push({
      line: blockStart,
      target: blockTarget,
      host: null,
      compress: blockCompress,
      inlineContents: blockContents.join('\n'),
    });
  }
  return entries;
}

/** Resolve a host path the way mkifs searches: buildfile dir, cwd,
 *  MKIFS_PATH entries, $QNX_TARGET/$PROCESSOR (+ its lib/usr/lib/sbin/
 *  usr/sbin/bin/usr/bin subdirs, which is where mkifs looks for bare
 *  names like `libc.so.6` or `sh`). PROCESSOR defaults to x86_64 when
 *  unset — that is this project's QEMU target. Returns the first path
 *  that exists, or null. */
function resolveHostPath(host, buildfileDir) {
  const expanded = expandEnvVars(host);
  if (isAbsolute(expanded)) return existsSync(expanded) ? expanded : null;
  const candidates = [join(buildfileDir, expanded), join(process.cwd(), expanded)];
  const mkifsPath = process.env.MKIFS_PATH;
  if (mkifsPath) {
    for (const dir of mkifsPath.split(':')) {
      if (dir) candidates.push(join(dir, expanded));
    }
  }
  const qnxTarget = process.env.QNX_TARGET;
  const processor = process.env.PROCESSOR || 'x86_64';
  if (qnxTarget) {
    const base = join(qnxTarget, processor);
    for (const sub of ['lib', 'usr/lib', 'sbin', 'usr/sbin', 'bin', 'usr/bin']) {
      candidates.push(join(base, sub, expanded));
    }
  }
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

const GZIP_SIZE_CAP = 64 * 1024 * 1024;

function gzipSize(buffer) {
  if (buffer.length > GZIP_SIZE_CAP) return null;
  return gzipSync(buffer).length;
}

function parseBudget(text) {
  const m = /^(\d+(?:\.\d+)?)\s*([kmg]i?b?)?$/i.exec(text.trim());
  if (!m) return null;
  const value = Number(m[1]);
  const suffix = (m[2] ?? '').toLowerCase();
  const mult =
    suffix.startsWith('k') ? 1024 : suffix.startsWith('m') ? 1024 ** 2 : suffix.startsWith('g') ? 1024 ** 3 : 1;
  return Math.floor(value * mult);
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

function analyzeBuildfile(buildfile, budgetBytes) {
  const text = readFileSync(buildfile, 'utf8');
  const buildfileDir = dirname(resolve(buildfile));
  const scanned = scanBuildfileEntries(text);
  const entries = scanned.map((entry) => {
    if (entry.inlineContents !== null) {
      const size = Buffer.byteLength(entry.inlineContents, 'utf8');
      const compressedSize = entry.compress
        ? gzipSize(Buffer.from(entry.inlineContents, 'utf8'))
        : null;
      return {
        line: entry.line,
        target: entry.target,
        host: null,
        exists: true,
        size,
        compressedSize,
        elfMachine: null,
        elfName: null,
      };
    }
    const hostPath = entry.host ?? entry.target;
    const resolved = resolveHostPath(hostPath, buildfileDir);
    if (resolved === null) {
      return {
        line: entry.line,
        target: entry.target,
        host: hostPath,
        exists: false,
        size: null,
        compressedSize: null,
        elfMachine: null,
        elfName: null,
      };
    }
    const size = statSync(resolved).size;
    const machine = readElfMachine(resolved);
    const compressedSize = entry.compress
      ? gzipSize(readFileSync(resolved))
      : null;
    return {
      line: entry.line,
      target: entry.target,
      host: resolved,
      exists: true,
      size,
      compressedSize,
      elfMachine: machine,
      elfName: machine === null ? null : elfMachineName(machine),
    };
  });
  let rawBytes = 0;
  let estimatedBytes = 0;
  let missing = 0;
  for (const entry of entries) {
    if (!entry.exists) {
      missing += 1;
      continue;
    }
    rawBytes += entry.size;
    estimatedBytes += entry.compressedSize ?? entry.size;
  }
  return {
    buildfile,
    budgetBytes,
    targetCpu: 'x86-64',
    entries,
    totals: {
      files: entries.length,
      missing,
      rawBytes,
      estimatedBytes,
    },
    overBudget: estimatedBytes > budgetBytes,
  };
}

function printAnalysisHuman(analysis) {
  console.log(`Image analysis: ${analysis.buildfile}`);
  console.log(
    'line  target  size  compressed (gzip estimate)  ELF CPU',
  );
  for (const entry of analysis.entries) {
    const size = entry.exists ? formatBytes(entry.size) : 'MISSING';
    const compressed =
      entry.compressedSize === null ? '-' : formatBytes(entry.compressedSize);
    const elf = entry.elfName ?? '-';
    const wrongCpu =
      entry.elfMachine !== null && entry.elfMachine !== 62
        ? `  <-- WRONG CPU (want x86-64)`
        : '';
    console.log(
      `  ${entry.line}  ${entry.target}  ${size}  ${compressed}  ${elf}${wrongCpu}`,
    );
  }
  console.log(
    `Total: ${analysis.totals.files} files, ${analysis.totals.missing} missing, ` +
      `raw ${formatBytes(analysis.totals.rawBytes)}, estimated ` +
      `${formatBytes(analysis.totals.estimatedBytes)} (gzip estimate, not mkifs compression)`,
  );
  console.log(`Budget: ${formatBytes(analysis.budgetBytes)}`);
  if (analysis.overBudget) {
    console.log(
      `WARNING: estimated image size exceeds the flash budget by ` +
        `${formatBytes(analysis.totals.estimatedBytes - analysis.budgetBytes)}.`,
    );
  } else {
    console.log('OK: estimated image size fits the flash budget.');
  }
  if (analysis.totals.missing > 0) {
    console.log(
      `WARNING: ${analysis.totals.missing} file(s) not found on this machine ` +
        `(R07); the build would fail.`,
    );
  }
}

function main() {
  const args = process.argv.slice(2);

  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printUsage();
    process.exit(args.length === 0 ? 1 : 0);
  }

  if (args.includes('--analyze')) {
    const idx = args.indexOf('--analyze');
    const buildfile = args[idx + 1];
    if (!buildfile || buildfile.startsWith('-')) {
      console.error('Usage: node scripts/qnx-build.mjs --analyze <buildfile> [--budget 16M] [--json]');
      process.exit(1);
    }
    if (!existsSync(buildfile)) {
      console.error(`Buildfile not found: ${buildfile}`);
      process.exit(1);
    }
    let budgetBytes = 16 * 1024 * 1024;
    const budgetIdx = args.indexOf('--budget');
    if (budgetIdx >= 0) {
      const parsed = parseBudget(args[budgetIdx + 1] ?? '');
      if (parsed === null) {
        console.error(`Invalid --budget value: ${args[budgetIdx + 1] ?? ''} (use e.g. 16M, 8M, 16777216)`);
        process.exit(1);
      }
      budgetBytes = parsed;
    }
    const analysis = analyzeBuildfile(buildfile, budgetBytes);
    if (args.includes('--json')) {
      console.log(JSON.stringify(analysis, null, 2));
    } else {
      printAnalysisHuman(analysis);
      console.log(
        'Tip: add --json to load this report into Buildfile Studio (Build panel → Load analysis JSON).',
      );
    }
    process.exit(0);
  }

  if (args.includes('--check')) {
    const mkifsPath = findMkifs();
    if (mkifsPath === null) {
      console.error(SDP_SETUP_HINT);
      process.exit(2);
    }
    printEnvironment(mkifsPath);
    console.log('Environment OK: mkifs is available.');
    process.exit(0);
  }

  const [buildfile, output] = args;
  if (!existsSync(buildfile)) {
    console.error(`Buildfile not found: ${buildfile}`);
    process.exit(1);
  }

  const mkifsPath = findMkifs();
  if (mkifsPath === null) {
    console.error(SDP_SETUP_HINT);
    process.exit(2);
  }

  printEnvironment(mkifsPath);
  const outFile = output ?? 'output.ifs';

  console.log(`Building ${buildfile} -> ${outFile} ...`);
  const result = spawnSync(mkifsPath, [buildfile, outFile], {
    stdio: 'inherit',
  });
  if (result.error) {
    console.error(`Failed to run mkifs: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`mkifs exited with code ${result.status}. See the log above.`);
    process.exit(result.status ?? 1);
  }
  console.log(`Done: ${outFile}`);
  console.log(
    'Boot it in QEMU: qemu-system-x86_64 -cpu max -m 512 -smp 1 -display none ' +
      `-kernel ${outFile} -serial stdio`,
  );
}

main();

