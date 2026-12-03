import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { parseBuildfile } from './parser';
import { validate } from './validator';
import { DiagnosticsPanel } from './ui/DiagnosticsPanel';
import { Editor } from './ui/Editor';
import { TemplatePicker } from './ui/TemplatePicker';
import { Visualizer } from './ui/Visualizer';
import minimalBuild from '../samples/minimal.build?raw';

export default function App() {
  const [source, setSource] = useState(minimalBuild);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const doc = useMemo(() => parseBuildfile(source), [source]);
  // No fileExists resolver in the browser, so rule R07 is skipped here.
  const diagnostics = useMemo(() => validate(doc), [doc]);
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  const warnings = diagnostics.filter((d) => d.severity === 'warning').length;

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
      <TemplatePicker onSelect={setSource} />
      <Editor value={source} onChange={setSource} />
      <p>
        {errors} error(s), {warnings} warning(s)
      </p>
      <DiagnosticsPanel diagnostics={diagnostics} />
      <Visualizer doc={doc} />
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
          Scaffolding — full build starts 4 Dec 2026. QNX Global Hackathon,
          Developer Tooling &amp; Host Tools.
        </p>
      </footer>
    </main>
  );
}
