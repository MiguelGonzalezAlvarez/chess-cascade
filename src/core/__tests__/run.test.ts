import { describe, expect, it } from 'vitest';
import { getEncounterById, MUTATION_CATALOG } from '../../data';
import {
  advanceToNextRoom,
  applyReward,
  BOSS_ROOM_INDEX,
  completeRoom,
  createRun,
  DEFAULT_PLAYER_ARMY,
  generateRewardOptions,
  getCurrentEncounter,
  isBossRoomIndex,
  loadRoomGameState,
  ROOMS_PER_ACT,
  restartCurrentRoom,
  TOTAL_ACTS,
} from '../run';

describe('run progression and determinism', () => {
  it('produces identical runs and reward drafts for the same seed', () => {
    const runA = createRun(20260417);
    const runB = createRun(20260417);
    expect(runA).toEqual(runB);

    const rewardsA = generateRewardOptions(runA);
    const rewardsB = generateRewardOptions(runB);
    expect(rewardsA).toEqual(rewardsB);
    expect(rewardsA).toHaveLength(3);
    expect(new Set(rewardsA.map((r) => r.id)).size).toBe(3);

    // Different seeds should produce valid distinct states/RNG trajectories.
    const runC = createRun(99999);
    expect(runC.rngState).not.toBe(runA.rngState);
  });

  it('initializes Act 1 Room 1 with DEFAULT_PLAYER_ARMY and no overlaps', () => {
    const run = createRun(42);
    expect(run.act).toBe(1);
    expect(run.roomIndex).toBe(0);
    expect(run.status).toBe('active');
    expect(run.roster).toHaveLength(DEFAULT_PLAYER_ARMY.length);

    const state = loadRoomGameState(run);
    expect(state.status).toBe('playing');
    expect(state.pieces.filter((p) => p.team === 'player')).toHaveLength(
      DEFAULT_PLAYER_ARMY.length,
    );
    expect(state.pieces.filter((p) => p.team === 'enemy').length).toBeGreaterThan(0);
  });

  it('never offers already-maxed mutations in reward drafts', () => {
    const maxedMutations: string[] = [];
    for (const entry of Object.values(MUTATION_CATALOG)) {
      for (let i = 0; i < entry.maxStacks; i++) {
        maxedMutations.push(entry.id);
      }
    }

    const run = createRun(77, { startingMutations: maxedMutations });
    const rewards = generateRewardOptions(run);
    expect(rewards).toHaveLength(3);
    expect(rewards.some((r) => r.kind === 'mutation')).toBe(false);
  });

  it('applies mutation, upgrade, recruit, and gold rewards cleanly', () => {
    let run = createRun(1337, { startingGold: 5 });
    const rewards = generateRewardOptions(run);
    const first = rewards[0];
    expect(first).toBeDefined();
    if (!first) return;

    run = applyReward(run, first.id, rewards);
    if (first.kind === 'mutation') {
      expect(run.activeMutations).toContain(first.mutationId);
    } else if (first.kind === 'piece_upgrade') {
      expect(
        run.roster.some((p) => p.kind === first.targetKind && p.material === first.material),
      ).toBe(true);
    } else if (first.kind === 'recruit') {
      expect(run.roster.length).toBe(DEFAULT_PLAYER_ARMY.length + 1);
    } else {
      expect(run.gold).toBe(5 + first.amount);
    }

    // Explicit gold reward check.
    const withGold = applyReward(run, 'test_gold', [
      {
        kind: 'gold',
        id: 'test_gold',
        amount: 25,
        label: 'Oro',
        description: '+25 oro',
        cost: 0,
      },
    ]);
    expect(withGold.gold).toBe(run.gold + 25);
  });

  it('progresses Act 1 → Act 2 → Act 3 with a Boss every 4th room and ends in victory', () => {
    let run = createRun(314159);
    const visitedBosses: number[] = [];

    const totalRooms = TOTAL_ACTS * ROOMS_PER_ACT;
    for (let step = 0; step < totalRooms; step++) {
      const expectedAct = Math.floor(step / ROOMS_PER_ACT) + 1;
      const expectedRoomIndex = step % ROOMS_PER_ACT;
      expect(run.act).toBe(expectedAct);
      expect(run.roomIndex).toBe(expectedRoomIndex);

      const encounter = getCurrentEncounter(run);
      expect(encounter.act).toBe(expectedAct);
      expect(encounter.isBoss).toBe(isBossRoomIndex(expectedRoomIndex));
      if (expectedRoomIndex === BOSS_ROOM_INDEX) {
        visitedBosses.push(expectedAct);
        expect(encounter.bossModifiers.length).toBeGreaterThanOrEqual(1);
      }

      const roomState = loadRoomGameState(run);
      const wonState = {
        ...roomState,
        status: 'victory' as const,
        playerStats: {
          ...roomState.playerStats,
          captures: 2,
          roomsCleared: 1,
        },
      };

      run = completeRoom(run, wonState);
      if (step < totalRooms - 1) {
        expect(run.status).toBe('reward');
        const rewards = generateRewardOptions(run);
        expect(rewards).toHaveLength(3);
        const choice = rewards[0];
        if (choice) {
          run = applyReward(run, choice.id, rewards);
        }
        run = advanceToNextRoom(run);
        expect(run.status).toBe('active');
      } else {
        expect(run.status).toBe('victory');
      }
    }

    expect(visitedBosses).toEqual([1, 2, 3]);
    expect(run.completedRoomIds).toHaveLength(totalRooms);
    expect(run.stats.roomsCleared).toBe(totalRooms);
    expect(run.gold).toBeGreaterThan(0);
  });

  it('transitions to defeat on lost room and supports clean restartCurrentRoom', () => {
    const run = createRun(555);
    const enc = getEncounterById(run.currentRoom?.encounterId ?? '');
    expect(enc).toBeDefined();

    const roomState = loadRoomGameState(run);
    const defeatedRun = completeRoom(run, { ...roomState, status: 'defeat' });
    expect(defeatedRun.status).toBe('defeat');

    const restarted = restartCurrentRoom(defeatedRun);
    expect(restarted.run.status).toBe('active');
    expect(restarted.run.act).toBe(1);
    expect(restarted.run.roomIndex).toBe(0);
    expect(restarted.run.currentRoom?.cleared).toBe(false);
    expect(restarted.gameState.movesRemaining).toBe(enc?.moveLimit);
    expect(restarted.gameState.status).toBe('playing');
  });
});
