/**
 * BuildPanel component tests (no jsdom — see hooksHarness.ts).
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

import type { Diagnostic } from '../../validator';
import { BuildPanel } from '../BuildPanel';
import type { BuildPanelProps, BuildStatus } from '../BuildPanel';
import { ImageAnalysis as ImageAnalysisPanel } from '../ImageAnalysis';
import {
  buttonsOf,
  findByType,
  renderComponent,
  resetHooks,
  textOf,
} from './hooksHarness';

function diagnostic(severity: 'error' | 'warning'): Diagnostic {
  return {
    ruleId: severity === 'error' ? 'R04' : 'R02',
    severity,
    line: 1,
    message: 'msg',
    why: 'why',
    fix: 'fix',
  };
}

function props(overrides: Partial<BuildPanelProps> = {}): BuildPanelProps {
  return {
    buildfileName: 'minimal.build',
    diagnostics: [],
    status: 'idle',
    log: [],
    onBuild: vi.fn(),
    ...overrides,
  };
}

function buildButton(tree: unknown) {
  const button = buttonsOf(tree).find((b) => b.label.startsWith('Build '));
  expect(button).toBeTruthy();
  return button as { label: string; props: Record<string, unknown> };
}

beforeEach(() => {
  resetHooks();
  vi.unstubAllGlobals();
});

describe('BuildPanel status and build gating', () => {
  it('idle and clean: ready, build enabled, click calls onBuild', () => {
    const onBuild = vi.fn();
    const tree = renderComponent(BuildPanel, props({ onBuild }));
    expect(textOf(tree)).toContain('minimal.build');
    expect(textOf(tree)).toContain('Ready to build');
    const button = buildButton(tree);
    expect(button.label).toBe('Build minimal.ifs');
    expect(button.props.disabled).toBe(false);
    (button.props.onClick as () => void)();
    expect(onBuild).toHaveBeenCalledTimes(1);
    // No log section and no analysis panel without the callbacks.
    expect(textOf(tree)).not.toContain('Build log');
    expect(findByType(tree, ImageAnalysisPanel)).toHaveLength(0);
  });

  it('labels every status and disables build while busy or without SDP', () => {
    const cases: [BuildStatus, string, boolean][] = [
      ['checking', 'Checking environment…', true],
      ['building', 'Building…', true],
      ['success', 'Build succeeded', false],
      ['error', 'Build failed', false],
      ['no-sdp', 'SDP not found', true],
    ];
    for (const [status, label, disabled] of cases) {
      resetHooks();
      const tree = renderComponent(BuildPanel, props({ status }));
      expect(textOf(tree)).toContain(label);
      expect(buildButton(tree).props.disabled).toBe(disabled);
    }
  });

  it('validator errors block the build with an alert', () => {
    const tree = renderComponent(
      BuildPanel,
      props({ diagnostics: [diagnostic('error'), diagnostic('error')] }),
    );
    expect(textOf(tree)).toContain('Fix 2 error(s) first');
    expect(buildButton(tree).props.disabled).toBe(true);
  });

  it('warnings alone do not block the build', () => {
    const tree = renderComponent(
      BuildPanel,
      props({ diagnostics: [diagnostic('warning')] }),
    );
    expect(textOf(tree)).toContain('1 warning(s)');
    expect(textOf(tree)).toContain('build can still run');
    expect(buildButton(tree).props.disabled).toBe(false);
  });

  it('no-sdp explains the companion script and install steps honestly', () => {
    const tree = renderComponent(
      BuildPanel,
      props({ status: 'no-sdp', log: ['mkifs not found'] }),
    );
    const text = textOf(tree);
    expect(text).toContain('SDP not found on this machine');
    expect(text).toContain('node scripts/qnx-build.mjs');
    expect(text).toContain('qnx.com/getqnx');
    expect(text).toContain('source ~/qnx800/qnxsdp-env.sh');
    expect(buildButton(tree).props.disabled).toBe(true);
  });

  it('shows the build duration except while building', () => {
    let tree = renderComponent(
      BuildPanel,
      props({ status: 'success', buildDurationMs: 12_000 }),
    );
    expect(textOf(tree)).toContain('(12s)');
    resetHooks();
    tree = renderComponent(
      BuildPanel,
      props({ status: 'building', buildDurationMs: 12_000 }),
    );
    expect(textOf(tree)).not.toContain('(12s)');
  });
});

describe('BuildPanel log', () => {
  it('renders classified log entries while building', () => {
    const tree = renderComponent(
      BuildPanel,
      props({
        status: 'building',
        log: ['mkifs: starting', 'warning: slow', 'error: boom'],
      }),
    );
    expect(textOf(tree)).toContain('Build log');
    const entries = findByType(tree, 'span');
    expect(entries.map((e) => e.props['data-kind'])).toEqual([
      'info',
      'warn',
      'error',
    ]);
    expect(entries.map((e) => textOf(e))).toEqual([
      'mkifs: starting',
      'warning: slow',
      'error: boom',
    ]);
  });

  it('shows "No log yet" for an empty log in a log status', () => {
    const tree = renderComponent(
      BuildPanel,
      props({ status: 'error', log: [] }),
    );
    expect(textOf(tree)).toContain('No log yet.');
  });

  it('auto-scrolls the log when new lines arrive', () => {
    let tree = renderComponent(
      BuildPanel,
      props({ status: 'building', log: ['one'] }),
    );
    const pre = findByType(tree, 'pre')[0];
    const el = { scrollTop: 0, scrollHeight: 500 };
    (pre.props.ref as { current: unknown }).current = el;
    tree = renderComponent(
      BuildPanel,
      props({ status: 'building', log: ['one', 'two'] }),
    );
    expect(el.scrollTop).toBe(500);
    expect(textOf(tree)).toContain('two');
  });
});

describe('BuildPanel failure', () => {
  it('exit code 2 names the missing SDP and the relevant log line', () => {
    const tree = renderComponent(
      BuildPanel,
      props({
        status: 'error',
        exitCode: 2,
        log: ['starting', 'error: mkifs not found', 'done'],
      }),
    );
    const text = textOf(tree);
    expect(text).toContain('Build failed (exit code 2)');
    expect(text).toContain('Exit code 2 = mkifs/SDP not found');
    expect(text).toContain('Last relevant line:');
    expect(text).toContain('error: mkifs not found');
  });

  it('exit code 1 names the missing buildfile', () => {
    const tree = renderComponent(
      BuildPanel,
      props({ status: 'error', exitCode: 1, log: [] }),
    );
    expect(textOf(tree)).toContain(
      'Exit code 1 = buildfile not found',
    );
  });

  it('other exit codes and unknown codes stay generic', () => {
    let tree = renderComponent(
      BuildPanel,
      props({ status: 'error', exitCode: 7, log: ['plain output'] }),
    );
    expect(textOf(tree)).toContain('(exit code 7)');
    expect(textOf(tree)).not.toContain('Exit code 7 =');
    expect(textOf(tree)).not.toContain('Last relevant line');
    resetHooks();
    tree = renderComponent(
      BuildPanel,
      props({ status: 'error', exitCode: null, log: [] }),
    );
    expect(textOf(tree)).toContain('Build failed');
    expect(textOf(tree)).not.toContain('exit code');
  });
});

describe('BuildPanel success', () => {
  it('offers download and the QEMU boot command', () => {
    const onDownload = vi.fn();
    const tree = renderComponent(
      BuildPanel,
      props({
        status: 'success',
        buildDurationMs: 800,
        onDownload,
        log: ['done'],
      }),
    );
    const text = textOf(tree);
    expect(text).toContain('Done:');
    expect(text).toContain('minimal.ifs');
    expect(text).toContain('in 0.8s');
    expect(text).toContain(
      'qemu-system-x86_64 -cpu max -m 512 -smp 1 -display none ' +
        '-kernel minimal.ifs -serial stdio',
    );
    const download = buttonsOf(tree).find(
      (b) => b.label === 'Download minimal.ifs',
    );
    (download?.props.onClick as () => void)();
    expect(onDownload).toHaveBeenCalledTimes(1);
  });

  it('success without download handler or duration omits both', () => {
    const tree = renderComponent(
      BuildPanel,
      props({ status: 'success', log: [] }),
    );
    expect(
      buttonsOf(tree).some((b) => b.label.startsWith('Download')),
    ).toBe(false);
    expect(textOf(tree)).not.toContain('minimal.ifs in');
  });

  it('copy button writes the boot command and flips to Copied', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const base = props({ status: 'success', log: [] });
    let tree = renderComponent(BuildPanel, base);
    const copy = buttonsOf(tree).find(
      (b) => b.label === 'Copy QEMU command',
    );
    (copy?.props.onClick as () => void)();
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('-kernel minimal.ifs'),
    );
    await Promise.resolve();
    await Promise.resolve();
    tree = renderComponent(BuildPanel, base);
    expect(buttonsOf(tree).some((b) => b.label === 'Copied')).toBe(true);
  });

  it('copy still reports Copied when the clipboard write rejects', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const base = props({ status: 'success', log: [] });
    const tree = renderComponent(BuildPanel, base);
    const copy = buttonsOf(tree).find(
      (b) => b.label === 'Copy QEMU command',
    );
    (copy?.props.onClick as () => void)();
    await Promise.resolve();
    await Promise.resolve();
    const next = renderComponent(BuildPanel, base);
    expect(buttonsOf(next).some((b) => b.label === 'Copied')).toBe(true);
  });

  it('copy without a clipboard API does not throw', () => {
    vi.stubGlobal('navigator', {});
    const base = props({ status: 'success', log: [] });
    const tree = renderComponent(BuildPanel, base);
    const copy = buttonsOf(tree).find(
      (b) => b.label === 'Copy QEMU command',
    );
    expect(() => (copy?.props.onClick as () => void)()).not.toThrow();
    const next = renderComponent(BuildPanel, base);
    expect(buttonsOf(next).some((b) => b.label === 'Copied')).toBe(true);
  });
});

describe('BuildPanel analysis wiring', () => {
  it('renders ImageAnalysis only when all three callbacks are given', () => {
    const onBudgetChange = vi.fn();
    const onAnalysisLoad = vi.fn();
    const onAnalysisClear = vi.fn();
    const tree = renderComponent(
      BuildPanel,
      props({
        analysis: null,
        budgetMb: 32,
        onBudgetChange,
        onAnalysisLoad,
        onAnalysisClear,
      }),
    );
    const panel = findByType(tree, ImageAnalysisPanel);
    expect(panel).toHaveLength(1);
    expect(panel[0].props.budgetMb).toBe(32);
    expect(panel[0].props.onBudgetChange).toBe(onBudgetChange);
    expect(panel[0].props.onLoad).toBe(onAnalysisLoad);
    expect(panel[0].props.onClear).toBe(onAnalysisClear);

    resetHooks();
    const partial = renderComponent(
      BuildPanel,
      props({ onAnalysisLoad, onAnalysisClear }),
    );
    expect(findByType(partial, ImageAnalysisPanel)).toHaveLength(0);
  });
});
