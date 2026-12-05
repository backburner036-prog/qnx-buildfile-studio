import type { Diagnostic } from '../validator';
import { elfMachineName } from '../validator';

/**
 * Image analysis — the data produced by `node scripts/qnx-build.mjs
 * --analyze <buildfile> --json`. The browser has no filesystem access,
 * so the companion script measures host files and the app loads its JSON
 * output (same pattern as Import .build).
 */

export const DEFAULT_FLASH_BUDGET_MB = 16;
export const DEFAULT_FLASH_BUDGET_BYTES =
  DEFAULT_FLASH_BUDGET_MB * 1024 * 1024;

/** x86-64 e_machine — this project's QEMU target. */
export const TARGET_ELF_MACHINE = 62;

export interface ImageAnalysisEntry {
  line: number;
  target: string;
  host: string | null;
  exists: boolean;
  size: number | null;
  compressedSize: number | null;
  elfMachine: number | null;
  elfName: string | null;
}

export interface ImageAnalysisTotals {
  files: number;
  missing: number;
  rawBytes: number;
  estimatedBytes: number;
}

export interface ImageAnalysis {
  buildfile: string;
  budgetBytes: number;
  targetCpu: string;
  entries: ImageAnalysisEntry[];
  totals: ImageAnalysisTotals;
  overBudget: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** null stays null, a finite number stays a number, anything else is
 *  undefined (invalid). */
function asNullableNumber(value: unknown): number | null | undefined {
  if (value === null) return null;
  return asNumber(value) ?? undefined;
}

/** Parse --analyze --json output. Returns null for anything that is not
 *  a well-formed analysis (bad JSON, wrong shape, non-numeric fields). */
export function parseAnalysisJson(text: string): ImageAnalysis | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  if (!Array.isArray(parsed.entries)) return null;
  const budgetBytes = asNumber(parsed.budgetBytes);
  if (budgetBytes === null) return null;
  if (!isRecord(parsed.totals)) return null;
  const rawBytes = asNumber(parsed.totals.rawBytes);
  const estimatedBytes = asNumber(parsed.totals.estimatedBytes);
  const files = asNumber(parsed.totals.files);
  const missing = asNumber(parsed.totals.missing);
  if (rawBytes === null || estimatedBytes === null || files === null || missing === null) {
    return null;
  }
  const entries: ImageAnalysisEntry[] = [];
  for (const raw of parsed.entries as unknown[]) {
    if (!isRecord(raw)) return null;
    const line = asNumber(raw.line);
    if (line === null || typeof raw.target !== 'string') return null;
    const size = asNullableNumber(raw.size);
    const compressedSize = asNullableNumber(raw.compressedSize);
    const elfMachine = asNullableNumber(raw.elfMachine);
    if (size === undefined || compressedSize === undefined || elfMachine === undefined) {
      return null;
    }
    entries.push({
      line,
      target: raw.target,
      host: typeof raw.host === 'string' ? raw.host : null,
      exists: raw.exists === true,
      size,
      compressedSize,
      elfMachine,
      elfName: typeof raw.elfName === 'string' ? raw.elfName : null,
    });
  }
  return {
    buildfile: typeof parsed.buildfile === 'string' ? parsed.buildfile : '',
    budgetBytes,
    targetCpu: typeof parsed.targetCpu === 'string' ? parsed.targetCpu : 'x86-64',
    entries,
    totals: { files, missing, rawBytes, estimatedBytes },
    overBudget: parsed.overBudget === true,
  };
}

/** Recompute totals from the entries (guards against a hand-edited JSON)
 *  and the over-budget verdict for a given budget. */
export function analysisTotals(
  analysis: ImageAnalysis,
  budgetBytes: number = analysis.budgetBytes,
): ImageAnalysisTotals & { overBudget: boolean } {
  let rawBytes = 0;
  let estimatedBytes = 0;
  let missing = 0;
  for (const entry of analysis.entries) {
    if (!entry.exists || entry.size === null) {
      missing += 1;
      continue;
    }
    rawBytes += entry.size;
    estimatedBytes += entry.compressedSize ?? entry.size;
  }
  return {
    files: analysis.entries.length,
    missing,
    rawBytes,
    estimatedBytes,
    overBudget: estimatedBytes > budgetBytes,
  };
}

/** Return a copy of the analysis with a different budget applied. */
export function withBudget(
  analysis: ImageAnalysis,
  budgetBytes: number,
): ImageAnalysis {
  const totals = analysisTotals(analysis, budgetBytes);
  return {
    ...analysis,
    budgetBytes,
    totals: {
      files: totals.files,
      missing: totals.missing,
      rawBytes: totals.rawBytes,
      estimatedBytes: totals.estimatedBytes,
    },
    overBudget: totals.overBudget,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

/**
 * Turn an analysis into diagnostics and merge them with the validator's.
 *
 * - Missing host file → R07 (the browser validator skips R07 without a
 *   resolver, so this never duplicates it).
 * - Wrong-CPU ELF binary → R28 (same rule the validator fires when it has
 *   an elfMachine resolver; the browser has none, so no duplicate).
 * - Over budget → a `BUDGET` warning, not a validator rule: the flash
 *   budget is a whole-image total, not a per-line syntax problem.
 */
export function analysisToDiagnostics(analysis: ImageAnalysis): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const entry of analysis.entries) {
    if (!entry.exists) {
      diagnostics.push({
        ruleId: 'R07',
        severity: 'error',
        line: entry.line,
        message: `File "${entry.target}" tidak ditemukan di mesin ini`,
        why: 'mkifs mencari file host di direktori buildfile, direktori kerja, MKIFS_PATH dan $QNX_TARGET/$PROCESSOR; tidak satu pun yang punya file ini.',
        fix: 'Perbaiki nama file di buildfile, atau letakkan file host di salah satu direktori pencarian mkifs.',
      });
    } else if (
      entry.elfMachine !== null &&
      entry.elfMachine !== TARGET_ELF_MACHINE
    ) {
      diagnostics.push({
        ruleId: 'R28',
        severity: 'error',
        line: entry.line,
        message: `Binary "${entry.target}" dibangun untuk ${entry.elfName ?? elfMachineName(entry.elfMachine)}, bukan x86-64`,
        why: 'Image ini di-boot di QEMU x86-64; binary untuk CPU lain tidak bisa dijalankan di target ini.',
        fix: 'Bangun ulang binary untuk x86-64, atau ganti dengan binary x86-64.',
      });
    }
  }
  if (analysis.overBudget) {
    diagnostics.push({
      ruleId: 'BUDGET',
      severity: 'warning',
      line: 1,
      message: `Perkiraan ukuran image ${formatBytes(analysis.totals.estimatedBytes)} melebihi budget flash ${formatBytes(analysis.budgetBytes)}`,
      why: 'Total estimasi (gzip, bukan kompresi mkifs) lebih besar dari budget flash yang dipasang.',
      fix: 'Kurangi file di buildfile, aktifkan +compress pada file besar, atau naikkan budget flash di panel Build.',
    });
  }
  return diagnostics;
}
