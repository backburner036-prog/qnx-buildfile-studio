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
  /** Raw mkifs log lines, streamed in while building. */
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
  idle: 'Siap build',
  checking: 'Memeriksa lingkungan…',
  building: 'Building…',
  success: 'Build sukses',
  error: 'Build gagal',
  'no-sdp': 'SDP tidak ditemukan',
};

/**
 * BuildPanel — build/log UI (track T5b).
 *
 * Props-driven, no backend: the parent owns the build lifecycle and feeds
 * status + log lines in; this panel only renders state and gates the
 * Build button on validator errors. The real mkifs integration (running
 * scripts/qnx-build.mjs) still waits on SDP 8.0 being installed — until
 * then the honest state on this machine is `no-sdp`.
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
          Perbaiki {errors.length} error dulu — build diblokir sampai validator
          bersih.
        </p>
      )}
      {errors.length === 0 && warnings.length > 0 && (
        <p>
          {warnings.length} warning — build tetap bisa jalan, tapi periksa
          dulu.
        </p>
      )}

      {status === 'no-sdp' && (
        <div role="alert">
          <p>
            <strong>SDP tidak ditemukan di mesin ini.</strong> Build butuh
            QNX SDP 8.0 + mkifs; tanpa itu tombol Build tidak bisa jalan.
            Parser dan validator tetap bekerja tanpa SDP.
          </p>
          <p>Pasang SDP dulu (lisensi gratis, non-komersial):</p>
          <ol>
            <li>
              Minta lisensi di https://www.qnx.com/getqnx (akun myQNX), lalu
              accept dan deploy.
            </li>
            <li>
              Pasang QNX Software Center, lalu install QNX SDP 8.0 (sekitar
              6,4 GB) + Quick Start Target Image untuk QEMU.
            </li>
            <li>
              Source environment sebelum build:{' '}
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
            Build gagal
            {exitCode != null ? ` (exit code ${exitCode})` : ''}.
            {exitCode === 2 &&
              ' Exit code 2 = mkifs/SDP tidak ditemukan di mesin ini.'}
            {exitCode === 1 &&
              ' Exit code 1 = buildfile tidak ditemukan atau mkifs gagal jalan.'}
          </p>
          {relevantError && (
            <p>
              Baris terakhir yang relevan: <code>{relevantError}</code>
            </p>
          )}
        </div>
      )}

      {status === 'success' && (
        <div>
          <p>
            Selesai: <code>{ifsName}</code>
            {buildDurationMs != null
              ? ` dalam ${formatDuration(buildDurationMs)}`
              : ''}
          </p>
          {onDownload && (
            <button type="button" onClick={onDownload}>
              Download {ifsName}
            </button>
          )}
          <p>Boot di QEMU:</p>
          <pre>{bootCommand}</pre>
          <button type="button" onClick={copyBootCommand}>
            {copied ? 'Disalin' : 'Salin perintah QEMU'}
          </button>
        </div>
      )}

      {(status === 'building' ||
        status === 'success' ||
        status === 'error') && (
        <div>
          <h3>Log build</h3>
          {entries.length === 0 ? (
            <p>Belum ada log.</p>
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
