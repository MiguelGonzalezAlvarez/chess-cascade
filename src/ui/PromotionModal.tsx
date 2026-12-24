import type { PendingPromotion, PieceKind } from '../core/types';
import { PIECE_UI_META } from './demoEncounters';
import { PieceIcon } from './pieces';

interface PromotionModalProps {
  readonly pending: PendingPromotion;
  readonly onSelect: (pieceKind: PieceKind) => void;
}

const MUTANT_HIGHLIGHTS: readonly PieceKind[] = ['crystal_queen', 'electric_knight', 'false_king'];

const ACCENT_BY_MUTANT: Partial<Record<PieceKind, string>> = {
  crystal_queen: '#67e8f9',
  electric_knight: '#facc15',
  false_king: '#fbbf24',
};

export function PromotionModal({ pending, onSelect }: PromotionModalProps) {
  const mutantOptions = MUTANT_HIGHLIGHTS.filter((k) => pending.options.includes(k));
  const fallbackOptions = pending.options.filter((k) => !MUTANT_HIGHLIGHTS.includes(k));
  const primaryOptions = mutantOptions.length > 0 ? mutantOptions : pending.options;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="promo-title">
      <div className="modal-card wide">
        <p className="modal-eyebrow">Coronación Mutante</p>
        <h2 id="promo-title" className="modal-title">
          Elige tu evolución
        </h2>
        <p className="modal-desc">
          Tu peón alcanzó la última fila. Selecciona una forma mutante para transformar su geometría
          en la batalla.
        </p>

        <div className="choice-grid">
          {primaryOptions.map((kind) => {
            const meta = PIECE_UI_META[kind];
            const accent = ACCENT_BY_MUTANT[kind] ?? '#38bdf8';
            return (
              <button
                key={kind}
                type="button"
                className="choice-card"
                onClick={() => onSelect(kind)}
              >
                <span className="accent-bar" style={{ background: accent }} />
                <div style={{ width: 62, height: 62, alignSelf: 'center', margin: '4px 0' }}>
                  <PieceIcon kind={kind} team="player" />
                </div>
                <h3>{meta.label}</h3>
                <p>{meta.shortDesc}</p>
              </button>
            );
          })}
        </div>

        {mutantOptions.length > 0 && fallbackOptions.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Clásica:</span>
            {fallbackOptions.map((kind) => (
              <button
                key={kind}
                type="button"
                className="btn btn-sm"
                onClick={() => onSelect(kind)}
              >
                {PIECE_UI_META[kind].label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
