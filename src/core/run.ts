import { ENCOUNTERS, getEncounterById, getEncountersForAct } from '../data/encounters';
import { MUTATION_CATALOG_LIST } from '../data/mutations';
import { MATERIAL_CATALOG, PIECE_CATALOG } from '../data/pieces';
import { createInitialState, createPiece, INITIAL_PLAYER_STATS } from './board';
import { coordKey, isInBounds } from './coords';
import { nextRandomInt, pickRandom } from './rng';
import type {
  Coord,
  EncounterDef,
  GameState,
  Piece,
  PieceKind,
  PieceMaterial,
  PiecePlacementSpec,
  PlayerStats,
  RewardOption,
  RoomState,
  RunState,
  SafetyLimits,
} from './types';

export const TOTAL_ACTS = 3;
export const NORMAL_ROOMS_PER_ACT = 3;
export const ROOMS_PER_ACT = NORMAL_ROOMS_PER_ACT + 1; // 3 normal + 1 boss
export const BOSS_ROOM_INDEX = NORMAL_ROOMS_PER_ACT;

export const DEFAULT_PLAYER_ARMY: readonly PiecePlacementSpec[] = [
  { id: 'p_king', kind: 'king', team: 'player', pos: { col: 0, row: 0 } },
  { id: 'p_queen', kind: 'queen', team: 'player', pos: { col: 1, row: 0 } },
  { id: 'p_rook', kind: 'rook', team: 'player', pos: { col: 2, row: 0 } },
  { id: 'p_pawn_1', kind: 'pawn', team: 'player', pos: { col: 1, row: 1 } },
  { id: 'p_pawn_2', kind: 'pawn', team: 'player', pos: { col: 3, row: 1 } },
];

export interface CreateRunOptions {
  readonly startingArmy?: readonly (Piece | PiecePlacementSpec)[];
  readonly startingMutations?: readonly string[];
  readonly startingGold?: number;
  readonly encounterPool?: readonly EncounterDef[];
}

export interface CreateGameStateOptions {
  readonly gold?: number;
  readonly safety?: Partial<SafetyLimits>;
}

export function isBossRoomIndex(roomIndex: number): boolean {
  return roomIndex === BOSS_ROOM_INDEX;
}

function toPlayerPiece(spec: Piece | PiecePlacementSpec): Piece {
  if ('hp' in spec && 'maxHp' in spec && 'hasMoved' in spec && 'value' in spec) {
    return {
      ...spec,
      pos: { col: spec.pos.col, row: spec.pos.row },
      ...(spec.tags ? { tags: [...spec.tags] } : {}),
    };
  }
  return createPiece({
    id: spec.id,
    kind: spec.kind,
    team: 'player',
    col: spec.pos.col,
    row: spec.pos.row,
    material: spec.material ?? 'normal',
  });
}

function findAvailableSpawnCoord(
  preferred: Coord,
  occupied: ReadonlySet<string>,
  cols: number,
  rows: number,
): Coord {
  if (isInBounds(preferred, { cols, rows }) && !occupied.has(coordKey(preferred))) {
    return { col: preferred.col, row: preferred.row };
  }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const candidate = { col, row };
      if (!occupied.has(coordKey(candidate))) {
        return candidate;
      }
    }
  }
  throw new Error(`No empty spawn coordinates available on ${cols}x${rows} board`);
}

function toRoomState(encounter: EncounterDef, roomIndex: number): RoomState {
  return {
    act: encounter.act,
    roomIndex,
    encounterId: encounter.id,
    objective: encounter.objective,
    moveLimit: encounter.moveLimit,
    bossModifiers: [...encounter.bossModifiers],
    cleared: false,
  };
}

function pickEncounterForSlot(
  act: number,
  roomIndex: number,
  completedRoomIds: readonly string[],
  rngState: number,
  encounterPool: readonly EncounterDef[],
): { readonly encounter: EncounterDef; readonly nextRngState: number } {
  const wantsBoss = isBossRoomIndex(roomIndex);
  const candidates = encounterPool.filter((enc) => enc.act === act && enc.isBoss === wantsBoss);
  if (candidates.length === 0) {
    throw new Error(`No encounters found for Act ${act} (isBoss=${String(wantsBoss)})`);
  }
  const completedSet = new Set(completedRoomIds);
  const unplayed = candidates.filter((enc) => !completedSet.has(enc.id));
  const pool = unplayed.length > 0 ? unplayed : candidates;
  const picked = pickRandom(rngState, pool);
  return { encounter: picked.value, nextRngState: picked.nextState };
}

/**
 * Builds a valid playable `GameState` from an `EncounterDef`, player army,
 * active mutations, and RNG state, guaranteeing zero overlapping pieces.
 */
export function createGameStateFromEncounter(
  encounter: EncounterDef,
  army: readonly (Piece | PiecePlacementSpec)[],
  activeMutations: readonly string[],
  rngState: number,
  options?: CreateGameStateOptions,
): GameState {
  const { cols, rows } = encounter.config;
  const occupied = new Set<string>();
  const pieces: Piece[] = [];

  for (const enemySpec of encounter.enemies) {
    if (!isInBounds(enemySpec.pos, encounter.config)) {
      throw new Error(
        `Enemy "${enemySpec.id}" at (${enemySpec.pos.col},${enemySpec.pos.row}) is out of bounds for ${cols}x${rows}`,
      );
    }
    const key = coordKey(enemySpec.pos);
    if (occupied.has(key)) {
      throw new Error(`Overlapping enemy placement in encounter "${encounter.id}" at (${key})`);
    }
    occupied.add(key);
    pieces.push(
      createPiece({
        id: enemySpec.id,
        kind: enemySpec.kind,
        team: 'enemy',
        col: enemySpec.pos.col,
        row: enemySpec.pos.row,
        material: enemySpec.material ?? 'normal',
      }),
    );
  }

  for (const unit of army) {
    const base = toPlayerPiece(unit);
    const spawnPos = findAvailableSpawnCoord(base.pos, occupied, cols, rows);
    occupied.add(coordKey(spawnPos));
    pieces.push({
      ...base,
      team: 'player',
      pos: spawnPos,
      hasMoved: false,
      hp: base.maxHp,
    });
  }

  return createInitialState({
    config: encounter.config,
    pieces,
    tiles: encounter.tiles,
    activeMutations,
    activeBosses: encounter.bossModifiers,
    movesRemaining: encounter.moveLimit,
    gold: options?.gold ?? 0,
    safety: options?.safety,
    rngState,
    roomObjective: encounter.objective,
  });
}

/**
 * Starts a deterministic seeded Run at Act 1, Room 1.
 */
export function createRun(seed: number, options?: CreateRunOptions): RunState {
  const normalizedSeed = seed >>> 0;
  const pool = options?.encounterPool ?? ENCOUNTERS;
  const startingArmy = options?.startingArmy ?? DEFAULT_PLAYER_ARMY;
  const roster = startingArmy.map((unit) => toPlayerPiece(unit));

  const picked = pickEncounterForSlot(1, 0, [], normalizedSeed, pool);

  return {
    seed: normalizedSeed,
    rngState: picked.nextRngState,
    act: 1,
    roomIndex: 0,
    gold: options?.startingGold ?? 0,
    roster,
    activeMutations: [...(options?.startingMutations ?? [])],
    currentRoom: toRoomState(picked.encounter, 0),
    completedRoomIds: [],
    status: 'active',
    stats: { ...INITIAL_PLAYER_STATS },
  };
}

/**
 * Returns the EncounterDef currently loaded in `run.currentRoom`.
 */
export function getCurrentEncounter(
  run: RunState,
  encounterPool: readonly EncounterDef[] = ENCOUNTERS,
): EncounterDef {
  if (!run.currentRoom) {
    throw new Error('Run has no active currentRoom');
  }
  const found =
    encounterPool.find((e) => e.id === run.currentRoom?.encounterId) ??
    getEncounterById(run.currentRoom.encounterId);
  if (!found) {
    throw new Error(`Encounter "${run.currentRoom.encounterId}" not found`);
  }
  return found;
}

/**
 * Instantiates a fresh playable `GameState` for `run.currentRoom`.
 */
export function loadRoomGameState(
  run: RunState,
  encounterPool: readonly EncounterDef[] = ENCOUNTERS,
  safety?: Partial<SafetyLimits>,
): GameState {
  const encounter = getCurrentEncounter(run, encounterPool);
  return createGameStateFromEncounter(encounter, run.roster, run.activeMutations, run.rngState, {
    gold: run.gold,
    safety,
  });
}

function countMutationStacks(activeMutations: readonly string[], mutationId: string): number {
  let count = 0;
  for (const id of activeMutations) {
    if (id === mutationId) count += 1;
  }
  return count;
}

const UPGRADE_MATERIALS: readonly Exclude<PieceMaterial, 'normal'>[] = [
  'golden',
  'reinforced',
  'volatile',
];

const RECRUIT_KINDS: readonly PieceKind[] = ['knight', 'bishop', 'rook', 'pawn'];

/**
 * Deterministically drafts 3 distinct meaningful reward options for the player.
 * Never offers already-maxed mutations.
 */
export function generateRewardOptions(run: RunState): readonly RewardOption[] {
  const options: RewardOption[] = [];
  const usedIds = new Set<string>();
  let rng = (run.rngState ^ Math.imul(run.completedRoomIds.length + 1, 0x9e3779b1)) >>> 0;

  // Candidate pool 1: Non-maxed geometric mutations
  const availableMutations = MUTATION_CATALOG_LIST.filter(
    (m) => countMutationStacks(run.activeMutations, m.id) < m.maxStacks,
  );
  if (availableMutations.length > 0) {
    const picked = pickRandom(rng, availableMutations);
    rng = picked.nextState;
    const mutation = picked.value;
    const id = `mut_${mutation.id}`;
    options.push({
      kind: 'mutation',
      id,
      mutationId: mutation.id,
      label: mutation.name,
      description: mutation.description,
      cost: 0,
    });
    usedIds.add(id);
  }

  // Candidate pool 2: Piece material upgrade for a non-king unit
  const upgradableUnits = run.roster.filter((p) => p.kind !== 'king');
  const upgradeCandidates: RewardOption[] = [];
  for (const mat of UPGRADE_MATERIALS) {
    const eligible = upgradableUnits.find((u) => u.material !== mat);
    if (!eligible) continue;
    const matEntry = MATERIAL_CATALOG[mat];
    const pieceEntry = PIECE_CATALOG[eligible.kind];
    upgradeCandidates.push({
      kind: 'piece_upgrade',
      id: `upg_${eligible.kind}_${mat}`,
      targetKind: eligible.kind,
      material: mat,
      label: `${pieceEntry.name} ${matEntry.name}`,
      description: matEntry.description,
      cost: 0,
    });
  }
  if (upgradeCandidates.length > 0) {
    const picked = pickRandom(rng, upgradeCandidates);
    rng = picked.nextState;
    if (!usedIds.has(picked.value.id)) {
      options.push(picked.value);
      usedIds.add(picked.value.id);
    }
  }

  // Candidate pool 3: Recruit a new tactical piece
  if (options.length < 3) {
    const pickedKind = pickRandom(rng, RECRUIT_KINDS);
    rng = pickedKind.nextState;
    const pieceEntry = PIECE_CATALOG[pickedKind.value];
    const id = `rec_${pickedKind.value}`;
    if (!usedIds.has(id)) {
      options.push({
        kind: 'recruit',
        id,
        pieceKind: pickedKind.value,
        material: 'normal',
        label: `Reclutar ${pieceEntry.name}`,
        description: pieceEntry.description,
        cost: 0,
      });
      usedIds.add(id);
    }
  }

  // Fill any remaining slots (e.g., all mutations already maxed) cleanly up to 3.
  const remainingMutations = availableMutations.filter((m) => !usedIds.has(`mut_${m.id}`));
  while (options.length < 3 && remainingMutations.length > 0) {
    const idxStep = nextRandomInt(rng, 0, remainingMutations.length - 1);
    rng = idxStep.nextState;
    const mutation = remainingMutations.splice(idxStep.value, 1)[0];
    if (!mutation) break;
    const id = `mut_${mutation.id}`;
    options.push({
      kind: 'mutation',
      id,
      mutationId: mutation.id,
      label: mutation.name,
      description: mutation.description,
      cost: 0,
    });
    usedIds.add(id);
  }

  while (options.length < 3) {
    const bonusAmount = 12 + run.act * 4 + options.length * 3;
    const id = `gold_cache_${options.length}`;
    options.push({
      kind: 'gold',
      id,
      amount: bonusAmount,
      label: `Bolsa de Oro (+${bonusAmount})`,
      description: 'Reserva táctica de oro para reforzar tu escuadrón.',
      cost: 0,
    });
    usedIds.add(id);
  }

  return options.slice(0, 3);
}

/**
 * Applies a chosen reward option to `run`, updating roster, mutations, or gold.
 */
export function applyReward(
  run: RunState,
  optionId: string,
  explicitOptions?: readonly RewardOption[],
): RunState {
  const pool = explicitOptions ?? generateRewardOptions(run);
  const option = pool.find((opt) => opt.id === optionId);
  if (!option) {
    throw new Error(`Reward option "${optionId}" not found`);
  }
  if (run.gold < option.cost) {
    throw new Error(
      `Insufficient gold (${run.gold}) for reward "${optionId}" (cost ${option.cost})`,
    );
  }

  const nextRng = nextRandomInt(run.rngState, 0, 1_000_000).nextState;
  let gold = run.gold - option.cost;
  const roster = run.roster.map((p) => ({
    ...p,
    pos: { col: p.pos.col, row: p.pos.row },
    ...(p.tags ? { tags: [...p.tags] } : {}),
  }));
  let activeMutations = [...run.activeMutations];

  switch (option.kind) {
    case 'mutation': {
      activeMutations = [...activeMutations, option.mutationId];
      break;
    }
    case 'piece_upgrade': {
      const targetIndex = roster.findIndex(
        (p) => p.kind === option.targetKind && p.material !== option.material,
      );
      if (targetIndex >= 0) {
        const target = roster[targetIndex];
        if (target) {
          const matEntry = MATERIAL_CATALOG[option.material];
          const maxHp = 1 + matEntry.bonusHp;
          roster[targetIndex] = {
            ...target,
            material: option.material,
            maxHp,
            hp: maxHp,
          };
        }
      }
      break;
    }
    case 'recruit': {
      const id = `p_rec_${run.completedRoomIds.length}_${option.pieceKind}_${roster.length}`;
      const preferredCol = roster.length % 6;
      const preferredRow = roster.length < 6 ? 0 : 1;
      const occupied = new Set(roster.map((p) => coordKey(p.pos)));
      const spawn = findAvailableSpawnCoord(
        { col: preferredCol, row: preferredRow },
        occupied,
        6,
        6,
      );
      roster.push(
        createPiece({
          id,
          kind: option.pieceKind,
          team: 'player',
          col: spawn.col,
          row: spawn.row,
          material: option.material,
        }),
      );
      break;
    }
    case 'gold': {
      gold += option.amount;
      break;
    }
  }

  return {
    ...run,
    gold,
    roster,
    activeMutations,
    rngState: nextRng,
  };
}

function mergeStats(prev: PlayerStats, room: PlayerStats): PlayerStats {
  return {
    captures: prev.captures + room.captures,
    piecesLost: prev.piecesLost + room.piecesLost,
    checksDelivered: prev.checksDelivered + room.checksDelivered,
    maxChainLength: Math.max(prev.maxChainLength, room.maxChainLength),
    totalGoldEarned: prev.totalGoldEarned + room.totalGoldEarned,
    roomsCleared: prev.roomsCleared + room.roomsCleared,
  };
}

/**
 * Transitions the Run after a room finishes (victory → reward/run victory, defeat → defeat).
 */
export function completeRoom(
  run: RunState,
  finalGameState: GameState,
  encounterPool: readonly EncounterDef[] = ENCOUNTERS,
): RunState {
  if (!run.currentRoom) {
    throw new Error('Cannot complete room: run has no currentRoom');
  }
  const encounter = getCurrentEncounter(run, encounterPool);
  const stats = mergeStats(run.stats, finalGameState.playerStats);

  if (finalGameState.status === 'defeat') {
    return {
      ...run,
      gold: finalGameState.gold,
      rngState: finalGameState.rngState,
      stats,
      status: 'defeat',
    };
  }

  if (finalGameState.status !== 'victory') {
    throw new Error(`Cannot complete room while GameState status is "${finalGameState.status}"`);
  }

  const completedRoomIds = run.completedRoomIds.includes(encounter.id)
    ? [...run.completedRoomIds]
    : [...run.completedRoomIds, encounter.id];

  const gold = finalGameState.gold + encounter.rewardGold;
  const runWon = encounter.act >= TOTAL_ACTS && encounter.isBoss;

  return {
    ...run,
    gold,
    rngState: finalGameState.rngState,
    currentRoom: {
      ...run.currentRoom,
      cleared: true,
    },
    completedRoomIds,
    stats: {
      ...stats,
      totalGoldEarned: stats.totalGoldEarned + encounter.rewardGold,
    },
    status: runWon ? 'victory' : 'reward',
  };
}

/**
 * Advances the run from a cleared/reward room to the next room (or next Act after a Boss).
 */
export function advanceToNextRoom(
  run: RunState,
  encounterPool: readonly EncounterDef[] = ENCOUNTERS,
): RunState {
  if (run.status === 'victory' || run.status === 'defeat') {
    return run;
  }

  let nextAct = run.act;
  let nextRoomIndex = run.roomIndex + 1;

  if (nextRoomIndex >= ROOMS_PER_ACT) {
    if (run.act >= TOTAL_ACTS) {
      return { ...run, status: 'victory' };
    }
    nextAct = run.act + 1;
    nextRoomIndex = 0;
  }

  const picked = pickEncounterForSlot(
    nextAct,
    nextRoomIndex,
    run.completedRoomIds,
    run.rngState,
    encounterPool,
  );

  return {
    ...run,
    act: nextAct,
    roomIndex: nextRoomIndex,
    rngState: picked.nextRngState,
    currentRoom: toRoomState(picked.encounter, nextRoomIndex),
    status: 'active',
  };
}

/**
 * Resets the current room cleanly without changing Act/Room progress.
 */
export function restartCurrentRoom(
  run: RunState,
  encounterPool: readonly EncounterDef[] = ENCOUNTERS,
): { readonly run: RunState; readonly gameState: GameState } {
  if (!run.currentRoom) {
    throw new Error('Cannot restart room: run has no currentRoom');
  }
  const resetRun: RunState = {
    ...run,
    currentRoom: {
      ...run.currentRoom,
      cleared: false,
    },
    status: 'active',
  };
  const gameState = loadRoomGameState(resetRun, encounterPool);
  return { run: resetRun, gameState };
}

export function getActSummary(act: number): {
  readonly normalCount: number;
  readonly bossCount: number;
} {
  return {
    normalCount: getEncountersForAct(act, false).length,
    bossCount: getEncountersForAct(act, true).length,
  };
}
