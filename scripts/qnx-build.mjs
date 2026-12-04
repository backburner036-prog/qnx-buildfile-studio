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
import { existsSync } from 'node:fs';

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

function findMkifs() {
  const found = spawnSync('which', ['mkifs'], { encoding: 'utf8' });
  if (found.status !== 0) return null;
  return found.stdout.trim();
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
}

function main() {
  const args = process.argv.slice(2);

  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printUsage();
    process.exit(args.length === 0 ? 1 : 0);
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
  const result = spawnSync('mkifs', [buildfile, outFile], {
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
    'Boot it in QEMU: qemu-system-x86_64 -cpu max -smp 1 -display none ' +
      `-kernel ${outFile} -serial stdio`,
  );
}

main();
