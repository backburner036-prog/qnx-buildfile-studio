/** Unit tests for the editor's pure logic (editorHighlight.ts).
 *  React components are not tested here (no jsdom in this repo); the UI
 *  is proven via `npm run build` + the dev server instead. */
import { describe, expect, it } from 'vitest';
import { KNOWN_ATTRIBUTES } from '../../parser';
import {
  ATTRIBUTE_NAMES,
  applySuggestion,
  getAttributeSuggestions,
  highlightLine,
  highlightSource,
} from '../editorHighlight';

const kinds = (line: string, inBlock = false) =>
  highlightLine(line, inBlock).map((s) => `${s.kind}:${s.text}`);

describe('ATTRIBUTE_NAMES matches the frozen parser API', () => {
  it('lists exactly the 26 known mkifs attributes', () => {
    expect([...ATTRIBUTE_NAMES].sort()).toEqual(
      [...KNOWN_ATTRIBUTES].sort(),
    );
    expect(ATTRIBUTE_NAMES).toHaveLength(26);
  });
});

describe('highlightLine', () => {
  it('highlights a comment-only line', () => {
    expect(kinds('# boot image')).toEqual(['comment:# boot image']);
  });

  it('highlights attribute group + file spec + comment', () => {
    expect(kinds('[uid=5 gid=5] devc-con # console')).toEqual([
      'punct:[',
      'attribute:uid',
      'punct:=',
      'attrValue:5',
      'plain: ',
      'attribute:gid',
      'punct:=',
      'attrValue:5',
      'punct:]',
      'plain: ',
      'fileSpec:devc-con ',
      'comment:# console',
    ]);
  });

  it('highlights boolean attributes with +/- prefix', () => {
    expect(kinds('[+script -autolink] init')).toEqual([
      'punct:[',
      'punct:+',
      'attribute:script',
      'plain: ',
      'punct:-',
      'attribute:autolink',
      'punct:]',
      'plain: ',
      'fileSpec:init',
    ]);
  });

  it('marks an unknown attribute name', () => {
    const segs = highlightLine('[bogus=1] foo', false);
    expect(segs.map((s) => s.kind)).toContain('attrUnknown');
    expect(segs.find((s) => s.text === 'bogus')?.kind).toBe('attrUnknown');
  });

  it('highlights a mapped file spec target=host', () => {
    expect(kinds('etc/motd = /etc/motd-host')).toEqual([
      'fileSpec:etc/motd ',
      'punct:=',
      'fileSpec: /etc/motd-host',
    ]);
  });

  it('highlights an inline-block line as one inline segment', () => {
    expect(kinds('    startup-x86 -D 8250', true)).toEqual([
      'inline:    startup-x86 -D 8250',
    ]);
  });

  it('splits comma-separated attributes but keeps commas inside values', () => {
    const split = highlightLine('[uid=5,gid=5] foo', false);
    expect(split.map((s) => s.text).join('')).toBe('[uid=5,gid=5] foo');
    expect(split.find((s) => s.text === 'gid')?.kind).toBe('attribute');
    const kept = highlightLine('[virtual=x86_64,multiboot] boot', false);
    expect(kept.find((s) => s.text === 'x86_64,multiboot')?.kind).toBe(
      'attrValue',
    );
  });

  it('highlights braces as punctuation on a block opener', () => {
    expect(kinds('[virtual=x86_64,multiboot] boot = {')).toEqual([
      'punct:[',
      'attribute:virtual',
      'punct:=',
      'attrValue:x86_64,multiboot',
      'punct:]',
      'plain: ',
      'fileSpec:boot ',
      'punct:=',
      'fileSpec: ',
      'punct:{',
    ]);
  });

  it('segments reconstruct the original line exactly', () => {
    const lines = [
      '[uid=5 gid=5] devc-con # console',
      '[+script] init = {',
      'etc/motd = /etc/motd-host',
      '# only a comment',
      '',
      'libc.so.1',
    ];
    for (const line of lines) {
      const joined = highlightLine(line, false)
        .map((s) => s.text)
        .join('');
      expect(joined).toBe(line);
    }
  });
});

describe('highlightSource', () => {
  it('treats lines between { and } as inline, rest as buildfile syntax', () => {
    const src = '[+script] init = {\n    echo hi\n}\nlibc.so.1';
    const lines = highlightSource(src);
    expect(lines[0].map((s) => s.kind)).toContain('punct');
    expect(lines[1]).toEqual([{ text: '    echo hi', kind: 'inline' }]);
    expect(lines[2]).toEqual([{ text: '}', kind: 'inline' }]); // closing `}` is still inside the block
    expect(lines[3].map((s) => s.kind)).toEqual(['fileSpec']);
  });
});

describe('getAttributeSuggestions', () => {
  it('suggests attributes matching the typed prefix', () => {
    const s = getAttributeSuggestions('[ui', 3);
    expect(s?.prefix).toBe('ui');
    expect(s?.suggestions).toEqual(['uid']);
  });

  it('suggests all 26 attributes on an empty prefix', () => {
    const s = getAttributeSuggestions('[', 1);
    expect(s?.suggestions).toHaveLength(26);
  });

  it('ignores a +/- sign prefix when filtering', () => {
    const s = getAttributeSuggestions('[+sc', 4);
    expect(s?.prefix).toBe('sc');
    expect(s?.suggestions).toEqual(['script']); // 'search' starts with 'se', not 'sc'
  });

  it('matches case-insensitively', () => {
    const s = getAttributeSuggestions('[UI', 3);
    expect(s?.suggestions).toEqual(['uid']);
  });

  it('returns null outside a bracket group', () => {
    expect(getAttributeSuggestions('libc.so', 7)).toBeNull();
    expect(getAttributeSuggestions('[uid=5] libc', 13)).toBeNull();
  });

  it('returns null after = (typing a value, not a name)', () => {
    expect(getAttributeSuggestions('[uid=', 5)).toBeNull();
  });

  it('returns null when no attribute matches', () => {
    expect(getAttributeSuggestions('[zzz', 4)).toBeNull();
  });
});

describe('applySuggestion', () => {
  it('replaces the fragment and puts the caret after it', () => {
    const r = applySuggestion('[ui', 3, 'uid');
    expect(r).toEqual({ value: '[uid', cursor: 4 });
  });

  it('keeps the +/- sign and the rest of the line', () => {
    const r = applySuggestion('[+sc gid=0] foo', 4, 'script');
    expect(r).toEqual({ value: '[+script gid=0] foo', cursor: 8 });
  });

  it('is a no-op when there is no suggestion state', () => {
    const r = applySuggestion('libc.so', 7, 'uid');
    expect(r).toEqual({ value: 'libc.so', cursor: 7 });
  });
});
