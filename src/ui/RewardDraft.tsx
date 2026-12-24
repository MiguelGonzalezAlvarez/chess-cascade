import { Coins, Shield, Sparkles, UserPlus } from 'lucide-react';
import type { RewardOption } from '../core/types';

interface RewardDraftProps {
  readonly gold: number;
  readonly options: readonly RewardOption[];
  readonly nextRoomName: string;
  readonly onPick: (option: RewardOption) => void;
  readonly onSkip: () => void;
}

function RewardIcon({ kind }: { readonly kind: RewardOption['kind'] }) {
  switch (kind) {
    case 'mutation':
      return <Sparkles size={22} color="#c084fc" aria-hidden="true" />;
    case 'piece_upgrade':
      return <Shield size={22} color="#38bdf8" aria-hidden="true" />;
    case 'recruit':
      return <UserPlus size={22} color="#34d399" aria-hidden="true" />;
    case 'gold':
      return <Coins size={22} color="#facc15" aria-hidden="true" />;
  }
}

function accentForKind(kind: RewardOption['kind']): string {
  switch (kind) {
    case 'mutation':
      return '#c084fc';
    case 'piece_upgrade':
      return '#38bdf8';
    case 'recruit':
      return '#34d399';
    case 'gold':
      return '#facc15';
  }
}

export function RewardDraft({ gold, options, nextRoomName, onPick, onSkip }: RewardDraftProps) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="reward-title">
      <div className="modal-card wide">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <p className="modal-eyebrow" style={{ marginBottom: 0 }}>
            Sala despejada · Recompensa
          </p>
          <span className="pill pill-amber">
            <Coins size={12} aria-hidden="true" />
            {gold} oro
          </span>
        </div>
        <h2 id="reward-title" className="modal-title" style={{ marginTop: 6 }}>
          Elige una mejora táctica
        </h2>
        <p className="modal-desc">
          Prepara tu escuadrón antes de entrar en <strong>{nextRoomName}</strong>.
        </p>

        <div className="choice-grid">
          {options.map((opt) => {
            const cantAfford = opt.cost > gold;
            return (
              <button
                key={opt.id}
                type="button"
                className="choice-card"
                disabled={cantAfford}
                onClick={() => onPick(opt)}
              >
                <span className="accent-bar" style={{ background: accentForKind(opt.kind) }} />
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                  }}
                >
                  <RewardIcon kind={opt.kind} />
                  <span className="pill" style={{ fontSize: '0.64rem' }}>
                    {opt.cost > 0 ? `${opt.cost} oro` : 'Gratis'}
                  </span>
                </div>
                <h3>{opt.label}</h3>
                <p>{opt.description}</p>
              </button>
            );
          })}
        </div>

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onSkip}>
            Omitir y continuar
          </button>
        </div>
      </div>
    </div>
  );
}
