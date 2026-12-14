import { useEffect, useRef, useState } from 'react';
import type { Diagnostic } from '../validator';
import {
  findRelevantErrorLine,
  formatDuration,
  outputIfsName,
  parseLog,
  qemuBootCommand,
} from './buildLog';
import { ImageAnalysis } from './ImageAnalysis';
import { DEFAULT_FLASH_BUDGET_MB } from './imageAnalysis';
import type { ImageAnalysis as ImageAnalysisData } from './imageAnalysis';

export type BuildStatus =
  | 'idle'
  | 'checking'
  | 'building'
  | 'success'
  | 'error'
  | 'no-sdp';

export interface BuildPanelProps {
  /** Name of the buildfile being built, e.g. "minimal.build". */
  buildfileName: string;
  /** Current validator output (frozen API: src/validator/index.ts). */
  diagnostics: Diagnostic[];
  status: BuildStatus;
  /** mkifs log lines, fed in by the parent. */
  log: string[];
  /** mkifs / script exit code on failure (2 = SDP missing, 1 = buildfile missing). */
  exitCode?: number | null;
  /** Wall-clock build duration in ms, when known. */
  buildDurationMs?: number | null;
  onBuild: () => void;
  /** Download the built .ifs image. Shown on success when provided. */
  onDownload?: () => void;
  /** Image analysis loaded from --analyze --json (optional). */
  analysis?: ImageAnalysisData | null;
  /** Flash budget in MB shown in the analysis panel. */
  budgetMb?: number;
  onBudgetChange?: (mb: number) => void;
  onAnalysisLoad?: (analysis: ImageAnalysisData) => void;
  onAnalysisClear?: () => void;
}

const STATUS_LABEL: Record<BuildStatus, string> = {
  idle: 'Ready to build',
  checking: 'Checking environment…',
  building: 'Building…',
  success: 'Build succeeded',
  error: 'Build failed',
  'no-sdp': 'SDP not found',
};

/**
 * BuildPanel — build/log UI.
 *
 * Props-driven, no backend: the parent owns the build lifecycle and feeds
 * status + log lines in; this panel only renders state and gates the
 * Build button on validator errors. The browser cannot run mkifs, so in
 * the web app the panel honestly reports `no-sdp` and points to the
 * companion script (scripts/qnx-build.mjs) for real builds.
 */
export function BuildPanel({
  buildfileName,
  diagnostics,
  status,
  log,
  exitCode,
  buildDurationMs,
  onBuild,
  onDownload,
  analysis = null,
  budgetMb = DEFAULT_FLASH_BUDGET_MB,
  onBudgetChange,
  onAnalysisLoad,
  onAnalysisClear,
}: BuildPanelProps) {
  const errors = diagnostics.filter((d) => d.severity === 'error');
  const warnings = diagnostics.filter((d) => d.severity === 'warning');
  const entries = parseLog(log);
  const ifsName = outputIfsName(buildfileName);
  const bootCommand = qemuBootCommand(ifsName);
  const relevantError = status === 'error' ? findRelevantErrorLine(log) : null;

  const logRef = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);

  // Auto-scroll the log to the bottom as new lines stream in.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log]);

  const buildDisabled =
    errors.length > 0 || status === 'building' || status === 'checking' || status === 'no-sdp';

  const copyBootCommand = () => {
    const done = () => setCopied(true);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(bootCommand).then(done, done);
    } else {
      done();
    }
  };

  return (
    <section aria-label="Build">
      <h2>Build</h2>
      <p>
        <strong>{buildfileName}</strong> — status: {STATUS_LABEL[status]}
        {buildDurationMs != null && status !== 'building'
          ? ` (${formatDuration(buildDurationMs)})`
          : ''}
      </p>

      {errors.length > 0 && (
        <p role="alert">
          Fix {errors.length} error(s) first — the build is blocked until
          the validator is clean.
        </p>
      )}
      {errors.length === 0 && warnings.length > 0 && (
        <p>
          {warnings.length} warning(s) — the build can still run, but check
          them first.
        </p>
      )}

      {status === 'no-sdp' && (
        <div role="alert">
          <p>
            <strong>SDP not found on this machine.</strong> Building needs
            QNX SDP 8.0 + mkifs, which the browser cannot run — build with
            the companion script <code>node scripts/qnx-build.mjs</code> on a
            machine with the SDP installed. The parser and validator work
            without the SDP.
          </p>
          <p>Install the SDP first (free non-commercial licence):</p>
          <ol>
            <li>
              Request a licence at https://www.qnx.com/getqnx (myQNX
              account), then accept and deploy it.
            </li>
            <li>
              Install QNX Software Center, then install QNX SDP 8.0 (about
              6.4 GB) + the Quick Start Target Image for QEMU.
            </li>
            <li>
              Source the environment before building:{' '}
              <code>source ~/qnx800/qnxsdp-env.sh</code>
            </li>
          </ol>
        </div>
      )}

      <button type="button" onClick={onBuild} disabled={buildDisabled}>
        Build {ifsName}
      </button>

      {onAnalysisLoad && onAnalysisClear && onBudgetChange && (
        <ImageAnalysis
          analysis={analysis}
          budgetMb={budgetMb}
          onBudgetChange={onBudgetChange}
          onLoad={onAnalysisLoad}
          onClear={onAnalysisClear}
        />
      )}

      {status === 'error' && (
        <div role="alert">
          <p>
            Build failed
            {exitCode != null ? ` (exit code ${exitCode})` : ''}.
            {exitCode === 2 &&
              ' Exit code 2 = mkifs/SDP not found on this machine.'}
            {exitCode === 1 &&
              ' Exit code 1 = buildfile not found, or mkifs failed to run.'}
          </p>
          {relevantError && (
            <p>
              Last relevant line: <code>{relevantError}</code>
            </p>
          )}
        </div>
      )}

      {status === 'success' && (
        <div>
          <p>
            Done: <code>{ifsName}</code>
            {buildDurationMs != null
              ? ` in ${formatDuration(buildDurationMs)}`
              : ''}
          </p>
          {onDownload && (
            <button type="button" onClick={onDownload}>
              Download {ifsName}
            </button>
          )}
          <p>Boot it in QEMU:</p>
          <pre>{bootCommand}</pre>
          <button type="button" onClick={copyBootCommand}>
            {copied ? 'Copied' : 'Copy QEMU command'}
          </button>
        </div>
      )}

      {(status === 'building' ||
        status === 'success' ||
        status === 'error') && (
        <div>
          <h3>Build log</h3>
          {entries.length === 0 ? (
            <p>No log yet.</p>
          ) : (
            <pre
              ref={logRef}
              style={{ maxHeight: '16rem', overflowY: 'auto' }}
            >
              {entries.map((entry, i) => (
                <span key={i} data-kind={entry.kind} style={{ display: 'block' }}>
                  {entry.text}
                </span>
              ))}
            </pre>
          )}
        </div>
      )}
    </section>
  );
}
