import { describe, expect, it } from 'vitest';
import { parseBuildfile } from '../index';
import minimalBuild from '../../../samples/minimal.build?raw';

describe('smoke: parseBuildfile', () => {
  it('parses samples/minimal.build without throwing', () => {
    const doc = parseBuildfile(minimalBuild);
    expect(doc).toBeDefined();
    expect(Array.isArray(doc.lines)).toBe(true);
    expect(doc.lines.length).toBeGreaterThan(0);
  });
});
