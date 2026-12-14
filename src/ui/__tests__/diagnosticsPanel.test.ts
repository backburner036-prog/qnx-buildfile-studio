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
import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { parseBuildfile } from '../../parser';
import { applyAllFixes, validate } from '../../validator';
import type { Diagnostic } from '../../validator';
import { DiagnosticsPanel } from '../DiagnosticsPanel';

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
