import type { GameEvent } from '../core/types';

/**
 * Decoupled bridge connecting the M2 sequential Event Queue player to M6
 * Web Audio synthesis (`src/audio/synth.ts`) and Canvas/FX overlays
 * (`src/ui/fx/FxLayer.tsx`) without tight coupling or circular imports.
 */

export type FxEventHandler = (event: GameEvent, chainIndex: number, total: number) => void;
export type MuteChangeHandler = (muted: boolean) => void;
export type ShakeHandler = (event: GameEvent) => void;

const fxHandlers = new Set<FxEventHandler>();
const muteListeners = new Set<MuteChangeHandler>();
const shakeHandlers = new Set<ShakeHandler>();

let mutedState = false;
let externalMuteSink: MuteChangeHandler | null = null;

export function registerFxHandler(handler: FxEventHandler): () => void {
  fxHandlers.add(handler);
  return () => {
    fxHandlers.delete(handler);
  };
}

export function notifyFxEvent(event: GameEvent, chainIndex: number, total: number): void {
  for (const handler of fxHandlers) {
    handler(event, chainIndex, total);
  }
}

export function registerShakeHandler(handler: ShakeHandler): () => void {
  shakeHandlers.add(handler);
  return () => {
    shakeHandlers.delete(handler);
  };
}

export function notifyShakeEvent(event: GameEvent): void {
  for (const handler of shakeHandlers) {
    handler(event);
  }
}

export function registerMuteSink(sink: MuteChangeHandler | null): void {
  externalMuteSink = sink;
  if (sink) {
    sink(mutedState);
  }
}

export function getMuteState(): boolean {
  return mutedState;
}

export function setMuteState(muted: boolean): void {
  if (mutedState === muted) return;
  mutedState = muted;
  externalMuteSink?.(muted);
  for (const listener of muteListeners) {
    listener(muted);
  }
}

export function toggleMuteState(): boolean {
  setMuteState(!mutedState);
  return mutedState;
}

export function subscribeMuteState(listener: MuteChangeHandler): () => void {
  muteListeners.add(listener);
  return () => {
    muteListeners.delete(listener);
  };
}
