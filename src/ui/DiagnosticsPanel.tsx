import type { Diagnostic } from '../validator';
import { isFixable } from '../validator';

interface DiagnosticsPanelProps {
  diagnostics: Diagnostic[];
  /** Optional: called with the 1-based line when a diagnostic is clicked. */
  onSelectLine?: (line: number) => void;
  /** Optional: fix one fixable diagnostic (R01, R06, R27 only). */
  onFix?: (diagnostic: Diagnostic) => void;
  /** Optional: fix all fixable diagnostics at once. */
  onFixAll?: () => void;
}

export function DiagnosticsPanel({
  diagnostics,
  onSelectLine,
  onFix,
  onFixAll,
}: DiagnosticsPanelProps) {
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  const warnings = diagnostics.filter((d) => d.severity === 'warning').length;
  const fixableCount = diagnostics.filter(isFixable).length;

  if (diagnostics.length === 0) {
    return (
      <section aria-label="Diagnostics">
        <p>0 error, 0 warning</p>
        <p>No problems — this buildfile passes every validator rule.</p>
      </section>
    );
  }

  return (
    <section aria-label="Diagnostics">
      <p>
        {errors} error, {warnings} warning
      </p>
      {fixableCount > 0 && onFixAll && (
        <p>
          <button type="button" onClick={onFixAll}>
            Fix all safe issues ({fixableCount})
          </button>{' '}
          Auto-fixes safe syntax problems (R01, R06, R27). Semantic
          problems (wrong values, missing files, boot order, sonames) are
          never auto-fixed.
        </p>
      )}
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {diagnostics.map((d, index) => {
          const body = (
            <>
              <strong>
                [{d.severity === 'error' ? 'Error' : 'Warning'}] {d.ruleId} —
                line {d.line}: {d.message}
              </strong>
              <p>Why: {d.why}</p>
              <p>How to fix: {d.fix}</p>
            </>
          );
          return (
            <li
              // The index suffix matters: the validator can emit two
              // diagnostics with identical ruleId+line+message (e.g. two
              // R04 'Attribute "=" has no value' from "[uid = 5] [gid = 6]").
              // Duplicate keys make React leave ghost rows behind when the
              // list shrinks (seen after Fix all: header said 0 errors, the
              // list still showed the old R04s). Rows are stateless, so an
              // index suffix is safe and guarantees unique keys.
              key={`${d.ruleId}-${d.line}-${d.message}-${index}`}
              style={{
                borderLeft: `4px solid ${d.severity === 'error' ? '#dc2626' : '#d97706'}`,
                padding: '4px 8px',
                marginBottom: '8px',
              }}
            >
              {onSelectLine ? (
                <button
                  type="button"
                  onClick={() => onSelectLine(d.line)}
                  title={`Jump to line ${d.line}`}
                  style={{
                    all: 'unset',
                    cursor: 'pointer',
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                  }}
                >
                  {body}
                </button>
              ) : (
                body
              )}
              {onFix && isFixable(d) && (
                <button
                  type="button"
                  onClick={() => onFix(d)}
                  title={`Auto-fix (${d.ruleId})`}
                >
                  Fix
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
