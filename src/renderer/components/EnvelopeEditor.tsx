import { useCallback, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ParamDef } from '../../shared/korg/paramMap';

/** One draggable stage of an envelope: a paramMap def + its current numeric value. */
export interface EnvStage {
  def: ParamDef;
  value: number;
  /** What dragging the handle controls: a time stage moves on X, a level on Y. */
  axis: 'time' | 'level';
}

interface Props {
  label: string;
  /** Ordered stages, e.g. [Attack time, Decay time, Sustain level, Release time]. */
  stages: EnvStage[];
  /** Live edit callback — fires continuously while dragging a handle. */
  onEdit: (def: ParamDef, value: number) => void;
}

const VIEW_W = 280;
const VIEW_H = 120;
const PAD_L = 8;
const PAD_R = 8;
const TOP = 10;
const BASE = 104; // y for level 0

/** Normalise a value into 0..1 across its def range. */
function norm(def: ParamDef, value: number): number {
  const min = def.min ?? 0;
  const max = def.max ?? 99;
  if (max === min) return 0;
  return (value - min) / (max - min);
}

/** Map a 0..1 fraction back to the def's range, clamped + rounded. */
function denorm(def: ParamDef, frac: number): number {
  const min = def.min ?? 0;
  const max = def.max ?? 99;
  const v = min + frac * (max - min);
  return Math.max(min, Math.min(max, Math.round(v)));
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

/**
 * Interactive ADSR-style envelope editor (SVG). Renders a polyline through the
 * stages with a draggable handle per stage. Dragging maps pointer movement to
 * the stage's param value (clamped to def.min..def.max) and calls onEdit live.
 *
 * Geometry is purely presentational; the *values* are always read from real
 * paramMap defs, so nothing fake is shown. A disabled stage (readOnly or todo
 * confidence) renders a locked, non-draggable handle.
 */
export function EnvelopeEditor(props: Props): JSX.Element {
  const { label, stages, onEdit } = props;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragIndex = useRef<number | null>(null);

  // Horizontal slots: each stage gets an equal segment of the plot width.
  const innerW = VIEW_W - PAD_L - PAD_R;
  const slot = stages.length > 0 ? innerW / stages.length : innerW;

  // Compute the x/y of each handle. Time stages move along X within their slot;
  // level stages set the Y of the breakpoint at the boundary they sit on.
  const points = stages.map((stage, i) => {
    const slotStart = PAD_L + i * slot;
    const frac = clamp01(norm(stage.def, stage.value));
    if (stage.axis === 'time') {
      const x = slotStart + frac * slot;
      // Time handles ride near the top for attack-like feel; use prev level if any.
      const y = TOP;
      return { x, y, frac };
    }
    // level: full slot width position at slot end, y by level.
    const x = slotStart + slot;
    const y = BASE - frac * (BASE - TOP);
    return { x, y, frac };
  });

  // Build a readable polyline: start at base-left, then chain through handles,
  // then drop back to the baseline at the right edge.
  const polyPts: Array<[number, number]> = [];
  polyPts.push([PAD_L, BASE]);
  points.forEach((pt) => {
    polyPts.push([pt.x, pt.y]);
  });
  polyPts.push([VIEW_W - PAD_R, BASE]);
  const polyline = polyPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const fillPath = `M ${PAD_L} ${BASE} ${polyPts
    .map(([x, y]) => `L ${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ')} L ${VIEW_W - PAD_R} ${BASE} Z`;

  const isLocked = useCallback((stage: EnvStage): boolean => {
    return stage.def.readOnly === true || stage.def.confidence === 'todo';
  }, []);

  const handleMove = useCallback(
    (clientX: number, clientY: number) => {
      const idx = dragIndex.current;
      if (idx === null) return;
      const svg = svgRef.current;
      if (!svg) return;
      const stage = stages[idx];
      if (!stage || isLocked(stage)) return;
      const rect = svg.getBoundingClientRect();
      // Convert client px → viewBox coords.
      const vbX = ((clientX - rect.left) / rect.width) * VIEW_W;
      const vbY = ((clientY - rect.top) / rect.height) * VIEW_H;
      const slotStart = PAD_L + idx * slot;
      let frac: number;
      if (stage.axis === 'time') {
        frac = clamp01((vbX - slotStart) / slot);
      } else {
        frac = clamp01((BASE - vbY) / (BASE - TOP));
      }
      const next = denorm(stage.def, frac);
      if (next !== stage.value) onEdit(stage.def, next);
    },
    [isLocked, onEdit, slot, stages],
  );

  const onPointerDown = useCallback(
    (i: number) => (e: ReactPointerEvent<SVGCircleElement>) => {
      const stage = stages[i];
      if (!stage || isLocked(stage)) return;
      e.preventDefault();
      dragIndex.current = i;
      (e.target as Element).setPointerCapture?.(e.pointerId);
      handleMove(e.clientX, e.clientY);
    },
    [handleMove, isLocked, stages],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<SVGCircleElement>) => {
      if (dragIndex.current === null) return;
      handleMove(e.clientX, e.clientY);
    },
    [handleMove],
  );

  const onPointerUp = useCallback((e: ReactPointerEvent<SVGCircleElement>) => {
    dragIndex.current = null;
    (e.target as Element).releasePointerCapture?.(e.pointerId);
  }, []);

  return (
    <div className="eg-editor" aria-label={`${label} envelope`}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-label={`${label} envelope editor`}
      >
        <path className="eg-grid" d={`M${PAD_L} ${TOP} H${VIEW_W - PAD_R} M${PAD_L} ${(TOP + BASE) / 2} H${VIEW_W - PAD_R} M${PAD_L} ${BASE} H${VIEW_W - PAD_R}`} />
        <path className="eg-fill" d={fillPath} />
        <polyline className="eg-line" points={polyline} fill="none" />
        {stages.map((stage, i) => {
          const locked = isLocked(stage);
          return (
            <g key={stage.def.id}>
              <circle
                className={`eg-handle${locked ? ' eg-handle-locked' : ''}`}
                cx={points[i].x}
                cy={points[i].y}
                r={6}
                onPointerDown={onPointerDown(i)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                style={{ cursor: locked ? 'not-allowed' : stage.axis === 'time' ? 'ew-resize' : 'ns-resize' }}
              >
                <title>
                  {locked
                    ? `${stage.def.label}: ${stage.value} — Unverified parameter (todo) — editing disabled until hardware-confirmed`
                    : `${stage.def.label}: ${stage.value}`}
                </title>
              </circle>
            </g>
          );
        })}
      </svg>
      <div className="eg-legend">
        <span className="eg-label">{label}</span>
        <span className="eg-stages">
          {stages.map((stage) => (
            <small key={stage.def.id} className={isLocked(stage) ? 'eg-stage-locked' : ''}>
              <span>{stage.def.label.replace(/^OSC\d+\s+/, '').replace(/^VD[AF]\s+EG\s+/, '')}</span>
              <span className="eg-stage-value">{stage.value}</span>
            </small>
          ))}
        </span>
      </div>
    </div>
  );
}
