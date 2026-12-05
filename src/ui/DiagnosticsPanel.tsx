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
      <section aria-label="Diagnostik">
        <p>0 error, 0 warning</p>
        <p>Tidak ada masalah — buildfile ini lolos semua aturan validator.</p>
      </section>
    );
  }

  return (
    <section aria-label="Diagnostik">
      <p>
        {errors} error, {warnings} warning
      </p>
      {fixableCount > 0 && onFixAll && (
        <p>
          <button type="button" onClick={onFixAll}>
            Fix all safe issues ({fixableCount})
          </button>{' '}
          Perbaiki otomatis masalah sintaks yang aman (R01, R06, R27).
          Masalah semantik (nilai salah, file hilang, urutan boot, soname)
          tidak pernah di-fix otomatis.
        </p>
      )}
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {diagnostics.map((d) => {
          const body = (
            <>
              <strong>
                [{d.severity === 'error' ? 'Error' : 'Warning'}] {d.ruleId} —
                baris {d.line}: {d.message}
              </strong>
              <p>Kenapa: {d.why}</p>
              <p>Cara betulin: {d.fix}</p>
            </>
          );
          return (
            <li
              key={`${d.ruleId}-${d.line}-${d.message}`}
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
                  title={`Lompat ke baris ${d.line}`}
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
                  title={`Perbaiki otomatis (${d.ruleId})`}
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
