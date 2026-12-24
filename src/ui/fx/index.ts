/**
 * Barrel export and clean adapter helper for Milestone 6 audio & visual juice.
 */

import { computeChainPitchMultiplier, playEventSound } from '../../audio/synth';
import type { GameEvent } from '../../core/types';
import type { CoordToPx, FxDispatchResult } from './FxLayer';
import { type ParticleSystem, prefersReducedMotion } from './particles';
import {
  getComboEventDelayMs,
  getEventCoord,
  getEventPopup,
  getHitstopMs,
  getShakeIntensity,
  type PlaybackSpeedMode,
  type ShakeSpec,
} from './timing';

export {
  type CoordToPx,
  type FxDispatchResult,
  FxLayer,
  type FxLayerHandle,
  type FxLayerProps,
} from './FxLayer';
export { type ParticleKind, ParticleSystem, type Point2D, prefersReducedMotion } from './particles';
export {
  computeShakeOffset,
  type EventPopupSpec,
  FX_COLOR_HEX,
  type FxSemanticColor,
  getChainAccelerationFactor,
  getComboEventDelayMs,
  getEventCoord,
  getEventPopup,
  getHitstopMs,
  getShakeIntensity,
  getSpeedScale,
  NO_SHAKE,
  type PlaybackSpeedMode,
  type ShakeSpec,
} from './timing';

export interface DispatchEventFxOptions {
  readonly speedMode?: PlaybackSpeedMode;
  readonly particles?: ParticleSystem | null;
  readonly boardSizePx?: number;
  readonly playAudio?: boolean;
  readonly onShake?: (shake: ShakeSpec) => void;
}

/**
 * Clean adapter that dispatches audio synth, optional particles, and optional
 * screen-shake for a single `GameEvent`, returning the computed timing/popup
 * payload for the UI event player.
 */
export function dispatchEventFx(
  event: GameEvent,
  chainIndex: number,
  total: number,
  coordToPx: CoordToPx,
  options: DispatchEventFxOptions = {},
): FxDispatchResult {
  const speedMode = options.speedMode ?? '1x';
  const reducedMotion = prefersReducedMotion();
  const hitstopMs = getHitstopMs(event, speedMode);
  const delayMs = getComboEventDelayMs(event, chainIndex, speedMode);
  const shake = getShakeIntensity(event);
  const popup = getEventPopup(event);
  const pitchMultiplier = computeChainPitchMultiplier(chainIndex);

  if (options.playAudio !== false) {
    playEventSound(event, chainIndex);
  }

  const coord = getEventCoord(event);
  const boardSizePx = options.boardSizePx ?? 420;
  const pos = coord ? coordToPx(coord) : { x: boardSizePx * 0.5, y: boardSizePx * 0.5 };

  if (!reducedMotion && options.particles) {
    options.particles.emitForEvent(event, pos, boardSizePx);
    if (
      total >= 4 &&
      chainIndex === total - 1 &&
      event.type !== 'VICTORY' &&
      event.type !== 'DEFEAT'
    ) {
      options.particles.emitCoinBurst(pos.x, pos.y, 6);
    }
  }

  if (!reducedMotion && shake.amplitudePx > 0) {
    options.onShake?.(shake);
  }

  return {
    hitstopMs,
    delayMs,
    shake,
    popup,
    pitchMultiplier,
    reducedMotion,
  };
}
