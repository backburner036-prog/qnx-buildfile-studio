/** Unit tests for the parser primitives: attribute tokens, file specs,
 *  line tokenization, and parseBuildfile edge cases (reasoning-first:
 *  edge cases analysed before coding, tests written before fixes). */
import { describe, expect, it } from 'vitest';
import {
  parseAttributeToken,
  parseBuildfile,
  parseFileSpec,
  tokenizeLine,
} from '../index';

describe('parseAttributeToken', () => {
  it('parses boolean attributes with +/- sign', () => {
    expect(parseAttributeToken('+script')).toEqual({
      name: 'script',
      kind: 'boolean',
      sign: '+',
      value: null,
      raw: '+script',
    });
    expect(parseAttributeToken('-compress')).toEqual({
      name: 'compress',
      kind: 'boolean',
      sign: '-',
      value: null,
      raw: '-compress',
    });
  });

  it('parses value attributes', () => {
    expect(parseAttributeToken('uid=5')).toEqual({
      name: 'uid',
      kind: 'value',
      sign: null,
      value: '5',
      raw: 'uid=5',
    });
    expect(parseAttributeToken('virtual=x86_64,multiboot')).toEqual({
      name: 'virtual',
      kind: 'value',
      sign: null,
      value: 'x86_64,multiboot',
      raw: 'virtual=x86_64,multiboot',
    });
  });

  it('parses a bare name as a boolean attribute without sign', () => {
    expect(parseAttributeToken('perms')).toEqual({
      name: 'perms',
      kind: 'boolean',
      sign: null,
      value: null,
      raw: 'perms',
    });
  });

  it('keeps everything after the first = as the value', () => {
    expect(parseAttributeToken('filter=a=b').value).toBe('a=b');
  });
});

describe('parseFileSpec', () => {
  it('parses a plain path', () => {
    expect(parseFileSpec('libc.so.1', null)).toEqual({
      kind: 'path',
      targetPath: 'libc.so.1',
      hostPath: null,
      inlineContents: null,
    });
  });

  it('parses target=host mapping', () => {
    expect(parseFileSpec('libc.so.1 = /lib/libc.so.1', null)).toEqual({
      kind: 'mapped',
      targetPath: 'libc.so.1',
      hostPath: '/lib/libc.so.1',
      inlineContents: null,
    });
  });

  it('parses inline blocks, tolerating spaces around = and {', () => {
    expect(parseFileSpec('init = {', 'echo hi')).toEqual({
      kind: 'inline',
      targetPath: 'init',
      hostPath: null,
      inlineContents: 'echo hi',
    });
    expect(parseFileSpec('init={', 'echo hi')).toMatchObject({
      targetPath: 'init',
    });
    expect(parseFileSpec('hello.sh = {', '')).toMatchObject({
      targetPath: 'hello.sh',
    });
  });

  it('returns null for empty spec text without inline contents', () => {
    expect(parseFileSpec('', null)).toBeNull();
    expect(parseFileSpec('   ', null)).toBeNull();
  });
});

describe('tokenizeLine', () => {
  it('splits comment and file spec', () => {
    const tok = tokenizeLine('sh # with space', false);
    expect(tok.comment).toBe('with space');
    expect(tok.commentNeedsSpace).toBe(false);
    expect(tok.fileSpecRaw).toBe('sh');
  });

  it('flags # without a preceding space', () => {
    const tok = tokenizeLine('devc-con#no space', false);
    expect(tok.comment).toBe('no space');
    expect(tok.commentNeedsSpace).toBe(true);
    expect(tok.fileSpecRaw).toBe('devc-con');
  });

  it('does not flag # at column 0 or after a tab', () => {
    expect(tokenizeLine('# full line', false).commentNeedsSpace).toBe(false);
    expect(tokenizeLine('sh\t# tab', false).commentNeedsSpace).toBe(false);
  });

  it('collects multiple attribute groups in order', () => {
    const tok = tokenizeLine('[+script -compress] [+optional] init', false);
    expect(tok.groups).toEqual(['+script -compress', '+optional']);
    expect(tok.fileSpecRaw).toBe('init');
  });

  it('leaves an unterminated [ in the file spec text', () => {
    const tok = tokenizeLine('[uid=5 libc.so.1', false);
    expect(tok.groups).toEqual([]);
    expect(tok.fileSpecRaw).toBe('[uid=5 libc.so.1');
  });

  it('passes inline-block lines through verbatim', () => {
    const tok = tokenizeLine('echo "a # not a comment"', true);
    expect(tok.comment).toBeNull();
    expect(tok.fileSpecRaw).toBe('echo "a # not a comment"');
  });
});

describe('parseBuildfile edge cases', () => {
  it('keeps blank lines as lines with no file spec, preserving numbers', () => {
    const doc = parseBuildfile('libc.so.1\n\n\nsh\n');
    expect(doc.lines).toHaveLength(4);
    expect(doc.lines[0].line).toBe(1);
    expect(doc.lines[1].line).toBe(2);
    expect(doc.lines[1].fileSpec).toBeNull();
    expect(doc.lines[1].raw).toBe('');
    expect(doc.lines[3].line).toBe(4);
    expect(doc.lines[3].fileSpec?.targetPath).toBe('sh');
  });

  it('handles CRLF without leaking \\r into raw or comments', () => {
    const doc = parseBuildfile('[uid=5] a = b # c\r\nlibc.so.1\r\n');
    expect(doc.lines).toHaveLength(2);
    expect(doc.lines[0].raw).toBe('[uid=5] a = b # c');
    expect(doc.lines[0].comment).toBe('c');
    expect(doc.lines[0].commentNeedsSpace).toBe(false);
    expect(doc.lines[0].fileSpec?.kind).toBe('mapped');
    expect(doc.lines[1].raw).toBe('libc.so.1');
  });

  it('keeps an unterminated inline block as one logical line, no crash', () => {
    const doc = parseBuildfile('[+script] init = {\n    echo hi\n    echo bye\n');
    expect(doc.lines).toHaveLength(1);
    const line = doc.lines[0];
    expect(line.line).toBe(1);
    expect(line.inInlineBlock).toBe(true);
    expect(line.fileSpec?.kind).toBe('inline');
    expect(line.fileSpec?.targetPath).toBe('init');
    expect(line.fileSpec?.inlineContents).toContain('echo hi');
    expect(line.fileSpec?.inlineContents).toContain('echo bye');
    expect(line.attributeGroups[0][0].name).toBe('script');
  });

  it('does not close a block on ${VAR} or braces inside script lines', () => {
    const doc = parseBuildfile(
      'init = {\n    echo "${HOME}"\n    echo "x}"\n}\nlibc.so.1\n',
    );
    expect(doc.lines).toHaveLength(2);
    expect(doc.lines[0].inInlineBlock).toBe(true);
    expect(doc.lines[0].fileSpec?.inlineContents).toContain('${HOME}');
    expect(doc.lines[0].fileSpec?.inlineContents).toContain('echo "x}"');
    expect(doc.lines[1].fileSpec?.targetPath).toBe('libc.so.1');
    expect(doc.lines[1].line).toBe(5);
  });

  it('closes a block on a } line that carries a trailing comment', () => {
    const doc = parseBuildfile('init = {\n    echo hi\n} # done\nsh\n');
    expect(doc.lines).toHaveLength(2);
    expect(doc.lines[0].comment).toBe('done');
    expect(doc.lines[0].fileSpec?.inlineContents).toContain('echo hi');
    expect(doc.lines[1].fileSpec?.targetPath).toBe('sh');
  });

  it('keeps the opening-line comment out of inline contents', () => {
    const doc = parseBuildfile('boot = { # start here\n    startup-x86\n}\n');
    expect(doc.lines).toHaveLength(1);
    expect(doc.lines[0].comment).toBe('start here');
    expect(doc.lines[0].fileSpec?.inlineContents).not.toContain('# start here');
    expect(doc.lines[0].fileSpec?.inlineContents).toContain('startup-x86');
  });

  it('parses a single-line inline block', () => {
    const doc = parseBuildfile('hello.sh = { echo hi }\nlibc.so.1\n');
    expect(doc.lines).toHaveLength(2);
    expect(doc.lines[0].fileSpec).toEqual({
      kind: 'inline',
      targetPath: 'hello.sh',
      hostPath: null,
      inlineContents: ' echo hi ',
    });
    expect(doc.lines[1].fileSpec?.targetPath).toBe('libc.so.1');
  });

  it('does not treat a brace inside a host path as an inline block', () => {
    const doc = parseBuildfile('target=/x/{y}\n');
    expect(doc.lines).toHaveLength(1);
    expect(doc.lines[0].fileSpec).toEqual({
      kind: 'mapped',
      targetPath: 'target',
      hostPath: '/x/{y}',
      inlineContents: null,
    });
  });

  it('parses an attribute-only line (applies to subsequent files)', () => {
    const doc = parseBuildfile('[uid=0 gid=0]\nlibc.so.1\n');
    expect(doc.lines).toHaveLength(2);
    expect(doc.lines[0].fileSpec).toBeNull();
    expect(doc.lines[0].attributeGroups).toHaveLength(1);
    expect(doc.lines[0].attributeGroups[0].map((a) => a.name)).toEqual([
      'uid',
      'gid',
    ]);
    expect(doc.lines[0].attributeGroups[0][0].value).toBe('0');
  });

  it('parses an empty [] group as an empty attribute group', () => {
    const doc = parseBuildfile('[] libc.so.1\n');
    expect(doc.lines[0].attributeGroups).toEqual([[]]);
    expect(doc.lines[0].fileSpec?.targetPath).toBe('libc.so.1');
  });

  it('handles a file with no trailing newline', () => {
    const doc = parseBuildfile('libc.so.1');
    expect(doc.lines).toHaveLength(1);
    expect(doc.lines[0].fileSpec?.targetPath).toBe('libc.so.1');
  });

  it('parses an empty source as a single empty line', () => {
    const doc = parseBuildfile('');
    expect(doc.lines).toHaveLength(1);
    expect(doc.lines[0].fileSpec).toBeNull();
  });
});
