import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { parseBuildfile } from './parser';
import { validate } from './validator';
import { BuildPanel } from './ui/BuildPanel';
import type { BuildStatus } from './ui/BuildPanel';
import { DiagnosticsPanel } from './ui/DiagnosticsPanel';
import { Editor } from './ui/Editor';
import { TemplatePicker } from './ui/TemplatePicker';
import { Visualizer } from './ui/Visualizer';
import minimalBuild from '../samples/minimal.build?raw';

export default function App() {
  const [source, setSource] = useState(minimalBuild);
  const [buildfileName, setBuildfileName] = useState('minimal.build');
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  // No backend in the browser: builds run through scripts/qnx-build.mjs
  // on a machine with SDP installed. On this machine SDP is not
  // installed yet, so the honest state is `no-sdp` until then.
  const [buildStatus, setBuildStatus] = useState<BuildStatus>('no-sdp');
  const [buildLog, setBuildLog] = useState<string[]>([
    'mkifs tidak ditemukan — SDP 8.0 belum terinstal di mesin ini.',
  ]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const doc = useMemo(() => parseBuildfile(source), [source]);
  // No fileExists resolver in the browser, so rule R07 is skipped here.
  const diagnostics = useMemo(() => validate(doc), [doc]);
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  const warnings = diagnostics.filter((d) => d.severity === 'warning').length;

  const selectTemplate = (next: string) => {
    setSource(next);
    setBuildfileName('buildfile.build');
  };

  const handleBuild = () => {
    // Reached only when the panel enables the button (never while
    // `no-sdp`); kept honest: re-check and report the missing SDP.
    setBuildStatus('checking');
    setBuildLog((log) => [...log, 'Memeriksa mkifs...']);
    window.setTimeout(() => {
      setBuildStatus('no-sdp');
      setBuildLog((log) => [
        ...log,
        'mkifs tidak ditemukan — pasang SDP 8.0 dulu (lihat langkah di atas).',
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
      <DiagnosticsPanel diagnostics={diagnostics} onSelectLine={setSelectedLine} />
      <Visualizer doc={doc} />
      <BuildPanel
        buildfileName={buildfileName}
        diagnostics={diagnostics}
        status={buildStatus}
        log={buildLog}
        onBuild={handleBuild}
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
          validator 26 aturan, visualizer, template, one-click build via
          mkifs (butuh SDP 8.0 terinstal).
        </p>
      </footer>
    </main>
  );
}
