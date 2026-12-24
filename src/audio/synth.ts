/**
 * Procedural Web Audio API synthesizer for Chess Cascade.
 *
 * Zero external audio assets: synthesizes tactile wooden clicks, glassy
 * billiard ricochets, X-ray zips, metallic pin charges, sub-bass explosions,
 * brass check chords, coin chimes, and victory/defeat cadences directly from
 * oscillators and filtered noise buffers.
 *
 * Safe in Node/headless environments where AudioContext is unavailable.
 */

import type { GameEvent, PieceMaterial, TileKind } from '../core/types';

const STORAGE_MUTED_KEY = 'chess-cascade:audio-muted';
const STORAGE_VOLUME_KEY = 'chess-cascade:audio-volume';
const DEFAULT_VOLUME = 0.65;

/**
 * Major pentatonic ladder in semitones, capped at +16 semitones (~2.52x) so
 * high chains sound heroic and ascending without turning shrill.
 */
const PENTATONIC_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16] as const;
const MAX_CHAIN_SEMITONE: number = PENTATONIC_SEMITONES[PENTATONIC_SEMITONES.length - 1] ?? 16;

export const MAX_CHAIN_PITCH_MULTIPLIER = 2 ** (MAX_CHAIN_SEMITONE / 12);

/**
 * Computes a musical ascending pitch multiplier for a given chain event index.
 * Strictly increasing from index 0..7 and cleanly capped afterward.
 */
export function computeChainPitchMultiplier(chainIndex: number): number {
  if (!Number.isFinite(chainIndex) || chainIndex <= 0) {
    return 1;
  }
  const idx = Math.min(Math.floor(chainIndex), PENTATONIC_SEMITONES.length - 1);
  const semitones = PENTATONIC_SEMITONES[idx] ?? MAX_CHAIN_SEMITONE;
  return 2 ** (semitones / 12);
}

export interface SynthOptions {
  /** Overrides default global AudioContext discovery (useful for tests). */
  readonly createAudioContext?: () => AudioContextLike | null;
  /** Disable localStorage persistence (useful for tests/SSR). */
  readonly persist?: boolean;
}

interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
}

interface AudioNodeLike {
  connect(destination: AudioNodeLike): unknown;
  disconnect?(): void;
}

interface OscillatorLike extends AudioNodeLike {
  type: OscillatorType;
  frequency: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

interface GainLike extends AudioNodeLike {
  gain: AudioParamLike;
}

interface BiquadFilterLike extends AudioNodeLike {
  type: BiquadFilterType;
  frequency: AudioParamLike;
  Q: AudioParamLike;
}

interface AudioBufferLike {
  getChannelData(channel: number): Float32Array;
}

interface BufferSourceLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: AudioContextState | string;
  readonly destination: AudioNodeLike;
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
  createBiquadFilter(): BiquadFilterLike;
  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): BufferSourceLike;
  createDynamicsCompressor?: () => AudioNodeLike;
  resume?: () => Promise<void>;
  close?: () => Promise<void>;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function safeReadStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode restriction errors.
  }
}

function defaultCreateAudioContext(): AudioContextLike | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (typeof Ctor !== 'function') return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

function safeFrequency(freq: number): number {
  return Math.min(16000, Math.max(24, freq));
}

function safeGain(value: number): number {
  return Math.max(0.0001, value);
}

interface ToneSpec {
  readonly type: OscillatorType;
  readonly freq: number;
  readonly endFreq?: number;
  readonly startOffset?: number;
  readonly duration: number;
  readonly gain: number;
  readonly attack?: number;
  readonly filterType?: BiquadFilterType;
  readonly filterFreq?: number;
  readonly filterQ?: number;
}

interface NoiseSpec {
  readonly startOffset?: number;
  readonly duration: number;
  readonly gain: number;
  readonly filterType: BiquadFilterType;
  readonly filterFreq: number;
  readonly filterEndFreq?: number;
  readonly filterQ?: number;
}

export class ChessCascadeSynth {
  private ctx: AudioContextLike | null = null;
  private masterGain: GainLike | null = null;
  private noiseBuffer: AudioBufferLike | null = null;
  private muted: boolean;
  private volume: number;
  private readonly createAudioContext: () => AudioContextLike | null;
  private readonly persist: boolean;

  constructor(options: SynthOptions = {}) {
    this.createAudioContext = options.createAudioContext ?? defaultCreateAudioContext;
    this.persist = options.persist ?? true;

    const savedMuted = this.persist ? safeReadStorage(STORAGE_MUTED_KEY) : null;
    this.muted = savedMuted === 'true';

    const savedVol = this.persist ? safeReadStorage(STORAGE_VOLUME_KEY) : null;
    const parsedVol = savedVol !== null ? Number.parseFloat(savedVol) : Number.NaN;
    this.volume = Number.isFinite(parsedVol) ? clamp01(parsedVol) : DEFAULT_VOLUME;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    if (this.persist) {
      safeWriteStorage(STORAGE_MUTED_KEY, String(this.muted));
    }
    this.syncMasterGain();
  }

  public toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public getVolume(): number {
    return this.volume;
  }

  public setVolume(volume: number): void {
    this.volume = clamp01(volume);
    if (this.persist) {
      safeWriteStorage(STORAGE_VOLUME_KEY, String(this.volume));
    }
    this.syncMasterGain();
  }

  /**
   * Lazily creates and resumes the AudioContext on the first user gesture.
   * Returns false safely in headless/Node environments.
   */
  public unlock(): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {
        // Autoplay policy rejected resume; will retry on the next user gesture.
      });
    }
    return true;
  }

  /**
   * Plays a procedural tactile sound recipe mapped to a `GameEvent`.
   * Returns true if audio nodes were scheduled, false if muted or unavailable.
   */
  public playEvent(event: GameEvent, chainIndex = 0): boolean {
    if (this.muted || this.volume <= 0) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {
        // Ignored until user gesture unlocks audio.
      });
    }

    const pitch = computeChainPitchMultiplier(chainIndex);
    const now = ctx.currentTime;

    switch (event.type) {
      case 'MOVE_STARTED':
        this.playWoodenClick(ctx, now, 320, 0.24);
        return true;

      case 'STEP':
        this.playWoodenClick(ctx, now, 390 * Math.min(1.5, pitch), 0.14);
        return true;

      case 'CAPTURE':
        this.playCapture(ctx, now, pitch, event.targetMaterial);
        return true;

      case 'BOUNCE':
        this.playBounce(ctx, now, pitch, event.bounceIndex);
        return true;

      case 'WRAP_AROUND':
        this.playPortalSweep(ctx, now, pitch);
        return true;

      case 'PIERCE':
        this.playPierce(ctx, now, pitch);
        return true;

      case 'PIN_DETECTED':
        this.playPinCharge(ctx, now, pitch);
        return true;

      case 'PIN_DETONATED':
        this.playExplosion(ctx, now, 1.05, true);
        return true;

      case 'EXPLOSION':
        this.playExplosion(ctx, now, Math.min(1.35, 0.9 + event.radius * 0.18), false);
        return true;

      case 'CHECK_TRIGGERED':
        this.playCheckChord(ctx, now, pitch);
        return true;

      case 'CHECK_REWARD':
        this.playCheckChord(ctx, now, Math.min(2, pitch * 1.12));
        this.playCoinChime(ctx, now + 0.08, pitch);
        return true;

      case 'TILE_TRIGGERED':
        this.playTileTrigger(ctx, now, event.kind, pitch);
        return true;

      case 'TILE_MODIFIED':
        this.scheduleTone(ctx, now, {
          type: 'sine',
          freq: 420 * pitch,
          endFreq: 560 * pitch,
          duration: 0.11,
          gain: 0.12,
        });
        return true;

      case 'PIECE_PUSHED':
        this.scheduleNoise(ctx, now, {
          duration: 0.09,
          gain: 0.14,
          filterType: 'bandpass',
          filterFreq: 700,
          filterEndFreq: 420,
          filterQ: 2,
        });
        if (event.collidedWithId) {
          this.playWoodenClick(ctx, now + 0.04, 210, 0.28);
        }
        return true;

      case 'PIECE_DESTROYED':
        if (event.cause === 'explosion' || event.cause === 'pin_detonation') {
          this.scheduleNoise(ctx, now, {
            duration: 0.14,
            gain: 0.16,
            filterType: 'highpass',
            filterFreq: 1800,
            filterQ: 1.5,
          });
        } else {
          this.scheduleTone(ctx, now, {
            type: 'triangle',
            freq: 260 * pitch,
            endFreq: 120,
            duration: 0.12,
            gain: 0.18,
          });
        }
        return true;

      case 'GRAVITY_SLIDE':
        this.scheduleNoise(ctx, now, {
          duration: 0.1,
          gain: 0.08,
          filterType: 'bandpass',
          filterFreq: 480,
          filterEndFreq: 320,
          filterQ: 2.5,
        });
        return true;

      case 'MIRROR_SPAWN':
        this.scheduleTone(ctx, now, {
          type: 'sine',
          freq: 523 * pitch,
          endFreq: 784 * pitch,
          duration: 0.18,
          gain: 0.16,
          attack: 0.02,
        });
        this.scheduleTone(ctx, now, {
          type: 'triangle',
          freq: 659 * pitch,
          endFreq: 1046 * pitch,
          startOffset: 0.04,
          duration: 0.2,
          gain: 0.12,
          attack: 0.02,
        });
        return true;

      case 'PROMOTION_REQUIRED':
        this.scheduleTone(ctx, now, {
          type: 'triangle',
          freq: 392,
          duration: 0.1,
          gain: 0.18,
        });
        this.scheduleTone(ctx, now, {
          type: 'triangle',
          freq: 523.25,
          startOffset: 0.09,
          duration: 0.16,
          gain: 0.2,
        });
        return true;

      case 'PROMOTION_APPLIED':
        this.playPromotionArpeggio(ctx, now);
        return true;

      case 'ALTAR_CREATED':
        this.scheduleTone(ctx, now, {
          type: 'sine',
          freq: 293.66,
          duration: 0.36,
          gain: 0.22,
          attack: 0.02,
        });
        this.scheduleTone(ctx, now, {
          type: 'triangle',
          freq: 440,
          startOffset: 0.05,
          duration: 0.34,
          gain: 0.14,
          attack: 0.02,
        });
        return true;

      case 'GOLD_EARNED':
        this.playCoinChime(ctx, now, pitch);
        return true;

      case 'MUTATION_TRIGGERED':
        this.scheduleTone(ctx, now, {
          type: 'square',
          freq: 460 * pitch,
          endFreq: 690 * pitch,
          duration: 0.065,
          gain: 0.07,
          filterType: 'lowpass',
          filterFreq: 1800,
        });
        return true;

      case 'ENEMY_TURN_START':
        this.scheduleTone(ctx, now, {
          type: 'triangle',
          freq: 185,
          endFreq: 145,
          duration: 0.16,
          gain: 0.16,
        });
        return true;

      case 'ENEMY_MOVE':
        this.playWoodenClick(ctx, now, 210, 0.22);
        return true;

      case 'CHAIN_CAP_REACHED':
        this.scheduleTone(ctx, now, {
          type: 'sine',
          freq: 160,
          endFreq: 95,
          duration: 0.18,
          gain: 0.22,
        });
        return true;

      case 'VICTORY':
        this.playVictoryTriad(ctx, now);
        return true;

      case 'DEFEAT':
        this.playDefeatCadence(ctx, now);
        return true;
    }
  }

  public dispose(): void {
    const ctx = this.ctx;
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    if (ctx && typeof ctx.close === 'function') {
      void ctx.close().catch(() => {
        // Ignore close errors during teardown.
      });
    }
  }

  private ensureContext(): AudioContextLike | null {
    if (this.ctx) return this.ctx;
    const ctx = this.createAudioContext();
    if (!ctx) return null;

    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;

    if (typeof ctx.createDynamicsCompressor === 'function') {
      const compressor = ctx.createDynamicsCompressor();
      master.connect(compressor);
      compressor.connect(ctx.destination);
    } else {
      master.connect(ctx.destination);
    }

    this.masterGain = master;
    this.noiseBuffer = this.buildNoiseBuffer(ctx);
    return ctx;
  }

  private syncMasterGain(): void {
    if (!this.masterGain || !this.ctx) return;
    const target = this.muted ? 0 : this.volume;
    this.masterGain.gain.setValueAtTime(target, this.ctx.currentTime);
  }

  private buildNoiseBuffer(ctx: AudioContextLike): AudioBufferLike {
    const sampleRate = Math.max(8000, ctx.sampleRate || 44100);
    const length = Math.floor(sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic white noise burst (LCG) — clean and reproducible.
    let seed = 0x51a7c3d1;
    for (let i = 0; i < length; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }

  private scheduleTone(ctx: AudioContextLike, baseTime: number, spec: ToneSpec): void {
    const destination = this.masterGain ?? ctx.destination;
    const start = baseTime + (spec.startOffset ?? 0);
    const end = start + Math.max(0.015, spec.duration);
    const attack = Math.min(spec.duration * 0.4, spec.attack ?? 0.006);

    const osc = ctx.createOscillator();
    osc.type = spec.type;
    osc.frequency.setValueAtTime(safeFrequency(spec.freq), start);
    if (spec.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(safeFrequency(spec.endFreq), end);
    }

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0.0001, start);
    gainNode.gain.linearRampToValueAtTime(safeGain(spec.gain), start + attack);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, end);

    if (spec.filterType && spec.filterFreq !== undefined) {
      const filter = ctx.createBiquadFilter();
      filter.type = spec.filterType;
      filter.frequency.setValueAtTime(safeFrequency(spec.filterFreq), start);
      if (spec.filterQ !== undefined) {
        filter.Q.setValueAtTime(spec.filterQ, start);
      }
      osc.connect(filter);
      filter.connect(gainNode);
    } else {
      osc.connect(gainNode);
    }

    gainNode.connect(destination);
    osc.start(start);
    osc.stop(end + 0.01);
  }

  private scheduleNoise(ctx: AudioContextLike, baseTime: number, spec: NoiseSpec): void {
    const destination = this.masterGain ?? ctx.destination;
    const buffer = this.noiseBuffer ?? this.buildNoiseBuffer(ctx);
    const start = baseTime + (spec.startOffset ?? 0);
    const end = start + Math.max(0.02, spec.duration);

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = spec.filterType;
    filter.frequency.setValueAtTime(safeFrequency(spec.filterFreq), start);
    if (spec.filterEndFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(safeFrequency(spec.filterEndFreq), end);
    }
    if (spec.filterQ !== undefined) {
      filter.Q.setValueAtTime(spec.filterQ, start);
    }

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(safeGain(spec.gain), start);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, end);

    source.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(destination);
    source.start(start);
    source.stop(end + 0.01);
  }

  private playWoodenClick(ctx: AudioContextLike, now: number, freq: number, gain: number): void {
    this.scheduleTone(ctx, now, {
      type: 'triangle',
      freq,
      endFreq: freq * 0.45,
      duration: 0.055,
      gain,
      attack: 0.003,
    });
    this.scheduleNoise(ctx, now, {
      duration: 0.032,
      gain: gain * 0.55,
      filterType: 'bandpass',
      filterFreq: freq * 3.4,
      filterQ: 2.2,
    });
  }

  private playCapture(
    ctx: AudioContextLike,
    now: number,
    pitch: number,
    material: PieceMaterial,
  ): void {
    // Low tactile impact thud.
    this.scheduleTone(ctx, now, {
      type: 'sine',
      freq: 175,
      endFreq: 52,
      duration: 0.14,
      gain: 0.36,
      attack: 0.004,
    });
    // Harmonic ascending ping.
    this.scheduleTone(ctx, now, {
      type: 'triangle',
      freq: 330 * pitch,
      endFreq: 440 * pitch,
      startOffset: 0.01,
      duration: 0.17,
      gain: 0.22,
      attack: 0.004,
    });
    if (material === 'golden') {
      this.playCoinChime(ctx, now + 0.035, pitch);
    } else if (material === 'reinforced') {
      this.scheduleTone(ctx, now, {
        type: 'square',
        freq: 620 * pitch,
        endFreq: 510 * pitch,
        duration: 0.11,
        gain: 0.08,
        filterType: 'bandpass',
        filterFreq: 1600,
        filterQ: 4,
      });
    }
  }

  private playBounce(ctx: AudioContextLike, now: number, pitch: number, bounceIndex: number): void {
    const bounceBoost = Math.min(1.5, 1 + Math.max(0, bounceIndex) * 0.08);
    const f = 540 * pitch * bounceBoost;
    this.scheduleTone(ctx, now, {
      type: 'sine',
      freq: f,
      endFreq: f * 1.28,
      duration: 0.11,
      gain: 0.24,
      attack: 0.003,
    });
    this.scheduleTone(ctx, now, {
      type: 'triangle',
      freq: f * 2,
      endFreq: f * 1.6,
      duration: 0.07,
      gain: 0.11,
      attack: 0.002,
    });
  }

  private playPortalSweep(ctx: AudioContextLike, now: number, pitch: number): void {
    this.scheduleTone(ctx, now, {
      type: 'sine',
      freq: 260 * pitch,
      endFreq: 780 * pitch,
      duration: 0.16,
      gain: 0.18,
      attack: 0.012,
    });
    this.scheduleTone(ctx, now, {
      type: 'triangle',
      freq: 520 * pitch,
      endFreq: 210 * pitch,
      startOffset: 0.04,
      duration: 0.18,
      gain: 0.13,
      attack: 0.012,
    });
  }

  private playPierce(ctx: AudioContextLike, now: number, pitch: number): void {
    this.scheduleTone(ctx, now, {
      type: 'sawtooth',
      freq: 1480 * pitch,
      endFreq: 380 * pitch,
      duration: 0.13,
      gain: 0.16,
      attack: 0.002,
      filterType: 'bandpass',
      filterFreq: 2200,
      filterQ: 2.5,
    });
    this.scheduleTone(ctx, now, {
      type: 'sine',
      freq: 880 * pitch,
      endFreq: 1760 * pitch,
      duration: 0.09,
      gain: 0.14,
      attack: 0.002,
    });
  }

  private playPinCharge(ctx: AudioContextLike, now: number, pitch: number): void {
    const base = 220 * Math.min(1.5, pitch);
    this.scheduleTone(ctx, now, {
      type: 'sawtooth',
      freq: base,
      endFreq: base * 1.48,
      duration: 0.22,
      gain: 0.14,
      attack: 0.02,
      filterType: 'lowpass',
      filterFreq: 1100,
      filterQ: 4.5,
    });
    this.scheduleTone(ctx, now, {
      type: 'triangle',
      freq: base * 1.5,
      endFreq: base * 2.25,
      duration: 0.22,
      gain: 0.12,
      attack: 0.02,
    });
  }

  private playExplosion(
    ctx: AudioContextLike,
    now: number,
    intensity: number,
    metallic: boolean,
  ): void {
    const gain = Math.min(0.45, 0.34 * intensity);
    // Sub-bass punch.
    this.scheduleTone(ctx, now, {
      type: 'sine',
      freq: 120,
      endFreq: 32,
      duration: 0.32,
      gain,
      attack: 0.004,
    });
    // Low-passed blast noise.
    this.scheduleNoise(ctx, now, {
      duration: 0.28,
      gain: gain * 0.85,
      filterType: 'lowpass',
      filterFreq: 1600,
      filterEndFreq: 180,
      filterQ: 1.1,
    });
    if (metallic) {
      this.scheduleNoise(ctx, now, {
        startOffset: 0.02,
        duration: 0.18,
        gain: 0.14,
        filterType: 'highpass',
        filterFreq: 2400,
        filterQ: 2,
      });
    }
  }

  private playCheckChord(ctx: AudioContextLike, now: number, pitch: number): void {
    const root = 220 * Math.min(1.5, pitch);
    const ratios = [1, 1.498, 2];
    for (const ratio of ratios) {
      this.scheduleTone(ctx, now, {
        type: 'sawtooth',
        freq: root * ratio,
        duration: 0.32,
        gain: 0.11,
        attack: 0.015,
        filterType: 'lowpass',
        filterFreq: 1650,
        filterQ: 1.2,
      });
    }
  }

  private playTileTrigger(ctx: AudioContextLike, now: number, kind: TileKind, pitch: number): void {
    switch (kind) {
      case 'trampoline':
        this.scheduleTone(ctx, now, {
          type: 'sine',
          freq: 210 * pitch,
          endFreq: 660 * pitch,
          duration: 0.17,
          gain: 0.24,
          attack: 0.004,
        });
        break;
      case 'electrified':
        this.scheduleTone(ctx, now, {
          type: 'sawtooth',
          freq: 820 * pitch,
          endFreq: 240 * pitch,
          duration: 0.09,
          gain: 0.14,
          filterType: 'bandpass',
          filterFreq: 2400,
          filterQ: 3,
        });
        this.scheduleNoise(ctx, now, {
          duration: 0.08,
          gain: 0.16,
          filterType: 'highpass',
          filterFreq: 2800,
        });
        break;
      case 'burning':
        this.scheduleNoise(ctx, now, {
          duration: 0.16,
          gain: 0.15,
          filterType: 'bandpass',
          filterFreq: 950,
          filterEndFreq: 420,
          filterQ: 1.6,
        });
        this.scheduleTone(ctx, now, {
          type: 'triangle',
          freq: 180,
          endFreq: 90,
          duration: 0.1,
          gain: 0.16,
        });
        break;
      case 'altar':
        this.scheduleTone(ctx, now, {
          type: 'sine',
          freq: 392 * pitch,
          duration: 0.28,
          gain: 0.18,
          attack: 0.02,
        });
        this.scheduleTone(ctx, now, {
          type: 'sine',
          freq: 587.33 * pitch,
          startOffset: 0.04,
          duration: 0.26,
          gain: 0.14,
          attack: 0.02,
        });
        break;
      case 'golden':
        this.playCoinChime(ctx, now, pitch);
        break;
      case 'normal':
        this.playWoodenClick(ctx, now, 300, 0.1);
        break;
    }
  }

  private playCoinChime(ctx: AudioContextLike, now: number, pitch: number): void {
    const base = 783.99 * Math.min(1.8, pitch);
    this.scheduleTone(ctx, now, {
      type: 'sine',
      freq: base,
      duration: 0.1,
      gain: 0.18,
      attack: 0.003,
    });
    this.scheduleTone(ctx, now, {
      type: 'sine',
      freq: base * 1.335,
      startOffset: 0.055,
      duration: 0.2,
      gain: 0.2,
      attack: 0.003,
    });
  }

  private playPromotionArpeggio(ctx: AudioContextLike, now: number): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, index) => {
      this.scheduleTone(ctx, now, {
        type: 'triangle',
        freq,
        startOffset: index * 0.06,
        duration: index === notes.length - 1 ? 0.34 : 0.16,
        gain: 0.2,
        attack: 0.008,
      });
    });
  }

  private playVictoryTriad(ctx: AudioContextLike, now: number): void {
    const notes = [
      { freq: 392.0, offset: 0, dur: 0.24 },
      { freq: 493.88, offset: 0.09, dur: 0.26 },
      { freq: 587.33, offset: 0.18, dur: 0.28 },
      { freq: 783.99, offset: 0.27, dur: 0.56 },
    ];
    for (const note of notes) {
      this.scheduleTone(ctx, now, {
        type: 'triangle',
        freq: note.freq,
        startOffset: note.offset,
        duration: note.dur,
        gain: 0.22,
        attack: 0.012,
      });
      this.scheduleTone(ctx, now, {
        type: 'sine',
        freq: note.freq * 0.5,
        startOffset: note.offset,
        duration: note.dur,
        gain: 0.12,
        attack: 0.015,
      });
    }
  }

  private playDefeatCadence(ctx: AudioContextLike, now: number): void {
    const notes = [
      { freq: 329.63, offset: 0, dur: 0.24 },
      { freq: 293.66, offset: 0.16, dur: 0.24 },
      { freq: 261.63, offset: 0.32, dur: 0.28 },
      { freq: 220.0, offset: 0.48, dur: 0.52 },
    ];
    for (const note of notes) {
      this.scheduleTone(ctx, now, {
        type: 'sine',
        freq: note.freq,
        endFreq: note.freq * 0.97,
        startOffset: note.offset,
        duration: note.dur,
        gain: 0.2,
        attack: 0.018,
      });
    }
  }
}

const defaultSynth = new ChessCascadeSynth();

export function playEventSound(event: GameEvent, chainIndex = 0): boolean {
  return defaultSynth.playEvent(event, chainIndex);
}

export function setMuted(muted: boolean): void {
  defaultSynth.setMuted(muted);
}

export function isMuted(): boolean {
  return defaultSynth.isMuted();
}

export function toggleMuted(): boolean {
  return defaultSynth.toggleMuted();
}

export function setVolume(volume: number): void {
  defaultSynth.setVolume(volume);
}

export function getVolume(): number {
  return defaultSynth.getVolume();
}

export function unlockAudio(): boolean {
  return defaultSynth.unlock();
}
