/**
 * React `<canvas>` particle overlay + floating tactical event popups.
 *
 * Exposes a tiny imperative controller (`FxLayerHandle`) so `App.tsx` can wire
 * visual + audio juice in ~5 lines without owning RAF loops or DOM animations.
 */

import {
  forwardRef,
  type RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { computeChainPitchMultiplier, playEventSound } from '../../audio/synth';
import type { Coord, GameEvent } from '../../core/types';
import { ParticleSystem, prefersReducedMotion } from './particles';
import {
  computeShakeOffset,
  type EventPopupSpec,
  FX_COLOR_HEX,
  getComboEventDelayMs,
  getEventCoord,
  getEventPopup,
  getHitstopMs,
  getShakeIntensity,
  type PlaybackSpeedMode,
  type ShakeSpec,
} from './timing';

export type CoordToPx = (coord: Coord) => { readonly x: number; readonly y: number };

export interface FxDispatchResult {
  readonly hitstopMs: number;
  readonly delayMs: number;
  readonly shake: ShakeSpec;
  readonly popup: EventPopupSpec | null;
  readonly pitchMultiplier: number;
  readonly reducedMotion: boolean;
}

export interface FxLayerHandle {
  emitForEvent: (
    event: GameEvent,
    chainIndex: number,
    total: number,
    coordToPx: CoordToPx,
  ) => FxDispatchResult;
  clear: () => void;
}

export interface FxLayerProps {
  /** Playback speed mode used to scale hitstop and combo delays. */
  readonly speedMode?: PlaybackSpeedMode;
  /** Optional element receiving damped micro screen-shake transforms. */
  readonly shakeTargetRef?: RefObject<HTMLElement | null>;
  /** Optional callback invoked when a shake triggers (skipped under reduced motion). */
  readonly onShake?: (shake: ShakeSpec) => void;
  /** Additional className for overlay container. */
  readonly className?: string;
}

interface ActivePopup {
  readonly id: number;
  readonly text: string;
  readonly color: EventPopupSpec['color'];
  readonly emphasis: EventPopupSpec['emphasis'];
  readonly x: number;
  readonly y: number;
}

const MAX_POPUPS = 8;
const POPUP_LIFETIME_MS = 820;
const KEYFRAMES_STYLE_ID = 'cc-fx-layer-keyframes';

function ensureKeyframesInjected(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(KEYFRAMES_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = KEYFRAMES_STYLE_ID;
  style.textContent = `
@keyframes cc-fx-popup-rise {
  0% {
    opacity: 0;
    transform: translate(-50%, -40%) scale(0.72);
  }
  18% {
    opacity: 1;
    transform: translate(-50%, -72%) scale(1.08);
  }
  42% {
    opacity: 1;
    transform: translate(-50%, -95%) scale(1);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -145%) scale(0.94);
  }
}
`;
  document.head.appendChild(style);
}

export const FxLayer = forwardRef<FxLayerHandle, FxLayerProps>(function FxLayer(
  { speedMode = '1x', shakeTargetRef, onShake, className },
  ref,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<ParticleSystem | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const popupIdRef = useRef<number>(0);
  const popupTimersRef = useRef<Map<number, number>>(new Map());
  const shakeStateRef = useRef<{
    spec: ShakeSpec;
    startTime: number;
    seed: number;
  } | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 420, height: 420 });

  const [popups, setPopups] = useState<readonly ActivePopup[]>([]);

  if (!particlesRef.current) {
    particlesRef.current = new ParticleSystem();
  }

  const resetShakeTransform = useCallback(() => {
    shakeStateRef.current = null;
    const target = shakeTargetRef?.current;
    if (target) {
      target.style.transform = '';
    }
  }, [shakeTargetRef]);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const tick = useCallback(
    (now: number) => {
      const canvas = canvasRef.current;
      const particles = particlesRef.current;
      if (!canvas || !particles) {
        rafRef.current = null;
        return;
      }

      const dt = lastTimeRef.current > 0 ? (now - lastTimeRef.current) / 1000 : 1 / 60;
      lastTimeRef.current = now;

      particles.update(dt);

      const ctx = canvas.getContext('2d');
      if (ctx) {
        const { width, height } = sizeRef.current;
        ctx.clearRect(0, 0, width, height);
        particles.render(ctx);
      }

      let shakeActive = false;
      const activeShake = shakeStateRef.current;
      const target = shakeTargetRef?.current;
      if (activeShake) {
        const elapsed = now - activeShake.startTime;
        if (elapsed >= activeShake.spec.durationMs) {
          resetShakeTransform();
        } else {
          shakeActive = true;
          if (target) {
            const offset = computeShakeOffset(activeShake.spec, elapsed, activeShake.seed);
            target.style.transform = `translate3d(${offset.x.toFixed(2)}px, ${offset.y.toFixed(2)}px, 0)`;
          }
        }
      }

      if (particles.activeCount > 0 || shakeActive) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        lastTimeRef.current = 0;
      }
    },
    [resetShakeTransform, shakeTargetRef],
  );

  const ensureLoop = useCallback(() => {
    if (rafRef.current !== null || typeof requestAnimationFrame !== 'function') return;
    lastTimeRef.current = 0;
    rafRef.current = requestAnimationFrame(tick);
  }, [tick]);

  const clear = useCallback(() => {
    stopLoop();
    particlesRef.current?.clear();
    resetShakeTransform();

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, sizeRef.current.width, sizeRef.current.height);
    }

    for (const timer of popupTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    popupTimersRef.current.clear();
    setPopups([]);
  }, [resetShakeTransform, stopLoop]);

  const emitForEvent = useCallback(
    (
      event: GameEvent,
      chainIndex: number,
      total: number,
      coordToPx: CoordToPx,
    ): FxDispatchResult => {
      const reducedMotion = prefersReducedMotion();
      const hitstopMs = getHitstopMs(event, speedMode);
      const delayMs = getComboEventDelayMs(event, chainIndex, speedMode);
      const shake = getShakeIntensity(event);
      const popup = getEventPopup(event);
      const pitchMultiplier = computeChainPitchMultiplier(chainIndex);

      playEventSound(event, chainIndex);

      const coord = getEventCoord(event);
      const { width, height } = sizeRef.current;
      const center = { x: width * 0.5, y: height * 0.5 };
      const pos = coord ? coordToPx(coord) : center;

      if (!reducedMotion && particlesRef.current) {
        const finaleBoost = total >= 4 && chainIndex === total - 1;
        particlesRef.current.emitForEvent(event, pos, Math.max(width, height));
        if (finaleBoost && event.type !== 'VICTORY' && event.type !== 'DEFEAT') {
          particlesRef.current.emitCoinBurst(pos.x, pos.y, 6);
        }
      }

      if (!reducedMotion && shake.amplitudePx > 0) {
        shakeStateRef.current = {
          spec: shake,
          startTime: typeof performance !== 'undefined' ? performance.now() : Date.now(),
          seed: chainIndex + total * 0.13,
        };
        onShake?.(shake);
      }

      if (
        (!reducedMotion && (particlesRef.current?.activeCount ?? 0) > 0) ||
        shakeStateRef.current !== null
      ) {
        ensureLoop();
      }

      if (popup) {
        ensureKeyframesInjected();
        popupIdRef.current += 1;
        const id = popupIdRef.current;
        const clampedX = Math.min(Math.max(pos.x, 56), Math.max(56, width - 56));
        const clampedY = Math.min(Math.max(pos.y, 28), Math.max(28, height - 24));
        const nextPopup: ActivePopup = {
          id,
          text: popup.text,
          color: popup.color,
          emphasis: popup.emphasis,
          x: clampedX,
          y: clampedY,
        };

        setPopups((prev) => {
          const next = [...prev, nextPopup];
          return next.length > MAX_POPUPS ? next.slice(next.length - MAX_POPUPS) : next;
        });

        const timer = window.setTimeout(() => {
          popupTimersRef.current.delete(id);
          setPopups((prev) => prev.filter((item) => item.id !== id));
        }, POPUP_LIFETIME_MS);
        popupTimersRef.current.set(id, timer);
      }

      return { hitstopMs, delayMs, shake, popup, pitchMultiplier, reducedMotion };
    },
    [ensureLoop, onShake, speedMode],
  );

  useImperativeHandle(ref, () => ({ emitForEvent, clear }), [emitForEvent, clear]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
      sizeRef.current = { width, height };
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    resize();

    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(resize);
      observer.observe(container);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  useEffect(() => {
    ensureKeyframesInjected();
    return () => {
      stopLoop();
      resetShakeTransform();
      for (const timer of popupTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      popupTimersRef.current.clear();
    };
  }, [resetShakeTransform, stopLoop]);

  return (
    <div
      ref={containerRef}
      className={className}
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 30,
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
        }}
      />
      {popups.map((item) => {
        const palette = FX_COLOR_HEX[item.color];
        const fontSize =
          item.emphasis === 'high' ? '0.95rem' : item.emphasis === 'medium' ? '0.82rem' : '0.72rem';
        return (
          <div
            key={item.id}
            style={{
              position: 'absolute',
              left: `${item.x}px`,
              top: `${item.y}px`,
              color: palette.glow,
              fontSize,
              fontWeight: 900,
              letterSpacing: '0.08em',
              whiteSpace: 'nowrap',
              textShadow: `0 0 12px ${palette.main}, 0 2px 4px rgba(0, 0, 0, 0.85)`,
              animation: `cc-fx-popup-rise ${POPUP_LIFETIME_MS}ms cubic-bezier(0.22, 1, 0.36, 1) forwards`,
              willChange: 'transform, opacity',
            }}
          >
            {item.text}
          </div>
        );
      })}
    </div>
  );
});
