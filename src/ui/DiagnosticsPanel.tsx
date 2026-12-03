import type { Diagnostic } from '../validator';

interface DiagnosticsPanelProps {
  diagnostics: Diagnostic[];
}

export function DiagnosticsPanel({ diagnostics }: DiagnosticsPanelProps) {
  if (diagnostics.length === 0) {
    return <p>No problems found — this buildfile passes the first 10 rules.</p>;
  }
  return (
    <ul>
      {diagnostics.map((d) => (
        <li key={`${d.ruleId}-${d.line}-${d.message}`}>
          <strong>
            [{d.severity}] {d.ruleId} — line {d.line}: {d.message}
          </strong>
          <p>{d.why}</p>
          <p>Fix: {d.fix}</p>
        </li>
      ))}
    </ul>
  );
}
