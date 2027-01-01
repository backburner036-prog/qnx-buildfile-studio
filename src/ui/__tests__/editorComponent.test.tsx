/**
 * Editor component tests (no jsdom — see hooksHarness.ts). The real
 * component runs; events are simulated by invoking the handler props it
 * rendered, and state updates are followed by an explicit re-render.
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

import { Editor } from '../Editor';
import {
  buttonsOf,
  findAll,
  findByType,
  renderComponent,
  resetHooks,
  textOf,
} from './hooksHarness';
import type { AnyElement } from './hooksHarness';

type Handler = (event: unknown) => void;

function textareaOf(tree: unknown): AnyElement {
  const found = findByType(tree, 'textarea');
  expect(found).toHaveLength(1);
  return found[0];
}

function handler(el: AnyElement, name: string): Handler {
  return el.props[name] as Handler;
}

/** Assign a DOM stub to a rendered element's ref (the DOM boundary). */
function setRef(el: AnyElement, stub: unknown): void {
  (el.props.ref as { current: unknown }).current = stub;
}

function suggestionItems(tree: unknown): AnyElement[] {
  return findAll(tree, (el) => el.props.role === 'option');
}

beforeEach(() => {
  resetHooks();
  vi.unstubAllGlobals();
});

describe('Editor rendering', () => {
  it('renders the textarea over a highlighted layer with kind colours', () => {
    const value = '[uid=0] [bogus] sh # shell\ninit = {\n    echo hi\n}';
    const tree = renderComponent(Editor, { value, onChange: vi.fn() });

    const textarea = textareaOf(tree);
    expect(textarea.props.id).toBe('buildfile-editor');
    expect(textarea.props.value).toBe(value);
    expect(textarea.props.spellCheck).toBe(false);

    const label = findByType(tree, 'label')[0];
    expect(label.props.htmlFor).toBe('buildfile-editor');
    expect(textOf(label)).toBe('Buildfile');

    const pre = findByType(tree, 'pre')[0];
    expect(pre.props['aria-hidden']).toBe('true');
    expect(textOf(pre)).toContain('[uid=0] [bogus] sh # shell');
    expect(textOf(pre)).toContain('echo hi');

    const spans = findByType(pre, 'span');
    const spanWith = (text: string) =>
      spans.find((span) => textOf(span) === text);
    // Known attribute: purple. Unknown: red, bold, wavy underline.
    expect(
      (spanWith('uid')?.props.style as { color: string }).color,
    ).toBe('#7c3aed');
    const bogusSpan = spans.find(
      (span) =>
        textOf(span).includes('bogus') &&
        (span.props.style as { color?: string } | undefined)?.color,
    );
    expect(bogusSpan).toBeTruthy();
    const bogusStyle = bogusSpan?.props.style as {
      color: string;
      fontWeight: string;
      textDecoration: string;
    };
    expect(bogusStyle.color).toBe('#dc2626');
    expect(bogusStyle.fontWeight).toBe('bold');
    expect(bogusStyle.textDecoration).toBe('underline wavy');
    // Comment: grey italic. Inline block contents: brown.
    const comment = spans.find(
      (span) =>
        textOf(span).includes('# shell') &&
        (span.props.style as { fontStyle?: string } | undefined)
          ?.fontStyle,
    );
    expect(
      (comment?.props.style as { fontStyle: string }).fontStyle,
    ).toBe('italic');
    expect(textOf(tree)).toContain('autocomplete');
    expect(buttonsOf(tree)).toHaveLength(0);
  });

  it('shows no suggestion list before typing inside [...]', () => {
    const tree = renderComponent(Editor, {
      value: 'libc.so.6',
      onChange: vi.fn(),
    });
    expect(suggestionItems(tree)).toHaveLength(0);
    expect(findAll(tree, (el) => el.props.role === 'listbox')).toHaveLength(
      0,
    );
  });
});

describe('Editor autocomplete', () => {
  it('typing an attribute prefix opens suggestions and reports the change', () => {
    const onChange = vi.fn();
    let tree = renderComponent(Editor, { value: '[', onChange });
    handler(textareaOf(tree), 'onChange')({
      target: { value: '[p', selectionStart: 2 },
    });
    expect(onChange).toHaveBeenCalledWith('[p');

    tree = renderComponent(Editor, { value: '[p', onChange });
    const items = suggestionItems(tree);
    expect(items.map((item) => textOf(item))).toEqual([
      'perms',
      'physical',
      'prefix',
    ]);
    expect(items[0].props['aria-selected']).toBe(true);
    expect(items[1].props['aria-selected']).toBe(false);
  });

  it('typing outside an attribute group keeps the list closed', () => {
    const onChange = vi.fn();
    let tree = renderComponent(Editor, { value: '', onChange });
    handler(textareaOf(tree), 'onChange')({
      target: { value: 'sh', selectionStart: 2 },
    });
    tree = renderComponent(Editor, { value: 'sh', onChange });
    expect(suggestionItems(tree)).toHaveLength(0);
  });

  it('ArrowDown/ArrowUp cycle the active suggestion with wrap-around', () => {
    const onChange = vi.fn();
    let tree = renderComponent(Editor, { value: '[p', onChange });
    handler(textareaOf(tree), 'onClick')({
      currentTarget: { value: '[p', selectionStart: 2 },
    });
    tree = renderComponent(Editor, { value: '[p', onChange });

    const keyDown = (key: string) => {
      const preventDefault = vi.fn();
      handler(textareaOf(tree), 'onKeyDown')({ key, preventDefault });
      expect(preventDefault).toHaveBeenCalled();
      tree = renderComponent(Editor, { value: '[p', onChange });
      return suggestionItems(tree).findIndex(
        (item) => item.props['aria-selected'] === true,
      );
    };
    expect(keyDown('ArrowDown')).toBe(1);
    expect(keyDown('ArrowDown')).toBe(2);
    expect(keyDown('ArrowDown')).toBe(0); // wraps
    expect(keyDown('ArrowUp')).toBe(2); // wraps backwards
    expect(keyDown('ArrowUp')).toBe(1);
  });

  it('Enter inserts the active suggestion and restores the caret', () => {
    const onChange = vi.fn();
    const raf = vi.fn((cb: () => void) => cb());
    vi.stubGlobal('requestAnimationFrame', raf);
    let tree = renderComponent(Editor, { value: '[p', onChange });
    handler(textareaOf(tree), 'onClick')({
      currentTarget: { value: '[p', selectionStart: 2 },
    });
    tree = renderComponent(Editor, { value: '[p', onChange });
    handler(textareaOf(tree), 'onKeyDown')({
      key: 'ArrowDown',
      preventDefault: vi.fn(),
    });
    tree = renderComponent(Editor, { value: '[p', onChange });

    const ta = {
      selectionStart: 2,
      focus: vi.fn(),
      setSelectionRange: vi.fn(),
      scrollTop: 0,
      scrollLeft: 0,
    };
    setRef(textareaOf(tree), ta);
    handler(textareaOf(tree), 'onKeyDown')({
      key: 'Enter',
      preventDefault: vi.fn(),
    });
    expect(onChange).toHaveBeenCalledWith('[physical');
    expect(ta.focus).toHaveBeenCalled();
    // Caret lands right after the inserted name: '[' + 'physical'.
    expect(ta.setSelectionRange).toHaveBeenCalledWith(9, 9);

    tree = renderComponent(Editor, { value: '[physical', onChange });
    expect(suggestionItems(tree)).toHaveLength(0);
  });

  it('Tab also inserts, Escape dismisses, other keys are left alone', () => {
    const onChange = vi.fn();
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: () => void) => cb()),
    );
    let tree = renderComponent(Editor, { value: '[uid', onChange });
    handler(textareaOf(tree), 'onClick')({
      currentTarget: { value: '[uid', selectionStart: 4 },
    });
    tree = renderComponent(Editor, { value: '[uid', onChange });
    expect(suggestionItems(tree).map((i) => textOf(i))).toEqual(['uid']);

    // A plain character key must not be swallowed.
    const preventDefault = vi.fn();
    handler(textareaOf(tree), 'onKeyDown')({ key: 'x', preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();

    handler(textareaOf(tree), 'onKeyDown')({
      key: 'Escape',
      preventDefault: vi.fn(),
    });
    tree = renderComponent(Editor, { value: '[uid', onChange });
    expect(suggestionItems(tree)).toHaveLength(0);

    // Reopen via keyup (non-arrow), then Tab inserts.
    handler(textareaOf(tree), 'onKeyUp')({
      key: 'd',
      currentTarget: { value: '[uid', selectionStart: 4 },
    });
    tree = renderComponent(Editor, { value: '[uid', onChange });
    expect(suggestionItems(tree)).toHaveLength(1);
    setRef(textareaOf(tree), {
      selectionStart: 4,
      focus: vi.fn(),
      setSelectionRange: vi.fn(),
    });
    handler(textareaOf(tree), 'onKeyDown')({
      key: 'Tab',
      preventDefault: vi.fn(),
    });
    expect(onChange).toHaveBeenCalledWith('[uid');
  });

  it('keyup on arrows does not refresh suggestions (keydown owns them)', () => {
    const onChange = vi.fn();
    let tree = renderComponent(Editor, { value: '[p', onChange });
    // No click/change first: the list is closed. Arrow keyup must not open it.
    handler(textareaOf(tree), 'onKeyUp')({
      key: 'ArrowDown',
      currentTarget: { value: '[p', selectionStart: 2 },
    });
    handler(textareaOf(tree), 'onKeyUp')({
      key: 'ArrowUp',
      currentTarget: { value: '[p', selectionStart: 2 },
    });
    tree = renderComponent(Editor, { value: '[p', onChange });
    expect(suggestionItems(tree)).toHaveLength(0);
  });

  it('keydown without suggestions is a no-op', () => {
    const onChange = vi.fn();
    const tree = renderComponent(Editor, { value: 'sh', onChange });
    const preventDefault = vi.fn();
    handler(textareaOf(tree), 'onKeyDown')({
      key: 'Enter',
      preventDefault,
    });
    expect(preventDefault).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('clicking a suggestion inserts it (mousedown, focus kept)', () => {
    const onChange = vi.fn();
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: () => void) => cb()),
    );
    let tree = renderComponent(Editor, { value: '[g', onChange });
    handler(textareaOf(tree), 'onClick')({
      currentTarget: { value: '[g', selectionStart: 2 },
    });
    tree = renderComponent(Editor, { value: '[g', onChange });
    const items = suggestionItems(tree);
    expect(items.map((i) => textOf(i))).toEqual(['gid']);
    setRef(textareaOf(tree), {
      selectionStart: 2,
      focus: vi.fn(),
      setSelectionRange: vi.fn(),
    });
    const preventDefault = vi.fn();
    handler(items[0], 'onMouseDown')({ preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith('[gid');
  });

  it('inserting with no textarea mounted does nothing', () => {
    const onChange = vi.fn();
    let tree = renderComponent(Editor, { value: '[g', onChange });
    handler(textareaOf(tree), 'onClick')({
      currentTarget: { value: '[g', selectionStart: 2 },
    });
    tree = renderComponent(Editor, { value: '[g', onChange });
    // Ref is still null (never mounted): Enter must not throw or emit.
    handler(textareaOf(tree), 'onKeyDown')({
      key: 'Enter',
      preventDefault: vi.fn(),
    });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('Editor scroll sync and jump-to-line', () => {
  it('scrolling the textarea scrolls the highlight layer with it', () => {
    const tree = renderComponent(Editor, {
      value: 'a\nb\nc',
      onChange: vi.fn(),
    });
    const pre = { scrollTop: 0, scrollLeft: 0 };
    setRef(textareaOf(tree), { scrollTop: 42, scrollLeft: 7 });
    setRef(findByType(tree, 'pre')[0], pre);
    handler(textareaOf(tree), 'onScroll')({});
    expect(pre.scrollTop).toBe(42);
    expect(pre.scrollLeft).toBe(7);
  });

  it('scroll with unmounted layers does not throw', () => {
    const tree = renderComponent(Editor, {
      value: 'a',
      onChange: vi.fn(),
    });
    expect(() => handler(textareaOf(tree), 'onScroll')({})).not.toThrow();
  });

  it('selectedLine moves the caret, clamped to the last line', () => {
    const value = 'one\ntwo\nthree';
    let tree = renderComponent(Editor, {
      value,
      onChange: vi.fn(),
      selectedLine: null,
    });
    const ta = {
      focus: vi.fn(),
      setSelectionRange: vi.fn(),
      scrollTop: 0,
      scrollLeft: 0,
    };
    const pre = { scrollTop: 0, scrollLeft: 0 };
    setRef(textareaOf(tree), ta);
    setRef(findByType(tree, 'pre')[0], pre);

    tree = renderComponent(Editor, {
      value,
      onChange: vi.fn(),
      selectedLine: 99,
    });
    expect(ta.focus).toHaveBeenCalledTimes(1);
    // Start of line 3: 'one\ntwo\n' is 8 chars.
    expect(ta.setSelectionRange).toHaveBeenCalledWith(8, 8);
    expect(ta.scrollTop).toBe(2 * 19.5);
    expect(pre.scrollTop).toBe(ta.scrollTop);

    // Same selectedLine + value: the effect does not re-run.
    renderComponent(Editor, { value, onChange: vi.fn(), selectedLine: 99 });
    expect(ta.focus).toHaveBeenCalledTimes(1);
  });

  it('selectedLine below 1 clamps to the first line, pre layer optional', () => {
    let tree = renderComponent(Editor, {
      value: 'one\ntwo',
      onChange: vi.fn(),
      selectedLine: null,
    });
    const ta = {
      focus: vi.fn(),
      setSelectionRange: vi.fn(),
      scrollTop: 99,
      scrollLeft: 0,
    };
    setRef(textareaOf(tree), ta);
    // pre ref stays null.
    tree = renderComponent(Editor, {
      value: 'one\ntwo',
      onChange: vi.fn(),
      selectedLine: 0,
    });
    expect(ta.setSelectionRange).toHaveBeenCalledWith(0, 0);
    expect(ta.scrollTop).toBe(0);
    expect(tree).toBeTruthy();
  });

  it('selectedLine with no textarea mounted does not throw', () => {
    expect(() =>
      renderComponent(Editor, {
        value: 'one\ntwo',
        onChange: vi.fn(),
        selectedLine: 2,
      }),
    ).not.toThrow();
  });
});
