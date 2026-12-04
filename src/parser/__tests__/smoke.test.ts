import { describe, expect, it } from 'vitest';
import { parseBuildfile } from '../index';
import { readFileSync } from 'node:fs';

describe('smoke: parseBuildfile', () => {
  it('parses samples/minimal.build without throwing', () => {
    const text = readFileSync('samples/minimal.build', 'utf8');
    const doc = parseBuildfile(text);
    expect(doc).toBeDefined();
    expect(Array.isArray(doc.lines)).toBe(true);
  });
});
