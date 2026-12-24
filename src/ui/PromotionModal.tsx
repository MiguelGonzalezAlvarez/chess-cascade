import { getPromotionOptions } from '../core';
import type { PendingPromotion, PieceKind } from '../core/types';
import { PIECE_UI_META } from './demoEncounters';
import { PieceIcon } from './pieces';

interface PromotionModalProps {
  readonly pending: PendingPromotion;
  readonly onSelect: (pieceKind: PieceKind) => void;
}

const ACCENT_BY_MUTANT: Partial<Record<PieceKind, string>> = {
  crystal_queen: '#67e8f9',
  electric_knight: '#facc15',
  false_king: '#fbbf24',
};

export function PromotionModal({ pending, onSelect }: PromotionModalProps) {
  const catalogMutants = getPromotionOptions().filter((opt) => pending.options.includes(opt.kind));
  const mutantKinds = new Set<PieceKind>(catalogMutants.map((m) => m.kind));
  const fallbackOptions = pending.options.filter((k) => !mutantKinds.has(k));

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
          {catalogMutants.map((opt) => {
            const accent = ACCENT_BY_MUTANT[opt.kind] ?? '#38bdf8';
            return (
              <button
                key={opt.kind}
                type="button"
                className="choice-card"
                onClick={() => onSelect(opt.kind)}
              >
                <span className="accent-bar" style={{ background: accent }} />
                <div style={{ width: 62, height: 62, alignSelf: 'center', margin: '4px 0' }}>
                  <PieceIcon kind={opt.kind} team="player" />
                </div>
                <h3>{opt.name}</h3>
                <p>{opt.effectTag}</p>
              </button>
            );
          })}
        </div>

        {catalogMutants.length > 0 && fallbackOptions.length > 0 && (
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
