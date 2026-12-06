/** Unit tests for buildLog.ts (pure log helpers for the BuildPanel).
 *  React components are not tested here (no jsdom in this repo); the UI
 *  is proven via `npm run build` + the dev server instead. */
import { describe, expect, it } from 'vitest';
import {
  findRelevantErrorLine,
  formatDuration,
  outputIfsName,
  parseLog,
  parseLogLine,
  qemuBootCommand,
} from '../buildLog';

describe('parseLogLine', () => {
  it('classifies lines containing "error" as error (case-insensitive)', () => {
    expect(parseLogLine('mkifs: ERROR: cannot open file').kind).toBe('error');
    expect(parseLogLine('Error: buildfile not found').kind).toBe('error');
  });

  it('classifies lines containing "warning" as warn', () => {
    expect(parseLogLine('mkifs: warning: unused attribute').kind).toBe('warn');
  });

  it('classifies mkifs chatter and plain lines as info', () => {
    expect(parseLogLine('mkifs: building image...').kind).toBe('info');
    expect(parseLogLine('Building minimal.build -> minimal.ifs ...').kind).toBe(
      'info',
    );
    expect(parseLogLine('Done: minimal.ifs').kind).toBe('info');
  });

  it('prefers error over warning when a line has both', () => {
    expect(
      parseLogLine('warning treated as error: something failed').kind,
    ).toBe('error');
  });

  it('does not flag "error" inside another word (e.g. "terror")', () => {
    expect(
      parseLogLine('some random line with the word terror inside').kind,
    ).toBe('info');
    // ...but the plural "errors" as its own word still counts.
    expect(parseLogLine('no errors here').kind).toBe('error');
  });

  it('keeps the original line text untouched', () => {
    const line = 'mkifs: warning: foo';
    expect(parseLogLine(line).text).toBe(line);
  });
});

describe('parseLog', () => {
  it('maps every line and preserves order', () => {
    const entries = parseLog([
      'Building x.build -> x.ifs ...',
      'mkifs: warning: odd line',
      'mkifs: error: boom',
    ]);
    expect(entries.map((e) => e.kind)).toEqual(['info', 'warn', 'error']);
  });

  it('returns an empty array for an empty log', () => {
    expect(parseLog([])).toEqual([]);
  });
});

describe('findRelevantErrorLine', () => {
  it('returns the last error line', () => {
    const lines = [
      'mkifs: error: first failure',
      'some info',
      'mkifs: error: second failure',
      'trailing info',
    ];
    expect(findRelevantErrorLine(lines)).toBe('mkifs: error: second failure');
  });

  it('returns null when there is no error line', () => {
    expect(findRelevantErrorLine(['ok', 'mkifs: warning: meh'])).toBeNull();
  });
});

describe('outputIfsName', () => {
  it('replaces the buildfile extension with .ifs', () => {
    expect(outputIfsName('minimal.build')).toBe('minimal.ifs');
    expect(outputIfsName('driver.build')).toBe('driver.ifs');
  });

  it('appends .ifs when there is no extension', () => {
    expect(outputIfsName('myimage')).toBe('myimage.ifs');
  });
});

describe('qemuBootCommand', () => {
  it('matches the flags used by scripts/qnx-build.mjs', () => {
    expect(qemuBootCommand('minimal.ifs')).toBe(
      'qemu-system-x86_64 -cpu max -m 512 -smp 1 -display none -kernel minimal.ifs -serial stdio',
    );
  });
});

describe('formatDuration', () => {
  it('formats sub-minute durations in seconds', () => {
    expect(formatDuration(800)).toBe('0.8s');
    expect(formatDuration(12000)).toBe('12s');
  });

  it('formats minute-plus durations as "Xm SSs"', () => {
    expect(formatDuration(65000)).toBe('1m 05s');
    expect(formatDuration(125000)).toBe('2m 05s');
  });

  it('returns an em dash for invalid input', () => {
    expect(formatDuration(-1)).toBe('—');
    expect(formatDuration(NaN)).toBe('—');
  });
});
