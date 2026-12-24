import { useCallback, useEffect, useRef, useState } from 'react';
import { toAlgebraic } from '../core/coords';
import type { Coord, GameEvent } from '../core/types';
import { notifyFxEvent, notifyShakeEvent } from './fxBridge';

export type SpeedMode = '1x' | '2x' | 'instant';

export type EventTone = 'cyan' | 'amber' | 'violet' | 'rose' | 'emerald' | 'teal' | 'gold';

export interface ChainLogItem {
  readonly id: number;
  readonly tag: string;
  readonly text: string;
  readonly tone: EventTone;
  readonly type: GameEvent['type'];
}

export interface EventVisualHighlights {
  readonly targetCoords: readonly Coord[];
  readonly explosionCoords: readonly Coord[];
  readonly checkCoords: readonly Coord[];
  readonly bounceCoords: readonly Coord[];
}

const EMPTY_HIGHLIGHTS: EventVisualHighlights = {
  targetCoords: [],
  explosionCoords: [],
  checkCoords: [],
  bounceCoords: [],
};

export function describeGameEvent(event: GameEvent): {
  readonly tag: string;
  readonly text: string;
  readonly tone: EventTone;
} {
  switch (event.type) {
    case 'MOVE_STARTED':
      return {
        tag: event.team === 'player' ? 'MOVE' : 'ENEM',
        text: `${toAlgebraic(event.from)} → ${toAlgebraic(event.to)}`,
        tone: event.team === 'player' ? 'cyan' : 'rose',
      };
    case 'STEP':
      return {
        tag: 'STEP',
        text: `${toAlgebraic(event.from)} → ${toAlgebraic(event.to)}`,
        tone: 'cyan',
      };
    case 'BOUNCE':
      return {
        tag: 'BOUNCE',
        text: `Rebote #${event.bounceIndex} en ${toAlgebraic(event.at)}`,
        tone: 'amber',
      };
    case 'WRAP_AROUND':
      return {
        tag: 'PORTAL',
        text: `${toAlgebraic(event.from)} ⇄ ${toAlgebraic(event.to)}`,
        tone: 'teal',
      };
    case 'CAPTURE':
      return {
        tag: 'CAPTURA',
        text: `Impacto en ${toAlgebraic(event.at)}`,
        tone: 'rose',
      };
    case 'PIERCE':
      return {
        tag: 'PIERCE',
        text: `Rayos X en ${toAlgebraic(event.at)}`,
        tone: 'violet',
      };
    case 'PIN_DETECTED':
      return {
        tag: 'PIN!',
        text: `Clavada en línea (${event.pin.lineCoords.length})`,
        tone: 'amber',
      };
    case 'PIN_DETONATED':
      return {
        tag: 'PIN BOOM',
        text: `${event.affectedIds.length} piezas afectadas`,
        tone: 'rose',
      };
    case 'EXPLOSION':
      return {
        tag: 'EXPLOSION',
        text: `Onda en ${toAlgebraic(event.center)} (r=${event.radius})`,
        tone: 'rose',
      };
    case 'CHECK_TRIGGERED':
      return {
        tag: event.targetTeam === 'enemy' ? 'JAQUE!' : 'PELIGRO',
        text: event.targetTeam === 'enemy' ? 'Rey enemigo en jaque' : 'Tu rey está en jaque',
        tone: event.targetTeam === 'enemy' ? 'gold' : 'rose',
      };
    case 'CHECK_REWARD':
      return {
        tag: 'JAQUE +1!',
        text: `+${event.bonusMoves} mov · +${event.rewardGold} oro (${event.countUsed}/${event.maxAllowed})`,
        tone: 'gold',
      };
    case 'TILE_MODIFIED':
      return {
        tag: 'CASILLA',
        text: `${toAlgebraic(event.coord)} → ${event.nextKind}`,
        tone: 'emerald',
      };
    case 'TILE_TRIGGERED':
      return {
        tag: 'TILE',
        text: `${event.kind} en ${toAlgebraic(event.coord)}`,
        tone: 'emerald',
      };
    case 'PIECE_PUSHED':
      return {
        tag: 'PUSH',
        text: `${toAlgebraic(event.from)} → ${toAlgebraic(event.to)}`,
        tone: 'emerald',
      };
    case 'PIECE_DESTROYED':
      return {
        tag: 'BAJA',
        text: `${event.kind} destruida (${toAlgebraic(event.at)})`,
        tone: event.team === 'enemy' ? 'amber' : 'rose',
      };
    case 'GRAVITY_SLIDE':
      return {
        tag: 'GRAVEDAD',
        text: `${toAlgebraic(event.from)} → ${toAlgebraic(event.to)}`,
        tone: 'teal',
      };
    case 'MIRROR_SPAWN':
      return {
        tag: 'ESPEJO',
        text: `Eco en ${toAlgebraic(event.at)}`,
        tone: 'violet',
      };
    case 'PROMOTION_REQUIRED':
      return {
        tag: 'CORONA',
        text: `Elige mutante en ${toAlgebraic(event.at)}`,
        tone: 'gold',
      };
    case 'PROMOTION_APPLIED':
      return {
        tag: 'MUTACIÓN',
        text: `${event.fromKind} → ${event.toKind}`,
        tone: 'violet',
      };
    case 'ALTAR_CREATED':
      return {
        tag: 'ALTAR',
        text: `Consagrado en ${toAlgebraic(event.coord)}`,
        tone: 'violet',
      };
    case 'GOLD_EARNED':
      return {
        tag: 'ORO',
        text: `+${event.amount} oro (${event.totalGold})`,
        tone: 'gold',
      };
    case 'MUTATION_TRIGGERED':
      return {
        tag: 'SINERGIA',
        text: event.detail ?? event.mutationId,
        tone: 'violet',
      };
    case 'ENEMY_TURN_START':
      return {
        tag: 'RIVAL',
        text: `Turno enemigo #${event.turn}`,
        tone: 'rose',
      };
    case 'ENEMY_MOVE':
      return {
        tag: 'RIVAL',
        text: `${toAlgebraic(event.from)} → ${toAlgebraic(event.to)}`,
        tone: 'rose',
      };
    case 'CHAIN_CAP_REACHED':
      return {
        tag: 'LÍMITE',
        text: `Tope de cadena (${event.limit}: ${event.value})`,
        tone: 'amber',
      };
    case 'VICTORY':
      return {
        tag: 'VICTORIA',
        text: `Sala superada en turno ${event.turn}`,
        tone: 'emerald',
      };
    case 'DEFEAT':
      return {
        tag: 'DERROTA',
        text: event.reason === 'king_lost' ? 'Rey perdido' : 'Sin movimientos',
        tone: 'rose',
      };
  }
}

function getBaseDelayMs(event: GameEvent): number {
  switch (event.type) {
    case 'STEP':
      return 85;
    case 'MOVE_STARTED':
      return 150;
    case 'BOUNCE':
    case 'WRAP_AROUND':
    case 'PIERCE':
      return 210;
    case 'CAPTURE':
    case 'PIECE_DESTROYED':
      return 240;
    case 'EXPLOSION':
    case 'PIN_DETONATED':
    case 'CHECK_TRIGGERED':
    case 'CHECK_REWARD':
      return 320;
    case 'ENEMY_TURN_START':
      return 140;
    case 'GOLD_EARNED':
      return 120;
    case 'VICTORY':
    case 'DEFEAT':
      return 300;
    default:
      return 170;
  }
}

/**
 * Progressive combo acceleration curve: consecutive events inside long chains
 * tighten smoothly down to 45% duration while staying readable.
 */
function computeEventDelay(event: GameEvent, chainIndex: number, speed: SpeedMode): number {
  if (speed === 'instant') return 0;
  const speedMultiplier = speed === '2x' ? 0.52 : 1;
  const acceleration = Math.max(0.45, 1 - chainIndex * 0.045);
  return Math.max(35, Math.round(getBaseDelayMs(event) * speedMultiplier * acceleration));
}

function highlightsForEvent(event: GameEvent): EventVisualHighlights {
  switch (event.type) {
    case 'MOVE_STARTED':
    case 'ENEMY_MOVE':
      return { ...EMPTY_HIGHLIGHTS, targetCoords: [event.from, event.to] };
    case 'STEP':
      return { ...EMPTY_HIGHLIGHTS, targetCoords: [event.to] };
    case 'BOUNCE':
      return { ...EMPTY_HIGHLIGHTS, bounceCoords: [event.at] };
    case 'WRAP_AROUND':
      return { ...EMPTY_HIGHLIGHTS, bounceCoords: [event.from, event.to] };
    case 'CAPTURE':
    case 'PIERCE':
    case 'PIECE_DESTROYED':
      return { ...EMPTY_HIGHLIGHTS, explosionCoords: [event.at] };
    case 'EXPLOSION':
      return { ...EMPTY_HIGHLIGHTS, explosionCoords: [event.center, ...event.coords] };
    case 'PIN_DETONATED':
      return { ...EMPTY_HIGHLIGHTS, explosionCoords: event.pin.lineCoords };
    case 'CHECK_TRIGGERED':
      return { ...EMPTY_HIGHLIGHTS, checkCoords: [] };
    case 'TILE_TRIGGERED':
    case 'TILE_MODIFIED':
    case 'ALTAR_CREATED':
      return { ...EMPTY_HIGHLIGHTS, targetCoords: [event.coord] };
    case 'PIECE_PUSHED':
    case 'GRAVITY_SLIDE':
      return { ...EMPTY_HIGHLIGHTS, targetCoords: [event.from, event.to] };
    default:
      return EMPTY_HIGHLIGHTS;
  }
}

function shouldShakeForEvent(event: GameEvent): boolean {
  return (
    event.type === 'EXPLOSION' ||
    event.type === 'PIN_DETONATED' ||
    event.type === 'CAPTURE' ||
    event.type === 'CHECK_TRIGGERED'
  );
}

export interface UseEventPlayerResult {
  readonly isPlaying: boolean;
  readonly activeEvent: GameEvent | null;
  readonly activeBanner: {
    readonly tag: string;
    readonly text: string;
    readonly tone: EventTone;
  } | null;
  readonly activeEventIndex: number;
  readonly totalEvents: number;
  readonly chainLog: readonly ChainLogItem[];
  readonly highlights: EventVisualHighlights;
  readonly speed: SpeedMode;
  readonly setSpeed: (speed: SpeedMode) => void;
  readonly playQueue: (events: readonly GameEvent[], onComplete: () => void) => void;
  readonly stop: () => void;
  readonly clearLog: () => void;
}

export function useEventPlayer(initialSpeed: SpeedMode = '1x'): UseEventPlayerResult {
  const [speed, setSpeedState] = useState<SpeedMode>(initialSpeed);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeEvent, setActiveEvent] = useState<GameEvent | null>(null);
  const [activeEventIndex, setActiveEventIndex] = useState(-1);
  const [totalEvents, setTotalEvents] = useState(0);
  const [chainLog, setChainLog] = useState<readonly ChainLogItem[]>([]);
  const [highlights, setHighlights] = useState<EventVisualHighlights>(EMPTY_HIGHLIGHTS);

  const timerRef = useRef<number | null>(null);
  const runTokenRef = useRef(0);
  const nextLogIdRef = useRef(1);
  const speedRef = useRef<SpeedMode>(initialSpeed);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const setSpeed = useCallback((next: SpeedMode) => {
    speedRef.current = next;
    setSpeedState(next);
  }, []);

  const stop = useCallback(() => {
    runTokenRef.current += 1;
    clearTimer();
    setIsPlaying(false);
    setActiveEvent(null);
    setActiveEventIndex(-1);
    setTotalEvents(0);
    setHighlights(EMPTY_HIGHLIGHTS);
  }, [clearTimer]);

  const clearLog = useCallback(() => {
    setChainLog([]);
  }, []);

  useEffect(() => {
    return () => {
      runTokenRef.current += 1;
      clearTimer();
    };
  }, [clearTimer]);

  const pushLogEntries = useCallback((entries: readonly GameEvent[]) => {
    if (entries.length === 0) return;
    setChainLog((prev) => {
      const appended: ChainLogItem[] = entries.map((ev) => {
        const desc = describeGameEvent(ev);
        const item: ChainLogItem = {
          id: nextLogIdRef.current,
          tag: desc.tag,
          text: desc.text,
          tone: desc.tone,
          type: ev.type,
        };
        nextLogIdRef.current += 1;
        return item;
      });
      return [...appended.reverse(), ...prev].slice(0, 28);
    });
  }, []);

  const playQueue = useCallback(
    (events: readonly GameEvent[], onComplete: () => void) => {
      clearTimer();
      const token = runTokenRef.current + 1;
      runTokenRef.current = token;

      if (events.length === 0) {
        setIsPlaying(false);
        setActiveEvent(null);
        setActiveEventIndex(-1);
        setTotalEvents(0);
        setHighlights(EMPTY_HIGHLIGHTS);
        onComplete();
        return;
      }

      if (speedRef.current === 'instant') {
        events.forEach((ev, idx) => {
          notifyFxEvent(ev, idx, events.length);
        });
        pushLogEntries(events);
        const last = events[events.length - 1] ?? null;
        if (last && shouldShakeForEvent(last)) {
          notifyShakeEvent(last);
        }
        setIsPlaying(false);
        setActiveEvent(last);
        setActiveEventIndex(events.length - 1);
        setTotalEvents(events.length);
        setHighlights(EMPTY_HIGHLIGHTS);
        // Briefly clear the instant banner if no follow-up queue supersedes this token.
        timerRef.current = window.setTimeout(() => {
          if (runTokenRef.current === token) {
            setActiveEvent(null);
            setActiveEventIndex(-1);
          }
        }, 700);
        onComplete();
        return;
      }

      setIsPlaying(true);
      setTotalEvents(events.length);

      const step = (idx: number) => {
        if (runTokenRef.current !== token) return;
        const event = events[idx];
        if (!event) {
          setIsPlaying(false);
          setActiveEvent(null);
          setActiveEventIndex(-1);
          setHighlights(EMPTY_HIGHLIGHTS);
          onComplete();
          return;
        }

        setActiveEvent(event);
        setActiveEventIndex(idx);
        setHighlights(highlightsForEvent(event));
        pushLogEntries([event]);
        notifyFxEvent(event, idx, events.length);
        if (shouldShakeForEvent(event)) {
          notifyShakeEvent(event);
        }

        const delay = computeEventDelay(event, idx, speedRef.current);
        timerRef.current = window.setTimeout(() => {
          step(idx + 1);
        }, delay);
      };

      step(0);
    },
    [clearTimer, pushLogEntries],
  );

  const activeBanner = activeEvent ? describeGameEvent(activeEvent) : null;

  return {
    isPlaying,
    activeEvent,
    activeBanner,
    activeEventIndex,
    totalEvents,
    chainLog,
    highlights,
    speed,
    setSpeed,
    playQueue,
    stop,
    clearLog,
  };
}
