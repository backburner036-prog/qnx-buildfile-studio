/**
 * TemplatePicker component tests (no jsdom — see hooksHarness.ts).
 */
import { describe, expect, it, vi } from 'vitest';
import { TEMPLATES, TemplatePicker } from '../TemplatePicker';
import { buttonsOf, textOf } from './hooksHarness';

describe('TemplatePicker', () => {
  it('renders one labelled button per template with its description', () => {
    const tree = TemplatePicker({ onSelect: vi.fn() });
    expect(textOf(tree)).toContain('Templates:');
    const buttons = buttonsOf(tree);
    expect(buttons.map((b) => b.label)).toEqual(
      TEMPLATES.map((t) => t.name),
    );
    expect(buttons.map((b) => b.props.title)).toEqual(
      TEMPLATES.map((t) => t.description),
    );
    for (const button of buttons) {
      expect(button.props.type).toBe('button');
    }
  });

  it('clicking a template selects exactly that template source', () => {
    const onSelect = vi.fn();
    const tree = TemplatePicker({ onSelect });
    const buttons = buttonsOf(tree);
    (buttons[1].props.onClick as () => void)();
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(TEMPLATES[1].source);
    expect(TEMPLATES[1].source).toContain('io-pkt');
  });

  it('every template source is a non-empty buildfile', () => {
    for (const template of TEMPLATES) {
      expect(template.source.trim().length).toBeGreaterThan(0);
    }
  });
});
