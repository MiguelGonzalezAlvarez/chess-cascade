import { ArrowUpRight, Flame, Gem, Sparkles, Zap } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getCheckingPieces, getPieceAt, getTile } from '../core';
import { coordKey, coordsEqual, toAlgebraic } from '../core/coords';
import type {
  CandidateMove,
  Coord,
  GameState,
  PinInfo,
  SimulationResult,
  ThreatMap,
  TileKind,
} from '../core/types';
import { MATERIAL_UI_META, PIECE_UI_META, TILE_UI_META } from './demoEncounters';
import { FxLayer, type FxLayerHandle, type PlaybackSpeedMode } from './fx';
import { PieceIcon } from './pieces';
import { TrajectoryOverlay } from './TrajectoryOverlay';
import type { EventVisualHighlights } from './useEventPlayer';

interface BoardProps {
  readonly state: GameState;
  readonly selectedPieceId: string | null;
  readonly legalMoves: readonly CandidateMove[];
  readonly preview: SimulationResult | null;
  readonly threatMap: ThreatMap | null;
  readonly pins: readonly PinInfo[];
  readonly showThreats: boolean;
  readonly showEnemyIntent: boolean;
  readonly disabled: boolean;
  readonly isShaking: boolean;
  readonly highlights: EventVisualHighlights;
  readonly fxRef?: React.RefObject<FxLayerHandle | null>;
  readonly speedMode?: PlaybackSpeedMode;
  readonly onSelectPiece: (pieceId: string | null) => void;
  readonly onHoverDest: (coord: Coord | null) => void;
  readonly onExecuteMove: (move: CandidateMove) => void;
}

interface DragSession {
  readonly pieceId: string;
  readonly from: Coord;
  readonly startX: number;
  readonly startY: number;
  readonly wasAlreadySelected: boolean;
  readonly isDragging: boolean;
  readonly clientX: number;
  readonly clientY: number;
}

function TileBadgeIcon({ kind }: { readonly kind: TileKind }) {
  const color = TILE_UI_META[kind].color;
  const props = { size: 11, strokeWidth: 2.4, color, 'aria-hidden': true as const };
  switch (kind) {
    case 'trampoline':
      return (
        <span className="tile-badge" style={{ color }} title={TILE_UI_META[kind].label}>
          <ArrowUpRight {...props} />
        </span>
      );
    case 'altar':
      return (
        <span className="tile-badge" style={{ color }} title={TILE_UI_META[kind].label}>
          <Sparkles {...props} />
        </span>
      );
    case 'electrified':
      return (
        <span className="tile-badge" style={{ color }} title={TILE_UI_META[kind].label}>
          <Zap {...props} />
        </span>
      );
    case 'burning':
      return (
        <span className="tile-badge" style={{ color }} title={TILE_UI_META[kind].label}>
          <Flame {...props} />
        </span>
      );
    case 'golden':
      return (
        <span className="tile-badge" style={{ color }} title={TILE_UI_META[kind].label}>
          <Gem {...props} />
        </span>
      );
    default:
      return null;
  }
}

function coordFromElement(el: Element | null): Coord | null {
  const sq = el?.closest('[data-coord]');
  if (!(sq instanceof HTMLElement)) return null;
  const raw = sq.dataset.coord;
  if (!raw) return null;
  const [cStr, rStr] = raw.split(',');
  const col = Number(cStr);
  const row = Number(rStr);
  if (!Number.isInteger(col) || !Number.isInteger(row)) return null;
  return { col, row };
}

export function Board({
  state,
  selectedPieceId,
  legalMoves,
  preview,
  threatMap,
  pins,
  showThreats,
  showEnemyIntent,
  disabled,
  isShaking,
  highlights,
  fxRef,
  speedMode = '1x',
  onSelectPiece,
  onHoverDest,
  onExecuteMove,
}: BoardProps) {
  const { cols, rows } = state.config;
  const [drag, setDrag] = useState<DragSession | null>(null);
  const [invalidDropKey, setInvalidDropKey] = useState<string | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const invalidTimerRef = useRef<number | null>(null);
  const boardStageRef = useRef<HTMLDivElement | null>(null);

  const legalByDest = useMemo(() => {
    const map = new Map<string, CandidateMove>();
    for (const move of legalMoves) {
      map.set(coordKey(move.to), move);
    }
    return map;
  }, [legalMoves]);

  const enemyKingInCheck = useMemo(() => getCheckingPieces(state, 'enemy').length > 0, [state]);
  const playerKingInCheck = useMemo(() => getCheckingPieces(state, 'player').length > 0, [state]);

  const targetKeys = useMemo(
    () => new Set(highlights.targetCoords.map((c) => coordKey(c))),
    [highlights.targetCoords],
  );
  const explosionKeys = useMemo(
    () =>
      new Set([...highlights.explosionCoords, ...highlights.bounceCoords].map((c) => coordKey(c))),
    [highlights.explosionCoords, highlights.bounceCoords],
  );

  const triggerInvalidFeedback = useCallback((coord: Coord) => {
    const key = coordKey(coord);
    setInvalidDropKey(key);
    if (invalidTimerRef.current !== null) {
      window.clearTimeout(invalidTimerRef.current);
    }
    invalidTimerRef.current = window.setTimeout(() => {
      setInvalidDropKey(null);
      invalidTimerRef.current = null;
    }, 300);
  }, []);

  useEffect(() => {
    return () => {
      if (invalidTimerRef.current !== null) {
        window.clearTimeout(invalidTimerRef.current);
      }
    };
  }, []);

  // Cancel active drag cleanly if board locks or unmounts.
  useEffect(() => {
    if (disabled && dragRef.current) {
      dragRef.current = null;
      setDrag(null);
    }
  }, [disabled]);

  const hasDrag = drag !== null;

  // Attach global pointer listeners only while a pointer gesture is active.
  useEffect(() => {
    if (!hasDrag) return;

    const handleMove = (ev: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;
      const dist = Math.hypot(ev.clientX - current.startX, ev.clientY - current.startY);
      const isDragging = current.isDragging || dist > 6;
      const next: DragSession = {
        ...current,
        isDragging,
        clientX: ev.clientX,
        clientY: ev.clientY,
      };
      dragRef.current = next;
      setDrag(next);

      if (isDragging) {
        const hit = coordFromElement(document.elementFromPoint(ev.clientX, ev.clientY));
        onHoverDest(hit && legalByDest.has(coordKey(hit)) ? hit : null);
      }
    };

    const handleUp = (ev: PointerEvent) => {
      const current = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!current) return;

      if (current.isDragging) {
        const dropCoord = coordFromElement(document.elementFromPoint(ev.clientX, ev.clientY));
        if (dropCoord) {
          const move = legalByDest.get(coordKey(dropCoord));
          if (move) {
            onExecuteMove(move);
            return;
          }
          if (!coordsEqual(dropCoord, current.from)) {
            triggerInvalidFeedback(dropCoord);
          }
        }
        onHoverDest(null);
      } else if (current.wasAlreadySelected) {
        // Simple click on an already-selected piece toggles selection off.
        onSelectPiece(null);
        onHoverDest(null);
      }
    };

    const handleCancel = () => {
      dragRef.current = null;
      setDrag(null);
      onHoverDest(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
    };
  }, [hasDrag, legalByDest, onExecuteMove, onHoverDest, onSelectPiece, triggerInvalidFeedback]);

  const handleSquarePointerDown = (coord: Coord, ev: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled || ev.button > 0) return;

    const piece = getPieceAt(state, coord);
    const legalMove = legalByDest.get(coordKey(coord));

    // Clicking/tapping a legal destination while a piece is already selected executes immediately.
    if (selectedPieceId && legalMove && (!piece || piece.team === 'enemy')) {
      onExecuteMove(legalMove);
      return;
    }

    if (piece && piece.team === 'player') {
      const wasAlreadySelected = selectedPieceId === piece.id;
      onSelectPiece(piece.id);
      const session: DragSession = {
        pieceId: piece.id,
        from: coord,
        startX: ev.clientX,
        startY: ev.clientY,
        wasAlreadySelected,
        isDragging: false,
        clientX: ev.clientX,
        clientY: ev.clientY,
      };
      dragRef.current = session;
      setDrag(session);
      return;
    }

    // Empty non-legal square or enemy piece outside legal reach: clear selection.
    if (selectedPieceId) {
      if (piece && piece.team === 'enemy') {
        triggerInvalidFeedback(coord);
      }
      onSelectPiece(null);
      onHoverDest(null);
    }
  };

  const handleSquareKeyDown = (coord: Coord, ev: React.KeyboardEvent<HTMLButtonElement>) => {
    if (ev.key === 'Escape') {
      onSelectPiece(null);
      onHoverDest(null);
      return;
    }
    if (disabled) return;
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();

    const key = coordKey(coord);
    const legalMove = legalByDest.get(key);
    const piece = getPieceAt(state, coord);

    if (selectedPieceId && legalMove) {
      onExecuteMove(legalMove);
    } else if (piece && piece.team === 'player') {
      onSelectPiece(selectedPieceId === piece.id ? null : piece.id);
    } else {
      onSelectPiece(null);
    }
  };

  const draggedPiece = drag?.isDragging
    ? (state.pieces.find((p) => p.id === drag.pieceId) ?? null)
    : null;

  const isToroidal = state.activeBosses.includes('toroidal');
  const hasGravLeft = state.activeBosses.includes('lateral_gravity_left');
  const hasGravRight = state.activeBosses.includes('lateral_gravity_right');

  // Render rows top-down (row = rows - 1 at top, row = 0 at bottom).
  const orderedRows = useMemo(() => Array.from({ length: rows }, (_, i) => rows - 1 - i), [rows]);
  const orderedCols = useMemo(() => Array.from({ length: cols }, (_, i) => i), [cols]);

  // Build concise preview summary chip when hovering a simulated move.
  const previewTags = useMemo(() => {
    if (!preview) return [];
    const tags: string[] = [];
    if (preview.capturedIds.length > 0 || preview.destroyedIds.length > 0) {
      const count = new Set([...preview.capturedIds, ...preview.destroyedIds]).size;
      tags.push(`${count} CAP`);
    }
    if (preview.move.bounces > 0) {
      tags.push(`${preview.move.bounces} REB`);
    }
    if (preview.move.pierceIds.length > 0) {
      tags.push(`${preview.move.pierceIds.length} PERF`);
    }
    if (preview.move.wraps > 0) {
      tags.push('PORTAL');
    }
    if (preview.pinsDetected.length > 0) {
      tags.push(`${preview.pinsDetected.length} PIN`);
    }
    if (preview.givesCheck) {
      tags.push('JAQUE');
    }
    if (preview.capReached) {
      tags.push('LÍMITE');
    }
    if (tags.length === 0) {
      tags.push(`${toAlgebraic(preview.move.from)} → ${toAlgebraic(preview.move.to)}`);
    }
    return tags;
  }, [preview]);

  return (
    <div
      ref={boardStageRef}
      className={[
        'board-stage',
        isToroidal ? 'is-toroidal' : '',
        disabled ? 'is-locked' : '',
        isShaking ? 'is-shake' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ '--board-ratio': String(cols / rows), marginBottom: 6 } as React.CSSProperties}
    >
      {hasGravLeft && (
        <span className="axis-cue axis-cue-left" aria-hidden="true">
          ←
        </span>
      )}
      {hasGravRight && (
        <span className="axis-cue axis-cue-right" aria-hidden="true">
          →
        </span>
      )}

      <div className="board-wrap">
        {/* Rank labels (top → bottom) */}
        <div
          className="rank-labels"
          style={{ gridTemplateRows: `repeat(${rows}, 1fr)` }}
          aria-hidden="true"
        >
          {orderedRows.map((r) => (
            <span key={`rank-${r}`}>{r + 1}</span>
          ))}
        </div>

        {/* Main interactive board grid + SVG overlay */}
        <div
          className={`board-grid-shell${isToroidal ? ' is-toroidal-border' : ''}`}
          style={{ aspectRatio: `${cols} / ${rows}` }}
          onPointerLeave={() => {
            if (!dragRef.current?.isDragging) {
              onHoverDest(null);
            }
          }}
        >
          <section
            className="board-grid"
            aria-label={`Tablero táctico de ${cols} por ${rows}`}
            style={{
              gridTemplateColumns: `repeat(${cols}, 1fr)`,
              gridTemplateRows: `repeat(${rows}, 1fr)`,
            }}
          >
            {orderedRows.map((row) =>
              orderedCols.map((col) => {
                const coord: Coord = { col, row };
                const key = coordKey(coord);
                const isDark = (col + row) % 2 === 0;
                const piece = getPieceAt(state, coord);
                const tile = getTile(state, coord);
                const legalMove = legalByDest.get(key);
                const isSelected = Boolean(piece && piece.id === selectedPieceId);
                const isDraggingSource = Boolean(drag?.isDragging && piece?.id === drag.pieceId);
                const isThreatened =
                  showThreats && Boolean(threatMap?.attackedByCoord[key]?.length);
                const isInCheck =
                  (piece?.kind === 'king' && piece.team === 'enemy' && enemyKingInCheck) ||
                  (piece?.kind === 'king' && piece.team === 'player' && playerKingInCheck);

                const alg = toAlgebraic(coord);
                const labelParts = [`Casilla ${alg}`];
                if (tile.kind !== 'normal') {
                  labelParts.push(`(${TILE_UI_META[tile.kind].label})`);
                }
                if (piece) {
                  labelParts.push(
                    `${PIECE_UI_META[piece.kind].label} ${piece.team === 'player' ? 'aliada' : 'enemiga'}`,
                  );
                  if (piece.material !== 'normal') {
                    labelParts.push(MATERIAL_UI_META[piece.material]);
                  }
                }
                if (legalMove) {
                  labelParts.push(
                    legalMove.captureIds.length > 0 ? '— captura legal' : '— movimiento legal',
                  );
                }

                const classNames = [
                  'board-square',
                  isDark ? 'is-dark' : 'is-light',
                  tile.kind !== 'normal' ? `tile-${tile.kind}` : '',
                  isSelected ? 'is-selected' : '',
                  legalMove ? 'is-legal-dest' : '',
                  legalMove && legalMove.captureIds.length > 0 ? 'is-legal-capture' : '',
                  isThreatened ? 'is-threatened' : '',
                  isInCheck ? 'is-in-check' : '',
                  invalidDropKey === key ? 'is-invalid-drop' : '',
                  targetKeys.has(key) ? 'is-event-target' : '',
                  explosionKeys.has(key) ? 'is-event-explosion' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <button
                    key={key}
                    type="button"
                    data-coord={key}
                    className={classNames}
                    aria-label={labelParts.join(' ')}
                    aria-pressed={isSelected}
                    disabled={disabled && !isSelected}
                    onPointerDown={(ev) => handleSquarePointerDown(coord, ev)}
                    onPointerEnter={() => {
                      if (!dragRef.current?.isDragging && legalMove) {
                        onHoverDest(coord);
                      }
                    }}
                    onFocus={() => {
                      if (legalMove) {
                        onHoverDest(coord);
                      }
                    }}
                    onKeyDown={(ev) => handleSquareKeyDown(coord, ev)}
                  >
                    {tile.kind !== 'normal' && <TileBadgeIcon kind={tile.kind} />}

                    {legalMove && !piece && <span className="legal-dot" aria-hidden="true" />}
                    {legalMove && piece && piece.team === 'enemy' && (
                      <span className="legal-ring" aria-hidden="true" />
                    )}

                    {piece && (
                      <div className={`piece-slot${isDraggingSource ? ' is-dragging-source' : ''}`}>
                        <PieceIcon
                          kind={piece.kind}
                          team={piece.team}
                          material={piece.material}
                          hp={piece.hp}
                          maxHp={piece.maxHp}
                        />
                      </div>
                    )}
                  </button>
                );
              }),
            )}
          </section>

          <TrajectoryOverlay
            state={state}
            preview={preview}
            threatMap={threatMap}
            pins={pins}
            showThreats={showThreats}
            showEnemyIntent={showEnemyIntent}
          />
          {fxRef && <FxLayer ref={fxRef} speedMode={speedMode} shakeTargetRef={boardStageRef} />}
        </div>

        {/* File labels (left → right) */}
        <div
          className="file-labels"
          style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
          aria-hidden="true"
        >
          {orderedCols.map((c) => (
            <span key={`file-${c}`}>{String.fromCharCode(97 + c)}</span>
          ))}
        </div>
      </div>

      {/* Compact preview readout chip */}
      {previewTags.length > 0 && (
        <div className="preview-chip" role="status" aria-live="polite">
          {previewTags.join(' · ')}
        </div>
      )}

      {/* Smooth floating drag ghost */}
      {draggedPiece && drag && (
        <div
          className="drag-ghost"
          aria-hidden="true"
          style={{
            left: drag.clientX,
            top: drag.clientY,
            width: 66,
            height: 66,
          }}
        >
          <PieceIcon
            kind={draggedPiece.kind}
            team={draggedPiece.team}
            material={draggedPiece.material}
            hp={draggedPiece.hp}
            maxHp={draggedPiece.maxHp}
          />
        </div>
      )}
    </div>
  );
}
