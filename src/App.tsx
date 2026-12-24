import {
  ArrowRight,
  Crown,
  FlaskConical,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isMuted as isSynthMuted, setMuted as setSynthMuted, unlockAudio } from './audio/synth';
import {
  advanceToNextRoom,
  applyPromotion,
  applyReward,
  completeRoom,
  computeEnemyTurn,
  computeThreatMap,
  createRun,
  detectPins,
  executeEnemyTurn,
  executeMove,
  generateRewardOptions,
  getCurrentEncounter,
  getLegalMoves,
  loadRoomGameState,
  ROOMS_PER_ACT,
  simulateMove,
  TOTAL_ACTS,
} from './core';
import { coordKey } from './core/coords';
import type {
  CandidateMove,
  Coord,
  EncounterDef,
  GameState,
  PieceKind,
  RewardOption,
  RunState,
} from './core/types';
import { Board } from './ui/Board';
import { buildDemoState, DEMO_ENCOUNTERS, DEMO_REWARDS } from './ui/demoEncounters';
import type { FxLayerHandle } from './ui/fx';
import {
  registerFxHandler,
  registerMuteSink,
  setMuteState,
  subscribeMuteState,
  toggleMuteState,
} from './ui/fxBridge';
import { PromotionModal } from './ui/PromotionModal';
import { PieceIcon } from './ui/pieces';
import { RewardDraft } from './ui/RewardDraft';
import { BossBanner, ControlBar, RunHudLeft, RunHudRight } from './ui/RunHud';
import { useEventPlayer } from './ui/useEventPlayer';

type ScreenMode = 'title' | 'playing' | 'reward' | 'run_victory';
type PlayMode = 'campaign' | 'lab';

const DEFAULT_SHOWCASE_MUTATIONS: readonly string[] = ['billiard', 'xray', 'pin_bomb'];

function withEnemyIntent(state: GameState): GameState {
  if (state.status !== 'playing') return state;
  return { ...state, enemyIntent: computeEnemyTurn(state) };
}

function makeFreshSeed(): number {
  const perfNow = typeof performance !== 'undefined' ? Math.floor(performance.now() * 1000) : 0;
  return (Date.now() ^ perfNow) >>> 0 || 202601;
}

export function App() {
  const [screen, setScreen] = useState<ScreenMode>('title');
  const [playMode, setPlayMode] = useState<PlayMode>('campaign');
  const [runState, setRunState] = useState<RunState>(() => createRun(202601));
  const [rewardOptions, setRewardOptions] = useState<readonly RewardOption[]>([]);

  // Lab / Showcase mode state
  const [labIndex, setLabIndex] = useState(0);
  const [labMutations, setLabMutations] = useState<readonly string[]>(DEFAULT_SHOWCASE_MUTATIONS);
  const [labGold, setLabGold] = useState(15);

  const [gameState, setGameState] = useState<GameState>(() =>
    withEnemyIntent(loadRoomGameState(createRun(202601))),
  );
  const [history, setHistory] = useState<readonly GameState[]>([]);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [hoveredDest, setHoveredDest] = useState<Coord | null>(null);
  const [showThreats, setShowThreats] = useState(true);
  const [isMuted, setIsMuted] = useState<boolean>(() => isSynthMuted());

  const fxRef = useRef<FxLayerHandle | null>(null);
  const stateRef = useRef<GameState>(gameState);
  stateRef.current = gameState;

  const player = useEventPlayer('1x');

  // Wire Web Audio mute sink and unlock audio on first user gesture.
  useEffect(() => {
    setMuteState(isSynthMuted());
    registerMuteSink(setSynthMuted);
    const unsubscribeMute = subscribeMuteState(setIsMuted);

    const handleUnlock = () => {
      unlockAudio();
    };
    window.addEventListener('pointerdown', handleUnlock, { once: true, passive: true });
    window.addEventListener('keydown', handleUnlock, { once: true, passive: true });

    return () => {
      registerMuteSink(null);
      unsubscribeMute();
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  // Wire M6 FxLayer (Web Audio ascending pitch + Canvas particles + popups + shake).
  useEffect(() => {
    return registerFxHandler((event, chainIndex, total) => {
      const fx = fxRef.current;
      if (!fx) return;
      const { cols, rows } = stateRef.current.config;
      const shell = document.querySelector('.board-grid-shell');
      const rect = shell?.getBoundingClientRect();
      const width = rect?.width ?? 420;
      const height = rect?.height ?? 420;
      fx.emitForEvent(event, chainIndex, total, (coord) => ({
        x: ((coord.col + 0.5) / cols) * width,
        y: ((rows - 1 - coord.row + 0.5) / rows) * height,
      }));
    });
  }, []);

  const currentEncounter: EncounterDef | null = useMemo(() => {
    if (playMode === 'lab') {
      return (DEMO_ENCOUNTERS[labIndex] ?? DEMO_ENCOUNTERS[0])?.encounter ?? null;
    }
    try {
      return getCurrentEncounter(runState);
    } catch {
      return null;
    }
  }, [playMode, labIndex, runState]);

  const currentSubtitle = useMemo(() => {
    if (playMode === 'lab') {
      return (
        (DEMO_ENCOUNTERS[labIndex] ?? DEMO_ENCOUNTERS[0])?.subtitle ??
        'Laboratorio de sinergias geométricas.'
      );
    }
    if (!currentEncounter) return '';
    return currentEncounter.isBoss
      ? 'Sala de Jefe · Adapta tu geometría a la física de la arena.'
      : `Acto ${currentEncounter.act} · Completa el objetivo en ${currentEncounter.moveLimit} movimientos.`;
  }, [playMode, labIndex, currentEncounter]);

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
    } catch (err) {
      if (import.meta.env.DEV) {
        console.warn('simulateMove preview error:', err);
      }
      return null;
    }
  }, [gameState, hoveredMove, player.isPlaying]);

  const enemyThreatMap = useMemo(() => computeThreatMap(gameState, 'enemy'), [gameState]);
  const pins = useMemo(() => detectPins(gameState, 'player'), [gameState]);

  const resetBoardUi = useCallback(() => {
    fxRef.current?.clear();
    setHistory([]);
    setSelectedPieceId(null);
    setHoveredDest(null);
  }, []);

  const startCampaign = useCallback(
    (seed = makeFreshSeed()) => {
      player.stop();
      player.clearLog();
      resetBoardUi();
      const freshRun = createRun(seed, { startingGold: 10 });
      const freshGame = withEnemyIntent(loadRoomGameState(freshRun));
      setPlayMode('campaign');
      setRunState(freshRun);
      setRewardOptions([]);
      setGameState(freshGame);
      setScreen('playing');
    },
    [player, resetBoardUi],
  );

  const loadLabRoom = useCallback(
    (index: number, opts?: { readonly gold?: number; readonly mutations?: readonly string[] }) => {
      player.stop();
      player.clearLog();
      resetBoardUi();
      const nextGold = opts?.gold ?? labGold;
      const nextMutations = opts?.mutations ?? labMutations;
      const fresh = buildDemoState(index, {
        carryGold: nextGold,
        activeMutations: nextMutations,
      });
      setPlayMode('lab');
      setLabIndex(index);
      setLabGold(nextGold);
      setLabMutations(nextMutations);
      setGameState(fresh);
      setScreen('playing');
    },
    [labGold, labMutations, player, resetBoardUi],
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
      unlockAudio();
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
    fxRef.current?.clear();
    setHistory((prev) => prev.slice(0, -1));
    setGameState(previous);
    setSelectedPieceId(null);
    setHoveredDest(null);
  }, [history, player]);

  const handleResetRoom = useCallback(() => {
    if (playMode === 'lab') {
      loadLabRoom(labIndex, { gold: labGold, mutations: labMutations });
      return;
    }
    player.stop();
    player.clearLog();
    resetBoardUi();
    const restarted = withEnemyIntent(loadRoomGameState(runState));
    setGameState(restarted);
    setScreen('playing');
  }, [playMode, labIndex, labGold, labMutations, loadLabRoom, player, resetBoardUi, runState]);

  const handleRoomVictoryProceed = useCallback(() => {
    if (playMode === 'lab') {
      setLabGold(gameState.gold);
      if (labIndex + 1 < DEMO_ENCOUNTERS.length) {
        setRewardOptions(DEMO_REWARDS);
        setScreen('reward');
      } else {
        setScreen('run_victory');
      }
      return;
    }

    const completed = completeRoom(runState, gameState);
    setRunState(completed);
    if (completed.status === 'victory') {
      setScreen('run_victory');
      return;
    }
    const options = generateRewardOptions(completed);
    setRewardOptions(options);
    setScreen('reward');
  }, [playMode, gameState, labIndex, runState]);

  const handlePickReward = useCallback(
    (option: RewardOption) => {
      if (playMode === 'lab') {
        let nextGold = Math.max(0, labGold - option.cost);
        let nextMutations = labMutations;
        if (option.kind === 'gold') {
          nextGold += option.amount;
        } else if (option.kind === 'mutation' && !nextMutations.includes(option.mutationId)) {
          nextMutations = [...nextMutations, option.mutationId];
        }
        loadLabRoom(labIndex + 1, { gold: nextGold, mutations: nextMutations });
        return;
      }

      const rewarded = applyReward(runState, option.id, rewardOptions);
      const advanced = advanceToNextRoom(rewarded);
      player.stop();
      player.clearLog();
      resetBoardUi();
      setRunState(advanced);
      setRewardOptions([]);
      setGameState(withEnemyIntent(loadRoomGameState(advanced)));
      setScreen('playing');
    },
    [
      playMode,
      labGold,
      labMutations,
      labIndex,
      loadLabRoom,
      runState,
      rewardOptions,
      player,
      resetBoardUi,
    ],
  );

  const handleSkipReward = useCallback(() => {
    if (playMode === 'lab') {
      loadLabRoom(labIndex + 1, { gold: labGold, mutations: labMutations });
      return;
    }
    const advanced = advanceToNextRoom(runState);
    player.stop();
    player.clearLog();
    resetBoardUi();
    setRunState(advanced);
    setRewardOptions([]);
    setGameState(withEnemyIntent(loadRoomGameState(advanced)));
    setScreen('playing');
  }, [playMode, labGold, labMutations, labIndex, loadLabRoom, runState, player, resetBoardUi]);

  const nextRoomName = useMemo(() => {
    if (playMode === 'lab') {
      return DEMO_ENCOUNTERS[labIndex + 1]?.encounter.name ?? 'Siguiente arena';
    }
    return `Acto ${runState.act} · Próxima sala`;
  }, [playMode, labIndex, runState.act]);

  if (!currentEncounter) return null;

  const isLocked = player.isPlaying || gameState.status !== 'playing';
  const totalRoomsInHud = playMode === 'lab' ? DEMO_ENCOUNTERS.length : TOTAL_ACTS * ROOMS_PER_ACT;
  const roomIndexInHud =
    playMode === 'lab' ? labIndex : (runState.act - 1) * ROOMS_PER_ACT + runState.roomIndex;

  return (
    <div className="app-root">
      {/* Slim sticky header */}
      <header className="topbar">
        <button
          type="button"
          className="brand"
          onClick={() => {
            player.stop();
            fxRef.current?.clear();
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
          {playMode === 'campaign' && screen !== 'title' && (
            <span className="pill pill-cyan pill-desktop-only">Seed #{runState.seed}</span>
          )}
          {playMode === 'lab' && screen !== 'title' && (
            <span className="pill pill-amber pill-desktop-only">Laboratorio</span>
          )}
          {screen === 'playing' && <span className="pill">{currentEncounter.name}</span>}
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
                  <strong>Sinergias + audio procedural:</strong> Billar, Rayos X, Clavada Explosiva
                  y sintetizador Web Audio ascendente por combo.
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
                  <strong>Campaña de 3 Actos:</strong> coronación mutante, draft entre salas y jefes
                  con física de arena (gravedad, toroidal y espejo).
                </span>
              </li>
            </ul>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => startCampaign()}
              >
                <Play size={18} aria-hidden="true" />
                Nueva Run
              </button>
              <button
                type="button"
                className="btn btn-lg"
                onClick={() => loadLabRoom(0, { gold: 15, mutations: DEFAULT_SHOWCASE_MUTATIONS })}
              >
                <FlaskConical size={18} aria-hidden="true" />
                Laboratorio
              </button>
            </div>

            <section className="title-rooms" aria-label="Elegir arena de laboratorio">
              {DEMO_ENCOUNTERS.map((bundle, idx) => (
                <button
                  key={bundle.encounter.id}
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    loadLabRoom(idx, { gold: 15, mutations: DEFAULT_SHOWCASE_MUTATIONS })
                  }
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
            encounter={currentEncounter}
            roomIndex={roomIndexInHud}
            totalRooms={totalRoomsInHud}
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
                  {currentSubtitle}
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
              isShaking={false}
              highlights={player.highlights}
              fxRef={fxRef}
              speedMode={player.speed}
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
              Despejaste <strong>{currentEncounter.name}</strong> en {gameState.turn}{' '}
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
                {playMode === 'lab' && labIndex + 1 >= DEMO_ENCOUNTERS.length
                  ? 'Finalizar laboratorio'
                  : 'Elegir recompensa'}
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
      {screen === 'reward' && (
        <RewardDraft
          gold={playMode === 'lab' ? labGold : runState.gold}
          options={rewardOptions}
          nextRoomName={nextRoomName}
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
                {playMode === 'lab' ? 'Laboratorio completado' : 'Campaña completada'}
              </p>
            </div>
            <h2 id="run-win-title" className="modal-title">
              ¡Dominaste todas las arenas!
            </h2>
            <p className="modal-desc">
              Has superado {playMode === 'lab' ? 'todas las salas de demostración' : 'los 3 actos'}{' '}
              de Chess Cascade con {playMode === 'lab' ? labGold : runState.gold} de oro y{' '}
              {(playMode === 'lab' ? labMutations : runState.activeMutations).length} mutaciones
              equipadas.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setScreen('title')}>
                Volver al inicio
              </button>
              <button type="button" className="btn btn-primary" onClick={() => startCampaign()}>
                <Play size={15} aria-hidden="true" />
                Nueva Run
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
