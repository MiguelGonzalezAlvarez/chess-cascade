/**
 * Pure timing, hitstop, scaled screen-shake, combo acceleration, and popup
 * mappings for Chess Cascade event playback.
 *
 * Zero DOM or React dependencies so all curves and hierarchies are 100%
 * unit-testable in Node.
 */

import type { Coord, GameEvent, PieceKind } from '../../core/types';

export type PlaybackSpeedMode = '1x' | '2x' | 'instant';

export type FxSemanticColor = 'sky' | 'emerald' | 'rose' | 'amber' | 'violet';

export interface ShakeSpec {
  readonly amplitudePx: number;
  readonly durationMs: number;
  readonly frequencyHz: number;
}

export interface EventPopupSpec {
  readonly text: string;
  readonly color: FxSemanticColor;
  readonly emphasis: 'low' | 'medium' | 'high';
}

export const NO_SHAKE: ShakeSpec = {
  amplitudePx: 0,
  durationMs: 0,
  frequencyHz: 0,
};

export const FX_COLOR_HEX: Readonly<Record<FxSemanticColor, { main: string; glow: string }>> = {
  sky: { main: '#38bdf8', glow: '#bae6fd' },
  emerald: { main: '#34d399', glow: '#a7f3d0' },
  rose: { main: '#fb7185', glow: '#fecdd3' },
  amber: { main: '#fbbf24', glow: '#fef08a' },
  violet: { main: '#a78bfa', glow: '#ddd6fe' },
};

/**
 * Multiplier for playback delays and hitstop durations across speed modes.
 */
export function getSpeedScale(speedMode: PlaybackSpeedMode): number {
  switch (speedMode) {
    case '1x':
      return 1;
    case '2x':
      return 0.5;
    case 'instant':
      return 0;
  }
}

function getCaptureWeight(kind: PieceKind): 'pawn' | 'minor' | 'rook' | 'queen' | 'king' {
  switch (kind) {
    case 'pawn':
    case 'ghost_pawn':
      return 'pawn';
    case 'knight':
    case 'bishop':
    case 'electric_knight':
      return 'minor';
    case 'rook':
      return 'rook';
    case 'queen':
    case 'crystal_queen':
      return 'queen';
    case 'king':
    case 'false_king':
      return 'king';
  }
}

/**
 * Returns freeze-frame hitstop duration in ms scaled by event importance
 * and playback speed mode.
 *
 * Hierarchy at 1x:
 *   pawn capture (45) < minor (60) < rook (75) < queen (90)
 *   < explosion (100) < pin detonation (110) < king capture (120) < victory (180)
 */
export function getHitstopMs(event: GameEvent, speedMode: PlaybackSpeedMode = '1x'): number {
  const scale = getSpeedScale(speedMode);
  if (scale === 0) return 0;

  let baseMs = 0;

  switch (event.type) {
    case 'MOVE_STARTED':
    case 'STEP':
    case 'GRAVITY_SLIDE':
    case 'GOLD_EARNED':
    case 'MUTATION_TRIGGERED':
    case 'ENEMY_TURN_START':
    case 'ENEMY_MOVE':
    case 'TILE_MODIFIED':
      baseMs = 0;
      break;

    case 'BOUNCE':
    case 'WRAP_AROUND':
    case 'PIECE_PUSHED':
      baseMs = 24;
      break;

    case 'TILE_TRIGGERED':
      baseMs = event.kind === 'normal' ? 0 : 28;
      break;

    case 'MIRROR_SPAWN':
    case 'ALTAR_CREATED':
    case 'PROMOTION_REQUIRED':
      baseMs = 30;
      break;

    case 'CHECK_REWARD':
      baseMs = 40;
      break;

    case 'PIERCE':
      baseMs = 42;
      break;

    case 'PIN_DETECTED':
      baseMs = 48;
      break;

    case 'CHAIN_CAP_REACHED':
      baseMs = 50;
      break;

    case 'PIECE_DESTROYED':
      baseMs = event.cause === 'capture' ? 0 : 32;
      break;

    case 'CAPTURE': {
      const weight = getCaptureWeight(event.targetKind);
      switch (weight) {
        case 'pawn':
          baseMs = 45;
          break;
        case 'minor':
          baseMs = 60;
          break;
        case 'rook':
          baseMs = 75;
          break;
        case 'queen':
          baseMs = 90;
          break;
        case 'king':
          baseMs = 120;
          break;
      }
      break;
    }

    case 'PROMOTION_APPLIED':
      baseMs = 85;
      break;

    case 'CHECK_TRIGGERED':
      baseMs = 95;
      break;

    case 'EXPLOSION':
      baseMs = 100;
      break;

    case 'PIN_DETONATED':
      baseMs = 110;
      break;

    case 'DEFEAT':
      baseMs = 150;
      break;

    case 'VICTORY':
      baseMs = 180;
      break;
  }

  return Math.round(baseMs * scale);
}

/**
 * Returns damped screen-shake intensity scaled strictly by impact importance:
 *   pawn (3px) < rook (6px) < queen (7.5px) < pin detonation (9.5px)
 *   < explosion (10px) < king capture (11px) < victory (12px)
 */
export function getShakeIntensity(event: GameEvent): ShakeSpec {
  switch (event.type) {
    case 'MOVE_STARTED':
    case 'STEP':
    case 'WRAP_AROUND':
    case 'GOLD_EARNED':
    case 'CHECK_REWARD':
    case 'GRAVITY_SLIDE':
    case 'MIRROR_SPAWN':
    case 'ALTAR_CREATED':
    case 'TILE_MODIFIED':
    case 'PROMOTION_REQUIRED':
    case 'MUTATION_TRIGGERED':
    case 'ENEMY_TURN_START':
    case 'ENEMY_MOVE':
      return NO_SHAKE;

    case 'BOUNCE':
      return { amplitudePx: 2, durationMs: 110, frequencyHz: 32 };

    case 'TILE_TRIGGERED':
      return event.kind === 'normal'
        ? NO_SHAKE
        : { amplitudePx: 2.2, durationMs: 115, frequencyHz: 32 };

    case 'PIECE_PUSHED':
      return event.collidedWithId
        ? { amplitudePx: 3, durationMs: 120, frequencyHz: 30 }
        : { amplitudePx: 1.5, durationMs: 90, frequencyHz: 28 };

    case 'PIN_DETECTED':
      return { amplitudePx: 2.5, durationMs: 135, frequencyHz: 34 };

    case 'PIERCE':
      return { amplitudePx: 3.2, durationMs: 130, frequencyHz: 36 };

    case 'CHAIN_CAP_REACHED':
      return { amplitudePx: 3.5, durationMs: 150, frequencyHz: 28 };

    case 'PIECE_DESTROYED':
      return event.cause === 'capture'
        ? NO_SHAKE
        : { amplitudePx: 4, durationMs: 140, frequencyHz: 30 };

    case 'PROMOTION_APPLIED':
      return { amplitudePx: 5, durationMs: 190, frequencyHz: 28 };

    case 'CAPTURE': {
      const weight = getCaptureWeight(event.targetKind);
      if (weight === 'pawn') return { amplitudePx: 3, durationMs: 120, frequencyHz: 30 };
      if (weight === 'minor') return { amplitudePx: 4.5, durationMs: 150, frequencyHz: 30 };
      if (weight === 'rook') return { amplitudePx: 6, durationMs: 185, frequencyHz: 28 };
      if (weight === 'queen') return { amplitudePx: 7.5, durationMs: 220, frequencyHz: 26 };
      return { amplitudePx: 11, durationMs: 320, frequencyHz: 24 };
    }

    case 'CHECK_TRIGGERED':
      return { amplitudePx: 6.5, durationMs: 210, frequencyHz: 30 };

    case 'PIN_DETONATED':
      return { amplitudePx: 9.5, durationMs: 260, frequencyHz: 28 };

    case 'EXPLOSION':
      return { amplitudePx: 10, durationMs: 285, frequencyHz: 26 };

    case 'DEFEAT':
      return { amplitudePx: 8, durationMs: 340, frequencyHz: 18 };

    case 'VICTORY':
      return { amplitudePx: 12, durationMs: 380, frequencyHz: 22 };
  }
}

/**
 * Computes damped shake offset at `elapsedMs`. Always returns `{ x: 0, y: 0 }`
 * once `elapsedMs >= spec.durationMs` so the board never ends up offset.
 */
export function computeShakeOffset(
  spec: ShakeSpec,
  elapsedMs: number,
  seed = 0,
): { readonly x: number; readonly y: number } {
  if (
    spec.amplitudePx <= 0 ||
    spec.durationMs <= 0 ||
    elapsedMs < 0 ||
    elapsedMs >= spec.durationMs
  ) {
    return { x: 0, y: 0 };
  }
  const progress = elapsedMs / spec.durationMs;
  const damping = (1 - progress) ** 2;
  const omega = (spec.frequencyHz * Math.PI * 2 * elapsedMs) / 1000;
  const phase = seed * 1.6180339;
  return {
    x: Math.sin(omega + phase) * spec.amplitudePx * damping,
    y: Math.cos(omega * 1.37 + phase) * spec.amplitudePx * damping * 0.72,
  };
}

/**
 * Smoothly decaying acceleration curve factor in [0.32, 1.0].
 * Long chains speed up progressively so combos feel frantic & exhilarating.
 */
export function getChainAccelerationFactor(chainIndex: number): number {
  if (!Number.isFinite(chainIndex) || chainIndex <= 0) {
    return 1;
  }
  return Math.max(0.32, 1 / (1 + chainIndex * 0.14));
}

function getBaseEventDelayMs(event: GameEvent): number {
  switch (event.type) {
    case 'STEP':
      return 90;
    case 'MOVE_STARTED':
      return 115;
    case 'GRAVITY_SLIDE':
      return 100;
    case 'GOLD_EARNED':
      return 95;
    case 'MUTATION_TRIGGERED':
      return 90;
    case 'TILE_MODIFIED':
      return 100;
    case 'ENEMY_TURN_START':
      return 140;
    case 'ENEMY_MOVE':
      return 165;
    case 'BOUNCE':
      return 135;
    case 'WRAP_AROUND':
      return 140;
    case 'TILE_TRIGGERED':
      return 135;
    case 'PIECE_PUSHED':
      return 130;
    case 'PIERCE':
      return 155;
    case 'MIRROR_SPAWN':
      return 150;
    case 'ALTAR_CREATED':
      return 155;
    case 'PROMOTION_REQUIRED':
      return 140;
    case 'PIECE_DESTROYED':
      return event.cause === 'capture' ? 75 : 145;
    case 'CAPTURE':
      return 185;
    case 'PIN_DETECTED':
      return 185;
    case 'CHECK_REWARD':
      return 180;
    case 'CHECK_TRIGGERED':
      return 225;
    case 'PROMOTION_APPLIED':
      return 220;
    case 'EXPLOSION':
      return 245;
    case 'PIN_DETONATED':
      return 245;
    case 'CHAIN_CAP_REACHED':
      return 200;
    case 'DEFEAT':
      return 300;
    case 'VICTORY':
      return 340;
  }
}

/**
 * Returns the recommended inter-event delay (in ms) after accounting for
 * progressive combo acceleration and playback speed mode.
 */
export function getComboEventDelayMs(
  event: GameEvent,
  chainIndex: number,
  speedMode: PlaybackSpeedMode = '1x',
): number {
  const scale = getSpeedScale(speedMode);
  if (scale === 0) return 0;

  const base = getBaseEventDelayMs(event);
  const factor = getChainAccelerationFactor(chainIndex);
  return Math.max(24, Math.round(base * factor * scale));
}

/**
 * Returns punchy Spanish tactical callout text + semantic color for floating
 * popups, or `null` for low-signal housekeeping events.
 */
export function getEventPopup(event: GameEvent): EventPopupSpec | null {
  switch (event.type) {
    case 'BOUNCE':
      return { text: '¡REBOTE!', color: 'sky', emphasis: 'medium' };

    case 'WRAP_AROUND':
      return { text: '¡PORTAL!', color: 'violet', emphasis: 'medium' };

    case 'PIERCE':
      return { text: '¡RAYOS X!', color: 'sky', emphasis: 'high' };

    case 'PIN_DETECTED':
      return { text: '¡CLAVADA!', color: 'violet', emphasis: 'medium' };

    case 'PIN_DETONATED':
      return { text: '¡CLAVADA!', color: 'rose', emphasis: 'high' };

    case 'EXPLOSION':
      return { text: '¡EXPLOSIÓN!', color: 'rose', emphasis: 'high' };

    case 'CHECK_TRIGGERED':
      return { text: '¡JAQUE!', color: 'rose', emphasis: 'high' };

    case 'CHECK_REWARD':
      return {
        text: event.rewardGold > 0 ? `+${event.rewardGold} ORO` : '¡ORO!',
        color: 'amber',
        emphasis: 'medium',
      };

    case 'ALTAR_CREATED':
      return { text: '¡ALTAR!', color: 'violet', emphasis: 'medium' };

    case 'TILE_TRIGGERED':
      if (event.kind === 'altar') return { text: '¡ALTAR!', color: 'violet', emphasis: 'medium' };
      if (event.kind === 'golden') return { text: '¡ORO!', color: 'amber', emphasis: 'medium' };
      if (event.kind === 'trampoline') return { text: '¡IMPULSO!', color: 'sky', emphasis: 'low' };
      if (event.kind === 'electrified')
        return { text: '¡CHOQUE!', color: 'sky', emphasis: 'medium' };
      if (event.kind === 'burning') return { text: '¡FUEGO!', color: 'rose', emphasis: 'medium' };
      return null;

    case 'TILE_MODIFIED':
      if (event.nextKind === 'altar') {
        return { text: '¡ALTAR!', color: 'violet', emphasis: 'medium' };
      }
      if (event.nextKind === 'golden') {
        return { text: '¡ORO!', color: 'amber', emphasis: 'medium' };
      }
      return null;

    case 'GOLD_EARNED':
      return {
        text: event.amount > 0 ? `+${event.amount} ORO` : '¡ORO!',
        color: 'amber',
        emphasis: 'low',
      };

    case 'CAPTURE':
      if (event.targetMaterial === 'golden') {
        return { text: '¡ORO!', color: 'amber', emphasis: 'medium' };
      }
      if (event.targetKind === 'queen' || event.targetKind === 'crystal_queen') {
        return { text: '¡CAPTURA!', color: 'emerald', emphasis: 'high' };
      }
      if (event.targetKind === 'king' || event.targetKind === 'false_king') {
        return { text: '¡JAQUE!', color: 'rose', emphasis: 'high' };
      }
      return { text: '¡CAPTURA!', color: 'emerald', emphasis: 'low' };

    case 'PROMOTION_APPLIED':
      return { text: '¡ASCENSO!', color: 'emerald', emphasis: 'high' };

    case 'MIRROR_SPAWN':
      return { text: '¡ESPEJO!', color: 'violet', emphasis: 'medium' };

    case 'CHAIN_CAP_REACHED':
      return { text: '¡LÍMITE!', color: 'amber', emphasis: 'medium' };

    case 'VICTORY':
      return { text: '¡VICTORIA!', color: 'emerald', emphasis: 'high' };

    case 'DEFEAT':
      return { text: '¡DERROTA!', color: 'rose', emphasis: 'high' };

    case 'MOVE_STARTED':
    case 'STEP':
    case 'PIECE_PUSHED':
    case 'PIECE_DESTROYED':
    case 'GRAVITY_SLIDE':
    case 'PROMOTION_REQUIRED':
    case 'MUTATION_TRIGGERED':
    case 'ENEMY_TURN_START':
    case 'ENEMY_MOVE':
      return null;
  }
}

/**
 * Extracts the primary board coordinate associated with a `GameEvent`, if any.
 */
export function getEventCoord(event: GameEvent): Coord | null {
  switch (event.type) {
    case 'MOVE_STARTED':
    case 'STEP':
    case 'WRAP_AROUND':
    case 'PIECE_PUSHED':
    case 'GRAVITY_SLIDE':
    case 'ENEMY_MOVE':
      return event.to;
    case 'BOUNCE':
    case 'CAPTURE':
    case 'PIERCE':
    case 'PIECE_DESTROYED':
    case 'MIRROR_SPAWN':
    case 'PROMOTION_REQUIRED':
    case 'PROMOTION_APPLIED':
      return event.at;
    case 'EXPLOSION':
      return event.center;
    case 'PIN_DETECTED':
    case 'PIN_DETONATED':
      return event.pin.lineCoords[Math.floor(event.pin.lineCoords.length / 2)] ?? null;
    case 'TILE_MODIFIED':
    case 'TILE_TRIGGERED':
    case 'ALTAR_CREATED':
      return event.coord;
    case 'GOLD_EARNED':
    case 'MUTATION_TRIGGERED':
      return event.at ?? null;
    case 'CHECK_TRIGGERED':
    case 'CHECK_REWARD':
    case 'ENEMY_TURN_START':
    case 'CHAIN_CAP_REACHED':
    case 'VICTORY':
    case 'DEFEAT':
      return null;
  }
}
