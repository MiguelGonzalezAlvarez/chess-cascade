import { describe, expect, it, vi } from 'vitest';
import type { GameEvent, PinInfo, TileKind } from '../../core/types';
import {
  type AudioContextLike,
  ChessCascadeSynth,
  computeChainPitchMultiplier,
  getVolume,
  isMuted,
  MAX_CHAIN_PITCH_MULTIPLIER,
  playEventSound,
  setMuted,
  setVolume,
  toggleMuted,
  unlockAudio,
} from '../synth';

const SAMPLE_PIN: PinInfo = {
  pinnerId: 'p1',
  pinnedId: 'e1',
  targetId: 'ek',
  direction: { dx: 1, dy: 0 },
  lineCoords: [
    { col: 0, row: 0 },
    { col: 1, row: 0 },
    { col: 2, row: 0 },
  ],
};

function createAllEvents(): GameEvent[] {
  return [
    {
      type: 'MOVE_STARTED',
      pieceId: 'p1',
      team: 'player',
      from: { col: 0, row: 0 },
      to: { col: 0, row: 2 },
    },
    { type: 'STEP', pieceId: 'p1', from: { col: 0, row: 0 }, to: { col: 0, row: 1 } },
    {
      type: 'BOUNCE',
      pieceId: 'p1',
      at: { col: 5, row: 2 },
      newDir: { dx: -1, dy: 1 },
      bounceIndex: 1,
    },
    { type: 'WRAP_AROUND', pieceId: 'p1', from: { col: 5, row: 2 }, to: { col: 0, row: 2 } },
    {
      type: 'CAPTURE',
      attackerId: 'p1',
      targetId: 'e1',
      at: { col: 2, row: 2 },
      targetKind: 'pawn',
      targetMaterial: 'normal',
    },
    {
      type: 'CAPTURE',
      attackerId: 'p1',
      targetId: 'e2',
      at: { col: 3, row: 2 },
      targetKind: 'rook',
      targetMaterial: 'golden',
    },
    {
      type: 'CAPTURE',
      attackerId: 'p1',
      targetId: 'e3',
      at: { col: 4, row: 2 },
      targetKind: 'queen',
      targetMaterial: 'reinforced',
    },
    { type: 'PIERCE', attackerId: 'p1', targetId: 'e1', at: { col: 2, row: 2 } },
    { type: 'PIN_DETECTED', pin: SAMPLE_PIN },
    { type: 'PIN_DETONATED', pin: SAMPLE_PIN, affectedIds: ['e1', 'ek'] },
    {
      type: 'EXPLOSION',
      sourceId: 'e1',
      center: { col: 2, row: 2 },
      radius: 1,
      coords: [{ col: 2, row: 2 }],
      affectedIds: ['e1'],
    },
    { type: 'CHECK_TRIGGERED', targetKingId: 'ek', targetTeam: 'enemy', attackerIds: ['p1'] },
    {
      type: 'CHECK_REWARD',
      kingId: 'ek',
      rewardGold: 3,
      bonusMoves: 1,
      countUsed: 1,
      maxAllowed: 3,
    },
    { type: 'TILE_MODIFIED', coord: { col: 1, row: 1 }, previousKind: 'normal', nextKind: 'altar' },
    { type: 'TILE_TRIGGERED', coord: { col: 1, row: 1 }, kind: 'trampoline', pieceId: 'p1' },
    {
      type: 'PIECE_PUSHED',
      pieceId: 'e1',
      from: { col: 1, row: 1 },
      to: { col: 2, row: 1 },
      sourceId: 'p1',
      collidedWithId: 'e2',
    },
    {
      type: 'PIECE_DESTROYED',
      pieceId: 'e1',
      kind: 'pawn',
      team: 'enemy',
      at: { col: 1, row: 1 },
      cause: 'explosion',
    },
    {
      type: 'PIECE_DESTROYED',
      pieceId: 'e1',
      kind: 'pawn',
      team: 'enemy',
      at: { col: 1, row: 1 },
      cause: 'capture',
    },
    {
      type: 'GRAVITY_SLIDE',
      pieceId: 'p1',
      from: { col: 2, row: 2 },
      to: { col: 0, row: 2 },
      direction: 'left',
    },
    { type: 'MIRROR_SPAWN', sourcePieceId: 'p1', spawnedPieceId: 'p2', at: { col: 4, row: 4 } },
    {
      type: 'PROMOTION_REQUIRED',
      pieceId: 'p1',
      at: { col: 0, row: 0 },
      options: ['queen', 'rook'],
    },
    {
      type: 'PROMOTION_APPLIED',
      pieceId: 'p1',
      fromKind: 'pawn',
      toKind: 'queen',
      at: { col: 0, row: 0 },
    },
    { type: 'ALTAR_CREATED', coord: { col: 3, row: 3 }, sourceId: 'p1' },
    { type: 'GOLD_EARNED', amount: 5, totalGold: 10, source: 'capture', at: { col: 2, row: 2 } },
    { type: 'MUTATION_TRIGGERED', mutationId: 'ricochet', hook: 'onCalculateLegalMoves' },
    { type: 'ENEMY_TURN_START', turn: 2 },
    { type: 'ENEMY_MOVE', pieceId: 'e1', from: { col: 1, row: 0 }, to: { col: 1, row: 1 } },
    { type: 'CHAIN_CAP_REACHED', limit: 'maxBounces', value: 10 },
    { type: 'VICTORY', turn: 3, objective: 'eliminate_king' },
    { type: 'DEFEAT', turn: 4, reason: 'out_of_moves' },
  ];
}

function createMockAudioContext() {
  const scheduledFreqs: number[] = [];
  let oscCount = 0;
  let noiseCount = 0;
  let resumeCalls = 0;
  let masterGainValue = 1;

  const makeParam = (onSet?: (value: number) => void) => ({
    value: 1,
    setValueAtTime: vi.fn((value: number) => {
      onSet?.(value);
    }),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });

  const makeNode = () => ({
    connect: vi.fn(),
    disconnect: vi.fn(),
  });

  const ctx: AudioContextLike = {
    currentTime: 0,
    sampleRate: 44100,
    state: 'suspended',
    destination: makeNode(),
    createOscillator: () => {
      oscCount += 1;
      const freqParam = makeParam((v) => scheduledFreqs.push(v));
      return {
        ...makeNode(),
        type: 'sine' as OscillatorType,
        frequency: freqParam,
        start: vi.fn(),
        stop: vi.fn(),
      };
    },
    createGain: () => {
      const gainNode = {
        ...makeNode(),
        gain: makeParam((v) => {
          masterGainValue = v;
        }),
      };
      return gainNode;
    },
    createBiquadFilter: () => ({
      ...makeNode(),
      type: 'lowpass' as BiquadFilterType,
      frequency: makeParam(),
      Q: makeParam(),
    }),
    createBuffer: (_channels: number, length: number) => ({
      getChannelData: () => new Float32Array(length),
    }),
    createBufferSource: () => {
      noiseCount += 1;
      return {
        ...makeNode(),
        buffer: null,
        start: vi.fn(),
        stop: vi.fn(),
      };
    },
    createDynamicsCompressor: () => makeNode(),
    resume: vi.fn(async () => {
      resumeCalls += 1;
    }),
    close: vi.fn(async () => undefined),
  };

  return {
    ctx,
    getScheduledFreqs: () => scheduledFreqs,
    getOscCount: () => oscCount,
    getNoiseCount: () => noiseCount,
    getResumeCalls: () => resumeCalls,
    getMasterGainValue: () => masterGainValue,
  };
}

describe('computeChainPitchMultiplier', () => {
  it('starts at 1.0 and increases strictly up to the cap', () => {
    expect(computeChainPitchMultiplier(0)).toBe(1);
    for (let i = 0; i < 7; i += 1) {
      expect(computeChainPitchMultiplier(i + 1)).toBeGreaterThan(computeChainPitchMultiplier(i));
    }
  });

  it('caps cleanly at MAX_CHAIN_PITCH_MULTIPLIER for high chains', () => {
    expect(computeChainPitchMultiplier(7)).toBeCloseTo(MAX_CHAIN_PITCH_MULTIPLIER, 6);
    expect(computeChainPitchMultiplier(12)).toBeCloseTo(MAX_CHAIN_PITCH_MULTIPLIER, 6);
    expect(computeChainPitchMultiplier(100)).toBeCloseTo(MAX_CHAIN_PITCH_MULTIPLIER, 6);
  });

  it('clamps invalid and negative inputs safely to 1.0', () => {
    expect(computeChainPitchMultiplier(-5)).toBe(1);
    expect(computeChainPitchMultiplier(Number.NaN)).toBe(1);
    expect(computeChainPitchMultiplier(Number.NEGATIVE_INFINITY)).toBe(1);
  });
});

describe('ChessCascadeSynth', () => {
  it('schedules procedural sounds for every GameEvent type and TileKind', () => {
    const mock = createMockAudioContext();
    const synth = new ChessCascadeSynth({ createAudioContext: () => mock.ctx, persist: false });

    expect(synth.unlock()).toBe(true);
    expect(mock.getResumeCalls()).toBe(1);

    for (const [idx, event] of createAllEvents().entries()) {
      expect(synth.playEvent(event, idx)).toBe(true);
    }

    const tileKinds: readonly TileKind[] = [
      'normal',
      'trampoline',
      'altar',
      'electrified',
      'burning',
      'golden',
    ];
    for (const kind of tileKinds) {
      expect(
        synth.playEvent(
          { type: 'TILE_TRIGGERED', coord: { col: 0, row: 0 }, kind, pieceId: 'p1' },
          1,
        ),
      ).toBe(true);
    }

    expect(mock.getOscCount()).toBeGreaterThan(25);
    expect(mock.getNoiseCount()).toBeGreaterThan(5);
    synth.dispose();
  });

  it('scales bounce pitch upward with chain index', () => {
    const mockA = createMockAudioContext();
    const synthA = new ChessCascadeSynth({ createAudioContext: () => mockA.ctx, persist: false });
    const mockB = createMockAudioContext();
    const synthB = new ChessCascadeSynth({ createAudioContext: () => mockB.ctx, persist: false });

    const bounce: GameEvent = {
      type: 'BOUNCE',
      pieceId: 'p1',
      at: { col: 5, row: 2 },
      newDir: { dx: -1, dy: 0 },
      bounceIndex: 0,
    };

    synthA.playEvent(bounce, 0);
    synthB.playEvent(bounce, 5);

    const freqA = mockA.getScheduledFreqs()[0] ?? 0;
    const freqB = mockB.getScheduledFreqs()[0] ?? 0;
    expect(freqB).toBeGreaterThan(freqA);
    // +12 semitones at chain index 5 should double the frequency.
    expect(freqB / freqA).toBeCloseTo(2, 2);
  });

  it('suppresses playback when muted or volume is 0, and clamps volume', () => {
    const mock = createMockAudioContext();
    const synth = new ChessCascadeSynth({ createAudioContext: () => mock.ctx, persist: false });

    synth.setVolume(2.5);
    expect(synth.getVolume()).toBe(1);
    synth.setVolume(-1);
    expect(synth.getVolume()).toBe(0);

    expect(
      synth.playEvent({ type: 'GOLD_EARNED', amount: 1, totalGold: 1, source: 'capture' }),
    ).toBe(false);

    synth.setVolume(0.5);
    synth.setMuted(true);
    expect(synth.isMuted()).toBe(true);
    expect(
      synth.playEvent({ type: 'GOLD_EARNED', amount: 1, totalGold: 1, source: 'capture' }),
    ).toBe(false);
    expect(mock.getOscCount()).toBe(0);

    expect(synth.toggleMuted()).toBe(false);
    expect(
      synth.playEvent({ type: 'GOLD_EARNED', amount: 1, totalGold: 1, source: 'capture' }),
    ).toBe(true);
    expect(mock.getOscCount()).toBeGreaterThan(0);
  });

  it('no-ops gracefully in headless/Node environments without AudioContext', () => {
    setMuted(false);
    setVolume(0.7);
    expect(isMuted()).toBe(false);
    expect(getVolume()).toBe(0.7);
    expect(toggleMuted()).toBe(true);
    expect(toggleMuted()).toBe(false);
    expect(unlockAudio()).toBe(false);
    expect(playEventSound({ type: 'VICTORY', turn: 1, objective: 'eliminate_king' }, 0)).toBe(
      false,
    );
  });
});
