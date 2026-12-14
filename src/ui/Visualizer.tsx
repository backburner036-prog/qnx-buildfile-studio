import type { BuildfileDocument } from '../parser';
import { buildImageTree } from './visualizerData';
import type { ImageEntry } from './visualizerData';

interface VisualizerProps {
  doc: BuildfileDocument;
}

function EntryRow({ entry }: { entry: ImageEntry }) {
  const details: string[] = [];
  if (entry.kind === 'mapped' && entry.hostPath) {
    details.push(`← ${entry.hostPath}`);
  }
  if (entry.kind === 'inline') details.push('inline');
  if (entry.isScript) details.push('+script');
  if (entry.perms) details.push(`perms=${entry.perms}`);
  if (entry.uid) details.push(`uid=${entry.uid}`);
  if (entry.gid) details.push(`gid=${entry.gid}`);
  return (
    <li>
      {entry.targetPath}
      {details.length > 0 ? ` (${details.join(', ')})` : ''}
    </li>
  );
}

function GroupSection({
  title,
  entries,
}: {
  title: string;
  entries: ImageEntry[];
}) {
  if (entries.length === 0) return null;
  return (
    <div>
      <h3>
        {title} ({entries.length})
      </h3>
      <ul>
        {entries.map((entry) => (
          <EntryRow
            key={`${entry.line}-${entry.targetPath}`}
            entry={entry}
          />
        ))}
      </ul>
    </div>
  );
}

/** Image contents: bootstrap files first, then the rest of the image.
 *  Host file sizes are not available in the browser, so no size estimate
 *  is shown — only file counts and a per-group breakdown. Real size
 *  estimation needs host files; see the --analyze companion script. */
export function Visualizer({ doc }: VisualizerProps) {
  const { bootstrap, rest, summary } = buildImageTree(doc);
  if (summary.total === 0) {
    return <p>No files in this buildfile yet.</p>;
  }
  return (
    <section>
      <h2>Image contents</h2>
      <p>
        {summary.total} file(s): {summary.bootstrapCount} bootstrap,{' '}
        {summary.restCount} rest — {summary.inlineCount} inline,{' '}
        {summary.mappedCount} mapped, {summary.pathCount} plain path(s)
        {summary.scriptCount > 0
          ? `, ${summary.scriptCount} script(s)`
          : ''}
        .
      </p>
      <p>
        Size estimates need the host files, which are not available in the
        browser, so no sizes are shown here. Run{' '}
        <code>node scripts/qnx-build.mjs --analyze &lt;buildfile&gt;</code>{' '}
        for real sizes and the flash-budget check.
      </p>
      <GroupSection title="Bootstrap" entries={bootstrap} />
      <GroupSection title="Rest of the image" entries={rest} />
    </section>
  );
}
