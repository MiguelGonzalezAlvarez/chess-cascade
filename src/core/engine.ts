import {
  cloneState,
  getPieceAt,
  getPieceById,
  getPieces,
  movePiece,
  removePiece,
  updatePiece,
} from './board';
import { applyActiveBossTurnEndEffects, handleMirrorSpawnOnCapture } from './bosses';
import { coordKey, coordsEqual, getAdjacentCoords, manhattanDistance } from './coords';
import {
  getAllLegalMoves,
  getLegalMovesForPiece,
  getPromotionRow,
  PROMOTION_OPTIONS,
} from './moves';
import {
  applyMutantPromotion,
  handleCrystalQueenCaptureLimit,
  isMutantPromotionChoice,
  triggerMutantArrivalEffects,
} from './promotion';
import { nextRandom as prngNextRandom } from './rng';
import { computeThreatMap, detectPins, getCheckingPieces } from './threats';
import {
  applyGoldenTilesAlongPath,
  applyTileEffectOnEnter,
  handleAltarCreationOnEnemyCapture,
  hasPieceTag,
  removePieceTag,
  STUNNED_TAG,
  type TileEffectCallbacks,
} from './tiles';
import type {
  CandidateMove,
  Coord,
  EnemyIntent,
  ExecuteMoveResult,
  GameEvent,
  GameState,
  HookContext,
  LegalMoveModifiers,
  MutationDef,
  PathSegment,
  Piece,
  PieceKind,
  PinInfo,
  SimulationResult,
} from './types';

// ---------------------------------------------------------------------------
// Mutation Hook Registry (deterministic priority order)
// ---------------------------------------------------------------------------

const mutationRegistry = new Map<string, MutationDef>();

function sortMutations(defs: MutationDef[]): MutationDef[] {
  return defs.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.id.localeCompare(b.id);
  });
}

export function registerMutation(def: MutationDef): void {
  mutationRegistry.set(def.id, def);
}

export function unregisterMutation(id: string): void {
  mutationRegistry.delete(id);
}

export function clearMutations(): void {
  mutationRegistry.clear();
}

export function getRegisteredMutations(): readonly MutationDef[] {
  return sortMutations([...mutationRegistry.values()]);
}

export function getActiveMutations(state: GameState): readonly MutationDef[] {
  const active: MutationDef[] = [];
  for (const id of state.activeMutations) {
    const def = mutationRegistry.get(id);
    if (def) active.push(def);
  }
  return sortMutations(active);
}

// ---------------------------------------------------------------------------
// Hook Context & Safety Enforcement
// ---------------------------------------------------------------------------

interface InternalHookContext extends HookContext {
  capReached: boolean;
}

const hookFlags = new WeakMap<HookContext, { capReached: boolean }>();
const hookDestroyedIds = new WeakMap<HookContext, string[]>();

function getHookCapReached(ctx: HookContext): boolean {
  return hookFlags.get(ctx)?.capReached ?? false;
}

function setHookCapReached(ctx: HookContext, reached: boolean): void {
  const flags = hookFlags.get(ctx);
  if (flags) {
    flags.capReached = reached;
  }
}

export function createHookContext(initialState: GameState, isDryRun: boolean): InternalHookContext {
  const events: GameEvent[] = [];
  const flags = { capReached: false };
  const ctx: InternalHookContext = {
    state: cloneState(initialState),
    events,
    chainDepth: 0,
    get capReached() {
      return flags.capReached;
    },
    set capReached(val: boolean) {
      flags.capReached = val;
    },
    isDryRun,
    emit(event: GameEvent): boolean {
      if (flags.capReached) return false;
      const limit = ctx.state.safety.maxEventsPerTurn;
      if (ctx.state.eventCountThisTurn >= limit) {
        flags.capReached = true;
        events.push({
          type: 'CHAIN_CAP_REACHED',
          limit: 'maxEventsPerTurn',
          value: ctx.state.eventCountThisTurn,
        });
        return false;
      }
      events.push(event);
      ctx.state = {
        ...ctx.state,
        eventCountThisTurn: ctx.state.eventCountThisTurn + 1,
      };
      return true;
    },
    nextRandom(): number {
      const step = prngNextRandom(ctx.state.rngState);
      ctx.state = { ...ctx.state, rngState: step.nextState };
      return step.value;
    },
  };
  hookFlags.set(ctx, flags);
  return ctx;
}

function getMutationModifierResolver(isDryRun = true) {
  return (
    state: GameState,
    piece: Piece,
    baseModifiers: LegalMoveModifiers,
  ): LegalMoveModifiers => {
    const active = getActiveMutations(state);
    if (active.length === 0) return baseModifiers;

    const ctx = createHookContext(state, isDryRun);
    const modifiers: LegalMoveModifiers = {
      rayModifiers: { ...baseModifiers.rayModifiers },
      extraMoves: [...baseModifiers.extraMoves],
    };
    for (const def of active) {
      def.hooks.onCalculateLegalMoves?.(ctx, piece, modifiers);
    }
    return modifiers;
  };
}

export function getLegalMoves(state: GameState, pieceId: string): CandidateMove[] {
  return getLegalMovesForPiece(state, pieceId, getMutationModifierResolver(true));
}

export function getAllTeamLegalMoves(state: GameState, team: 'player' | 'enemy'): CandidateMove[] {
  return getAllLegalMoves(state, team, getMutationModifierResolver(true));
}

// ---------------------------------------------------------------------------
// Destruction, Gold, and Status Helpers
// ---------------------------------------------------------------------------

export function awardGold(
  ctx: HookContext,
  amount: number,
  source: Extract<GameEvent, { type: 'GOLD_EARNED' }>['source'],
  at?: Coord,
): void {
  if (amount <= 0) return;
  const totalGold = ctx.state.gold + amount;
  ctx.state = {
    ...ctx.state,
    gold: totalGold,
    playerStats: {
      ...ctx.state.playerStats,
      totalGoldEarned: ctx.state.playerStats.totalGoldEarned + amount,
    },
  };
  ctx.emit({
    type: 'GOLD_EARNED',
    amount,
    totalGold,
    source,
    ...(at ? { at: { ...at } } : {}),
  });
}

export function destroyPieceWithHooks(
  ctx: HookContext,
  pieceId: string,
  cause: Extract<GameEvent, { type: 'PIECE_DESTROYED' }>['cause'],
  sourceId?: string,
  destroyedIds?: string[],
): boolean {
  const target = getPieceById(ctx.state, pieceId);
  if (!target) return false;

  if (ctx.chainDepth >= ctx.state.safety.maxChainDepth) {
    if (!getHookCapReached(ctx)) {
      setHookCapReached(ctx, true);
      ctx.events.push({
        type: 'CHAIN_CAP_REACHED',
        limit: 'maxChainDepth',
        value: ctx.chainDepth,
      });
    }
    return false;
  }

  // Reinforced pieces absorb their first hit, downgrading material to normal.
  if (target.hp > 1) {
    ctx.state = updatePiece(ctx.state, pieceId, {
      hp: target.hp - 1,
      ...(target.material === 'reinforced' ? { material: 'normal' } : {}),
    });
    return false;
  }

  const at: Coord = { ...target.pos };
  ctx.state = removePiece(ctx.state, pieceId);
  const trackedDestroyedIds = destroyedIds ?? hookDestroyedIds.get(ctx);
  trackedDestroyedIds?.push(pieceId);

  ctx.state = {
    ...ctx.state,
    playerStats: {
      ...ctx.state.playerStats,
      captures:
        target.team === 'enemy'
          ? ctx.state.playerStats.captures + 1
          : ctx.state.playerStats.captures,
      piecesLost:
        target.team === 'player'
          ? ctx.state.playerStats.piecesLost + 1
          : ctx.state.playerStats.piecesLost,
    },
  };

  ctx.emit({
    type: 'PIECE_DESTROYED',
    pieceId: target.id,
    kind: target.kind,
    team: target.team,
    at,
    cause,
  });

  if (target.material === 'golden' && target.team === 'enemy') {
    awardGold(ctx, 5, 'golden_piece', at);
  }

  ctx.chainDepth += 1;
  try {
    // Volatile pieces explode adjacent enemies upon destruction.
    if (target.material === 'volatile' && !getHookCapReached(ctx)) {
      const adjCoords = getAdjacentCoords(at, ctx.state.config, true);
      const adjacentEnemies = adjCoords
        .map((c) => getPieceAt(ctx.state, c))
        .filter((p): p is Piece => p !== null && p.team === 'enemy');

      if (adjacentEnemies.length > 0) {
        const affectedIds = adjacentEnemies.map((p) => p.id);
        ctx.emit({
          type: 'EXPLOSION',
          sourceId: target.id,
          center: at,
          radius: 1,
          coords: adjCoords,
          affectedIds,
        });
        for (const enemy of adjacentEnemies) {
          if (getHookCapReached(ctx)) break;
          destroyPieceWithHooks(ctx, enemy.id, 'explosion', target.id, destroyedIds);
        }
      }
    }

    for (const def of getActiveMutations(ctx.state)) {
      def.hooks.onPieceDestroyed?.(ctx, target, cause, sourceId);
      if (getHookCapReached(ctx)) break;
    }
  } finally {
    ctx.chainDepth -= 1;
  }

  return true;
}

export function evaluateOutcome(state: GameState): {
  readonly status: GameState['status'];
  readonly defeatReason?: 'king_lost' | 'out_of_moves';
} {
  const playerKings = getPieces(state, { team: 'player', kind: 'king' });
  const enemyKings = getPieces(state, { team: 'enemy', kind: 'king' });
  const enemies = getPieces(state, { team: 'enemy' });

  // Victory check runs first so a sacrificial final strike that clears the
  // objective still counts as a win.
  if (state.roomObjective === 'eliminate_king' && enemyKings.length === 0) {
    return { status: 'victory' };
  }
  if (state.roomObjective === 'clear_board' && enemies.length === 0) {
    return { status: 'victory' };
  }

  if (playerKings.length === 0) {
    return { status: 'defeat', defeatReason: 'king_lost' };
  }
  if (state.movesRemaining <= 0) {
    return { status: 'defeat', defeatReason: 'out_of_moves' };
  }

  return { status: state.status === 'awaiting_promotion' ? 'awaiting_promotion' : 'playing' };
}

function finalizeStatusAndEvents(ctx: InternalHookContext): void {
  if (ctx.state.status === 'victory' || ctx.state.status === 'defeat') return;
  const outcome = evaluateOutcome(ctx.state);
  if (outcome.status === 'victory') {
    ctx.state = {
      ...ctx.state,
      status: 'victory',
      enemyIntent: null,
      playerStats: {
        ...ctx.state.playerStats,
        roomsCleared: ctx.state.playerStats.roomsCleared + 1,
      },
    };
    ctx.emit({
      type: 'VICTORY',
      turn: ctx.state.turn,
      objective: ctx.state.roomObjective,
    });
  } else if (outcome.status === 'defeat') {
    ctx.state = {
      ...ctx.state,
      status: 'defeat',
      enemyIntent: null,
    };
    ctx.emit({
      type: 'DEFEAT',
      turn: ctx.state.turn,
      reason: outcome.defeatReason ?? 'out_of_moves',
    });
  }
}

// ---------------------------------------------------------------------------
// Core Simulation & Execution (shared deterministic runner)
// ---------------------------------------------------------------------------

function runPlayerMoveInternal(
  inputState: GameState,
  requestedMove: CandidateMove,
  isDryRun: boolean,
): SimulationResult {
  const ctx = createHookContext(
    {
      ...inputState,
      eventCountThisTurn: 0,
    },
    isDryRun,
  );

  const movingPieceInitial = getPieceById(ctx.state, requestedMove.pieceId);
  if (!movingPieceInitial) {
    throw new Error(`Piece "${requestedMove.pieceId}" not found`);
  }
  if (movingPieceInitial.team !== 'player') {
    throw new Error(`Cannot execute player move for enemy piece "${movingPieceInitial.id}"`);
  }
  if (ctx.state.status !== 'playing') {
    throw new Error(`Cannot execute move while game status is "${ctx.state.status}"`);
  }

  let move = requestedMove;
  const activeMutations = getActiveMutations(ctx.state);

  // 1. onBeforeMove hooks
  for (const def of activeMutations) {
    const overridden = def.hooks.onBeforeMove?.(ctx, move, movingPieceInitial);
    if (overridden) {
      move = overridden;
    }
  }

  const capturedIds: string[] = [];
  const destroyedIds: string[] = [];
  const mirrorCaptures: { piece: Piece; at: Coord }[] = [];
  hookDestroyedIds.set(ctx, destroyedIds);

  // Decrement player move counter.
  ctx.state = {
    ...ctx.state,
    movesRemaining: Math.max(0, ctx.state.movesRemaining - 1),
  };

  ctx.emit({
    type: 'MOVE_STARTED',
    pieceId: move.pieceId,
    team: 'player',
    from: { ...move.from },
    to: { ...move.to },
  });

  // 2. Emit movement path segments (steps, bounces, wraps, pierces).
  let bounceIndex = 0;
  for (const seg of move.path) {
    if (seg.kind === 'bounce') {
      bounceIndex += 1;
      ctx.emit({
        type: 'BOUNCE',
        pieceId: move.pieceId,
        at: { ...seg.from },
        newDir: {
          dx: Math.sign(seg.to.col - seg.from.col),
          dy: Math.sign(seg.to.row - seg.from.row),
        },
        bounceIndex,
      });
    } else if (seg.kind === 'wrap') {
      ctx.emit({
        type: 'WRAP_AROUND',
        pieceId: move.pieceId,
        from: { ...seg.from },
        to: { ...seg.to },
      });
    }
    ctx.emit({
      type: 'STEP',
      pieceId: move.pieceId,
      from: { ...seg.from },
      to: { ...seg.to },
    });
  }

  const tileCallbacks: TileEffectCallbacks = {
    destroyPiece: destroyPieceWithHooks,
    awardGold,
    destroyedIds,
  };

  // 3. Resolve pierced enemies along the ray.
  for (const piercedId of move.pierceIds) {
    const piercedPiece = getPieceById(ctx.state, piercedId);
    if (!piercedPiece || piercedPiece.team === 'player') continue;
    ctx.emit({
      type: 'PIERCE',
      attackerId: move.pieceId,
      targetId: piercedPiece.id,
      at: { ...piercedPiece.pos },
    });
    const attacker = getPieceById(ctx.state, move.pieceId);
    if (attacker) {
      for (const def of getActiveMutations(ctx.state)) {
        def.hooks.onCapture?.(ctx, attacker, piercedPiece, piercedPiece.pos);
        if (ctx.capReached) break;
      }
    }
    const destroyed = destroyPieceWithHooks(
      ctx,
      piercedPiece.id,
      'capture',
      move.pieceId,
      destroyedIds,
    );
    if (destroyed) {
      capturedIds.push(piercedPiece.id);
      mirrorCaptures.push({ piece: piercedPiece, at: { ...piercedPiece.pos } });
    }
  }

  // 4. Resolve destination capture if occupied by an enemy.
  const destinationPiece = getPieceAt(ctx.state, move.to);
  let attackerSurvivesMove = true;
  if (destinationPiece && destinationPiece.team === 'enemy') {
    ctx.emit({
      type: 'CAPTURE',
      attackerId: move.pieceId,
      targetId: destinationPiece.id,
      at: { ...move.to },
      targetKind: destinationPiece.kind,
      targetMaterial: destinationPiece.material,
    });
    capturedIds.push(destinationPiece.id);
    const attacker = getPieceById(ctx.state, move.pieceId);
    if (attacker) {
      for (const def of getActiveMutations(ctx.state)) {
        def.hooks.onCapture?.(ctx, attacker, destinationPiece, move.to);
        if (ctx.capReached) break;
      }
    }
    const destroyed = destroyPieceWithHooks(
      ctx,
      destinationPiece.id,
      'capture',
      move.pieceId,
      destroyedIds,
    );
    if (destroyed) {
      mirrorCaptures.push({ piece: destinationPiece, at: { ...move.to } });
    }
    // If a reinforced enemy absorbed the hit and remains on the destination square,
    // keep the attacking piece at its origin square.
    if (!destroyed && getPieceAt(ctx.state, move.to)?.id === destinationPiece.id) {
      attackerSurvivesMove = false;
    }
  }

  // 5. Move the attacking piece if still alive and destination is free.
  const moverAfterCaptures = getPieceById(ctx.state, move.pieceId);
  if (moverAfterCaptures && attackerSurvivesMove && !getPieceAt(ctx.state, move.to)) {
    ctx.state = movePiece(ctx.state, move.pieceId, move.to);

    // Trigger golden tiles crossed along the path, then destination tile effect.
    applyGoldenTilesAlongPath(ctx, move.pieceId, move.path, move.to, tileCallbacks);
    const lastSeg = move.path[move.path.length - 1];
    const moveDir = lastSeg
      ? {
          dx: Math.sign(lastSeg.to.col - lastSeg.from.col),
          dy: Math.sign(lastSeg.to.row - lastSeg.from.row),
        }
      : { dx: Math.sign(move.to.col - move.from.col), dy: Math.sign(move.to.row - move.from.row) };
    applyTileEffectOnEnter(ctx, move.pieceId, move.to, moveDir, tileCallbacks);

    // Mutant landing effects (electric_knight zap field & false_king taunt pull).
    // Trampoline pushes already invoke triggerMutantArrivalEffects at the pushed square.
    const landedMover = getPieceById(ctx.state, move.pieceId);
    if (landedMover && coordsEqual(landedMover.pos, move.to)) {
      triggerMutantArrivalEffects(ctx, move.pieceId, landedMover.pos);
    }
  }

  // Crystal Queen capture limit: increments by actual enemies captured and shatters at maxCaptures.
  const crystalMover = getPieceById(ctx.state, move.pieceId);
  if (crystalMover?.kind === 'crystal_queen' && capturedIds.length > 0) {
    const shatterResult = handleCrystalQueenCaptureLimit(
      ctx.state,
      move.pieceId,
      capturedIds.length,
    );
    ctx.state = shatterResult.state;
    if (shatterResult.shattered) {
      destroyedIds.push(move.pieceId);
    }
    for (const ev of shatterResult.events) {
      ctx.emit(ev);
    }
  }

  // Resolve Mirror boss spawns after the attacker has vacated its origin square.
  for (const capture of mirrorCaptures) {
    if (ctx.capReached) break;
    handleMirrorSpawnOnCapture(ctx, capture.piece, capture.at);
  }

  // Player golden piece bonus on capture or move.
  if (movingPieceInitial.material === 'golden') {
    const bonus = capturedIds.length > 0 ? 2 : 1;
    awardGold(ctx, bonus, 'golden_piece', getPieceById(ctx.state, move.pieceId)?.pos ?? move.to);
  }

  // 6. Detect newly formed pins created by the player.
  const pinsDetected: PinInfo[] = detectPins(ctx.state, 'player');
  for (const pin of pinsDetected) {
    ctx.emit({ type: 'PIN_DETECTED', pin });
  }

  // 7. onAfterMove hooks.
  const moverAfterMove = getPieceById(ctx.state, move.pieceId);
  if (moverAfterMove) {
    for (const def of getActiveMutations(ctx.state)) {
      def.hooks.onAfterMove?.(ctx, move, moverAfterMove);
      if (ctx.capReached) break;
    }
  }

  // 8. Check pawn promotion requirement (including pawns pushed by Pistón/Trampoline).
  const promoRow = getPromotionRow('player', ctx.state.config.rows);
  const directPromo = getPieceById(ctx.state, move.pieceId);
  const promoCandidate =
    directPromo &&
    (directPromo.kind === 'pawn' || directPromo.kind === 'ghost_pawn') &&
    directPromo.pos.row === promoRow
      ? directPromo
      : getPieces(ctx.state, { team: 'player' }).find(
          (p) => (p.kind === 'pawn' || p.kind === 'ghost_pawn') && p.pos.row === promoRow,
        );
  if (promoCandidate && ctx.state.status === 'playing') {
    ctx.state = {
      ...ctx.state,
      status: 'awaiting_promotion',
      pendingPromotion: {
        pieceId: promoCandidate.id,
        coord: { ...promoCandidate.pos },
        options: [...PROMOTION_OPTIONS],
      },
    };
    ctx.emit({
      type: 'PROMOTION_REQUIRED',
      pieceId: promoCandidate.id,
      at: { ...promoCandidate.pos },
      options: [...PROMOTION_OPTIONS],
    });
  }

  // 9. Check detection + Jaque-como-recurso (capped per room) + onCheck hooks.
  const checkingPieces = getCheckingPieces(ctx.state, 'enemy', getMutationModifierResolver(true));
  const givesCheck = checkingPieces.length > 0;
  if (givesCheck) {
    const enemyKing = getPieces(ctx.state, { team: 'enemy', kind: 'king' })[0];
    if (enemyKing) {
      const attackerIds = checkingPieces.map((p) => p.id);
      ctx.state = {
        ...ctx.state,
        playerStats: {
          ...ctx.state.playerStats,
          checksDelivered: ctx.state.playerStats.checksDelivered + 1,
        },
      };
      ctx.emit({
        type: 'CHECK_TRIGGERED',
        targetKingId: enemyKing.id,
        targetTeam: 'enemy',
        attackerIds,
      });

      const maxAllowed = ctx.state.safety.maxCheckRewardsPerRoom;
      if (ctx.state.checkRewardsUsed < maxAllowed) {
        const countUsed = ctx.state.checkRewardsUsed + 1;
        const bonusMoves = 1;
        const rewardGold = 2;
        ctx.state = {
          ...ctx.state,
          movesRemaining: ctx.state.movesRemaining + bonusMoves,
          checkRewardsUsed: countUsed,
        };
        awardGold(ctx, rewardGold, 'check_reward', enemyKing.pos);
        ctx.emit({
          type: 'CHECK_REWARD',
          kingId: enemyKing.id,
          rewardGold,
          bonusMoves,
          countUsed,
          maxAllowed,
        });
      }

      for (const def of getActiveMutations(ctx.state)) {
        def.hooks.onCheck?.(ctx, enemyKing, attackerIds);
        if (ctx.capReached) break;
      }
    }
  }

  // 10. Evaluate win/loss status.
  finalizeStatusAndEvents(ctx);

  // Track max chain length for player stats.
  if (ctx.events.length > ctx.state.playerStats.maxChainLength) {
    ctx.state = {
      ...ctx.state,
      playerStats: {
        ...ctx.state.playerStats,
        maxChainLength: ctx.events.length,
      },
    };
  }

  // 11. Compute updated threat maps and previewed enemy intent.
  const resolver = getMutationModifierResolver(true);
  const playerThreats = computeThreatMap(ctx.state, 'player', resolver);
  const enemyThreats = computeThreatMap(ctx.state, 'enemy', resolver);

  if (ctx.state.status === 'playing') {
    ctx.state = {
      ...ctx.state,
      enemyIntent: computeEnemyTurn(ctx.state),
    };
  }

  // Attach push path segments generated by mutations/tiles (without mutating input move).
  const pushSegments: PathSegment[] = ctx.events
    .filter((e): e is Extract<GameEvent, { type: 'PIECE_PUSHED' }> => e.type === 'PIECE_PUSHED')
    .map((e) => ({ from: { ...e.from }, to: { ...e.to }, kind: 'push' }));
  const finalMove: CandidateMove =
    pushSegments.length > 0 ? { ...move, path: [...move.path, ...pushSegments] } : move;

  return {
    move: finalMove,
    events: ctx.events,
    previewState: ctx.state,
    capturedIds,
    destroyedIds,
    pinsDetected,
    enemyThreats,
    playerThreats,
    givesCheck,
    capReached: ctx.capReached,
    isDryRun,
  };
}

/**
 * Pure dry-run simulation for preview overlays.
 * GUARANTEED never to mutate the input `state`.
 */
export function simulateMove(state: GameState, move: CandidateMove): SimulationResult {
  return runPlayerMoveInternal(state, move, true);
}

/**
 * Executes a player move deterministically and returns the updated state,
 * ordered event queue, and full simulation summary.
 */
export function executeMove(state: GameState, move: CandidateMove): ExecuteMoveResult {
  const result = runPlayerMoveInternal(state, move, false);
  return {
    state: result.previewState,
    events: result.events,
    result,
  };
}

/**
 * Completes a pending mutant/standard pawn promotion.
 */
export function applyPromotion(
  state: GameState,
  pieceId: string,
  toKind: PieceKind,
): { readonly state: GameState; readonly events: readonly GameEvent[] } {
  const pending = state.pendingPromotion;
  if (state.status !== 'awaiting_promotion' || !pending || pending.pieceId !== pieceId) {
    throw new Error(`No pending promotion for piece "${pieceId}"`);
  }
  if (!pending.options.includes(toKind)) {
    throw new Error(`Invalid promotion target "${toKind}" for piece "${pieceId}"`);
  }

  const ctx = createHookContext(state, false);
  const piece = getPieceById(ctx.state, pieceId);
  if (!piece) {
    throw new Error(`Promoting piece "${pieceId}" missing from board`);
  }

  const fromKind = piece.kind;
  if (isMutantPromotionChoice(toKind)) {
    const mutantPromo = applyMutantPromotion(ctx.state, piece.pos, toKind);
    ctx.state = mutantPromo.state;
    for (const ev of mutantPromo.events) {
      ctx.emit(ev);
    }
  } else {
    ctx.state = updatePiece(ctx.state, pieceId, { kind: toKind });
    ctx.state = {
      ...ctx.state,
      status: 'playing',
      pendingPromotion: undefined,
    };

    ctx.emit({
      type: 'PROMOTION_APPLIED',
      pieceId,
      fromKind,
      toKind,
      at: { ...piece.pos },
    });
  }

  const promoted = getPieceById(ctx.state, pieceId);
  if (promoted) {
    for (const def of getActiveMutations(ctx.state)) {
      def.hooks.onPromote?.(ctx, promoted, fromKind, toKind);
      if (ctx.capReached) break;
    }
  }

  finalizeStatusAndEvents(ctx);
  if (ctx.state.status === 'playing') {
    ctx.state = {
      ...ctx.state,
      enemyIntent: computeEnemyTurn(ctx.state),
    };
  }

  return { state: ctx.state, events: ctx.events };
}

// ---------------------------------------------------------------------------
// Tactical Enemy AI
// ---------------------------------------------------------------------------

function scoreEnemyMove(
  state: GameState,
  move: CandidateMove,
): { readonly score: number; readonly reason: EnemyIntent['reason'] } {
  const playerKing = getPieces(state, { team: 'player', kind: 'king' })[0];
  let score = 0;
  let reason: EnemyIntent['reason'] = 'reposition';

  if (move.captureIds.length > 0) {
    const target = getPieceById(state, move.captureIds[0] ?? '');
    if (target) {
      if (target.kind === 'king') {
        return { score: 10000, reason: 'capture_king' };
      }
      score += 100 + target.value * 10;
      reason = 'capture_piece';
    }
  }

  // Prefer positions closer to the player's king.
  if (playerKing) {
    const distBefore = manhattanDistance(move.from, playerKing.pos);
    const distAfter = manhattanDistance(move.to, playerKing.pos);
    if (distAfter < distBefore) {
      score += (distBefore - distAfter) * 4;
      if (reason === 'reposition') reason = 'advance';
    }
  }

  // Mild preference for central control.
  const centerCol = (state.config.cols - 1) / 2;
  const centerRow = (state.config.rows - 1) / 2;
  const centerDist = Math.abs(move.to.col - centerCol) + Math.abs(move.to.row - centerRow);
  score -= centerDist * 0.5;

  // Reward checking the player's king.
  const targetOccupant = getPieceAt(state, move.to);
  if (!targetOccupant || targetOccupant.team === 'player') {
    let preview = cloneState(state);
    if (targetOccupant) {
      preview = removePiece(preview, targetOccupant.id);
    }
    preview = movePiece(preview, move.pieceId, move.to);
    if (getCheckingPieces(preview, 'player').length > 0) {
      score += 25;
      if (reason === 'reposition' || reason === 'advance') {
        reason = 'check';
      }
    }
  }

  return { score, reason };
}

/**
 * Selects the enemy's next tactical move deterministically.
 */
export function computeEnemyTurn(state: GameState): EnemyIntent | null {
  if (state.status !== 'playing') return null;
  const legalMoves = getAllLegalMoves(state, 'enemy', getMutationModifierResolver(true)).filter(
    (move) => {
      const piece = getPieceById(state, move.pieceId);
      return piece !== undefined && !hasPieceTag(piece, STUNNED_TAG);
    },
  );
  if (legalMoves.length === 0) return null;

  let best: EnemyIntent | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const move of legalMoves) {
    const evaluated = scoreEnemyMove(state, move);
    const isTieBreakBetter =
      evaluated.score === bestScore &&
      best !== null &&
      `${move.pieceId}:${coordKey(move.to)}`.localeCompare(
        `${best.pieceId}:${coordKey(best.move.to)}`,
      ) < 0;

    if (evaluated.score > bestScore || isTieBreakBetter) {
      bestScore = evaluated.score;
      best = {
        pieceId: move.pieceId,
        move,
        reason: evaluated.reason,
      };
    }
  }

  return best;
}

/**
 * Executes the enemy turn, fires `onTurnEnd` hooks, advances the turn counter,
 * and evaluates victory/defeat conditions.
 */
export function executeEnemyTurn(state: GameState): {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
} {
  if (state.status !== 'playing') {
    return { state, events: [] };
  }

  const ctx = createHookContext(
    {
      ...state,
      eventCountThisTurn: 0,
    },
    false,
  );

  ctx.emit({ type: 'ENEMY_TURN_START', turn: ctx.state.turn });

  const tileCallbacks: TileEffectCallbacks = {
    destroyPiece: destroyPieceWithHooks,
    awardGold,
  };

  const initiallyStunnedIds = new Set(
    getPieces(ctx.state, { team: 'enemy' })
      .filter((p) => hasPieceTag(p, STUNNED_TAG))
      .map((p) => p.id),
  );

  const intent = state.enemyIntent ?? computeEnemyTurn(ctx.state);
  if (intent) {
    const actingPiece = getPieceById(ctx.state, intent.pieceId);
    if (actingPiece && !hasPieceTag(actingPiece, STUNNED_TAG)) {
      const { move } = intent;
      const target = getPieceAt(ctx.state, move.to);
      let capturedPieceId: string | undefined;
      let capturedPlayerPiece: Piece | null = null;
      let canOccupy = true;

      if (target && target.team === 'player') {
        capturedPieceId = target.id;
        ctx.emit({
          type: 'CAPTURE',
          attackerId: move.pieceId,
          targetId: target.id,
          at: { ...move.to },
          targetKind: target.kind,
          targetMaterial: target.material,
        });
        const destroyed = destroyPieceWithHooks(ctx, target.id, 'capture', move.pieceId);
        if (destroyed) {
          capturedPlayerPiece = target;
        } else if (getPieceAt(ctx.state, move.to)?.id === target.id) {
          canOccupy = false;
        }
      }

      if (canOccupy && getPieceById(ctx.state, move.pieceId) && !getPieceAt(ctx.state, move.to)) {
        ctx.state = movePiece(ctx.state, move.pieceId, move.to);
        const moveDir = {
          dx: Math.sign(move.to.col - move.from.col),
          dy: Math.sign(move.to.row - move.from.row),
        };
        applyTileEffectOnEnter(ctx, move.pieceId, move.to, moveDir, tileCallbacks);
      }

      if (capturedPlayerPiece) {
        handleAltarCreationOnEnemyCapture(ctx, capturedPlayerPiece, move.to, awardGold);
      }

      ctx.emit({
        type: 'ENEMY_MOVE',
        pieceId: move.pieceId,
        from: { ...move.from },
        to: { ...move.to },
        ...(capturedPieceId ? { capturedPieceId } : {}),
      });

      const checkingPlayer = getCheckingPieces(
        ctx.state,
        'player',
        getMutationModifierResolver(true),
      );
      if (checkingPlayer.length > 0) {
        const playerKing = getPieces(ctx.state, { team: 'player', kind: 'king' })[0];
        if (playerKing) {
          ctx.emit({
            type: 'CHECK_TRIGGERED',
            targetKingId: playerKing.id,
            targetTeam: 'player',
            attackerIds: checkingPlayer.map((p) => p.id),
          });
        }
      }
    }
  }

  // Clear stun tags that were active at the start of this enemy turn after skipping action.
  for (const stunnedId of initiallyStunnedIds) {
    const current = getPieceById(ctx.state, stunnedId);
    if (current && hasPieceTag(current, STUNNED_TAG)) {
      ctx.state = updatePiece(ctx.state, stunnedId, {
        tags: removePieceTag(current, STUNNED_TAG),
      });
    }
  }

  // Run onTurnEnd hooks and boss end-of-turn physics (e.g., lateral gravity).
  for (const def of getActiveMutations(ctx.state)) {
    def.hooks.onTurnEnd?.(ctx);
    if (ctx.capReached) break;
  }
  if (!ctx.capReached) {
    applyActiveBossTurnEndEffects(ctx, tileCallbacks);
  }

  finalizeStatusAndEvents(ctx);

  if (ctx.state.status === 'playing') {
    ctx.state = {
      ...ctx.state,
      turn: ctx.state.turn + 1,
      enemyIntent: computeEnemyTurn(ctx.state),
    };
  }

  return { state: ctx.state, events: ctx.events };
}
