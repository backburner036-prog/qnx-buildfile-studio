import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent, MouseEvent } from 'react';
import {
  applySuggestion,
  getAttributeSuggestions,
  highlightSource,
} from './editorHighlight';
import type { AutocompleteState, HighlightKind } from './editorHighlight';

interface EditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Optional: jump to a line (wired by the lead in App.tsx). */
  onSelectLine?: (line: number) => void;
  /** 1-based line to jump to; the editor moves the caret there. */
  selectedLine?: number | null;
}

const KIND_COLORS: Record<HighlightKind, string> = {
  attribute: '#7c3aed',
  attrUnknown: '#dc2626',
  attrValue: '#0369a1',
  comment: '#6b7280',
  fileSpec: '#111827',
  inline: '#92400e',
  punct: '#6b7280',
  plain: '#111827',
};

const SHARED_TEXT_STYLE = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: '13px',
  lineHeight: '1.5',
  tabSize: 4,
  margin: 0,
  padding: '8px',
  border: '1px solid #d1d5db',
  whiteSpace: 'pre' as const,
  overflowWrap: 'normal' as const,
  wordBreak: 'normal' as const,
};

/**
 * Buildfile editor: a transparent textarea over a syntax-highlighted
 * `<pre>` layer. Both layers share font, padding and wrapping (no wrap,
 * horizontal scroll), so the highlight always lines up with the caret.
 * No extra dependency — highlighting is the pure logic in
 * `editorHighlight.ts`.
 *
 * Autocomplete: while typing an attribute name inside `[...]`, a
 * dropdown offers the 26 mkifs attribute names filtered by prefix;
 * click (or Enter/Tab) inserts the highlighted suggestion.
 */
export function Editor({ value, onChange, selectedLine }: EditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const [suggestions, setSuggestions] = useState<AutocompleteState | null>(
    null,
  );
  const [activeIndex, setActiveIndex] = useState(0);

  const highlighted = useMemo(() => highlightSource(value), [value]);

  // Jump to a line when the parent asks (diagnostic clicked in the panel).
  useEffect(() => {
    if (selectedLine == null) return;
    const ta = textareaRef.current;
    const pre = preRef.current;
    if (!ta) return;
    const lines = value.split('\n');
    const clamped = Math.max(1, Math.min(selectedLine, lines.length));
    let offset = 0;
    for (let i = 0; i < clamped - 1; i++) offset += lines[i].length + 1;
    ta.focus();
    ta.setSelectionRange(offset, offset);
    // 13px font * 1.5 line-height = 19.5px per line.
    ta.scrollTop = (clamped - 1) * 19.5;
    if (pre) pre.scrollTop = ta.scrollTop;
  }, [selectedLine, value]);

  const refreshSuggestions = (text: string, cursor: number) => {
    const next = getAttributeSuggestions(text, cursor);
    setSuggestions(next);
    setActiveIndex(0);
  };

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const next = e.target.value;
    onChange(next);
    refreshSuggestions(next, e.target.selectionStart);
  };

  const handleSelect = (e: MouseEvent<HTMLTextAreaElement>) => {
    refreshSuggestions(e.currentTarget.value, e.currentTarget.selectionStart);
  };

  const handleKeyUp = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') return; // handled in keydown
    refreshSuggestions(e.currentTarget.value, e.currentTarget.selectionStart);
  };

  const handleScroll = () => {
    const ta = textareaRef.current;
    const pre = preRef.current;
    if (ta && pre) {
      pre.scrollTop = ta.scrollTop;
      pre.scrollLeft = ta.scrollLeft;
    }
  };

  const insertSuggestion = (suggestion: string) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const { value: next, cursor } = applySuggestion(
      value,
      ta.selectionStart,
      suggestion,
    );
    onChange(next);
    setSuggestions(null);
    // Restore focus + caret after React re-renders the new value.
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(cursor, cursor);
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!suggestions) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % suggestions.suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(
        (i) =>
          (i - 1 + suggestions.suggestions.length) %
          suggestions.suggestions.length,
      );
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      insertSuggestion(suggestions.suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setSuggestions(null);
    }
  };

  return (
    <div>
      <label htmlFor="buildfile-editor">Buildfile</label>
      <div style={{ position: 'relative' }}>
        <pre
          ref={preRef}
          aria-hidden="true"
          style={{
            ...SHARED_TEXT_STYLE,
            position: 'absolute',
            inset: 0,
            overflow: 'hidden',
            pointerEvents: 'none',
            background: '#ffffff',
          }}
        >
          {highlighted.map((segments, lineIdx) => (
            <span key={lineIdx} style={{ display: 'block', minHeight: '1.5em' }}>
              {segments.map((seg, segIdx) => (
                <span
                  key={segIdx}
                  style={{
                    color: KIND_COLORS[seg.kind],
                    fontStyle: seg.kind === 'comment' ? 'italic' : 'normal',
                    fontWeight:
                      seg.kind === 'attrUnknown' ? 'bold' : 'normal',
                    textDecoration:
                      seg.kind === 'attrUnknown' ? 'underline wavy' : 'none',
                  }}
                >
                  {seg.text}
                </span>
              ))}
              {'\n'}
            </span>
          ))}
        </pre>
        <textarea
          ref={textareaRef}
          id="buildfile-editor"
          value={value}
          onChange={handleChange}
          onClick={handleSelect}
          onKeyUp={handleKeyUp}
          onKeyDown={handleKeyDown}
          onScroll={handleScroll}
          rows={24}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          style={{
            ...SHARED_TEXT_STYLE,
            position: 'relative',
            display: 'block',
            width: '100%',
            boxSizing: 'border-box',
            overflow: 'auto',
            color: 'transparent',
            caretColor: '#111827',
            background: 'transparent',
            resize: 'vertical',
          }}
        />
      </div>
      {suggestions && (
        <ul
          role="listbox"
          aria-label="Attribute suggestions"
          style={{
            listStyle: 'none',
            margin: '4px 0 0',
            padding: 0,
            border: '1px solid #d1d5db',
            maxHeight: '160px',
            overflow: 'auto',
            background: '#ffffff',
          }}
        >
          {suggestions.suggestions.map((name, i) => (
            <li
              key={name}
              role="option"
              aria-selected={i === activeIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                insertSuggestion(name);
              }}
              style={{
                padding: '4px 8px',
                cursor: 'pointer',
                background: i === activeIndex ? '#e0e7ff' : 'transparent',
                fontFamily: SHARED_TEXT_STYLE.fontFamily,
                fontSize: '13px',
              }}
            >
              {name}
            </li>
          ))}
        </ul>
      )}
      <p style={{ color: '#6b7280', fontSize: '12px' }}>
        Attributes: purple · attribute values: blue · comments: grey ·
        files: black · unknown attributes: red underlined · block contents{' '}
        {'{ ... }'}: brown. Type inside [...] for attribute name
        autocomplete.
      </p>
    </div>
  );
}
