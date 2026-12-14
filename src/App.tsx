import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { parseBuildfile } from './parser';
import { validate } from './validator';
import type { Diagnostic } from './validator';
import { applyAllFixes, applyFix } from './validator';
import { BuildPanel } from './ui/BuildPanel';
import type { BuildStatus } from './ui/BuildPanel';
import { DiagnosticsPanel } from './ui/DiagnosticsPanel';
import { Editor } from './ui/Editor';
import {
  DEFAULT_FLASH_BUDGET_MB,
  analysisToDiagnostics,
  withBudget,
} from './ui/imageAnalysis';
import type { ImageAnalysis } from './ui/imageAnalysis';
import { TemplatePicker } from './ui/TemplatePicker';
import { Visualizer } from './ui/Visualizer';
import minimalBuild from '../samples/minimal.build?raw';

export default function App() {
  const [source, setSource] = useState(minimalBuild);
  const [buildfileName, setBuildfileName] = useState('minimal.build');
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  // No backend in the browser: the Build button cannot run mkifs here.
  // Builds run through scripts/qnx-build.mjs on a machine with the SDP
  // installed, so the panel honestly reports `no-sdp`.
  const [buildStatus, setBuildStatus] = useState<BuildStatus>('no-sdp');
  const [buildLog, setBuildLog] = useState<string[]>([
    'mkifs not found — SDP 8.0 is not installed on this machine.',
  ]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const doc = useMemo(() => parseBuildfile(source), [source]);
  // No fileExists resolver in the browser, so rule R07 is skipped here.
  const diagnostics = useMemo(() => validate(doc), [doc]);
  // Image analysis loaded from --analyze --json (flash budget + ELF CPU).
  // The browser has no filesystem access, so the analysis comes from the
  // companion script; its R07/R28/BUDGET diagnostics merge with the
  // validator's (no duplicates: the browser validator skips R07/R28).
  const [analysis, setAnalysis] = useState<ImageAnalysis | null>(null);
  const [budgetMb, setBudgetMb] = useState(DEFAULT_FLASH_BUDGET_MB);
  const effectiveAnalysis = useMemo(
    () =>
      analysis === null
        ? null
        : withBudget(analysis, budgetMb * 1024 * 1024),
    [analysis, budgetMb],
  );
  const allDiagnostics = useMemo(() => {
    const merged: Diagnostic[] =
      effectiveAnalysis === null
        ? [...diagnostics]
        : [...diagnostics, ...analysisToDiagnostics(effectiveAnalysis)];
    merged.sort(
      (a, b) => a.line - b.line || a.ruleId.localeCompare(b.ruleId),
    );
    return merged;
  }, [diagnostics, effectiveAnalysis]);
  const errors = allDiagnostics.filter((d) => d.severity === 'error').length;
  const warnings = allDiagnostics.filter(
    (d) => d.severity === 'warning',
  ).length;

  const handleFix = (diagnostic: Diagnostic) => {
    setSource((prev) => applyFix(prev, diagnostic));
  };

  const handleFixAll = () => {
    setSource((prev) => applyAllFixes(prev).source);
  };

  const handleAnalysisLoad = (loaded: ImageAnalysis) => {
    setAnalysis(loaded);
    setBudgetMb(loaded.budgetBytes / (1024 * 1024));
  };

  const selectTemplate = (next: string) => {
    setSource(next);
    setBuildfileName('buildfile.build');
  };

  const handleBuild = () => {
    // Reached only when the panel enables the button (never while
    // `no-sdp`); kept honest: re-check and report the missing SDP.
    setBuildStatus('checking');
    setBuildLog((log) => [...log, 'Checking for mkifs...']);
    window.setTimeout(() => {
      setBuildStatus('no-sdp');
      setBuildLog((log) => [
        ...log,
        'mkifs not found — install SDP 8.0 first (see the steps above).',
      ]);
    }, 300);
  };

  const exportBuildfile = () => {
    const blob = new Blob([source], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'buildfile.build';
    a.click();
    URL.revokeObjectURL(url);
  };

  const importBuildfile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBuildfileName(file.name);
    void file.text().then(setSource);
    e.target.value = '';
  };

  return (
    <main>
      <header>
        <h1>QNX Buildfile Studio</h1>
        <p>
          Write, validate and visualize QNX buildfiles — build them for QEMU
          with mkifs.
        </p>
      </header>
      <TemplatePicker onSelect={selectTemplate} />
      <Editor value={source} onChange={setSource} selectedLine={selectedLine} />
      <p>
        {errors} error(s), {warnings} warning(s)
      </p>
      <DiagnosticsPanel
        diagnostics={allDiagnostics}
        onSelectLine={setSelectedLine}
        onFix={handleFix}
        onFixAll={handleFixAll}
      />
      <Visualizer doc={doc} />
      <BuildPanel
        buildfileName={buildfileName}
        diagnostics={allDiagnostics}
        status={buildStatus}
        log={buildLog}
        onBuild={handleBuild}
        analysis={effectiveAnalysis}
        budgetMb={budgetMb}
        onBudgetChange={setBudgetMb}
        onAnalysisLoad={handleAnalysisLoad}
        onAnalysisClear={() => setAnalysis(null)}
      />
      <div>
        <button type="button" onClick={exportBuildfile}>
          Export .build
        </button>
        <button type="button" onClick={() => fileInputRef.current?.click()}>
          Import .build
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".build,.txt"
          onChange={importBuildfile}
          hidden
        />
      </div>
      <footer>
        <p>
          QNX Global Hackathon, Developer Tooling &amp; Host Tools. Parser +
          28-rule validator (auto-fix R01/R06/R27, ELF CPU check R28, image
          analysis via --analyze), visualizer and templates in the browser;
          building and booting run through the companion script
          scripts/qnx-build.mjs on a machine with QNX SDP 8.0 installed.
        </p>
      </footer>
    </main>
  );
}
