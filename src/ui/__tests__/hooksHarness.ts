/**
 * Minimal hooks harness for component tests — no jsdom, no new dependency.
 *
 * This repo deliberately has no DOM test environment (see
 * diagnosticsPanel.test.ts: components are called as plain functions and
 * the returned element tree is inspected). Hook-using components cannot be
 * called that way with real React, so the component test files mock the
 * `react` module's four hooks used in this codebase (useState, useRef,
 * useMemo, useEffect) with the slot-based implementations below. The
 * component code, its handlers, state transitions and effects under test
 * are the real ones; only React's renderer is replaced by an explicit
 * re-render after each simulated event, mirroring how React would
 * re-render after a state update.
 *
 * Limits, honestly: one component instance at a time (children are
 * inspected as elements, not mounted), no DOM, no layout. Refs start as
 * the component set them; a test that needs a DOM node assigns a stub to
 * `ref.current` (the DOM boundary) before re-rendering.
 */
import type { ReactElement, ReactNode } from 'react';

type Slot =
  | { kind: 'state'; value: unknown }
  | { kind: 'ref'; ref: { current: unknown } }
  | { kind: 'memo'; value: unknown; deps: unknown[] }
  | {
      kind: 'effect';
      deps: unknown[] | undefined;
      cleanup: (() => void) | undefined;
    };

let slots: Slot[] = [];
let cursor = 0;
let pendingEffects: {
  index: number;
  fn: () => void | (() => void);
  deps: unknown[] | undefined;
}[] = [];

/** Forget all hook state (call in beforeEach). Runs effect cleanups. */
export function resetHooks(): void {
  for (const slot of slots) {
    if (slot?.kind === 'effect') slot.cleanup?.();
  }
  slots = [];
  cursor = 0;
  pendingEffects = [];
}

function depsChanged(
  prev: unknown[] | undefined,
  next: unknown[] | undefined,
): boolean {
  if (prev === undefined || next === undefined) return true;
  if (prev.length !== next.length) return true;
  return prev.some((value, i) => !Object.is(value, next[i]));
}

export function useState<T>(
  initial: T | (() => T),
): [T, (next: T | ((prev: T) => T)) => void] {
  const index = cursor++;
  let slot = slots[index];
  if (!slot) {
    slot = {
      kind: 'state',
      value:
        typeof initial === 'function'
          ? (initial as () => T)()
          : initial,
    };
    slots[index] = slot;
  }
  if (slot.kind !== 'state') throw new Error('hook order changed');
  const stateSlot = slot;
  const setValue = (next: T | ((prev: T) => T)) => {
    stateSlot.value =
      typeof next === 'function'
        ? (next as (prev: T) => T)(stateSlot.value as T)
        : next;
  };
  return [stateSlot.value as T, setValue];
}

export function useRef<T>(initial: T): { current: T } {
  const index = cursor++;
  let slot = slots[index];
  if (!slot) {
    slot = { kind: 'ref', ref: { current: initial } };
    slots[index] = slot;
  }
  if (slot.kind !== 'ref') throw new Error('hook order changed');
  return slot.ref as { current: T };
}

export function useMemo<T>(factory: () => T, deps: unknown[]): T {
  const index = cursor++;
  const slot = slots[index];
  if (slot?.kind === 'memo' && !depsChanged(slot.deps, deps)) {
    return slot.value as T;
  }
  const value = factory();
  slots[index] = { kind: 'memo', value, deps };
  return value;
}

export function useEffect(
  fn: () => void | (() => void),
  deps?: unknown[],
): void {
  const index = cursor++;
  pendingEffects.push({ index, fn, deps });
}

/**
 * Render one component instance: call it, then flush effects whose deps
 * changed (React runs effects after commit; here, after the call).
 * Call again with new props to simulate a parent re-render / the
 * re-render following a state update from a handler.
 */
export function renderComponent<P>(
  component: (props: P) => ReactNode,
  props: P,
): ReactNode {
  cursor = 0;
  pendingEffects = [];
  const tree = component(props);
  for (const effect of pendingEffects) {
    const slot = slots[effect.index];
    if (
      slot?.kind === 'effect' &&
      !depsChanged(slot.deps, effect.deps)
    ) {
      continue;
    }
    if (slot?.kind === 'effect') slot.cleanup?.();
    const cleanup = effect.fn();
    slots[effect.index] = {
      kind: 'effect',
      deps: effect.deps,
      cleanup: typeof cleanup === 'function' ? cleanup : undefined,
    };
  }
  pendingEffects = [];
  return tree;
}

/* ------------------------------------------------------------------ */
/* Element-tree inspection helpers                                     */
/* ------------------------------------------------------------------ */

export type AnyElement = ReactElement<Record<string, unknown>>;

export function isElement(node: unknown): node is AnyElement {
  return (
    typeof node === 'object' &&
    node !== null &&
    'type' in node &&
    'props' in node
  );
}

/**
 * Walk a tree collecting elements matching `predicate`. With
 * `expand: true`, hookless function components are also invoked and
 * their output walked (never use that on hook-using children — the
 * harness holds one instance's slots).
 */
export function findAll(
  node: unknown,
  predicate: (el: AnyElement) => boolean,
  expand = false,
): AnyElement[] {
  const found: AnyElement[] = [];
  const walk = (current: unknown): void => {
    if (Array.isArray(current)) {
      for (const child of current) walk(child);
      return;
    }
    if (!isElement(current)) return;
    if (predicate(current)) found.push(current);
    if (expand && typeof current.type === 'function') {
      walk(
        (current.type as (props: Record<string, unknown>) => ReactNode)(
          current.props,
        ),
      );
      return;
    }
    walk(current.props.children);
  };
  walk(node);
  return found;
}

export function findByType(
  node: unknown,
  type: unknown,
  expand = false,
): AnyElement[] {
  return findAll(node, (el) => el.type === type, expand);
}

/** Visible text of a tree (strings/numbers), optionally expanding
 *  hookless function components. */
export function textOf(node: unknown, expand = false): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map((child) => textOf(child, expand)).join('');
  }
  if (!isElement(node)) return '';
  if (expand && typeof node.type === 'function') {
    return textOf(
      (node.type as (props: Record<string, unknown>) => ReactNode)(
        node.props,
      ),
      expand,
    );
  }
  return textOf(node.props.children, expand);
}

/** Buttons in a tree with their label text, in render order. */
export function buttonsOf(
  node: unknown,
  expand = false,
): { label: string; props: Record<string, unknown> }[] {
  return findByType(node, 'button', expand).map((el) => ({
    label: textOf(el, expand),
    props: el.props,
  }));
}
