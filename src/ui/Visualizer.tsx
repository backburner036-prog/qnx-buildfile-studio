import type { BuildfileDocument } from '../parser';

interface VisualizerProps {
  doc: BuildfileDocument;
}

/** Skeleton visualizer: lists the files the buildfile puts in the image.
 *  Size estimates and the tree view land 8–9 Des. */
export function Visualizer({ doc }: VisualizerProps) {
  const files = doc.lines
    .filter((line) => line.fileSpec !== null)
    .map((line) => line.fileSpec!);
  if (files.length === 0) {
    return <p>No files in this buildfile yet.</p>;
  }
  return (
    <section>
      <h2>Image contents (preview)</h2>
      <ul>
        {files.map((spec) => (
          <li key={`${spec.kind}-${spec.targetPath}`}>
            {spec.targetPath}
            {spec.kind === 'mapped' ? ` ← ${spec.hostPath}` : ''}
            {spec.kind === 'inline' ? ' (inline)' : ''}
          </li>
        ))}
      </ul>
    </section>
  );
}
