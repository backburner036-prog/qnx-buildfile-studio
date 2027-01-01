/**
 * ImageAnalysis panel component tests (no jsdom — see hooksHarness.ts).
 * The analysis data is the real --analyze JSON shape; file reading is
 * simulated at the File boundary (`file.text()`).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const harness = await import('./hooksHarness');
  return {
    ...actual,
    useState: harness.useState,
    useRef: harness.useRef,
    useMemo: harness.useMemo,
    useEffect: harness.useEffect,
  };
});

import { ImageAnalysis } from '../ImageAnalysis';
import type { ImageAnalysis as ImageAnalysisData } from '../imageAnalysis';
import {
  buttonsOf,
  findByType,
  renderComponent,
  resetHooks,
  textOf,
} from './hooksHarness';
import type { AnyElement } from './hooksHarness';

function sampleAnalysis(
  overrides: Partial<ImageAnalysisData> = {},
): ImageAnalysisData {
  return {
    buildfile: 'input.build',
    budgetBytes: 1024,
    targetCpu: 'x86-64',
    entries: [
      {
        line: 1,
        target: 'app',
        host: '/host/app',
        exists: true,
        size: 2048,
        compressedSize: 1024,
        elfMachine: 62,
        elfName: 'x86-64',
      },
      {
        line: 2,
        target: 'arm-app',
        host: '/host/arm-app',
        exists: true,
        size: 512,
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
      {
        line: 4,
        target: 'notes.txt',
        host: null,
        exists: true,
        size: 100,
        compressedSize: 50,
        elfMachine: null,
        elfName: null,
      },
    ],
    totals: { files: 4, missing: 1, rawBytes: 2660, estimatedBytes: 2124 },
    overBudget: true,
    ...overrides,
  };
}

interface PanelProps {
  analysis: ImageAnalysisData | null;
  budgetMb: number;
  onBudgetChange: (mb: number) => void;
  onLoad: (analysis: ImageAnalysisData) => void;
  onClear: () => void;
}

function panelProps(overrides: Partial<PanelProps> = {}): PanelProps {
  return {
    analysis: null,
    budgetMb: 16,
    onBudgetChange: vi.fn(),
    onLoad: vi.fn(),
    onClear: vi.fn(),
    ...overrides,
  };
}

function fileInputOf(tree: unknown): AnyElement {
  const input = findByType(tree, 'input').find(
    (el) => el.props.type === 'file',
  );
  expect(input).toBeTruthy();
  return input as AnyElement;
}

async function flushPromises(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

beforeEach(() => {
  resetHooks();
  vi.unstubAllGlobals();
});

describe('ImageAnalysis empty state', () => {
  it('explains how to produce analysis.json and offers to load it', () => {
    const tree = renderComponent(ImageAnalysis, panelProps());
    const text = textOf(tree);
    expect(text).toContain('Image analysis');
    expect(text).toContain('No analysis yet');
    expect(text).toContain(
      'node scripts/qnx-build.mjs --analyze <buildfile> --json',
    );
    expect(text).toContain('gzip estimate, not mkifs compression');
    const input = fileInputOf(tree);
    expect(input.props.accept).toBe('.json,application/json');
    expect(input.props.hidden).toBe(true);
    expect(text).not.toContain('not valid --analyze output');
  });

  it('Load button clicks the hidden file input', () => {
    const tree = renderComponent(ImageAnalysis, panelProps());
    const click = vi.fn();
    (fileInputOf(tree).props.ref as { current: unknown }).current = {
      click,
    };
    const load = buttonsOf(tree).find(
      (b) => b.label === 'Load analysis JSON',
    );
    (load?.props.onClick as () => void)();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('Load button with no input mounted does not throw', () => {
    const tree = renderComponent(ImageAnalysis, panelProps());
    const load = buttonsOf(tree).find(
      (b) => b.label === 'Load analysis JSON',
    );
    expect(() => (load?.props.onClick as () => void)()).not.toThrow();
  });
});

describe('ImageAnalysis file loading', () => {
  it('no file selected: resets the input and does nothing', async () => {
    const onLoad = vi.fn();
    const tree = renderComponent(ImageAnalysis, panelProps({ onLoad }));
    const target = { files: [] as unknown[], value: 'C:\\fake\\a.json' };
    (fileInputOf(tree).props.onChange as (e: unknown) => void)({ target });
    expect(target.value).toBe('');
    await flushPromises();
    expect(onLoad).not.toHaveBeenCalled();
  });

  it('invalid JSON shows the load error and does not call onLoad', async () => {
    const onLoad = vi.fn();
    const base = panelProps({ onLoad });
    let tree = renderComponent(ImageAnalysis, base);
    const target = {
      files: [{ text: () => Promise.resolve('not json at all') }],
      value: 'x',
    };
    (fileInputOf(tree).props.onChange as (e: unknown) => void)({ target });
    await flushPromises();
    expect(onLoad).not.toHaveBeenCalled();
    tree = renderComponent(ImageAnalysis, base);
    expect(textOf(tree)).toContain(
      'This file is not valid --analyze output',
    );
  });

  it('valid --analyze JSON loads, clears a previous error, calls onLoad', async () => {
    const onLoad = vi.fn();
    const base = panelProps({ onLoad });
    let tree = renderComponent(ImageAnalysis, base);
    // First a bad file so an error is showing.
    (fileInputOf(tree).props.onChange as (e: unknown) => void)({
      target: {
        files: [{ text: () => Promise.resolve('{}') }],
        value: 'x',
      },
    });
    await flushPromises();
    tree = renderComponent(ImageAnalysis, base);
    expect(textOf(tree)).toContain('not valid --analyze output');

    const analysis = sampleAnalysis();
    (fileInputOf(tree).props.onChange as (e: unknown) => void)({
      target: {
        files: [{ text: () => Promise.resolve(JSON.stringify(analysis)) }],
        value: 'x',
      },
    });
    await flushPromises();
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(onLoad.mock.calls[0][0]).toEqual(analysis);
    tree = renderComponent(ImageAnalysis, base);
    expect(textOf(tree)).not.toContain('not valid --analyze output');
  });
});

describe('ImageAnalysis loaded state', () => {
  it('shows totals, over-budget warning and per-entry status', () => {
    const onClear = vi.fn();
    const tree = renderComponent(
      ImageAnalysis,
      panelProps({ analysis: sampleAnalysis(), budgetMb: 1, onClear }),
    );
    const text = textOf(tree);
    expect(text).toContain('input.build');
    expect(text).toContain('4 file(s), 1 missing');
    expect(text).toContain('Raw total: 2.6 KB');
    expect(text).toContain('compressed estimate (gzip): 2.1 KB');
    // Over by estimatedBytes - budgetBytes = 2124 - 1024 = 1100 B.
    expect(text).toContain(
      'Warning: the estimated image exceeds the flash budget by 1.1 KB',
    );
    expect(text).toContain('Gzip estimate, not mkifs compression');

    const rows = findByType(tree, 'tr')
      .slice(1) // header row
      .map((row) =>
        findByType(row, 'td').map((cell) => textOf(cell)),
      );
    expect(rows).toEqual([
      ['1', 'app', '2.0 KB', '1.0 KB', 'x86-64', 'OK'],
      ['2', 'arm-app', '512 B', '—', 'AArch64', 'Wrong CPU'],
      ['3', 'ghost.bin', '—', '—', '—', 'Missing'],
      ['4', 'notes.txt', '100 B', '50 B', '—', 'OK'],
    ]);

    const clear = buttonsOf(tree).find(
      (b) => b.label === 'Clear analysis',
    );
    (clear?.props.onClick as () => void)();
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('fits-in-budget analysis says so instead of warning', () => {
    const tree = renderComponent(
      ImageAnalysis,
      panelProps({
        analysis: sampleAnalysis({ overBudget: false }),
        budgetMb: 16,
      }),
    );
    expect(textOf(tree)).toContain(
      'The estimated image fits in the flash budget.',
    );
    expect(textOf(tree)).not.toContain('exceeds the flash budget');
  });

  it('budget input reports positive numbers and ignores junk', () => {
    const onBudgetChange = vi.fn();
    const tree = renderComponent(
      ImageAnalysis,
      panelProps({ analysis: sampleAnalysis(), budgetMb: 16, onBudgetChange }),
    );
    const input = findByType(tree, 'input').find(
      (el) => el.props['aria-label'] === 'Flash budget (MB)',
    ) as AnyElement;
    expect(input.props.value).toBe(16);
    const change = input.props.onChange as (e: unknown) => void;
    change({ target: { value: '32' } });
    expect(onBudgetChange).toHaveBeenCalledWith(32);
    onBudgetChange.mockClear();
    for (const junk of ['0', '-4', '', 'abc']) {
      change({ target: { value: junk } });
    }
    expect(onBudgetChange).not.toHaveBeenCalled();
    expect(textOf(tree)).toContain('MB (default 16 MB)');
  });
});
