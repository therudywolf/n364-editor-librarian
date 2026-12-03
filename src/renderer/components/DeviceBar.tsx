import type { MidiPorts } from '../../shared/ipc';

interface Props {
  ports: MidiPorts;
  inIdx: number | null;
  outIdx: number | null;
  isSending: boolean;
  hasLibrary: boolean;
  /** True when there are programs/combinations available to export. */
  canExport: boolean;
  /** True when a received ALL_DATA (0x50) dump is retained and can be re-exported. */
  canExportAllData: boolean;
  /** True when an input port is open and the app is receiving MIDI. */
  listening: boolean;
  /** Whether live-edit (realtime PARAM_CHANGE) is enabled. */
  liveEnabled: boolean;
  /** How many params are actually hardware-mapped for live edit (change!==undefined). */
  liveMappedCount: number;
  /** True when a patch is selected (enables Randomize). */
  hasSelection: boolean;
  onSelectIn: (idx: number) => void;
  onSelectOut: (idx: number) => void;
  onRefresh: () => void;
  onLoadFile: () => void;
  onExport: () => void;
  onExportSelected: () => void;
  onExportPcg: () => void;
  onExportAllData: () => void;
  /** Send the reassembled All-Data (0x50) dump (global + program + combi edits) to the device. */
  onSendAllData: () => void;
  /** Export the library patch names as CSV. */
  onExportNames: () => void;
  /** Export the library wrapped in a KORG5 .EXL container. */
  onExportExl: () => void;
  /** Insert a new initialised Program after the selection. */
  onNewProgram: () => void;
  /** Insert a new initialised Combination after the selection. */
  onNewCombi: () => void;
  /** Randomize the selected patch in place. */
  onRandomize: () => void;
  onToggleLive: (enabled: boolean) => void;
  onSend: () => void;
}

export function DeviceBar(props: Props): JSX.Element {
  const { ports, inIdx, outIdx, liveMappedCount } = props;
  const outputOpen = ports.available && outIdx !== null;
  const liveTooltip =
    liveMappedCount > 0
      ? `Live edit sends realtime PARAM_CHANGE for the ${liveMappedCount} hardware-mapped parameter(s).`
      : 'Live edit: 0 parameters are hardware-mapped for realtime send yet, so toggling this only affects local editing until a param has a confirmed change number.';

  return (
    <header className="devicebar">
      <div className="traffic">
        <span className={ports.available ? 'led on' : 'led'} />
        <span>{ports.available ? 'MIDI ready' : 'File mode'}</span>
      </div>
      <div className="traffic" title={props.listening ? 'Receiving MIDI from the open input.' : 'No input port open.'}>
        <span className={props.listening ? 'led on' : 'led'} />
        <span>{props.listening ? 'Listening' : 'Receive off'}</span>
      </div>
      <label>
        <span>Input</span>
        <select
          value={inIdx ?? ''}
          disabled={!ports.available}
          onChange={(e) => props.onSelectIn(Number(e.target.value))}
        >
          <option value="" disabled>
            {ports.available ? 'Select input' : 'No backend'}
          </option>
          {ports.inputs.map((p) => (
            <option key={p.index} value={p.index}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Output</span>
        <select
          value={outIdx ?? ''}
          disabled={!ports.available}
          onChange={(e) => props.onSelectOut(Number(e.target.value))}
        >
          <option value="" disabled>
            {ports.available ? 'Select output' : 'No backend'}
          </option>
          {ports.outputs.map((p) => (
            <option key={p.index} value={p.index}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <button className="icon-button" onClick={props.onRefresh} title="Refresh MIDI ports">
        Refresh
      </button>
      <label className="live-toggle" title={liveTooltip}>
        <input
          type="checkbox"
          checked={props.liveEnabled}
          onChange={(e) => props.onToggleLive(e.target.checked)}
        />
        <span>Live edit</span>
        <span className="badge">{liveMappedCount} mapped</span>
      </label>
      <span className="spacer" />
      <button onClick={props.onNewProgram} title="Insert a new initialised Program after the selection">
        New Program
      </button>
      <button onClick={props.onNewCombi} title="Insert a new initialised Combination after the selection">
        New Combi
      </button>
      <button
        disabled={!props.hasSelection}
        onClick={props.onRandomize}
        title="Randomize the selected patch's editable parameters in place"
      >
        Randomize
      </button>
      <button onClick={props.onLoadFile}>Import</button>
      <button disabled={!props.hasLibrary} onClick={props.onExportSelected}>
        Export Selected
      </button>
      <button disabled={!props.canExport} onClick={props.onExport}>
        Export Library
      </button>
      <button disabled={!props.canExport} onClick={props.onExportPcg} title="Export the in-memory library as a Korg .PCG container">
        Export .PCG
      </button>
      <button disabled={!props.canExport} onClick={props.onExportExl} title="Export the in-memory library as a Korg .EXL container">
        Export .EXL
      </button>
      <button disabled={!props.canExport} onClick={props.onExportNames} title="Export the library patch names as CSV">
        Export Names
      </button>
      {props.canExportAllData && (
        <button
          onClick={props.onExportAllData}
          title="Export the All-Data (0x50) dump including global + program + combination edits"
        >
          Export All-Data
        </button>
      )}
      {props.canExportAllData && (
        <button
          onClick={props.onSendAllData}
          disabled={!outputOpen || props.isSending}
          title="Send the reassembled All-Data (0x50) dump (global + program + combination edits) to the device"
        >
          Send All-Data
        </button>
      )}
      <button
        className="primary"
        onClick={props.onSend}
        disabled={!outputOpen || !props.hasLibrary || props.isSending}
      >
        {props.isSending ? 'Sending...' : 'Send to N364'}
      </button>
    </header>
  );
}
