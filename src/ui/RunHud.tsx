import {
  AlertTriangle,
  Crosshair,
  Eye,
  EyeOff,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getPieceById } from '../core';
import { toAlgebraic } from '../core/coords';
import type { EncounterDef, GameState } from '../core/types';
import { BOSS_CATALOG, MUTATION_CATALOG, PIECE_CATALOG } from '../data';
import type { ChainLogItem, SpeedMode } from './useEventPlayer';

interface RunHudLeftProps {
  readonly state: GameState;
  readonly encounter: EncounterDef;
  readonly roomIndex: number;
  readonly totalRooms: number;
}

export function RunHudLeft({ state, encounter, roomIndex, totalRooms }: RunHudLeftProps) {
  const movesTone =
    state.movesRemaining <= 2 ? 'rose' : state.movesRemaining <= 4 ? 'amber' : 'cyan';

  const objectiveLabel =
    state.roomObjective === 'eliminate_king' ? 'Eliminar Rey' : 'Limpiar tablero';

  return (
    <aside className="panel-stack hud-left" aria-label="Estado de la sala">
      <section className="card">
        <div className="card-title">
          <span>
            Acto {encounter.act} · Sala {roomIndex + 1}/{totalRooms}
          </span>
          <span className="pill pill-cyan">
            {state.config.cols}×{state.config.rows}
          </span>
        </div>
        <h2 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: 8 }}>{encounter.name}</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <span className={`pill ${encounter.isBoss ? 'pill-rose' : 'pill-emerald'}`}>
            <Crosshair size={11} aria-hidden="true" />
            {objectiveLabel}
          </span>
          {encounter.isBoss && (
            <span className="pill pill-amber">
              <AlertTriangle size={11} aria-hidden="true" />
              Jefe
            </span>
          )}
        </div>
      </section>

      <section className="card">
        <div className="card-title">
          <span>Recursos Tácticos</span>
          <span style={{ color: 'var(--text-dim)' }}>T{state.turn}</span>
        </div>
        <div className="stats-grid">
          <div className="stat-tile">
            <span className="stat-label">Movs.</span>
            <span className={`stat-value ${movesTone}`}>{state.movesRemaining}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Oro</span>
            <span className="stat-value amber">{state.gold}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Jaques</span>
            <span className="sr-only">
              {state.checkRewardsUsed} de {state.safety.maxCheckRewardsPerRoom} recompensas de jaque
              usadas
            </span>
            <div className="pip-row" aria-hidden="true">
              {Array.from({ length: state.safety.maxCheckRewardsPerRoom }, (_, idx) => ({
                slot: idx + 1,
                used: idx < state.checkRewardsUsed,
              })).map((pip) => (
                <span key={`chk-pip-${pip.slot}`} className={`pip${pip.used ? ' used' : ''}`} />
              ))}
            </div>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Cadena</span>
            <span className="stat-value emerald">{state.playerStats.maxChainLength}</span>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-title">
          <span>
            <Sparkles size={11} style={{ verticalAlign: -1, marginRight: 4 }} aria-hidden="true" />
            Mutaciones Activas
          </span>
          <span>{state.activeMutations.length}</span>
        </div>
        {state.activeMutations.length === 0 ? (
          <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
            Sin mutaciones equipadas aún. Supera salas para añadir sinergias geométricas.
          </p>
        ) : (
          <div className="mutation-list">
            {state.activeMutations.map((id) => {
              const meta = MUTATION_CATALOG[id as keyof typeof MUTATION_CATALOG];
              return (
                <div key={id} className="mutation-chip" title={meta?.description}>
                  <div>
                    <strong>{meta?.name ?? id}</strong>
                    {meta && <small>{meta.description}</small>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </aside>
  );
}

interface BossBannerProps {
  readonly state: GameState;
}

export function BossBanner({ state }: BossBannerProps) {
  if (state.activeBosses.length === 0) return null;
  return (
    <div className="boss-banner" role="note" aria-label="Modificador de jefe activo">
      <ShieldAlert size={18} color="#2dd4bf" style={{ flexShrink: 0 }} aria-hidden="true" />
      <div>
        {state.activeBosses.map((bossId) => {
          const meta = BOSS_CATALOG[bossId];
          return (
            <div key={bossId}>
              <strong>{meta.name}:</strong> {meta.description}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface ControlBarProps {
  readonly speed: SpeedMode;
  readonly onSpeedChange: (speed: SpeedMode) => void;
  readonly showThreats: boolean;
  readonly onToggleThreats: () => void;
  readonly canUndo: boolean;
  readonly onUndo: () => void;
  readonly onReset: () => void;
  readonly isMuted: boolean;
  readonly onToggleMute: () => void;
  readonly disabled: boolean;
}

export function ControlBar({
  speed,
  onSpeedChange,
  showThreats,
  onToggleThreats,
  canUndo,
  onUndo,
  onReset,
  isMuted,
  onToggleMute,
  disabled,
}: ControlBarProps) {
  const speeds: readonly { readonly value: SpeedMode; readonly label: string }[] = [
    { value: '1x', label: '1×' },
    { value: '2x', label: '2×' },
    { value: 'instant', label: 'Inst' },
  ];

  return (
    <div className="control-bar" role="toolbar" aria-label="Controles de partida">
      <fieldset className="segmented" aria-label="Velocidad de animación">
        {speeds.map((s) => (
          <button
            key={s.value}
            type="button"
            className={speed === s.value ? 'active' : ''}
            aria-pressed={speed === s.value}
            onClick={() => onSpeedChange(s.value)}
          >
            {s.label}
          </button>
        ))}
      </fieldset>

      <button
        type="button"
        className={`btn btn-sm${showThreats ? ' btn-danger-active' : ''}`}
        aria-pressed={showThreats}
        onClick={onToggleThreats}
        title="Mostrar u ocultar amenazas enemigas"
      >
        {showThreats ? (
          <Eye size={14} aria-hidden="true" />
        ) : (
          <EyeOff size={14} aria-hidden="true" />
        )}
        Amenazas
      </button>

      <button
        type="button"
        className="btn btn-sm"
        disabled={!canUndo || disabled}
        onClick={onUndo}
        title="Deshacer último turno"
      >
        <Undo2 size={14} aria-hidden="true" />
        Deshacer
      </button>

      <button type="button" className="btn btn-sm" onClick={onReset} title="Reiniciar sala actual">
        <RotateCcw size={14} aria-hidden="true" />
        Reiniciar
      </button>

      <button
        type="button"
        className={`btn btn-sm${isMuted ? '' : ' btn-active'}`}
        aria-pressed={isMuted}
        aria-label={isMuted ? 'Activar sonido' : 'Silenciar sonido'}
        onClick={onToggleMute}
      >
        {isMuted ? (
          <VolumeX size={14} aria-hidden="true" />
        ) : (
          <Volume2 size={14} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

interface RunHudRightProps {
  readonly state: GameState;
  readonly chainLog: readonly ChainLogItem[];
  readonly activeEventIndex: number;
  readonly isPlaying: boolean;
}

const INTENT_REASON_LABEL: Record<string, string> = {
  capture_king: 'Ataca al Rey',
  capture_piece: 'Captura',
  check: 'Da jaque',
  advance: 'Avanza',
  reposition: 'Reposiciona',
};

export function RunHudRight({ state, chainLog, activeEventIndex, isPlaying }: RunHudRightProps) {
  const intentPiece = state.enemyIntent
    ? getPieceById(state, state.enemyIntent.pieceId)
    : undefined;

  return (
    <aside className="panel-stack hud-right" aria-label="Información táctica y registro">
      <section className="card">
        <div className="card-title">
          <span>Intención Enemiga</span>
          <span className="pill pill-rose" style={{ padding: '2px 7px', fontSize: '0.62rem' }}>
            Próx. turno
          </span>
        </div>
        {state.enemyIntent && intentPiece ? (
          <div className="enemy-intent-box">
            <div>
              <strong>{PIECE_CATALOG[intentPiece.kind].name}</strong>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                {INTENT_REASON_LABEL[state.enemyIntent.reason] ?? state.enemyIntent.reason}
              </div>
            </div>
            <span style={{ color: 'var(--rose-bright)', fontWeight: 700 }}>
              {toAlgebraic(state.enemyIntent.move.from)} → {toAlgebraic(state.enemyIntent.move.to)}
            </span>
          </div>
        ) : (
          <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            Sin movimiento enemigo pendiente.
          </p>
        )}
      </section>

      <section className="card">
        <div className="card-title">
          <span>Cascada de Eventos</span>
          <span style={{ color: isPlaying ? 'var(--cyan)' : 'var(--text-dim)' }}>
            {isPlaying ? 'Reproduciendo' : `${chainLog.length}`}
          </span>
        </div>
        {chainLog.length === 0 ? (
          <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
            Pasa el ratón por una casilla legal para simular la trayectoria. Al mover verás cada
            evento aquí en orden.
          </p>
        ) : (
          <div className="chain-log" role="log" aria-live="polite" aria-label="Cola de eventos">
            {chainLog.map((item, idx) => (
              <div
                key={item.id}
                className={`chain-entry${isPlaying && idx === 0 && activeEventIndex >= 0 ? ' is-active' : ''}`}
              >
                <span className={`chain-tag tone-${item.tone}`}>{item.tag}</span>
                <span>{item.text}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-title">
          <span>Leyenda de Preview</span>
        </div>
        <div className="legend-grid">
          <div className="legend-item">
            <span className="legend-swatch" style={{ background: '#38bdf8' }} />
            Trayectoria
          </div>
          <div className="legend-item">
            <span className="legend-swatch" style={{ background: '#fbbf24' }} />
            Rebote / Pin
          </div>
          <div className="legend-item">
            <span className="legend-swatch" style={{ background: '#c084fc' }} />
            Rayos X
          </div>
          <div className="legend-item">
            <span className="legend-swatch" style={{ background: '#2dd4bf' }} />
            Portal
          </div>
          <div className="legend-item">
            <span className="legend-swatch" style={{ background: '#34d399' }} />
            Empuje
          </div>
          <div className="legend-item">
            <span className="legend-swatch" style={{ background: '#fb7185' }} />
            Captura / Amenaza
          </div>
        </div>
      </section>
    </aside>
  );
}
