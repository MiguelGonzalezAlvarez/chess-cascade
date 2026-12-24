import { describe, expect, it, vi } from 'vitest';
import type { GameEvent, PieceKind, PinInfo, TileKind } from '../../../core/types';
import {
  computeShakeOffset,
  dispatchEventFx,
  getChainAccelerationFactor,
  getComboEventDelayMs,
  getEventCoord,
  getEventPopup,
  getHitstopMs,
  getShakeIntensity,
  ParticleSystem,
} from '../index';

const SAMPLE_PIN: PinInfo = {
  pinnerId: 'p1',
  pinnedId: 'e1',
  targetId: 'ek',
  direction: { dx: 1, dy: 0 },
  lineCoords: [
    { col: 0, row: 1 },
    { col: 1, row: 1 },
    { col: 2, row: 1 },
  ],
};

function makeCapture(
  targetKind: PieceKind,
  targetMaterial: 'normal' | 'golden' = 'normal',
): GameEvent {
  return {
    type: 'CAPTURE',
    attackerId: 'p1',
    targetId: 'e1',
    at: { col: 2, row: 2 },
    targetKind,
    targetMaterial,
  };
}

const EXPLOSION_EVENT: GameEvent = {
  type: 'EXPLOSION',
  sourceId: 'e1',
  center: { col: 2, row: 2 },
  radius: 1,
  coords: [{ col: 2, row: 2 }],
  affectedIds: ['e1'],
};

const PIN_DETONATED_EVENT: GameEvent = {
  type: 'PIN_DETONATED',
  pin: SAMPLE_PIN,
  affectedIds: ['e1', 'ek'],
};

const VICTORY_EVENT: GameEvent = {
  type: 'VICTORY',
  turn: 5,
  objective: 'eliminate_king',
};

describe('getHitstopMs', () => {
  it('follows strict importance ordering at 1x speed', () => {
    const pawn = getHitstopMs(makeCapture('pawn'), '1x');
    const rook = getHitstopMs(makeCapture('rook'), '1x');
    const queen = getHitstopMs(makeCapture('queen'), '1x');
    const explosion = getHitstopMs(EXPLOSION_EVENT, '1x');
    const pinDet = getHitstopMs(PIN_DETONATED_EVENT, '1x');
    const victory = getHitstopMs(VICTORY_EVENT, '1x');

    expect(pawn).toBeGreaterThan(0);
    expect(pawn).toBeLessThan(rook);
    expect(rook).toBeLessThan(queen);
    expect(queen).toBeLessThan(pinDet);
    expect(explosion).toBeLessThan(pinDet);
    expect(pinDet).toBeLessThan(victory);
  });

  it('scales down at 2x and returns 0 at instant', () => {
    const event = makeCapture('queen');
    const at1x = getHitstopMs(event, '1x');
    const at2x = getHitstopMs(event, '2x');
    const atInstant = getHitstopMs(event, 'instant');

    expect(at2x).toBeLessThan(at1x);
    expect(at2x).toBeCloseTo(at1x * 0.5, 0);
    expect(atInstant).toBe(0);
    expect(getHitstopMs(VICTORY_EVENT, 'instant')).toBe(0);
  });
});

describe('getShakeIntensity', () => {
  it('scales strictly by importance: pawn < rook < explosion < victory', () => {
    const pawn = getShakeIntensity(makeCapture('pawn'));
    const rook = getShakeIntensity(makeCapture('rook'));
    const queen = getShakeIntensity(makeCapture('queen'));
    const pinDet = getShakeIntensity(PIN_DETONATED_EVENT);
    const explosion = getShakeIntensity(EXPLOSION_EVENT);
    const victory = getShakeIntensity(VICTORY_EVENT);

    expect(pawn.amplitudePx).toBeGreaterThan(0);
    expect(pawn.amplitudePx).toBeLessThan(rook.amplitudePx);
    expect(rook.amplitudePx).toBeLessThan(queen.amplitudePx);
    expect(queen.amplitudePx).toBeLessThan(pinDet.amplitudePx);
    expect(pinDet.amplitudePx).toBeLessThan(explosion.amplitudePx);
    expect(explosion.amplitudePx).toBeLessThan(victory.amplitudePx);
  });

  it('never leaves the board offset after animation duration expires', () => {
    const spec = getShakeIntensity(EXPLOSION_EVENT);
    const mid = computeShakeOffset(spec, spec.durationMs * 0.25, 1);
    expect(Math.hypot(mid.x, mid.y)).toBeGreaterThan(0);

    expect(computeShakeOffset(spec, spec.durationMs, 1)).toEqual({ x: 0, y: 0 });
    expect(computeShakeOffset(spec, spec.durationMs + 50, 1)).toEqual({ x: 0, y: 0 });
    expect(computeShakeOffset(spec, -10, 1)).toEqual({ x: 0, y: 0 });
  });
});

describe('combo acceleration curve', () => {
  it('accelerates monotonically as chainIndex grows', () => {
    for (let i = 0; i < 12; i += 1) {
      expect(getChainAccelerationFactor(i + 1)).toBeLessThanOrEqual(getChainAccelerationFactor(i));
    }
    expect(getChainAccelerationFactor(0)).toBe(1);
    expect(getChainAccelerationFactor(30)).toBeGreaterThanOrEqual(0.32);
    expect(getChainAccelerationFactor(30)).toBeLessThan(getChainAccelerationFactor(0));
  });

  it('reduces event delay progressively and respects 2x/instant modes', () => {
    const event = makeCapture('rook');
    const d0 = getComboEventDelayMs(event, 0, '1x');
    const d3 = getComboEventDelayMs(event, 3, '1x');
    const d10 = getComboEventDelayMs(event, 10, '1x');
    const d20 = getComboEventDelayMs(event, 20, '1x');

    expect(d0).toBeGreaterThan(d3);
    expect(d3).toBeGreaterThan(d10);
    expect(d10).toBeGreaterThanOrEqual(d20);
    expect(getComboEventDelayMs(event, 0, '2x')).toBeLessThan(d0);
    expect(getComboEventDelayMs(event, 0, 'instant')).toBe(0);
  });
});

describe('getEventPopup', () => {
  it('maps core tactical events to punchy Spanish callouts and semantic colors', () => {
    expect(
      getEventPopup({
        type: 'BOUNCE',
        pieceId: 'p1',
        at: { col: 0, row: 0 },
        newDir: { dx: 1, dy: 0 },
        bounceIndex: 0,
      }),
    ).toMatchObject({ text: '¡REBOTE!', color: 'sky' });

    expect(
      getEventPopup({ type: 'PIERCE', attackerId: 'p1', targetId: 'e1', at: { col: 1, row: 1 } }),
    ).toMatchObject({ text: '¡RAYOS X!', color: 'sky' });

    expect(getEventPopup({ type: 'PIN_DETECTED', pin: SAMPLE_PIN })).toMatchObject({
      text: '¡CLAVADA!',
      color: 'violet',
    });

    expect(getEventPopup(PIN_DETONATED_EVENT)).toMatchObject({
      text: '¡CLAVADA!',
      color: 'rose',
    });

    expect(getEventPopup(EXPLOSION_EVENT)).toMatchObject({
      text: '¡EXPLOSIÓN!',
      color: 'rose',
    });

    expect(
      getEventPopup({
        type: 'CHECK_TRIGGERED',
        targetKingId: 'ek',
        targetTeam: 'enemy',
        attackerIds: ['p1'],
      }),
    ).toMatchObject({ text: '¡JAQUE!', color: 'rose' });

    expect(getEventPopup({ type: 'ALTAR_CREATED', coord: { col: 2, row: 2 } })).toMatchObject({
      text: '¡ALTAR!',
      color: 'violet',
    });

    expect(
      getEventPopup({ type: 'GOLD_EARNED', amount: 4, totalGold: 12, source: 'golden_piece' }),
    ).toMatchObject({ text: '+4 ORO', color: 'amber' });

    expect(getEventPopup(makeCapture('pawn', 'golden'))).toMatchObject({
      text: '¡ORO!',
      color: 'amber',
    });
  });

  it('handles every GameEvent type and TileKind exhaustively', () => {
    const allEvents: GameEvent[] = [
      {
        type: 'MOVE_STARTED',
        pieceId: 'p1',
        team: 'player',
        from: { col: 0, row: 0 },
        to: { col: 0, row: 1 },
      },
      { type: 'STEP', pieceId: 'p1', from: { col: 0, row: 0 }, to: { col: 0, row: 1 } },
      {
        type: 'BOUNCE',
        pieceId: 'p1',
        at: { col: 0, row: 0 },
        newDir: { dx: 1, dy: 0 },
        bounceIndex: 0,
      },
      { type: 'WRAP_AROUND', pieceId: 'p1', from: { col: 5, row: 0 }, to: { col: 0, row: 0 } },
      makeCapture('pawn'),
      { type: 'PIERCE', attackerId: 'p1', targetId: 'e1', at: { col: 1, row: 1 } },
      { type: 'PIN_DETECTED', pin: SAMPLE_PIN },
      PIN_DETONATED_EVENT,
      EXPLOSION_EVENT,
      { type: 'CHECK_TRIGGERED', targetKingId: 'ek', targetTeam: 'enemy', attackerIds: ['p1'] },
      {
        type: 'CHECK_REWARD',
        kingId: 'ek',
        rewardGold: 3,
        bonusMoves: 1,
        countUsed: 1,
        maxAllowed: 3,
      },
      {
        type: 'TILE_MODIFIED',
        coord: { col: 1, row: 1 },
        previousKind: 'normal',
        nextKind: 'altar',
      },
      { type: 'TILE_TRIGGERED', coord: { col: 1, row: 1 }, kind: 'golden', pieceId: 'p1' },
      {
        type: 'PIECE_PUSHED',
        pieceId: 'e1',
        from: { col: 1, row: 1 },
        to: { col: 2, row: 1 },
        sourceId: 'p1',
      },
      {
        type: 'PIECE_DESTROYED',
        pieceId: 'e1',
        kind: 'pawn',
        team: 'enemy',
        at: { col: 1, row: 1 },
        cause: 'tile',
      },
      {
        type: 'GRAVITY_SLIDE',
        pieceId: 'p1',
        from: { col: 2, row: 2 },
        to: { col: 0, row: 2 },
        direction: 'left',
      },
      { type: 'MIRROR_SPAWN', sourcePieceId: 'p1', spawnedPieceId: 'p2', at: { col: 3, row: 3 } },
      { type: 'PROMOTION_REQUIRED', pieceId: 'p1', at: { col: 0, row: 0 }, options: ['queen'] },
      {
        type: 'PROMOTION_APPLIED',
        pieceId: 'p1',
        fromKind: 'pawn',
        toKind: 'queen',
        at: { col: 0, row: 0 },
      },
      { type: 'ALTAR_CREATED', coord: { col: 2, row: 2 } },
      { type: 'GOLD_EARNED', amount: 2, totalGold: 2, source: 'capture' },
      { type: 'MUTATION_TRIGGERED', mutationId: 'm1', hook: 'onCapture' },
      { type: 'ENEMY_TURN_START', turn: 1 },
      { type: 'ENEMY_MOVE', pieceId: 'e1', from: { col: 0, row: 0 }, to: { col: 0, row: 1 } },
      { type: 'CHAIN_CAP_REACHED', limit: 'maxBounces', value: 10 },
      VICTORY_EVENT,
      { type: 'DEFEAT', turn: 3, reason: 'king_lost' },
    ];

    const allowedColors = new Set(['sky', 'emerald', 'rose', 'amber', 'violet']);
    for (const event of allEvents) {
      const popup = getEventPopup(event);
      if (popup !== null) {
        expect(popup.text.length).toBeGreaterThan(0);
        expect(allowedColors.has(popup.color)).toBe(true);
      }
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
      const popup = getEventPopup({
        type: 'TILE_TRIGGERED',
        coord: { col: 0, row: 0 },
        kind,
        pieceId: 'p1',
      });
      if (kind === 'normal') {
        expect(popup).toBeNull();
      } else {
        expect(popup).not.toBeNull();
      }
    }
  });
});

describe('getEventCoord', () => {
  it('extracts coordinates for positioned events and returns null for global events', () => {
    expect(getEventCoord(EXPLOSION_EVENT)).toEqual({ col: 2, row: 2 });
    expect(getEventCoord(PIN_DETONATED_EVENT)).toEqual({ col: 1, row: 1 });
    expect(getEventCoord(VICTORY_EVENT)).toBeNull();
  });
});

describe('ParticleSystem & dispatchEventFx', () => {
  it('caps active particles cleanly and clears on demand', () => {
    const system = new ParticleSystem();
    for (let i = 0; i < 40; i += 1) {
      system.emitExplosionShockwave(100, 100, 80, 20);
    }
    expect(system.activeCount).toBeLessThanOrEqual(320);

    system.update(0.05);
    expect(system.activeCount).toBeGreaterThan(0);

    system.clear();
    expect(system.activeCount).toBe(0);
  });

  it('dispatches timing, popup, shake callback, and particles cleanly', () => {
    const particles = new ParticleSystem();
    const onShake = vi.fn();

    const res = dispatchEventFx(
      EXPLOSION_EVENT,
      2,
      5,
      (coord) => ({ x: coord.col * 60 + 30, y: coord.row * 60 + 30 }),
      { speedMode: '1x', particles, onShake, playAudio: false },
    );

    expect(res.hitstopMs).toBe(getHitstopMs(EXPLOSION_EVENT, '1x'));
    expect(res.delayMs).toBe(getComboEventDelayMs(EXPLOSION_EVENT, 2, '1x'));
    expect(res.popup?.text).toBe('¡EXPLOSIÓN!');
    expect(res.pitchMultiplier).toBeGreaterThan(1);
    expect(onShake).toHaveBeenCalledTimes(1);
    expect(particles.activeCount).toBeGreaterThan(0);
  });
});
