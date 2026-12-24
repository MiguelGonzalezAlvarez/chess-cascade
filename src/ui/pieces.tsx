import type { PieceKind, PieceMaterial, Team } from '../core/types';

interface PieceIconProps {
  readonly kind: PieceKind;
  readonly team: Team;
  readonly material?: PieceMaterial;
  readonly hp?: number;
  readonly maxHp?: number;
  readonly size?: number | string;
  readonly className?: string;
}

interface Palette {
  readonly fill: string;
  readonly fillDark: string;
  readonly highlight: string;
  readonly stroke: string;
  readonly accent: string;
  readonly glow: string;
}

function getPalette(team: Team, material: PieceMaterial = 'normal'): Palette {
  const base: Palette =
    team === 'player'
      ? {
          fill: '#38bdf8',
          fillDark: '#0369a1',
          highlight: '#e0f2fe',
          stroke: '#082f49',
          accent: '#34d399',
          glow: 'rgba(56, 189, 248, 0.45)',
        }
      : {
          fill: '#fb7185',
          fillDark: '#9f1239',
          highlight: '#ffe4e6',
          stroke: '#4c0519',
          accent: '#fbbf24',
          glow: 'rgba(251, 113, 133, 0.45)',
        };

  if (material === 'golden') {
    return {
      ...base,
      stroke: '#facc15',
      accent: '#fde047',
      glow: 'rgba(250, 204, 21, 0.55)',
    };
  }
  if (material === 'reinforced') {
    return {
      ...base,
      stroke: '#e2e8f0',
      accent: '#94a3b8',
    };
  }
  if (material === 'volatile') {
    return {
      ...base,
      stroke: '#fb923c',
      accent: '#f97316',
      glow: 'rgba(249, 115, 22, 0.55)',
    };
  }
  return base;
}

function PieceGeometry({ kind, palette }: { readonly kind: PieceKind; readonly palette: Palette }) {
  const { fill, fillDark, highlight, stroke, accent } = palette;

  switch (kind) {
    case 'king':
      return (
        <g stroke={stroke} strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
          {/* Cross finial */}
          <path d="M50 11 V26 M42.5 18 H57.5" stroke={highlight} strokeWidth="4.4" />
          <path d="M50 11 V26 M42.5 18 H57.5" stroke={stroke} strokeWidth="1.6" />
          {/* Crown body */}
          <polygon points="24,42 36,30 50,38 64,30 76,42 68,69 32,69" fill={fill} />
          <polygon
            points="50,38 64,30 76,42 68,69 50,69"
            fill={fillDark}
            stroke="none"
            opacity="0.6"
          />
          <polygon points="36,30 50,38 45,56 32,56" fill={highlight} stroke="none" opacity="0.32" />
          <polygon points="24,42 36,30 50,38 64,30 76,42 68,69 32,69" fill="none" />
          {/* Visor band */}
          <rect
            x="33"
            y="55"
            width="34"
            height="5"
            rx="2"
            fill={highlight}
            stroke="none"
            opacity="0.85"
          />
          {/* Base plinth */}
          <polygon points="24,78 29,69 71,69 76,78 72,85 28,85" fill={fillDark} />
          <line
            x1="30"
            y1="73"
            x2="70"
            y2="73"
            stroke={highlight}
            strokeWidth="1.8"
            opacity="0.55"
          />
        </g>
      );

    case 'queen':
      return (
        <g stroke={stroke} strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
          <polygon points="18,34 33,48 40,24 50,44 60,24 67,48 82,34 71,68 29,68" fill={fill} />
          <polygon
            points="50,44 60,24 67,48 82,34 71,68 50,68"
            fill={fillDark}
            stroke="none"
            opacity="0.55"
          />
          <polygon
            points="18,34 33,48 40,24 50,44 29,68"
            fill={highlight}
            stroke="none"
            opacity="0.22"
          />
          <polygon points="18,34 33,48 40,24 50,44 60,24 67,48 82,34 71,68 29,68" fill="none" />
          {/* Tip gems */}
          <circle cx="18" cy="30" r="4" fill={highlight} strokeWidth="2.2" />
          <circle cx="40" cy="20" r="4" fill={highlight} strokeWidth="2.2" />
          <circle cx="60" cy="20" r="4" fill={highlight} strokeWidth="2.2" />
          <circle cx="82" cy="30" r="4" fill={highlight} strokeWidth="2.2" />
          {/* Pedestal */}
          <polygon points="24,78 29,68 71,68 76,78 72,85 28,85" fill={fillDark} />
          <line
            x1="31"
            y1="73"
            x2="69"
            y2="73"
            stroke={highlight}
            strokeWidth="1.8"
            opacity="0.6"
          />
        </g>
      );

    case 'crystal_queen':
      return (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round">
          {/* Outer refractive halo */}
          <polygon
            points="50,8 78,34 69,74 31,74 22,34"
            fill={accent}
            opacity="0.18"
            stroke="#a5f3fc"
            strokeWidth="1.8"
            strokeDasharray="6 4"
          />
          {/* Crystal prism body */}
          <polygon points="50,14 70,38 62,70 38,70 30,38" fill="#67e8f9" />
          <polygon points="50,14 70,38 50,52" fill="#e0f2fe" stroke="none" opacity="0.7" />
          <polygon points="50,14 30,38 50,52" fill={fill} stroke="none" opacity="0.75" />
          <polygon points="30,38 50,52 38,70" fill={fillDark} stroke="none" opacity="0.7" />
          <polygon points="70,38 50,52 62,70" fill="#0891b2" stroke="none" opacity="0.78" />
          <polygon
            points="50,14 70,38 62,70 38,70 30,38"
            fill="none"
            stroke="#e0f2fe"
            strokeWidth="2.2"
          />
          {/* Side crystal spikes */}
          <polygon points="20,42 30,38 33,58" fill="#a5f3fc" />
          <polygon points="80,42 70,38 67,58" fill={fill} />
          {/* Core star */}
          <polygon points="50,36 55,46 50,56 45,46" fill="#ffffff" stroke="none" />
          {/* Plinth */}
          <polygon
            points="26,80 32,70 68,70 74,80 68,86 32,86"
            fill={fillDark}
            stroke="#a5f3fc"
            strokeWidth="1.8"
          />
        </g>
      );

    case 'rook':
      return (
        <g stroke={stroke} strokeWidth="3.2" strokeLinejoin="round">
          {/* Battlements */}
          <polygon
            points="24,20 35,20 35,30 44,30 44,20 56,20 56,30 65,30 65,20 76,20 76,39 67,45 67,69 33,69 33,45 24,39"
            fill={fill}
          />
          <polygon
            points="50,20 56,20 56,30 65,30 65,20 76,20 76,39 67,45 67,69 50,69"
            fill={fillDark}
            stroke="none"
            opacity="0.58"
          />
          <polygon
            points="24,20 35,20 35,30 44,30 44,20 50,20 50,69 33,69 33,45 24,39"
            fill="none"
            stroke="none"
          />
          <polygon
            points="24,20 35,20 35,30 44,30 44,20 56,20 56,30 65,30 65,20 76,20 76,39 67,45 67,69 33,69 33,45 24,39"
            fill="none"
          />
          {/* Arrow slit */}
          <rect
            x="46"
            y="45"
            width="8"
            height="14"
            rx="1.5"
            fill={highlight}
            stroke="none"
            opacity="0.72"
          />
          {/* Base */}
          <polygon points="24,78 29,69 71,69 76,78 72,85 28,85" fill={fillDark} />
          <line
            x1="30"
            y1="73"
            x2="70"
            y2="73"
            stroke={highlight}
            strokeWidth="1.8"
            opacity="0.5"
          />
        </g>
      );

    case 'bishop':
      return (
        <g stroke={stroke} strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
          <circle cx="50" cy="18" r="5.5" fill={highlight} strokeWidth="2.6" />
          {/* Mitered diamond spire */}
          <path d="M50 24 L70 46 L61 68 L39 68 L30 46 Z" fill={fill} />
          <path d="M50 24 L70 46 L61 68 L50 68 Z" fill={fillDark} stroke="none" opacity="0.55" />
          <path d="M50 24 L30 46 L39 54 L50 40 Z" fill={highlight} stroke="none" opacity="0.3" />
          <path d="M50 24 L70 46 L61 68 L39 68 L30 46 Z" fill="none" />
          {/* Diagonal miter slash */}
          <line x1="43" y1="40" x2="58" y2="53" stroke={stroke} strokeWidth="4.2" />
          <line
            x1="43"
            y1="40"
            x2="58"
            y2="53"
            stroke={highlight}
            strokeWidth="1.5"
            opacity="0.7"
          />
          {/* Base */}
          <polygon points="26,78 32,68 68,68 74,78 70,85 30,85" fill={fillDark} />
          <line
            x1="33"
            y1="73"
            x2="67"
            y2="73"
            stroke={highlight}
            strokeWidth="1.8"
            opacity="0.5"
          />
        </g>
      );

    case 'knight':
      return (
        <g stroke={stroke} strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
          {/* Angular geometric steed */}
          <polygon
            points="31,69 33,44 26,35 37,24 44,15 50,23 64,25 75,38 69,48 56,43 56,55 68,69"
            fill={fill}
          />
          <polygon
            points="50,23 64,25 75,38 69,48 56,43 56,55 68,69 50,69"
            fill={fillDark}
            stroke="none"
            opacity="0.48"
          />
          <polygon
            points="37,24 44,15 50,23 44,37 33,44"
            fill={highlight}
            stroke="none"
            opacity="0.32"
          />
          <polygon
            points="31,69 33,44 26,35 37,24 44,15 50,23 64,25 75,38 69,48 56,43 56,55 68,69"
            fill="none"
          />
          {/* Eye */}
          <polygon points="55,31 61,32 57,36" fill={highlight} stroke="none" />
          {/* Base */}
          <polygon points="24,78 29,69 71,69 76,78 72,85 28,85" fill={fillDark} />
        </g>
      );

    case 'electric_knight':
      return (
        <g stroke={stroke} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
          {/* Steed silhouette */}
          <polygon
            points="28,69 31,44 24,35 36,24 44,14 51,23 66,26 77,39 70,49 56,43 56,56 68,69"
            fill={fill}
          />
          <polygon
            points="51,23 66,26 77,39 70,49 56,43 56,56 68,69 48,69"
            fill={fillDark}
            stroke="none"
            opacity="0.6"
          />
          <polygon
            points="28,69 31,44 24,35 36,24 44,14 51,23 66,26 77,39 70,49 56,43 56,56 68,69"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="2.4"
          />
          {/* Bold lightning bolt emblem */}
          <polygon
            points="54,19 42,40 50,40 45,60 63,35 53,35"
            fill="#facc15"
            stroke="#422006"
            strokeWidth="2"
          />
          {/* Base */}
          <polygon
            points="24,78 29,69 71,69 76,78 72,85 28,85"
            fill={fillDark}
            stroke="#38bdf8"
            strokeWidth="2"
          />
        </g>
      );

    case 'false_king':
      return (
        <g stroke={stroke} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
          {/* Hollow fractured crown */}
          <polygon
            points="22,40 36,26 50,37 64,26 78,40 70,69 30,69"
            fill="none"
            stroke={accent}
            strokeWidth="3.5"
            strokeDasharray="8 3"
          />
          <polygon
            points="26,42 37,31 50,41 63,31 74,42 66,66 34,66"
            fill={fillDark}
            opacity="0.88"
          />
          {/* X-visor decoy core */}
          <path d="M40 45 L60 61 M60 45 L40 61" stroke="#fde047" strokeWidth="4.2" />
          <path d="M40 45 L60 61 M60 45 L40 61" stroke={stroke} strokeWidth="1.2" />
          {/* Split diamond crest */}
          <polygon points="44,21 50,11 50,24" fill={highlight} strokeWidth="1.8" />
          <polygon points="56,21 50,11 50,24" fill={accent} strokeWidth="1.8" />
          {/* Base */}
          <polygon
            points="25,78 30,69 70,69 75,78 70,85 30,85"
            fill={fillDark}
            stroke={accent}
            strokeWidth="2"
          />
        </g>
      );

    case 'ghost_pawn':
      return (
        <g strokeLinejoin="round" strokeLinecap="round">
          {/* Echo ghost aura */}
          <polygon
            points="50,16 68,42 60,72 40,72 32,42"
            fill="none"
            stroke={highlight}
            strokeWidth="2"
            strokeDasharray="5 4"
            opacity="0.65"
          />
          <g opacity="0.82" stroke={stroke} strokeWidth="2.6">
            <circle cx="50" cy="30" r="11" fill={fill} />
            <polygon points="50,42 66,73 58,66 50,74 42,66 34,73" fill={fill} />
            <polygon
              points="50,42 66,73 58,66 50,74"
              fill={fillDark}
              stroke="none"
              opacity="0.55"
            />
            <circle cx="46" cy="29" r="2.2" fill={highlight} stroke="none" />
            <circle cx="54" cy="29" r="2.2" fill={highlight} stroke="none" />
          </g>
        </g>
      );

    default:
      return (
        <g stroke={stroke} strokeWidth="3.2" strokeLinejoin="round">
          {/* Faceted head */}
          <polygon points="50,19 63,31 58,44 42,44 37,31" fill={fill} />
          <polygon points="50,19 63,31 50,37" fill={highlight} stroke="none" opacity="0.35" />
          <polygon points="50,19 63,31 58,44 42,44 37,31" fill="none" />
          {/* Neck collar */}
          <rect
            x="37"
            y="43"
            width="26"
            height="5"
            rx="2"
            fill={highlight}
            opacity="0.8"
            strokeWidth="2"
          />
          {/* Tapered body */}
          <polygon points="41,48 59,48 67,70 33,70" fill={fill} />
          <polygon points="50,48 59,48 67,70 50,70" fill={fillDark} stroke="none" opacity="0.58" />
          <polygon points="41,48 59,48 67,70 33,70" fill="none" />
          {/* Base */}
          <polygon points="27,79 32,70 68,70 73,79 69,85 31,85" fill={fillDark} />
        </g>
      );
  }
}

export function PieceIcon({
  kind,
  team,
  material = 'normal',
  hp,
  maxHp,
  size = '100%',
  className,
}: PieceIconProps) {
  const palette = getPalette(team, material);
  const showHpPips = typeof hp === 'number' && typeof maxHp === 'number' && maxHp > 1;

  return (
    <div
      className={className}
      style={{
        position: 'relative',
        width: size,
        height: size,
        display: 'grid',
        placeItems: 'center',
      }}
    >
      <svg
        viewBox="0 0 100 100"
        width="100%"
        height="100%"
        aria-hidden="true"
        style={{
          filter: `drop-shadow(0 3px 6px rgba(2, 6, 23, 0.7)) drop-shadow(0 0 7px ${palette.glow})`,
          overflow: 'visible',
        }}
      >
        {/* Material ring cue */}
        {material === 'golden' && (
          <circle
            cx="50"
            cy="52"
            r="39"
            fill="none"
            stroke="#facc15"
            strokeWidth="2.4"
            strokeDasharray="6 4"
            opacity="0.72"
          />
        )}
        {material === 'reinforced' && (
          <polygon
            points="50,88 22,72 22,32 50,14 78,32 78,72"
            fill="none"
            stroke="#cbd5e1"
            strokeWidth="2.4"
            opacity="0.58"
          />
        )}
        {material === 'volatile' && (
          <polygon
            points="50,8 88,50 50,92 12,50"
            fill="none"
            stroke="#fb923c"
            strokeWidth="2.4"
            strokeDasharray="6 3"
            opacity="0.75"
          />
        )}

        <PieceGeometry kind={kind} palette={palette} />

        {/* Small corner material badge */}
        {material === 'golden' && (
          <polygon
            points="81,14 86,21 81,28 76,21"
            fill="#facc15"
            stroke="#422006"
            strokeWidth="1.8"
          />
        )}
        {material === 'volatile' && (
          <g>
            <polygon points="81,12 90,27 72,27" fill="#f97316" stroke="#431407" strokeWidth="1.8" />
            <line x1="81" y1="16" x2="81" y2="23" stroke="#fff7ed" strokeWidth="2.2" />
          </g>
        )}
        {material === 'reinforced' && (
          <path
            d="M81 12 L89 16 V24 L81 29 L73 24 V16 Z"
            fill="#e2e8f0"
            stroke="#0f172a"
            strokeWidth="1.8"
          />
        )}
      </svg>

      {showHpPips && (
        <div className="piece-hp-pips" aria-hidden="true">
          {Array.from({ length: maxHp }, (_, idx) => ({
            slot: idx + 1,
            filled: idx < hp,
          })).map((pip) => (
            <span
              key={`hp-pip-${pip.slot}`}
              className={`piece-hp-pip${team === 'enemy' ? ' enemy' : ''}${pip.filled ? '' : ' empty'}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
