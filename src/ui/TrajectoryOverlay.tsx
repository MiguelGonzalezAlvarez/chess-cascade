import { useId } from 'react';
import { getPieceById, getPieces } from '../core';
import { coordKey } from '../core/coords';
import type {
  Coord,
  GameState,
  PathSegmentKind,
  PinInfo,
  SimulationResult,
  ThreatMap,
} from '../core/types';

interface TrajectoryOverlayProps {
  readonly state: GameState;
  readonly preview: SimulationResult | null;
  readonly threatMap: ThreatMap | null;
  readonly pins: readonly PinInfo[];
  readonly showThreats: boolean;
  readonly showEnemyIntent: boolean;
}

function coordToCenter(c: Coord, rows: number): { readonly x: number; readonly y: number } {
  return {
    x: c.col * 100 + 50,
    y: (rows - 1 - c.row) * 100 + 50,
  };
}

function segmentColor(kind: PathSegmentKind): string {
  switch (kind) {
    case 'bounce':
      return '#fbbf24';
    case 'pierce':
      return '#c084fc';
    case 'wrap':
      return '#2dd4bf';
    case 'push':
      return '#34d399';
    case 'jump':
      return '#818cf8';
    default:
      return '#38bdf8';
  }
}

export function TrajectoryOverlay({
  state,
  preview,
  threatMap,
  pins,
  showThreats,
  showEnemyIntent,
}: TrajectoryOverlayProps) {
  const uid = useId().replace(/:/g, '');
  const { cols, rows } = state.config;
  const viewWidth = cols * 100;
  const viewHeight = rows * 100;

  // Collect blast / pin detonation coords from the pure simulation result.
  const blastCoords: { readonly key: string; readonly coord: Coord; readonly radius: number }[] =
    [];
  if (preview) {
    for (const ev of preview.events) {
      if (ev.type === 'EXPLOSION') {
        blastCoords.push({
          key: `exp-${ev.center.col}-${ev.center.row}-${ev.sourceId}`,
          coord: ev.center,
          radius: Math.max(1, ev.radius) * 80,
        });
      } else if (ev.type === 'PIN_DETONATED') {
        const pinned = getPieceById(state, ev.pin.pinnedId);
        if (pinned) {
          blastCoords.push({
            key: `pin-${ev.pin.pinnedId}`,
            coord: pinned.pos,
            radius: 95,
          });
        }
      }
    }
  }

  // Unique target IDs to draw capture/destroy crosshair rings around.
  const impactedIds = new Set<string>();
  if (preview) {
    for (const id of preview.capturedIds) impactedIds.add(id);
    for (const id of preview.destroyedIds) impactedIds.add(id);
  }

  const enemyKing = getPieces(state, { team: 'enemy', kind: 'king' })[0];
  const isHorizontalMirror = state.activeBosses.includes('mirror');

  return (
    <svg
      className="trajectory-overlay"
      viewBox={`0 0 ${viewWidth} ${viewHeight}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <marker
          id={`${uid}-arrow-cyan`}
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#38bdf8" />
        </marker>
        <marker
          id={`${uid}-arrow-amber`}
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#fbbf24" />
        </marker>
        <marker
          id={`${uid}-arrow-violet`}
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#c084fc" />
        </marker>
        <marker
          id={`${uid}-arrow-emerald`}
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#34d399" />
        </marker>
        <marker
          id={`${uid}-arrow-teal`}
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#2dd4bf" />
        </marker>
        <marker
          id={`${uid}-arrow-indigo`}
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#818cf8" />
        </marker>
        <marker
          id={`${uid}-arrow-rose`}
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#fb7185" />
        </marker>
      </defs>

      {/* Mirror boss vertical symmetry guide */}
      {isHorizontalMirror && (
        <line
          x1={viewWidth / 2}
          y1={0}
          x2={viewWidth / 2}
          y2={viewHeight}
          stroke="#c084fc"
          strokeWidth="3"
          strokeDasharray="10 8"
          opacity="0.45"
        />
      )}

      {/* Enemy threat heatmap corner diamonds */}
      {showThreats &&
        threatMap &&
        Object.entries(threatMap.attackedByCoord).map(([key, attackers]) => {
          if (attackers.length === 0) return null;
          const [colStr, rowStr] = key.split(',');
          const col = Number(colStr);
          const row = Number(rowStr);
          if (!Number.isInteger(col) || !Number.isInteger(row)) return null;
          const cx = col * 100 + 50;
          const cy = (rows - 1 - row) * 100 + 50;
          const opacity = Math.min(0.82, 0.28 + attackers.length * 0.16);
          return (
            <g key={`threat-${key}`} opacity={opacity}>
              <polygon
                points={`${col * 100 + 8},${(rows - 1 - row) * 100 + 8} ${col * 100 + 22},${(rows - 1 - row) * 100 + 8} ${col * 100 + 8},${(rows - 1 - row) * 100 + 22}`}
                fill="#fb7185"
              />
              {attackers.length >= 2 && (
                <circle
                  cx={cx}
                  cy={cy}
                  r="42"
                  fill="none"
                  stroke="#fb7185"
                  strokeWidth="2.5"
                  strokeDasharray="6 6"
                  opacity="0.65"
                />
              )}
            </g>
          );
        })}

      {/* Existing tactical pins */}
      {pins.map((pin) => {
        const pinner = getPieceById(state, pin.pinnerId);
        const target = getPieceById(state, pin.targetId);
        const pinned = getPieceById(state, pin.pinnedId);
        if (!pinner || !target || !pinned) return null;
        const a = coordToCenter(pinner.pos, rows);
        const b = coordToCenter(target.pos, rows);
        const m = coordToCenter(pinned.pos, rows);
        return (
          <g key={`pin-line-${pin.pinnerId}-${pin.pinnedId}`} opacity="0.62">
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="#fbbf24"
              strokeWidth="4"
              strokeDasharray="8 8"
            />
            <circle cx={m.x} cy={m.y} r="40" fill="none" stroke="#fbbf24" strokeWidth="3.5" />
          </g>
        );
      })}

      {/* Enemy Intent preview arrow */}
      {showEnemyIntent &&
        state.enemyIntent &&
        state.status === 'playing' &&
        (() => {
          const { from, to } = state.enemyIntent.move;
          const a = coordToCenter(from, rows);
          const b = coordToCenter(to, rows);
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy) || 1;
          const endX = len > 28 ? b.x - (dx / len) * 22 : b.x;
          const endY = len > 28 ? b.y - (dy / len) * 22 : b.y;
          return (
            <g opacity={preview ? 0.38 : 0.85}>
              <line
                x1={a.x}
                y1={a.y}
                x2={endX}
                y2={endY}
                stroke="#fb7185"
                strokeWidth="5"
                strokeDasharray="11 8"
                markerEnd={`url(#${uid}-arrow-rose)`}
              />
              <circle cx={a.x} cy={a.y} r="9" fill="#fb7185" opacity="0.85" />
              <circle
                cx={b.x}
                cy={b.y}
                r="18"
                fill="none"
                stroke="#fb7185"
                strokeWidth="3"
                opacity="0.65"
              />
            </g>
          );
        })()}

      {/* Live simulated trajectory preview */}
      {preview &&
        (() => {
          const { path } = preview.move;
          const markerByKind: Record<PathSegmentKind, string> = {
            normal: `url(#${uid}-arrow-cyan)`,
            bounce: `url(#${uid}-arrow-amber)`,
            pierce: `url(#${uid}-arrow-violet)`,
            wrap: `url(#${uid}-arrow-teal)`,
            push: `url(#${uid}-arrow-emerald)`,
            jump: `url(#${uid}-arrow-indigo)`,
          };

          return (
            <g>
              {/* Path segments */}
              {path.map((seg, idx) => {
                const a = coordToCenter(seg.from, rows);
                const b = coordToCenter(seg.to, rows);
                const isLast = idx === path.length - 1;
                const color = segmentColor(seg.kind);
                const segKey = `${seg.kind}-${coordKey(seg.from)}-${coordKey(seg.to)}`;

                if (seg.kind === 'jump') {
                  const mx = (a.x + b.x) / 2;
                  const my = (a.y + b.y) / 2 - 34;
                  return (
                    <g key={segKey}>
                      <path
                        d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
                        fill="none"
                        stroke={color}
                        strokeWidth="12"
                        strokeLinecap="round"
                        opacity="0.22"
                      />
                      <path
                        d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
                        fill="none"
                        stroke={color}
                        strokeWidth="5.5"
                        strokeDasharray="12 7"
                        strokeLinecap="round"
                        markerEnd={isLast ? markerByKind.jump : undefined}
                      />
                    </g>
                  );
                }

                if (seg.kind === 'wrap') {
                  // Draw portal brackets exiting seg.from and entering seg.to.
                  return (
                    <g key={segKey}>
                      <circle
                        cx={a.x}
                        cy={a.y}
                        r="34"
                        fill="none"
                        stroke="#2dd4bf"
                        strokeWidth="5"
                        strokeDasharray="14 8"
                      />
                      <circle
                        cx={b.x}
                        cy={b.y}
                        r="34"
                        fill="none"
                        stroke="#2dd4bf"
                        strokeWidth="5"
                        strokeDasharray="14 8"
                      />
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke="#2dd4bf"
                        strokeWidth="4"
                        strokeDasharray="8 10"
                        opacity="0.55"
                        markerEnd={isLast ? markerByKind.wrap : undefined}
                      />
                    </g>
                  );
                }

                return (
                  <g key={segKey}>
                    {/* Glow halo */}
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={color}
                      strokeWidth="14"
                      strokeLinecap="round"
                      opacity="0.2"
                    />
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={color}
                      strokeWidth={seg.kind === 'pierce' ? 6.5 : 6}
                      strokeDasharray={seg.kind === 'pierce' ? '14 8' : undefined}
                      strokeLinecap="round"
                      markerEnd={isLast ? markerByKind[seg.kind] : undefined}
                    />

                    {/* Wall bounce diamond marker at reflection vertex */}
                    {seg.kind === 'bounce' && (
                      <g transform={`translate(${a.x}, ${a.y})`}>
                        <polygon
                          points="0,-18 18,0 0,18 -18,0"
                          fill="#fbbf24"
                          stroke="#451a03"
                          strokeWidth="3.5"
                        />
                        <circle cx="0" cy="0" r="4.5" fill="#fffbeb" />
                      </g>
                    )}

                    {/* Pierce beam node */}
                    {seg.kind === 'pierce' && (
                      <circle
                        cx={b.x}
                        cy={b.y}
                        r="26"
                        fill="none"
                        stroke="#c084fc"
                        strokeWidth="4"
                        strokeDasharray="7 5"
                      />
                    )}
                  </g>
                );
              })}

              {/* Push event arrows emitted inside preview simulation */}
              {preview.events.map((ev) => {
                if (ev.type !== 'PIECE_PUSHED') return null;
                const a = coordToCenter(ev.from, rows);
                const b = coordToCenter(ev.to, rows);
                return (
                  <line
                    key={`push-ev-${ev.pieceId}-${coordKey(ev.from)}-${coordKey(ev.to)}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="#34d399"
                    strokeWidth="6"
                    strokeLinecap="round"
                    markerEnd={`url(#${uid}-arrow-emerald)`}
                  />
                );
              })}

              {/* Origin anchor ring */}
              {(() => {
                const origin = coordToCenter(preview.move.from, rows);
                return (
                  <circle
                    cx={origin.x}
                    cy={origin.y}
                    r="13"
                    fill="#0b0f19"
                    stroke="#38bdf8"
                    strokeWidth="4.5"
                  />
                );
              })()}

              {/* Crosshair rings on captured/destroyed targets */}
              {[...impactedIds].map((id) => {
                const piece = getPieceById(state, id);
                if (!piece) return null;
                const c = coordToCenter(piece.pos, rows);
                return (
                  <g key={`cap-${id}`} transform={`translate(${c.x}, ${c.y})`}>
                    <circle
                      r="40"
                      fill="rgba(251, 113, 133, 0.14)"
                      stroke="#fb7185"
                      strokeWidth="4.5"
                    />
                    <line x1="-46" y1="0" x2="-30" y2="0" stroke="#ffe4e6" strokeWidth="4" />
                    <line x1="30" y1="0" x2="46" y2="0" stroke="#ffe4e6" strokeWidth="4" />
                    <line x1="0" y1="-46" x2="0" y2="-30" stroke="#ffe4e6" strokeWidth="4" />
                    <line x1="0" y1="30" x2="0" y2="46" stroke="#ffe4e6" strokeWidth="4" />
                  </g>
                );
              })}

              {/* Pulsing blast / pin detonation rings */}
              {blastCoords.map((blast) => {
                const c = coordToCenter(blast.coord, rows);
                return (
                  <circle
                    key={blast.key}
                    cx={c.x}
                    cy={c.y}
                    r={blast.radius}
                    fill="rgba(251, 113, 133, 0.12)"
                    stroke="#fb7185"
                    strokeWidth="4"
                    strokeDasharray="12 8"
                  />
                );
              })}

              {/* Check warning crown badge over enemy King */}
              {preview.givesCheck &&
                enemyKing &&
                (() => {
                  const c = coordToCenter(enemyKing.pos, rows);
                  return (
                    <g transform={`translate(${c.x}, ${c.y - 38})`}>
                      <rect
                        x="-32"
                        y="-14"
                        width="64"
                        height="24"
                        rx="12"
                        fill="#facc15"
                        stroke="#422006"
                        strokeWidth="3"
                      />
                      <text
                        x="0"
                        y="3"
                        textAnchor="middle"
                        fill="#422006"
                        fontSize="13"
                        fontWeight="800"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        JAQUE
                      </text>
                    </g>
                  );
                })()}
            </g>
          );
        })()}
    </svg>
  );
}
