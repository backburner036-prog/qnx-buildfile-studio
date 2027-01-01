/** Regression tests for the DiagnosticsPanel duplicate-key bug (QC 14 Dec).
 *
 *  The validator can emit two diagnostics with identical
 *  ruleId+line+message — e.g. `[uid = 5] [gid = 6] libc.so.6#note`
 *  produces two R04 'Attribute "=" has no value' on line 1 (the bare `=`
 *  token in each group parses as a value attribute named "="). When the
 *  panel used `${ruleId}-${line}-${message}` as the React key, both rows
 *  shared one key, and after Fix all shrank the list React left the old
 *  R04 rows in the DOM as ghosts: header said "0 error, 1 warning", the
 *  list still showed 2x [Error] R04.
 *
 *  No jsdom in this repo, so these tests call the component as a plain
 *  function and inspect the returned element tree: every <li> key must be
 *  unique, and the rendered row count must match the header counts. */
import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { parseBuildfile } from '../../parser';
import { applyAllFixes, validate } from '../../validator';
import type { Diagnostic } from '../../validator';
import { DiagnosticsPanel } from '../DiagnosticsPanel';
import { buttonsOf, findByType, textOf } from './hooksHarness';

interface PanelView {
  header: string;
  rowKeys: (string | null)[];
}

function panelView(diagnostics: Diagnostic[]): PanelView {
  const tree = DiagnosticsPanel({ diagnostics }) as ReactElement<{
    children: unknown;
  }>;
  const children = tree.props.children as ReactElement<{
    children: unknown;
  }>[];
  const header = (children[0].props.children as unknown[]).join('');
  const list = children.find((child) => child?.type === 'ul');
  const rows = (list?.props.children ?? []) as ReactElement[];
  return { header, rowKeys: rows.map((row) => row.key) };
}

describe('DiagnosticsPanel keys', () => {
  it('gives unique keys to the duplicate R04s from "[uid = 5] [gid = 6]"', () => {
    const diagnostics = validate(
      parseBuildfile('[uid = 5] [gid = 6] libc.so.6#note'),
    );
    // The bug's precondition: two diagnostics identical in
    // ruleId+line+message really do occur.
    const r04 = diagnostics.filter((d) => d.ruleId === 'R04');
    expect(r04).toHaveLength(2);
    expect(r04[0].line).toBe(r04[1].line);
    expect(r04[0].message).toBe(r04[1].message);

    const { rowKeys } = panelView(diagnostics);
    expect(rowKeys).toHaveLength(diagnostics.length);
    expect(new Set(rowKeys).size).toBe(rowKeys.length);
  });

  it('after Fix all, row count matches the "0 error, 1 warning" header', () => {
    const source = '[uid = 5] [gid = 6] libc.so.6#note';
    const fixed = applyAllFixes(source);
    const diagnostics = validate(parseBuildfile(fixed.source));

    const { header, rowKeys } = panelView(diagnostics);
    expect(header).toBe('0 error, 1 warning');
    expect(rowKeys).toHaveLength(1);
    expect(new Set(rowKeys).size).toBe(rowKeys.length);
  });

  it('gives unique keys even to fully identical diagnostics', () => {
    const diagnostic: Diagnostic = {
      ruleId: 'R04',
      severity: 'error',
      line: 1,
      message: 'Attribute "=" has no value',
      why: 'why',
      fix: 'fix',
    };
    const { rowKeys } = panelView([diagnostic, diagnostic, diagnostic]);
    expect(rowKeys).toHaveLength(3);
    expect(new Set(rowKeys).size).toBe(3);
  });
});

describe('DiagnosticsPanel rendering and actions', () => {
  const fixable: Diagnostic = {
    ruleId: 'R01',
    severity: 'error',
    line: 3,
    message: 'Comment needs a space before #',
    why: 'mkifs treats it as part of the file name',
    fix: 'Add a space before #',
  };
  const semantic: Diagnostic = {
    ruleId: 'R04',
    severity: 'warning',
    line: 5,
    message: 'Unknown attribute',
    why: 'mkifs ignores it',
    fix: 'Remove it',
  };

  it('empty diagnostics show the clean message and no list', () => {
    const tree = DiagnosticsPanel({ diagnostics: [] });
    expect(textOf(tree)).toContain('0 error, 0 warning');
    expect(textOf(tree)).toContain('No problems');
    expect(findByType(tree, 'ul')).toHaveLength(0);
    expect(buttonsOf(tree)).toHaveLength(0);
  });

  it('rows show severity, rule, line, why and fix with colour coding', () => {
    const tree = DiagnosticsPanel({ diagnostics: [fixable, semantic] });
    const text = textOf(tree);
    expect(text).toContain('1 error, 1 warning');
    expect(text).toContain('[Error] R01 — line 3:');
    expect(text).toContain('[Warning] R04 — line 5:');
    expect(text).toContain('Why: mkifs treats it as part of the file name');
    expect(text).toContain('How to fix: Remove it');
    const rows = findByType(tree, 'li');
    expect(
      (rows[0].props.style as { borderLeft: string }).borderLeft,
    ).toContain('#dc2626');
    expect(
      (rows[1].props.style as { borderLeft: string }).borderLeft,
    ).toContain('#d97706');
    // No handlers wired: no buttons at all, even for the fixable row.
    expect(buttonsOf(tree)).toHaveLength(0);
  });

  it('fix-all, jump-to-line and per-row fix call their handlers', () => {
    const onSelectLine = vi.fn();
    const onFix = vi.fn();
    const onFixAll = vi.fn();
    const tree = DiagnosticsPanel({
      diagnostics: [fixable, semantic],
      onSelectLine,
      onFix,
      onFixAll,
    });
    const buttons = buttonsOf(tree);
    const fixAll = buttons.find((b) =>
      b.label.startsWith('Fix all safe issues'),
    );
    expect(fixAll?.label).toBe('Fix all safe issues (1)');
    expect(textOf(tree)).toContain('never auto-fixed');
    (fixAll?.props.onClick as () => void)();
    expect(onFixAll).toHaveBeenCalledTimes(1);

    // Row bodies are jump buttons; clicking reports the 1-based line.
    const jump = buttons.find((b) => b.props.title === 'Jump to line 5');
    (jump?.props.onClick as () => void)();
    expect(onSelectLine).toHaveBeenCalledWith(5);

    // Only the fixable (R01) row gets a Fix button, not the R04 row.
    const fixButtons = buttons.filter((b) => b.label === 'Fix');
    expect(fixButtons).toHaveLength(1);
    expect(fixButtons[0].props.title).toBe('Auto-fix (R01)');
    (fixButtons[0].props.onClick as () => void)();
    expect(onFix).toHaveBeenCalledWith(fixable);
  });

  it('no fix-all button when nothing is fixable', () => {
    const tree = DiagnosticsPanel({
      diagnostics: [semantic],
      onFixAll: vi.fn(),
      onFix: vi.fn(),
    });
    expect(
      buttonsOf(tree).some((b) => b.label.startsWith('Fix all')),
    ).toBe(false);
    expect(buttonsOf(tree).some((b) => b.label === 'Fix')).toBe(false);
  });
});
