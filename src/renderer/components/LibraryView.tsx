import { useEffect, useMemo, useState } from 'react';
import type { Patch } from '../../shared/korg/model';
import {
  BANK_HALF_SIZE,
  bankHalfForIndex,
  bankHalfRange,
  mirrorIndex,
  type BankDiffSummary,
  type BankHalf,
  type BankKindUI,
  type Reorder,
  type Selection,
} from '../types';

interface Props {
  programs: Patch[];
  combinations: Patch[];
  /** The single editable GLOBAL entity from an ALL_DATA dump, or null. */
  globalPatch: Patch | null;
  selection: Selection;
  onSelect: (s: Selection) => void;
  onDuplicate: (s: Selection) => void;
  onRemove: (s: Selection) => void;
  onMove: (s: Selection, direction: -1 | 1) => void;
  onRename: (s: Selection, name: string) => void;
  onCopyToOtherBank: (s: Selection) => void;
  onRevert: (s: Selection) => void;
  /** Drag-and-drop reorder within the current bank list. */
  onReorder: (r: Reorder) => void;
  /** Per-bank diff vs. the received/loaded baseline, used to mark rows. */
  programDiff?: BankDiffSummary;
  combiDiff?: BankDiffSummary;
}

export function LibraryView(props: Props): JSX.Element {
  const [tab, setTab] = useState<BankKindUI>('programs');
  const [bank, setBank] = useState<BankHalf>('A');
  const [query, setQuery] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [draftName, setDraftName] = useState('');
  // Absolute list index of the row currently being dragged, and the row it is over.
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const list = tab === 'programs' ? props.programs : props.combinations;
  const range = bankHalfRange(bank);
  const diff = tab === 'programs' ? props.programDiff : props.combiDiff;

  // Build the visible rows for the current tab + bank half, then filter by query.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = list
      .map((patch, index) => ({ patch, index }))
      .filter(({ index }) => index >= range.start && index < range.end);
    if (!q) return rows;
    return rows.filter(({ patch, index }) => `${index + 1} ${patch.name}`.toLowerCase().includes(q));
  }, [list, query, range.start, range.end]);

  const selected = props.selection?.list === tab ? props.selection : null;
  // Keep the active bank sub-tab in sync with the selected slot.
  useEffect(() => {
    if (selected) setBank(bankHalfForIndex(selected.index));
  }, [selected]);

  // Cancel any inline rename and pending drag when switching context.
  useEffect(() => {
    setEditingIndex(null);
    setDragIndex(null);
    setDragOverIndex(null);
  }, [tab, bank]);

  const endDrag = (): void => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const dropOn = (target: number): void => {
    if (dragIndex !== null && dragIndex !== target) {
      props.onReorder({ list: tab, from: dragIndex, to: target });
    }
    endDrag();
  };

  const beginRename = (index: number, current: string): void => {
    setEditingIndex(index);
    setDraftName(current);
  };

  const commitRename = (index: number): void => {
    props.onRename({ list: tab, index }, draftName);
    setEditingIndex(null);
  };

  const bankCount = (half: BankHalf): number => {
    const r = bankHalfRange(half);
    return Math.max(0, Math.min(list.length, r.end) - r.start);
  };

  const otherBankLabel = bank === 'A' ? 'B' : 'A';
  const canCopy =
    selected !== null && mirrorIndex(selected.index) < list.length;

  return (
    <aside className="library">
      <div className="library-head">
        <div>
          <h1>N364</h1>
          <span>Editor &amp; Librarian</span>
        </div>
      </div>
      <input
        className="search"
        placeholder="Search patches"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="tabs">
        <button
          className={tab === 'programs' ? 'active' : ''}
          onClick={() => setTab('programs')}
        >
          Programs <span>{props.programs.length}</span>
        </button>
        <button
          className={tab === 'combinations' ? 'active' : ''}
          onClick={() => setTab('combinations')}
        >
          Combis <span>{props.combinations.length}</span>
        </button>
      </div>
      <div className="tabs subtabs">
        <button className={bank === 'A' ? 'active' : ''} onClick={() => setBank('A')}>
          Bank A <span>{bankCount('A')}</span>
        </button>
        <button className={bank === 'B' ? 'active' : ''} onClick={() => setBank('B')}>
          Bank B <span>{bankCount('B')}</span>
        </button>
      </div>
      <div className="tabs subtabs">
        <button
          className={props.selection?.list === 'global' ? 'active' : ''}
          disabled={!props.globalPatch}
          title={
            props.globalPatch
              ? 'Edit the GLOBAL settings from the received All-Data dump'
              : 'Receive an All-Data (0x50) dump to edit GLOBAL settings'
          }
          onClick={() => props.onSelect({ list: 'global', index: 0 })}
        >
          Global
          {props.globalPatch?.dirty && <span className="dot" title="Edited" />}
        </button>
      </div>
      <div className="library-actions">
        <button disabled={!selected} onClick={() => props.onMove(selected!, -1)}>
          Up
        </button>
        <button disabled={!selected} onClick={() => props.onMove(selected!, 1)}>
          Down
        </button>
        <button disabled={!selected} onClick={() => props.onDuplicate(selected!)}>
          Duplicate
        </button>
        <button disabled={!selected} onClick={() => props.onRemove(selected!)}>
          Delete
        </button>
        <button
          disabled={!canCopy}
          title={`Copy this patch into the mirror slot of bank ${otherBankLabel}`}
          onClick={() => props.onCopyToOtherBank(selected!)}
        >
          Copy to {otherBankLabel}
        </button>
        <button
          disabled={!selected || !selectedIsDirty(list, selected)}
          title="Restore this patch to its received/loaded state"
          onClick={() => props.onRevert(selected!)}
        >
          Revert
        </button>
      </div>
      <ol className="patchlist">
        {filtered.length === 0 && <li className="empty">No patches in bank {bank}.</li>}
        {filtered.map(({ patch, index }) => {
          const isSelected =
            props.selection && props.selection.list === tab && props.selection.index === index;
          // 0-based slot to match the N364 front panel (A00..A99 / B00..B99).
          const slot = index % BANK_HALF_SIZE;
          const isChanged = diff?.changed.has(index) ?? false;
          const isRenamed = diff?.renamed.has(index) ?? false;
          const dragClass = [
            isSelected ? 'sel' : '',
            dragIndex === index ? 'dragging' : '',
            dragOverIndex === index && dragIndex !== index ? 'dragover' : '',
            isChanged ? 'changed' : '',
            isRenamed ? 'renamed' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <li
              key={`${tab}-${index}`}
              className={dragClass}
              title={
                isChanged || isRenamed
                  ? `Differs from baseline${isRenamed ? ' · renamed' : ''}${isChanged ? ' · edited' : ''}`
                  : undefined
              }
              draggable={editingIndex !== index}
              onDragStart={(e) => {
                setDragIndex(index);
                e.dataTransfer.effectAllowed = 'move';
                // Some browsers require data to be set for a drag to begin.
                e.dataTransfer.setData('text/plain', String(index));
              }}
              onDragOver={(e) => {
                if (dragIndex === null) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverIndex !== index) setDragOverIndex(index);
              }}
              onDrop={(e) => {
                e.preventDefault();
                dropOn(index);
              }}
              onDragEnd={endDrag}
              onClick={() => props.onSelect({ list: tab, index })}
            >
              <span className="num">{`${bank}${String(slot).padStart(2, '0')}`}</span>
              {editingIndex === index ? (
                <input
                  className="namefield inline-rename"
                  autoFocus
                  value={draftName}
                  maxLength={10}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={() => commitRename(index)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename(index);
                    else if (e.key === 'Escape') setEditingIndex(null);
                  }}
                />
              ) : (
                <span
                  className="pname"
                  title="Double-click to rename"
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    beginRename(index, patch.name);
                  }}
                >
                  {patch.name || '(unnamed)'}
                </span>
              )}
              {patch.dirty && <span className="dot" title="Edited" />}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

function selectedIsDirty(list: Patch[], selection: Selection): boolean {
  if (!selection) return false;
  return Boolean(list[selection.index]?.dirty);
}
