import type { SysExDump } from '../../shared/korg/model';
import { funcLabel, Func } from '../../shared/korg/constants';
import { ALL_DATA_PATCH_COUNT } from '../../shared/korg/allData';
import type { BankDiffSummary, LogLine } from '../types';

interface Props {
  log: LogLine[];
  dumps: SysExDump[];
  onClear: () => void;
  /** Per-bank diff vs. the received/loaded baseline (originalRaw). */
  programDiff?: BankDiffSummary;
  combiDiff?: BankDiffSummary;
}

/** Human one-line summary of a bank diff, e.g. "3 changed, 1 renamed". */
function diffSummaryText(summary: BankDiffSummary | undefined): string {
  if (!summary) return 'no changes';
  const { diff } = summary;
  const parts: string[] = [];
  if (diff.changed.length) parts.push(`${diff.changed.length} changed`);
  if (diff.renamed.length) parts.push(`${diff.renamed.length} renamed`);
  if (diff.added.length) parts.push(`${diff.added.length} added`);
  if (diff.removed.length) parts.push(`${diff.removed.length} removed`);
  return parts.length ? parts.join(', ') : 'no changes';
}

/** Whether a diff has anything to report. */
function hasChanges(summary: BankDiffSummary | undefined): boolean {
  if (!summary) return false;
  const { diff } = summary;
  return Boolean(
    diff.changed.length || diff.renamed.length || diff.added.length || diff.removed.length,
  );
}

/** Short human description of what a dump contains, for the inspector. */
function dumpSummary(dump: SysExDump): string {
  if (dump.func === Func.ALL_DATA_DUMP) {
    return `${ALL_DATA_PATCH_COUNT} programs + ${ALL_DATA_PATCH_COUNT} combinations`;
  }
  if (dump.kind === 'program') return `${dump.patches.length} programs`;
  if (dump.kind === 'combination') return `${dump.patches.length} combinations`;
  if (dump.patches.length) return `${dump.patches.length} patches`;
  return `${dump.raw.length} unpacked bytes`;
}

export function SysExMonitor(props: Props): JSX.Element {
  const warnings = props.dumps.flatMap((dump) =>
    dump.diagnostics.filter((diagnostic) => diagnostic.level !== 'info'),
  );
  // Surface export self-verify lines (logged as "Self-verify ...") in diagnostics.
  const verifyLines = props.log.filter((l) => l.text.startsWith('Self-verify'));
  const showChanges = hasChanges(props.programDiff) || hasChanges(props.combiDiff);

  return (
    <aside className="monitor">
      <div className="monitor-head">
        <div>
          <h3>Inspector</h3>
          <span>{props.dumps.length} dump(s)</span>
        </div>
        <button onClick={props.onClear}>Clear</button>
      </div>

      <section className="inspector-block">
        <h4>Changes vs. baseline</h4>
        {!showChanges && <p className="muted">No edits since load. The library matches the device/file baseline.</p>}
        {hasChanges(props.programDiff) && (
          <p className="diagnostic">
            <strong>Programs:</strong> {diffSummaryText(props.programDiff)}
          </p>
        )}
        {hasChanges(props.combiDiff) && (
          <p className="diagnostic">
            <strong>Combis:</strong> {diffSummaryText(props.combiDiff)}
          </p>
        )}
      </section>

      <section className="inspector-block">
        <h4>Dump Diagnostics</h4>
        {props.dumps.length === 0 && <p className="muted">No SysEx data loaded.</p>}
        {props.dumps.map((dump, index) => (
          <div className="dump-card" key={`${dump.func}-${index}-${dump.source ?? ''}`}>
            <div>
              <strong>{funcLabel(dump.func)}</strong>
              <span>{dumpSummary(dump)}</span>
              <span className="muted">{dump.raw.length} unpacked bytes{dump.source ? ` · ${dump.source}` : ''}</span>
            </div>
            <span className={`badge ${dump.checksum.status === 'unknown' ? 'neutral' : dump.checksum.confidence}`}>{dump.checksum.status}</span>
          </div>
        ))}
        {warnings.map((warning) => (
          <p className="diagnostic" key={`${warning.code}-${warning.message}`}>
            {warning.message}
          </p>
        ))}
      </section>

      {verifyLines.length > 0 && (
        <section className="inspector-block">
          <h4>Export Self-Verify</h4>
          {verifyLines.slice(0, 8).map((l) => (
            <p key={l.id} className={`diagnostic ${l.dir}`}>
              {l.text}
            </p>
          ))}
        </section>
      )}

      <section className="inspector-block">
        <h4>SysEx Monitor</h4>
        <ul>
          {props.log.length === 0 && (
            <li className="ln sys">
              <span className="dir">SYS</span>
              <span className="txt">No MIDI traffic yet.</span>
            </li>
          )}
          {props.log.map((l) => (
            <li key={l.id} className={`ln ${l.dir}`}>
              <span className="dir">
                {l.dir === 'in' ? 'IN' : l.dir === 'out' ? 'OUT' : l.dir.toUpperCase()}
              </span>
              <span className="txt">{l.text}</span>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
