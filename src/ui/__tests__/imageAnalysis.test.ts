import { describe, expect, it } from 'vitest';
import {
  analysisToDiagnostics,
  analysisTotals,
  formatBytes,
  parseAnalysisJson,
  withBudget,
} from '../imageAnalysis';
import type { ImageAnalysis } from '../imageAnalysis';

function sampleAnalysis(overrides: Partial<ImageAnalysis> = {}): ImageAnalysis {
  return {
    buildfile: 'input.build',
    budgetBytes: 16 * 1024 * 1024,
    targetCpu: 'x86-64',
    entries: [
      {
        line: 1,
        target: 'app',
        host: '/tmp/app',
        exists: true,
        size: 64,
        compressedSize: null,
        elfMachine: 62,
        elfName: 'x86-64',
      },
      {
        line: 2,
        target: 'arm-app',
        host: '/tmp/arm-app',
        exists: true,
        size: 64,
        compressedSize: null,
        elfMachine: 183,
        elfName: 'AArch64',
      },
      {
        line: 3,
        target: 'ghost.bin',
        host: 'ghost.bin',
        exists: false,
        size: null,
        compressedSize: null,
        elfMachine: null,
        elfName: null,
      },
    ],
    totals: { files: 3, missing: 1, rawBytes: 128, estimatedBytes: 128 },
    overBudget: false,
    ...overrides,
  };
}

describe('parseAnalysisJson', () => {
  it('parses --analyze --json output', () => {
    const parsed = parseAnalysisJson(JSON.stringify(sampleAnalysis()));
    expect(parsed).not.toBeNull();
    expect(parsed?.entries).toHaveLength(3);
    expect(parsed?.budgetBytes).toBe(16 * 1024 * 1024);
    expect(parsed?.entries[1].elfName).toBe('AArch64');
  });

  it('returns null for bad JSON or a wrong shape', () => {
    expect(parseAnalysisJson('not json')).toBeNull();
    expect(parseAnalysisJson('[]')).toBeNull();
    expect(parseAnalysisJson('{}')).toBeNull();
    expect(parseAnalysisJson('{"entries": "nope"}')).toBeNull();
    expect(parseAnalysisJson('{"entries": [], "budgetBytes": "16M"}')).toBeNull();
    expect(
      parseAnalysisJson(
        JSON.stringify({ ...sampleAnalysis(), entries: [{ line: 1 }] }),
      ),
    ).toBeNull();
    expect(
      parseAnalysisJson(
        JSON.stringify({
          ...sampleAnalysis(),
          entries: [{ ...sampleAnalysis().entries[0], size: '64' }],
        }),
      ),
    ).toBeNull();
  });
});

describe('formatBytes', () => {
  it('formats B, KB and MB', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });
});

describe('analysisTotals', () => {
  it('recomputes totals from the entries', () => {
    const totals = analysisTotals(sampleAnalysis());
    expect(totals.files).toBe(3);
    expect(totals.missing).toBe(1);
    expect(totals.rawBytes).toBe(128);
    expect(totals.estimatedBytes).toBe(128);
    expect(totals.overBudget).toBe(false);
  });

  it('uses the compressed size when present', () => {
    const analysis = sampleAnalysis();
    analysis.entries[0].compressedSize = 20;
    const totals = analysisTotals(analysis);
    expect(totals.rawBytes).toBe(128);
    expect(totals.estimatedBytes).toBe(84);
  });

  it('detects over budget against a custom budget', () => {
    expect(analysisTotals(sampleAnalysis(), 100).overBudget).toBe(true);
    expect(analysisTotals(sampleAnalysis(), 128).overBudget).toBe(false);
  });
});

describe('withBudget', () => {
  it('applies a new budget and recomputes the verdict', () => {
    const next = withBudget(sampleAnalysis(), 100);
    expect(next.budgetBytes).toBe(100);
    expect(next.overBudget).toBe(true);
    expect(next.totals.estimatedBytes).toBe(128);
  });
});

describe('analysisToDiagnostics', () => {
  it('maps a missing file to R07 and a wrong-CPU binary to R28', () => {
    const diagnostics = analysisToDiagnostics(sampleAnalysis());
    const r07 = diagnostics.find((d) => d.ruleId === 'R07');
    expect(r07).toBeDefined();
    expect(r07?.severity).toBe('error');
    expect(r07?.line).toBe(3);
    expect(r07?.message).toContain('ghost.bin');
    const r28 = diagnostics.find((d) => d.ruleId === 'R28');
    expect(r28).toBeDefined();
    expect(r28?.severity).toBe('error');
    expect(r28?.line).toBe(2);
    expect(r28?.message).toContain('AArch64');
    // The x86-64 binary produces no diagnostic.
    expect(diagnostics.filter((d) => d.line === 1)).toEqual([]);
  });

  it('adds a BUDGET warning when over budget, and nothing when under', () => {
    const over = analysisToDiagnostics(
      withBudget(sampleAnalysis(), 100),
    );
    const budget = over.find((d) => d.ruleId === 'BUDGET');
    expect(budget).toBeDefined();
    expect(budget?.severity).toBe('warning');
    expect(budget?.message).toContain('exceeds the flash budget');

    const under = analysisToDiagnostics(sampleAnalysis());
    expect(under.find((d) => d.ruleId === 'BUDGET')).toBeUndefined();
  });

  it('produces no diagnostics for a clean analysis', () => {
    const clean = sampleAnalysis();
    clean.entries = [clean.entries[0]];
    clean.totals = { files: 1, missing: 0, rawBytes: 64, estimatedBytes: 64 };
    expect(analysisToDiagnostics(clean)).toEqual([]);
  });
});
