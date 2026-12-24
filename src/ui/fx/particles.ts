/**
 * Lightweight Canvas 2D particle & shockwave emitter for Chess Cascade.
 *
 * Designed for crisp dark-neon geometric juice (bounce sparks, X-ray shards,
 * explosion shockwave rings, electric arcs, flame embers, golden coin bursts,
 * crystal shatter fragments) with a hard particle cap and reduced-motion awareness.
 */

import type { GameEvent, Vec2 } from '../../core/types';
import { FX_COLOR_HEX, type FxSemanticColor } from './timing';

const MAX_PARTICLES = 320;
const TAU = Math.PI * 2;

export type ParticleKind = 'spark' | 'shard' | 'ring' | 'arc' | 'ember' | 'coin';

interface Point {
  readonly x: number;
  readonly y: number;
}

interface Particle {
  readonly kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  endSize: number;
  rotation: number;
  vRot: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  color: string;
  glow: string;
  segments?: readonly Point[];
}

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

/**
 * Returns true if the user has enabled `prefers-reduced-motion: reduce`.
 * Safe in headless/Node environments (returns false).
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function buildArcSegments(x: number, y: number, angle: number, length: number): readonly Point[] {
  const steps = 4;
  const pts: Point[] = [{ x, y }];
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const perpX = -sin;
  const perpY = cos;
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const jitter = i === steps ? 0 : randRange(-10, 10);
    pts.push({
      x: x + cos * length * t + perpX * jitter,
      y: y + sin * length * t + perpY * jitter,
    });
  }
  return pts;
}

export class ParticleSystem {
  private particles: Particle[] = [];

  public get activeCount(): number {
    return this.particles.length;
  }

  public clear(): void {
    this.particles = [];
  }

  public emitBounceSparks(x: number, y: number, dir?: Vec2, count = 12): void {
    const { main, glow } = FX_COLOR_HEX.sky;
    const baseAngle = dir ? Math.atan2(dir.dy, dir.dx) : 0;
    const spread = dir ? 1.15 : TAU;
    for (let i = 0; i < count; i += 1) {
      const angle = dir ? baseAngle + randRange(-spread, spread) : randRange(0, TAU);
      const speed = randRange(95, 250);
      this.push({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: randRange(2.2, 4.2),
        endSize: 0.4,
        rotation: angle,
        vRot: 0,
        life: 0,
        maxLife: randRange(0.22, 0.42),
        gravity: 160,
        drag: 0.92,
        color: main,
        glow,
      });
    }
    this.push({
      kind: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      size: 6,
      endSize: 34,
      rotation: 0,
      vRot: 0,
      life: 0,
      maxLife: 0.24,
      gravity: 0,
      drag: 1,
      color: main,
      glow,
    });
  }

  public emitXrayShards(x: number, y: number, count = 14): void {
    const { main, glow } = FX_COLOR_HEX.sky;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU + randRange(-0.18, 0.18);
      const speed = randRange(130, 310);
      this.push({
        kind: 'shard',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: randRange(4.5, 9),
        endSize: 1,
        rotation: angle,
        vRot: randRange(-6, 6),
        life: 0,
        maxLife: randRange(0.28, 0.48),
        gravity: 60,
        drag: 0.93,
        color: i % 3 === 0 ? glow : main,
        glow,
      });
    }
    this.push({
      kind: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      size: 8,
      endSize: 48,
      rotation: 0,
      vRot: 0,
      life: 0,
      maxLife: 0.28,
      gravity: 0,
      drag: 1,
      color: glow,
      glow,
    });
  }

  public emitExplosionShockwave(x: number, y: number, radiusPx = 78, count = 22): void {
    const { main, glow } = FX_COLOR_HEX.rose;
    const amber = FX_COLOR_HEX.amber.main;
    this.push({
      kind: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      size: 10,
      endSize: radiusPx,
      rotation: 0,
      vRot: 0,
      life: 0,
      maxLife: 0.38,
      gravity: 0,
      drag: 1,
      color: main,
      glow,
    });
    this.push({
      kind: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      size: 6,
      endSize: radiusPx * 0.68,
      rotation: 0,
      vRot: 0,
      life: 0,
      maxLife: 0.28,
      gravity: 0,
      drag: 1,
      color: amber,
      glow: FX_COLOR_HEX.amber.glow,
    });
    for (let i = 0; i < count; i += 1) {
      const angle = randRange(0, TAU);
      const speed = randRange(90, 290);
      const isEmber = i % 3 === 0;
      this.push({
        kind: isEmber ? 'ember' : 'shard',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: randRange(isEmber ? 2.5 : 4, isEmber ? 4.8 : 8.5),
        endSize: 0.8,
        rotation: angle,
        vRot: randRange(-9, 9),
        life: 0,
        maxLife: randRange(0.32, 0.62),
        gravity: isEmber ? -90 : 220,
        drag: 0.92,
        color: isEmber ? amber : main,
        glow: isEmber ? FX_COLOR_HEX.amber.glow : glow,
      });
    }
  }

  public emitElectricArcs(x: number, y: number, count = 6): void {
    const { main, glow } = FX_COLOR_HEX.sky;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU + randRange(-0.4, 0.4);
      const length = randRange(28, 62);
      this.push({
        kind: 'arc',
        x,
        y,
        vx: 0,
        vy: 0,
        size: 2.2,
        endSize: 0.6,
        rotation: 0,
        vRot: 0,
        life: 0,
        maxLife: randRange(0.14, 0.26),
        gravity: 0,
        drag: 1,
        color: main,
        glow,
        segments: buildArcSegments(x, y, angle, length),
      });
    }
    this.emitBounceSparks(x, y, undefined, 8);
  }

  public emitFlameEmbers(x: number, y: number, count = 16): void {
    const { main, glow } = FX_COLOR_HEX.amber;
    const rose = FX_COLOR_HEX.rose.main;
    for (let i = 0; i < count; i += 1) {
      const angle = randRange(-Math.PI * 0.9, -Math.PI * 0.1);
      const speed = randRange(45, 140);
      const hot = i % 2 === 0;
      this.push({
        kind: 'ember',
        x: x + randRange(-14, 14),
        y: y + randRange(-8, 12),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - randRange(20, 60),
        size: randRange(2.5, 5),
        endSize: 0.5,
        rotation: 0,
        vRot: 0,
        life: 0,
        maxLife: randRange(0.4, 0.78),
        gravity: -110,
        drag: 0.96,
        color: hot ? main : rose,
        glow,
      });
    }
  }

  public emitCoinBurst(x: number, y: number, count = 12): void {
    const { main, glow } = FX_COLOR_HEX.amber;
    for (let i = 0; i < count; i += 1) {
      const angle = randRange(-Math.PI * 0.95, -Math.PI * 0.05);
      const speed = randRange(80, 210);
      this.push({
        kind: 'coin',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        size: randRange(3.2, 5.4),
        endSize: 1.2,
        rotation: randRange(0, TAU),
        vRot: randRange(-8, 8),
        life: 0,
        maxLife: randRange(0.42, 0.72),
        gravity: 340,
        drag: 0.96,
        color: main,
        glow,
      });
    }
  }

  public emitCrystalShatter(
    x: number,
    y: number,
    colorToken: FxSemanticColor = 'violet',
    count = 16,
  ): void {
    const { main, glow } = FX_COLOR_HEX[colorToken];
    for (let i = 0; i < count; i += 1) {
      const angle = randRange(0, TAU);
      const speed = randRange(70, 230);
      this.push({
        kind: 'shard',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: randRange(4, 8.5),
        endSize: 0.6,
        rotation: randRange(0, TAU),
        vRot: randRange(-10, 10),
        life: 0,
        maxLife: randRange(0.32, 0.56),
        gravity: 240,
        drag: 0.94,
        color: i % 2 === 0 ? main : glow,
        glow,
      });
    }
  }

  public emitPortalRipple(x: number, y: number): void {
    const { main, glow } = FX_COLOR_HEX.violet;
    for (let i = 0; i < 2; i += 1) {
      this.push({
        kind: 'ring',
        x,
        y,
        vx: 0,
        vy: 0,
        size: 6 + i * 10,
        endSize: 42 + i * 16,
        rotation: 0,
        vRot: 0,
        life: 0,
        maxLife: 0.34 + i * 0.08,
        gravity: 0,
        drag: 1,
        color: i === 0 ? main : glow,
        glow,
      });
    }
    this.emitCrystalShatter(x, y, 'violet', 10);
  }

  public emitVictoryBurst(width: number, height: number): void {
    const origins: readonly Point2D[] = [
      { x: width * 0.25, y: height * 0.38 },
      { x: width * 0.5, y: height * 0.28 },
      { x: width * 0.75, y: height * 0.38 },
    ];
    for (const pt of origins) {
      this.emitCoinBurst(pt.x, pt.y, 14);
      this.emitCrystalShatter(pt.x, pt.y, 'emerald', 10);
    }
  }

  /**
   * Spawns particles tailored to a specific `GameEvent`.
   */
  public emitForEvent(event: GameEvent, pos: Point2D, boardSizePx = 420): void {
    switch (event.type) {
      case 'BOUNCE':
        this.emitBounceSparks(pos.x, pos.y, event.newDir, 12);
        break;
      case 'WRAP_AROUND':
        this.emitPortalRipple(pos.x, pos.y);
        break;
      case 'PIERCE':
        this.emitXrayShards(pos.x, pos.y, 14);
        break;
      case 'CAPTURE':
        if (event.targetMaterial === 'golden') {
          this.emitCoinBurst(pos.x, pos.y, 14);
        } else {
          this.emitCrystalShatter(
            pos.x,
            pos.y,
            event.targetKind === 'crystal_queen' ? 'sky' : 'emerald',
            14,
          );
        }
        break;
      case 'PIN_DETECTED':
        this.emitElectricArcs(pos.x, pos.y, 4);
        break;
      case 'PIN_DETONATED':
        this.emitExplosionShockwave(pos.x, pos.y, Math.max(64, boardSizePx * 0.2), 20);
        this.emitCrystalShatter(pos.x, pos.y, 'violet', 14);
        break;
      case 'EXPLOSION':
        this.emitExplosionShockwave(
          pos.x,
          pos.y,
          Math.max(68, boardSizePx * (0.14 + event.radius * 0.08)),
          24,
        );
        break;
      case 'CHECK_TRIGGERED':
        this.emitExplosionShockwave(pos.x, pos.y, 58, 12);
        break;
      case 'CHECK_REWARD':
      case 'GOLD_EARNED':
        this.emitCoinBurst(pos.x, pos.y, 10);
        break;
      case 'TILE_TRIGGERED':
        if (event.kind === 'electrified') {
          this.emitElectricArcs(pos.x, pos.y, 6);
        } else if (event.kind === 'burning') {
          this.emitFlameEmbers(pos.x, pos.y, 16);
        } else if (event.kind === 'golden') {
          this.emitCoinBurst(pos.x, pos.y, 10);
        } else if (event.kind === 'altar') {
          this.emitPortalRipple(pos.x, pos.y);
        } else if (event.kind === 'trampoline') {
          this.emitBounceSparks(pos.x, pos.y, { dx: 0, dy: -1 }, 10);
        }
        break;
      case 'ALTAR_CREATED':
      case 'MIRROR_SPAWN':
        this.emitPortalRipple(pos.x, pos.y);
        break;
      case 'PROMOTION_APPLIED':
        this.emitCoinBurst(pos.x, pos.y, 14);
        this.emitCrystalShatter(pos.x, pos.y, 'emerald', 12);
        break;
      case 'PIECE_DESTROYED':
        if (event.cause !== 'capture') {
          this.emitCrystalShatter(pos.x, pos.y, 'rose', 12);
        }
        break;
      case 'VICTORY':
        this.emitVictoryBurst(pos.x * 2 || boardSizePx, pos.y * 2 || boardSizePx);
        break;
      case 'DEFEAT':
        this.emitCrystalShatter(pos.x, pos.y, 'rose', 20);
        break;
      default:
        break;
    }
  }

  public update(dtSeconds: number): void {
    const dt = Math.min(0.05, Math.max(0, dtSeconds));
    if (dt === 0 || this.particles.length === 0) return;

    const dragPow = dt * 60;
    const alive: Particle[] = [];

    for (const p of this.particles) {
      p.life += dt;
      if (p.life >= p.maxLife) continue;

      const dragFactor = p.drag === 1 ? 1 : p.drag ** dragPow;
      p.vx *= dragFactor;
      p.vy = p.vy * dragFactor + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;
      alive.push(p);
    }

    this.particles = alive;
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.particles.length === 0) return;

    ctx.save();
    for (const p of this.particles) {
      const t = Math.min(1, p.life / p.maxLife);
      const alpha = (1 - t) * (p.kind === 'ring' ? 0.85 : 1);
      const radius = p.size + (p.endSize - p.size) * t;

      ctx.globalAlpha = Math.max(0, alpha);

      switch (p.kind) {
        case 'spark': {
          const speed = Math.hypot(p.vx, p.vy);
          const tail = Math.min(18, Math.max(4, speed * 0.055));
          const angle = speed > 1 ? Math.atan2(p.vy, p.vx) : p.rotation;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, radius);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - Math.cos(angle) * tail, p.y - Math.sin(angle) * tail);
          ctx.stroke();
          break;
        }

        case 'shard': {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(radius * 1.4, 0);
          ctx.lineTo(-radius * 0.7, -radius * 0.65);
          ctx.lineTo(-radius * 0.35, radius * 0.75);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          break;
        }

        case 'ring': {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, 3.8 * (1 - t));
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, radius), 0, TAU);
          ctx.stroke();
          break;
        }

        case 'arc': {
          const segs = p.segments;
          if (!segs || segs.length < 2) break;
          ctx.strokeStyle = p.glow;
          ctx.lineWidth = Math.max(1, radius + 1.4);
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(segs[0]?.x ?? p.x, segs[0]?.y ?? p.y);
          for (let i = 1; i < segs.length; i += 1) {
            const pt = segs[i];
            if (pt) ctx.lineTo(pt.x, pt.y);
          }
          ctx.stroke();

          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(0.8, radius * 0.65);
          ctx.stroke();
          break;
        }

        case 'ember': {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, radius), 0, TAU);
          ctx.fill();
          ctx.fillStyle = p.glow;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.3, radius * 0.45), 0, TAU);
          ctx.fill();
          break;
        }

        case 'coin': {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          const scaleX = Math.max(0.25, Math.abs(Math.cos(p.rotation * 2)));
          ctx.scale(scaleX, 1);
          ctx.fillStyle = p.color;
          ctx.strokeStyle = p.glow;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(0.8, radius), 0, TAU);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
          break;
        }
      }
    }
    ctx.restore();
  }

  private push(particle: Particle): void {
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    this.particles.push(particle);
  }
}
