import type { Diagnostic } from '../validator';

interface DiagnosticsPanelProps {
  diagnostics: Diagnostic[];
  /** Optional: called with the 1-based line when a diagnostic is clicked. */
  onSelectLine?: (line: number) => void;
}

export function DiagnosticsPanel({
  diagnostics,
  onSelectLine,
}: DiagnosticsPanelProps) {
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  const warnings = diagnostics.filter((d) => d.severity === 'warning').length;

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
            </li>
          );
        })}
      </ul>
    </section>
  );
}
