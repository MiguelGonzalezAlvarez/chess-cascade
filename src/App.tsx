import { ArrowRight, Crown, Play, RotateCcw, Sparkles, Trophy, Zap } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyPromotion,
  computeThreatMap,
  detectPins,
  executeEnemyTurn,
  executeMove,
  getLegalMoves,
  simulateMove,
} from './core';
import { coordKey } from './core/coords';
import type { CandidateMove, Coord, GameState, PieceKind, RewardOption } from './core/types';
import { Board } from './ui/Board';
import { buildDemoState, DEMO_ENCOUNTERS, DEMO_REWARDS } from './ui/demoEncounters';
import {
  getMuteState,
  registerShakeHandler,
  subscribeMuteState,
  toggleMuteState,
} from './ui/fxBridge';
import { PromotionModal } from './ui/PromotionModal';
import { PieceIcon } from './ui/pieces';
import { RewardDraft } from './ui/RewardDraft';
import { BossBanner, ControlBar, RunHudLeft, RunHudRight } from './ui/RunHud';
import { useEventPlayer } from './ui/useEventPlayer';

type ScreenMode = 'title' | 'playing' | 'reward' | 'run_victory';

export function App() {
  const [screen, setScreen] = useState<ScreenMode>('title');
  const [roomIndex, setRoomIndex] = useState(0);
  const [activeMutations, setActiveMutations] = useState<readonly string[]>([]);
  const [carryGold, setCarryGold] = useState(10);
  const [gameState, setGameState] = useState<GameState>(() => buildDemoState(0));
  const [history, setHistory] = useState<readonly GameState[]>([]);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [hoveredDest, setHoveredDest] = useState<Coord | null>(null);
  const [showThreats, setShowThreats] = useState(true);
  const [isMuted, setIsMuted] = useState<boolean>(() => getMuteState());
  const [isShaking, setIsShaking] = useState(false);

  const shakeTimerRef = useRef<number | null>(null);
  const stateRef = useRef<GameState>(gameState);
  stateRef.current = gameState;

  const player = useEventPlayer('1x');
  const currentBundle = DEMO_ENCOUNTERS[roomIndex] ?? DEMO_ENCOUNTERS[0];
  const nextBundle = DEMO_ENCOUNTERS[roomIndex + 1];

  useEffect(() => {
    return subscribeMuteState(setIsMuted);
  }, []);

  useEffect(() => {
    return registerShakeHandler(() => {
      setIsShaking(true);
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
      }
      shakeTimerRef.current = window.setTimeout(() => {
        setIsShaking(false);
        shakeTimerRef.current = null;
      }, 240);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
      }
    };
  }, []);

  const legalMoves = useMemo(() => {
    if (!selectedPieceId || gameState.status !== 'playing' || player.isPlaying) return [];
    return getLegalMoves(gameState, selectedPieceId);
  }, [gameState, selectedPieceId, player.isPlaying]);

  const hoveredMove = useMemo(() => {
    if (!hoveredDest) return null;
    const key = coordKey(hoveredDest);
    return legalMoves.find((m) => coordKey(m.to) === key) ?? null;
  }, [hoveredDest, legalMoves]);

  // Pure dry-run preview simulation — guaranteed never to mutate gameState.
  const preview = useMemo(() => {
    if (!hoveredMove || gameState.status !== 'playing' || player.isPlaying) return null;
    try {
      return simulateMove(gameState, hoveredMove);
    } catch {
      return null;
    }
  }, [gameState, hoveredMove, player.isPlaying]);

  const enemyThreatMap = useMemo(() => computeThreatMap(gameState, 'enemy'), [gameState]);
  const pins = useMemo(() => detectPins(gameState, 'player'), [gameState]);

  const loadRoom = useCallback(
    (index: number, opts?: { readonly gold?: number; readonly mutations?: readonly string[] }) => {
      player.stop();
      player.clearLog();
      const nextGold = opts?.gold ?? carryGold;
      const nextMutations = opts?.mutations ?? activeMutations;
      const fresh = buildDemoState(index, {
        carryGold: nextGold,
        activeMutations: nextMutations,
      });
      setRoomIndex(index);
      setGameState(fresh);
      setHistory([]);
      setSelectedPieceId(null);
      setHoveredDest(null);
      setScreen('playing');
    },
    [activeMutations, carryGold, player],
  );

  const runEnemyTurnIfNeeded = useCallback(
    (afterPlayerState: GameState) => {
      if (afterPlayerState.status !== 'playing') {
        return;
      }
      const enemyResult = executeEnemyTurn(afterPlayerState);
      player.playQueue(enemyResult.events, () => {
        setGameState(enemyResult.state);
      });
    },
    [player],
  );

  const handleExecuteMove = useCallback(
    (move: CandidateMove) => {
      if (player.isPlaying || gameState.status !== 'playing') return;
      setHistory((prev) => [...prev, gameState]);
      setSelectedPieceId(null);
      setHoveredDest(null);

      const exec = executeMove(gameState, move);
      player.playQueue(exec.events, () => {
        setGameState(exec.state);
        if (exec.state.status === 'playing') {
          runEnemyTurnIfNeeded(exec.state);
        }
      });
    },
    [gameState, player, runEnemyTurnIfNeeded],
  );

  const handlePromotion = useCallback(
    (pieceKind: PieceKind) => {
      const pending = stateRef.current.pendingPromotion;
      if (!pending || player.isPlaying) return;
      const promoResult = applyPromotion(stateRef.current, pending.pieceId, pieceKind);
      player.playQueue(promoResult.events, () => {
        setGameState(promoResult.state);
        if (promoResult.state.status === 'playing') {
          runEnemyTurnIfNeeded(promoResult.state);
        }
      });
    },
    [player, runEnemyTurnIfNeeded],
  );

  const handleUndo = useCallback(() => {
    if (player.isPlaying || history.length === 0) return;
    const previous = history[history.length - 1];
    if (!previous) return;
    player.stop();
    setHistory((prev) => prev.slice(0, -1));
    setGameState(previous);
    setSelectedPieceId(null);
    setHoveredDest(null);
  }, [history, player]);

  const handleResetRoom = useCallback(() => {
    loadRoom(roomIndex, { gold: carryGold, mutations: activeMutations });
  }, [activeMutations, carryGold, loadRoom, roomIndex]);

  const handleRoomVictoryProceed = useCallback(() => {
    setCarryGold(gameState.gold);
    if (roomIndex + 1 < DEMO_ENCOUNTERS.length) {
      setScreen('reward');
    } else {
      setScreen('run_victory');
    }
  }, [gameState.gold, roomIndex]);

  const handlePickReward = useCallback(
    (option: RewardOption) => {
      let nextGold = Math.max(0, carryGold - option.cost);
      let nextMutations = activeMutations;
      if (option.kind === 'gold') {
        nextGold += option.amount;
      } else if (option.kind === 'mutation' && !nextMutations.includes(option.mutationId)) {
        nextMutations = [...nextMutations, option.mutationId];
      }
      setCarryGold(nextGold);
      setActiveMutations(nextMutations);
      loadRoom(roomIndex + 1, { gold: nextGold, mutations: nextMutations });
    },
    [activeMutations, carryGold, loadRoom, roomIndex],
  );

  const handleSkipReward = useCallback(() => {
    loadRoom(roomIndex + 1, { gold: carryGold, mutations: activeMutations });
  }, [activeMutations, carryGold, loadRoom, roomIndex]);

  if (!currentBundle) return null;

  const isLocked = player.isPlaying || gameState.status !== 'playing';

  return (
    <div className="app-root">
      {/* Slim sticky header */}
      <header className="topbar">
        <button
          type="button"
          className="brand"
          onClick={() => {
            player.stop();
            setScreen('title');
          }}
        >
          <span className="brand-mark" aria-hidden="true">
            <Crown size={16} color="#38bdf8" />
          </span>
          <span style={{ textAlign: 'left' }}>
            <span className="brand-title" style={{ display: 'block' }}>
              Chess Cascade
            </span>
            <span className="brand-sub" style={{ display: 'block' }}>
              Project Gambit
            </span>
          </span>
        </button>

        <div className="topbar-meta">
          <span className="pill pill-cyan pill-desktop-only">Motor Determinista</span>
          {screen === 'playing' && <span className="pill">{currentBundle.encounter.name}</span>}
        </div>
      </header>

      {/* Title Screen */}
      {screen === 'title' && (
        <main className="title-screen">
          <section className="title-card" aria-labelledby="title-heading">
            <div className="title-hero-icon" aria-hidden="true">
              <div style={{ width: 58, height: 58 }}>
                <PieceIcon kind="crystal_queen" team="player" />
              </div>
              <div style={{ width: 58, height: 58 }}>
                <PieceIcon kind="electric_knight" team="player" />
              </div>
              <div style={{ width: 58, height: 58 }}>
                <PieceIcon kind="king" team="enemy" material="volatile" />
              </div>
            </div>

            <p className="modal-eyebrow">Roguelike táctico de reacciones geométricas</p>
            <h1 id="title-heading" className="title-heading">
              Chess Cascade
            </h1>
            <p className="modal-desc" style={{ maxWidth: 480, margin: '0 auto' }}>
              Cada jugada dispara una cadena causal verificable. Simula rebotes, perforaciones,
              clavadas y amenazas antes de soltar la pieza.
            </p>

            <ul className="title-pitch">
              <li>
                <Sparkles
                  size={18}
                  color="#38bdf8"
                  style={{ flexShrink: 0, marginTop: 2 }}
                  aria-hidden="true"
                />
                <span>
                  <strong>Preview total en vivo:</strong> trayectorias, rebotes, rayos X, portales y
                  amenazas enemigas calculadas sin mutar el tablero.
                </span>
              </li>
              <li>
                <Zap
                  size={18}
                  color="#fbbf24"
                  style={{ flexShrink: 0, marginTop: 2 }}
                  aria-hidden="true"
                />
                <span>
                  <strong>Cadenas deterministas:</strong> una sola cola de eventos ordenados
                  controla la animación, la lógica y los topes de seguridad.
                </span>
              </li>
              <li>
                <Crown
                  size={18}
                  color="#34d399"
                  style={{ flexShrink: 0, marginTop: 2 }}
                  aria-hidden="true"
                />
                <span>
                  <strong>Coronación mutante y jefes:</strong> evoluciona peones en piezas
                  especiales y adapta tu estrategia a tableros dinámicos N×M.
                </span>
              </li>
            </ul>

            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => {
                setActiveMutations([]);
                setCarryGold(10);
                loadRoom(0, { gold: 10, mutations: [] });
              }}
            >
              <Play size={18} aria-hidden="true" />
              Jugar
            </button>

            <section className="title-rooms" aria-label="Elegir sala de demostración">
              {DEMO_ENCOUNTERS.map((bundle, idx) => (
                <button
                  key={bundle.encounter.id}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setActiveMutations([]);
                    setCarryGold(10);
                    loadRoom(idx, { gold: 10, mutations: [] });
                  }}
                >
                  {bundle.encounter.config.cols}×{bundle.encounter.config.rows} ·{' '}
                  {bundle.encounter.name}
                </button>
              ))}
            </section>
          </section>
        </main>
      )}

      {/* Active Game Screen */}
      {screen !== 'title' && (
        <main className="game-layout">
          <RunHudLeft
            state={gameState}
            encounter={currentBundle.encounter}
            roomIndex={roomIndex}
            totalRooms={DEMO_ENCOUNTERS.length}
          />

          <section className="board-column" aria-label="Tablero de juego">
            <BossBanner state={gameState} />

            <div className="event-banner-slot" aria-live="polite">
              {player.activeBanner ? (
                <div className={`event-banner tone-${player.activeBanner.tone}`}>
                  <span>{player.activeBanner.tag}</span>
                  <span style={{ opacity: 0.7 }}>·</span>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                    {player.activeBanner.text}
                  </span>
                </div>
              ) : (
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  {currentBundle.subtitle}
                </span>
              )}
            </div>

            <Board
              state={gameState}
              selectedPieceId={selectedPieceId}
              legalMoves={legalMoves}
              preview={preview}
              threatMap={enemyThreatMap}
              pins={pins}
              showThreats={showThreats}
              showEnemyIntent
              disabled={isLocked}
              isShaking={isShaking}
              highlights={player.highlights}
              onSelectPiece={(id) => {
                setSelectedPieceId(id);
                setHoveredDest(null);
              }}
              onHoverDest={setHoveredDest}
              onExecuteMove={handleExecuteMove}
            />

            <ControlBar
              speed={player.speed}
              onSpeedChange={player.setSpeed}
              showThreats={showThreats}
              onToggleThreats={() => setShowThreats((prev) => !prev)}
              canUndo={history.length > 0}
              onUndo={handleUndo}
              onReset={handleResetRoom}
              isMuted={isMuted}
              onToggleMute={() => toggleMuteState()}
              disabled={player.isPlaying}
            />
          </section>

          <RunHudRight
            state={gameState}
            chainLog={player.chainLog}
            activeEventIndex={player.activeEventIndex}
            isPlaying={player.isPlaying}
          />
        </main>
      )}

      {/* Mutant Promotion Modal */}
      {screen === 'playing' &&
        !player.isPlaying &&
        gameState.status === 'awaiting_promotion' &&
        gameState.pendingPromotion && (
          <PromotionModal pending={gameState.pendingPromotion} onSelect={handlePromotion} />
        )}

      {/* Room Victory Modal */}
      {screen === 'playing' && !player.isPlaying && gameState.status === 'victory' && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="victory-title"
        >
          <div className="modal-card">
            <p className="modal-eyebrow" style={{ color: 'var(--emerald)' }}>
              Sala completada
            </p>
            <h2 id="victory-title" className="modal-title">
              ¡Victoria táctica!
            </h2>
            <p className="modal-desc">
              Despejaste <strong>{currentBundle.encounter.name}</strong> en {gameState.turn}{' '}
              {gameState.turn === 1 ? 'turno' : 'turnos'}.
            </p>
            <div className="modal-stats">
              <div className="stat-tile">
                <span className="stat-label">Capturas</span>
                <span className="stat-value cyan">{gameState.playerStats.captures}</span>
              </div>
              <div className="stat-tile">
                <span className="stat-label">Jaques</span>
                <span className="stat-value amber">{gameState.playerStats.checksDelivered}</span>
              </div>
              <div className="stat-tile">
                <span className="stat-label">Cadena</span>
                <span className="stat-value emerald">{gameState.playerStats.maxChainLength}</span>
              </div>
              <div className="stat-tile">
                <span className="stat-label">Oro</span>
                <span className="stat-value amber">{gameState.gold}</span>
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={handleResetRoom}>
                <RotateCcw size={15} aria-hidden="true" />
                Repetir sala
              </button>
              <button type="button" className="btn btn-primary" onClick={handleRoomVictoryProceed}>
                {nextBundle ? 'Elegir recompensa' : 'Finalizar run'}
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Room Defeat Modal */}
      {screen === 'playing' && !player.isPlaying && gameState.status === 'defeat' && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="defeat-title"
        >
          <div className="modal-card">
            <p className="modal-eyebrow" style={{ color: 'var(--rose)' }}>
              Incursión caída
            </p>
            <h2 id="defeat-title" className="modal-title">
              Derrota táctica
            </h2>
            <p className="modal-desc">
              {gameState.movesRemaining <= 0
                ? 'Te quedaste sin movimientos antes de cumplir el objetivo de la sala.'
                : 'Tu rey cayó en combate. Reajusta tu apertura y vuelve a intentarlo.'}
            </p>
            <div className="modal-stats">
              <div className="stat-tile">
                <span className="stat-label">Capturas</span>
                <span className="stat-value cyan">{gameState.playerStats.captures}</span>
              </div>
              <div className="stat-tile">
                <span className="stat-label">Jaques</span>
                <span className="stat-value amber">{gameState.playerStats.checksDelivered}</span>
              </div>
              <div className="stat-tile">
                <span className="stat-label">Cadena</span>
                <span className="stat-value emerald">{gameState.playerStats.maxChainLength}</span>
              </div>
              <div className="stat-tile">
                <span className="stat-label">Oro</span>
                <span className="stat-value amber">{gameState.gold}</span>
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setScreen('title')}>
                Inicio
              </button>
              <button type="button" className="btn btn-primary" onClick={handleResetRoom}>
                <RotateCcw size={15} aria-hidden="true" />
                Reintentar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Between-room Reward Draft */}
      {screen === 'reward' && nextBundle && (
        <RewardDraft
          gold={carryGold}
          options={DEMO_REWARDS}
          nextRoomName={nextBundle.encounter.name}
          onPick={handlePickReward}
          onSkip={handleSkipReward}
        />
      )}

      {/* Run Victory Modal */}
      {screen === 'run_victory' && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="run-win-title"
        >
          <div className="modal-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <Trophy size={26} color="#facc15" aria-hidden="true" />
              <p className="modal-eyebrow" style={{ color: 'var(--gold)', marginBottom: 0 }}>
                Demo completada
              </p>
            </div>
            <h2 id="run-win-title" className="modal-title">
              ¡Dominaste todas las arenas!
            </h2>
            <p className="modal-desc">
              Has superado las salas de demostración de Chess Cascade con {carryGold} de oro y{' '}
              {activeMutations.length} mutaciones equipadas.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setScreen('title')}>
                Volver al inicio
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setActiveMutations([]);
                  setCarryGold(10);
                  loadRoom(0, { gold: 10, mutations: [] });
                }}
              >
                <Play size={15} aria-hidden="true" />
                Nueva partida
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
