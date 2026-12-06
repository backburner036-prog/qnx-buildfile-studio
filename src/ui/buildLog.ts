/**
 * buildLog.ts — pure helpers for the BuildPanel (T5b).
 *
 * Parses mkifs build log lines into structured entries and formats build
 * durations. Kept free of React so it can be unit-tested with plain vitest
 * (this repo has no jsdom; components are proven via `npm run build` +
 * the dev server instead).
 *
 * BEST-EFFORT WARNING: the exact wording of real mkifs output has NOT
 * been verified against a live SDP install — SDP 8.0 is not installed on
 * this VM yet, so no real mkifs run exists to compare against. The
 * patterns below are deliberately generic (substring matches on
 * "error"/"warning"/"mkifs:") so they degrade gracefully to `info` when
 * the real output looks different. Re-verify against a real mkifs run
 * once SDP is installed; do not treat these patterns as the documented
 * mkifs log format.
 */

export type LogEntryKind = 'info' | 'warn' | 'error';

export interface LogEntry {
  kind: LogEntryKind;
  text: string;
}

/**
 * Classify one raw mkifs log line (best-effort, see header warning).
 * - "error"/"errors" as whole word(s) (case-insensitive) -> error. A
 *   substring match would false-positive on words like "terror" — use
 *   a word boundary (fix W4, from Pattimura's T5b review).
 * - "warning" (case-insensitive) anywhere -> warn
 * - lines starting with "mkifs:" -> info (they are tool chatter, e.g.
 *   "mkifs: ..."), unless they also contain error/warning (handled above)
 * - everything else -> info
 */
export function parseLogLine(line: string): LogEntry {
  const lower = line.toLowerCase();
  if (/\berrors?\b/i.test(line)) return { kind: 'error', text: line };
  if (lower.includes('warning') || lower.includes('warn:')) {
    return { kind: 'warn', text: line };
  }
  return { kind: 'info', text: line };
}

/** Parse a whole log (array of raw lines) into structured entries. */
export function parseLog(lines: string[]): LogEntry[] {
  return lines.map(parseLogLine);
}

/**
 * Return the last log line that looks like an error, or null when there
 * is none. Used by the panel to show the most relevant line on failure.
 */
export function findRelevantErrorLine(lines: string[]): string | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (parseLogLine(lines[i]).kind === 'error') return lines[i];
  }
  return null;
}

/**
 * Derive the output image name from a buildfile name, mirroring the
 * default of scripts/qnx-build.mjs (`output.ifs` when no output is
 * given, otherwise <name>.ifs). "minimal.build" -> "minimal.ifs";
 * a name without an extension just gets ".ifs" appended.
 */
export function outputIfsName(buildfileName: string): string {
  const base = buildfileName.replace(/\.[^.]*$/, '');
  return `${base || 'output'}.ifs`;
}

/** QEMU boot command for a built .ifs image (same flags as qnx-build.mjs). */
export function qemuBootCommand(ifsName: string): string {
  return (
    'qemu-system-x86_64 -cpu max -m 512 -smp 1 -display none ' +
    `-kernel ${ifsName} -serial stdio`
  );
}

/** Format a build duration in ms as a short human string: "0.8s", "12s", "1m 05s". */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) {
    const whole = ms / 1000;
    return `${whole.toFixed(whole < 10 ? 1 : 0)}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}m ${String(rest).padStart(2, '0')}s`;
}
