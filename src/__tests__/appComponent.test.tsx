/**
 * App component tests (no jsdom — see ui/__tests__/hooksHarness.ts).
 * App is rendered for real; its children are inspected as elements and
 * their callback props invoked, which is exactly the wiring App owns:
 * source state, template selection, fixes, import/export, the honest
 * no-SDP build flow, and merging --analyze diagnostics.
 * Browser-only boundaries (Blob/URL/document/window timers/File) are
 * stubbed; parser, validator and analysis logic are the real ones.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const harness = await import('../ui/__tests__/hooksHarness');
  return {
    ...actual,
    useState: harness.useState,
    useRef: harness.useRef,
    useMemo: harness.useMemo,
    useEffect: harness.useEffect,
  };
});

import App from '../App';
import type { Diagnostic } from '../validator';
import { BuildPanel } from '../ui/BuildPanel';
import { DiagnosticsPanel } from '../ui/DiagnosticsPanel';
import { Editor } from '../ui/Editor';
import type { ImageAnalysis } from '../ui/imageAnalysis';
import { TemplatePicker } from '../ui/TemplatePicker';
import { Visualizer } from '../ui/Visualizer';
import {
  buttonsOf,
  findByType,
  renderComponent,
  resetHooks,
  textOf,
} from '../ui/__tests__/hooksHarness';
import type { AnyElement } from '../ui/__tests__/hooksHarness';

function renderApp(): unknown {
  return renderComponent(App, undefined);
}

function child(tree: unknown, type: unknown): AnyElement {
  const found = findByType(tree, type);
  expect(found).toHaveLength(1);
  return found[0];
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

describe('App initial render', () => {
  it('wires the minimal sample through editor, diagnostics and panels', () => {
    const tree = renderApp();
    const text = textOf(tree);
    expect(text).toContain('QNX Buildfile Studio');
    expect(text).toContain('0 error(s), 0 warning(s)');
    expect(text).toContain('QNX Global Hackathon');

    const editor = child(tree, Editor);
    expect(editor.props.value).toContain('startup-x86');
    expect(editor.props.selectedLine).toBeNull();
    expect(child(tree, TemplatePicker)).toBeTruthy();
    expect(child(tree, DiagnosticsPanel).props.diagnostics).toEqual([]);
    expect(child(tree, Visualizer).props.doc).toBeTruthy();

    const build = child(tree, BuildPanel);
    expect(build.props.buildfileName).toBe('minimal.build');
    // Honest browser state: mkifs cannot run here.
    expect(build.props.status).toBe('no-sdp');
    expect(build.props.log).toEqual([
      'mkifs not found — SDP 8.0 is not installed on this machine.',
    ]);
    expect(build.props.analysis).toBeNull();
    expect(build.props.budgetMb).toBe(16);
  });
});

describe('App editing flow', () => {
  it('editor changes re-parse, re-validate and update the counts', () => {
    let tree = renderApp();
    const onChange = child(tree, Editor).props.onChange as (
      v: string,
    ) => void;
    onChange('[uid = 5] [gid = 6] libc.so.6#note');
    tree = renderApp();
    expect(child(tree, Editor).props.value).toBe(
      '[uid = 5] [gid = 6] libc.so.6#note',
    );
    const diagnostics = child(tree, DiagnosticsPanel).props
      .diagnostics as Diagnostic[];
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(textOf(tree)).toMatch(/[1-9]\d* error\(s\)/);
    // The build panel sees the same merged diagnostics.
    expect(child(tree, BuildPanel).props.diagnostics).toBe(diagnostics);
  });

  it('selecting a template replaces the source and file name', () => {
    let tree = renderApp();
    const onSelect = child(tree, TemplatePicker).props.onSelect as (
      v: string,
    ) => void;
    onSelect('libc.so.6\nsh\n');
    tree = renderApp();
    expect(child(tree, Editor).props.value).toBe('libc.so.6\nsh\n');
    expect(child(tree, BuildPanel).props.buildfileName).toBe(
      'buildfile.build',
    );
  });

  it('diagnostic click selects the line in the editor', () => {
    let tree = renderApp();
    const onSelectLine = child(tree, DiagnosticsPanel).props
      .onSelectLine as (line: number) => void;
    onSelectLine(7);
    tree = renderApp();
    expect(child(tree, Editor).props.selectedLine).toBe(7);
  });

  it('per-diagnostic fix applies only that safe fix', () => {
    let tree = renderApp();
    (child(tree, Editor).props.onChange as (v: string) => void)(
      '[uid = 5] [gid = 6] libc.so.6#note',
    );
    tree = renderApp();
    const diagnostics = child(tree, DiagnosticsPanel).props
      .diagnostics as Diagnostic[];
    const r01 = diagnostics.find((d) => d.ruleId === 'R01');
    expect(r01).toBeTruthy();
    (child(tree, DiagnosticsPanel).props.onFix as (d: Diagnostic) => void)(
      r01 as Diagnostic,
    );
    tree = renderApp();
    // R01 merges the bracket groups only; inner spacing and the R27
    // comment spacing are separate fixes and stay untouched.
    expect(child(tree, Editor).props.value).toBe(
      '[uid = 5 gid = 6] libc.so.6#note',
    );
  });

  it('fix-all applies every safe fix at once', () => {
    let tree = renderApp();
    (child(tree, Editor).props.onChange as (v: string) => void)(
      '[uid = 5] [gid = 6] libc.so.6#note',
    );
    tree = renderApp();
    (child(tree, DiagnosticsPanel).props.onFixAll as () => void)();
    tree = renderApp();
    expect(child(tree, Editor).props.value).toBe(
      '[uid=5 gid=6] libc.so.6 #note',
    );
  });
});

describe('App build flow (honest no-SDP)', () => {
  it('build checks, then reports the missing SDP in status and log', () => {
    let timerCallback: (() => void) | null = null;
    let timerMs = 0;
    vi.stubGlobal('window', {
      setTimeout: (cb: () => void, ms: number) => {
        timerCallback = cb;
        timerMs = ms;
        return 1;
      },
    });
    let tree = renderApp();
    (child(tree, BuildPanel).props.onBuild as () => void)();
    tree = renderApp();
    expect(child(tree, BuildPanel).props.status).toBe('checking');
    expect(child(tree, BuildPanel).props.log).toContain(
      'Checking for mkifs...',
    );
    expect(timerMs).toBe(300);

    (timerCallback as unknown as () => void)();
    tree = renderApp();
    expect(child(tree, BuildPanel).props.status).toBe('no-sdp');
    const log = child(tree, BuildPanel).props.log as string[];
    expect(log[log.length - 1]).toContain(
      'mkifs not found — install SDP 8.0 first',
    );
  });
});

describe('App import/export', () => {
  it('export downloads the current source as buildfile.build', () => {
    const blobs: { parts: unknown; options: unknown }[] = [];
    class FakeBlob {
      constructor(parts: unknown, options: unknown) {
        blobs.push({ parts, options });
      }
    }
    const anchor = { href: '', download: '', click: vi.fn() };
    const createObjectURL = vi.fn(() => 'blob:fake-url');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('Blob', FakeBlob);
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    vi.stubGlobal('document', {
      createElement: vi.fn(() => anchor),
    });

    const tree = renderApp();
    const exportButton = buttonsOf(tree).find(
      (b) => b.label === 'Export .build',
    );
    (exportButton?.props.onClick as () => void)();
    expect(blobs).toHaveLength(1);
    expect((blobs[0].parts as string[])[0]).toContain('startup-x86');
    expect(blobs[0].options).toEqual({ type: 'text/plain' });
    expect(anchor.href).toBe('blob:fake-url');
    expect(anchor.download).toBe('buildfile.build');
    expect(anchor.click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:fake-url');
  });

  it('import button clicks the hidden file input when mounted', () => {
    const tree = renderApp();
    const input = findByType(tree, 'input')[0];
    expect(input.props.accept).toBe('.build,.txt');
    expect(input.props.hidden).toBe(true);
    const click = vi.fn();
    (input.props.ref as { current: unknown }).current = { click };
    const importButton = buttonsOf(tree).find(
      (b) => b.label === 'Import .build',
    );
    (importButton?.props.onClick as () => void)();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('import button with no input mounted does not throw', () => {
    const tree = renderApp();
    const importButton = buttonsOf(tree).find(
      (b) => b.label === 'Import .build',
    );
    expect(() =>
      (importButton?.props.onClick as () => void)(),
    ).not.toThrow();
  });

  it('importing a file loads its text and name; no file is a no-op', async () => {
    let tree = renderApp();
    let input = findByType(tree, 'input')[0];
    const onChange = input.props.onChange as (e: unknown) => void;
    onChange({ target: { files: [], value: '' } });
    tree = renderApp();
    expect(child(tree, BuildPanel).props.buildfileName).toBe(
      'minimal.build',
    );

    input = findByType(tree, 'input')[0];
    const target = {
      files: [
        {
          name: 'custom.build',
          text: () => Promise.resolve('libc.so.6\nsh\n'),
        },
      ],
      value: 'C:\\fake\\custom.build',
    };
    (input.props.onChange as (e: unknown) => void)({ target });
    expect(target.value).toBe('');
    tree = renderApp();
    expect(child(tree, BuildPanel).props.buildfileName).toBe(
      'custom.build',
    );
    await flushPromises();
    tree = renderApp();
    expect(child(tree, Editor).props.value).toBe('libc.so.6\nsh\n');
  });
});

describe('App image-analysis wiring', () => {
  const analysis: ImageAnalysis = {
    buildfile: 'input.build',
    budgetBytes: 1024,
    targetCpu: 'x86-64',
    entries: [
      {
        line: 2,
        target: 'ghost.bin',
        host: 'ghost.bin',
        exists: false,
        size: null,
        compressedSize: null,
        elfMachine: null,
        elfName: null,
      },
      {
        line: 3,
        target: 'app',
        host: '/host/app',
        exists: true,
        size: 4096,
        compressedSize: 4096,
        elfMachine: 62,
        elfName: 'x86-64',
      },
    ],
    totals: { files: 2, missing: 1, rawBytes: 4096, estimatedBytes: 4096 },
    overBudget: true,
  };

  it('loading analysis merges R07 + BUDGET diagnostics, sorted', () => {
    let tree = renderApp();
    (child(tree, BuildPanel).props.onAnalysisLoad as (
      a: ImageAnalysis,
    ) => void)(analysis);
    tree = renderApp();
    const build = child(tree, BuildPanel);
    expect(build.props.budgetMb).toBe(1024 / (1024 * 1024));
    const effective = build.props.analysis as ImageAnalysis;
    expect(effective.overBudget).toBe(true);
    expect(effective.totals.estimatedBytes).toBe(4096);

    const diagnostics = child(tree, DiagnosticsPanel).props
      .diagnostics as Diagnostic[];
    // BUDGET is line 1, R07 is line 2: sorted by line, then rule.
    expect(diagnostics.map((d) => d.ruleId)).toEqual(['BUDGET', 'R07']);
    expect(textOf(tree)).toContain('1 error(s), 1 warning(s)');
  });

  it('raising the budget clears BUDGET but keeps R07; clear removes both', () => {
    let tree = renderApp();
    (child(tree, BuildPanel).props.onAnalysisLoad as (
      a: ImageAnalysis,
    ) => void)(analysis);
    tree = renderApp();
    (child(tree, BuildPanel).props.onBudgetChange as (mb: number) => void)(
      16,
    );
    tree = renderApp();
    expect(child(tree, BuildPanel).props.budgetMb).toBe(16);
    const effective = child(tree, BuildPanel).props
      .analysis as ImageAnalysis;
    expect(effective.overBudget).toBe(false);
    expect(effective.budgetBytes).toBe(16 * 1024 * 1024);
    let diagnostics = child(tree, DiagnosticsPanel).props
      .diagnostics as Diagnostic[];
    expect(diagnostics.map((d) => d.ruleId)).toEqual(['R07']);

    (child(tree, BuildPanel).props.onAnalysisClear as () => void)();
    tree = renderApp();
    expect(child(tree, BuildPanel).props.analysis).toBeNull();
    diagnostics = child(tree, DiagnosticsPanel).props
      .diagnostics as Diagnostic[];
    expect(diagnostics).toEqual([]);
  });
});
