import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  DEFAULT_FLASH_BUDGET_MB,
  formatBytes,
  parseAnalysisJson,
} from './imageAnalysis';
import type { ImageAnalysis } from './imageAnalysis';

interface ImageAnalysisProps {
  /** Analysis loaded from --analyze --json, or null when none is loaded. */
  analysis: ImageAnalysis | null;
  /** Flash budget in MB shown in the UI (editable). */
  budgetMb: number;
  onBudgetChange: (mb: number) => void;
  onLoad: (analysis: ImageAnalysis) => void;
  onClear: () => void;
}

/**
 * ImageAnalysis — flash budget + ELF CPU panel (feature: --analyze).
 *
 * The browser has no filesystem access, so this panel does not measure
 * anything itself. Run the companion script on a machine with the host
 * files and load its JSON output here:
 *   node scripts/qnx-build.mjs --analyze <buildfile> --json > analysis.json
 * The compressed size is a gzip estimate, not mkifs compression — the
 * panel says so.
 */
export function ImageAnalysis({
  analysis,
  budgetMb,
  onBudgetChange,
  onLoad,
  onClear,
}: ImageAnalysisProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void file.text().then((text) => {
      const parsed = parseAnalysisJson(text);
      if (!parsed) {
        setLoadError(
          'File ini bukan hasil --analyze yang valid. Jalankan: node scripts/qnx-build.mjs --analyze <buildfile> --json',
        );
        return;
      }
      setLoadError(null);
      onLoad(parsed);
    });
  };

  return (
    <section aria-label="Analisis image">
      <h2>Analisis image</h2>
      {analysis === null ? (
        <div>
          <p>
            Belum ada analisis. Jalankan di mesin yang punya file host-nya:
          </p>
          <pre>
            node scripts/qnx-build.mjs --analyze {`<buildfile>`} --json &gt;
            analysis.json
          </pre>
          <p>
            Lalu load analysis.json di sini. Ukuran terkompresi adalah
            estimasi gzip, bukan kompresi mkifs.
          </p>
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            Load analysis JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFile}
            hidden
          />
          {loadError && <p role="alert">{loadError}</p>}
        </div>
      ) : (
        <div>
          <p>
            <strong>{analysis.buildfile}</strong> — {analysis.totals.files}{' '}
            file, {analysis.totals.missing} hilang
          </p>
          <p>
            Total mentah: {formatBytes(analysis.totals.rawBytes)} — estimasi
            terkompresi (gzip): {formatBytes(analysis.totals.estimatedBytes)}
          </p>
          <p>
            Budget flash:{' '}
            <input
              type="number"
              min={1}
              step={1}
              value={budgetMb}
              aria-label="Budget flash (MB)"
              onChange={(e) => {
                const next = Number(e.target.value);
                if (Number.isFinite(next) && next > 0) onBudgetChange(next);
              }}
              style={{ width: '5rem' }}
            />{' '}
            MB (default {DEFAULT_FLASH_BUDGET_MB} MB)
          </p>
          {analysis.overBudget ? (
            <p role="alert">
              Warning: estimasi image melebihi budget flash sebesar{' '}
              {formatBytes(
                analysis.totals.estimatedBytes - analysis.budgetBytes,
              )}
              .
            </p>
          ) : (
            <p>Estimasi image muat dalam budget flash.</p>
          )}
          <table>
            <thead>
              <tr>
                <th>Baris</th>
                <th>Target</th>
                <th>Ukuran</th>
                <th>Terkompresi*</th>
                <th>CPU ELF</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {analysis.entries.map((entry) => (
                <tr key={`${entry.line}-${entry.target}`}>
                  <td>{entry.line}</td>
                  <td>{entry.target}</td>
                  <td>
                    {entry.exists && entry.size !== null
                      ? formatBytes(entry.size)
                      : '—'}
                  </td>
                  <td>
                    {entry.compressedSize !== null
                      ? formatBytes(entry.compressedSize)
                      : '—'}
                  </td>
                  <td>{entry.elfName ?? '—'}</td>
                  <td>
                    {!entry.exists
                      ? 'Hilang'
                      : entry.elfMachine !== null &&
                          entry.elfMachine !== 62
                        ? 'CPU salah'
                        : 'OK'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            * Estimasi gzip, bukan kompresi mkifs. CPU ELF hanya diperiksa
            untuk file biner (ELF); file teks dan blok inline tidak punya
            CPU.
          </p>
          <button type="button" onClick={onClear}>
            Hapus analisis
          </button>
        </div>
      )}
    </section>
  );
}
