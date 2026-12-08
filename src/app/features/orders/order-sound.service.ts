import { inject, Injectable, InjectionToken, OnDestroy, signal } from '@angular/core';

export const ORDERS_SOUND_STORAGE_KEY = 'sh_orders_sound';

/** Subconjunto mínimo de Web Audio API usado para emitir el aviso sonoro (facilita pruebas). */
export interface AudioGainParamLike {
  setValueAtTime(value: number, startTime: number): void;
  exponentialRampToValueAtTime(value: number, endTime: number): void;
}

export interface AudioOscillatorLike {
  type: OscillatorType;
  frequency: { setValueAtTime(value: number, startTime: number): void };
  connect(destination: unknown): void;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioGainNodeLike {
  gain: AudioGainParamLike;
  connect(destination: unknown): void;
}

export interface AudioContextLike {
  readonly state: AudioContextState;
  readonly currentTime: number;
  readonly destination: unknown;
  resume(): Promise<void>;
  close?(): Promise<void>;
  createOscillator(): AudioOscillatorLike;
  createGain(): AudioGainNodeLike;
}

export type AudioContextFactory = () => AudioContextLike | null;

/** Fábrica inyectable de `AudioContext` para desacoplar Web Audio API y facilitar tests. */
export const AUDIO_CONTEXT_FACTORY = new InjectionToken<AudioContextFactory>(
  'AUDIO_CONTEXT_FACTORY',
  {
    providedIn: 'root',
    factory: () => defaultAudioContextFactory,
  },
);

function defaultAudioContextFactory(): AudioContextLike | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/**
 * Servicio de avisos sonoros para pedidos nuevos en el tablero (RF-101).
 * Usa Web Audio API sin archivos externos ni dependencias y persiste la preferencia
 * en `localStorage` (activado por defecto).
 */
@Injectable({ providedIn: 'root' })
export class OrderSoundService implements OnDestroy {
  private readonly createAudioContext = inject(AUDIO_CONTEXT_FACTORY);

  private context: AudioContextLike | null = null;
  private readonly enabledState = signal<boolean>(readStoredEnabled());
  private readonly needsActivationState = signal(false);

  /** Preferencia actual del usuario (activada por defecto). */
  readonly enabled = this.enabledState.asReadonly();
  /** `true` si el navegador bloqueó el audio por falta de interacción previa. */
  readonly needsActivation = this.needsActivationState.asReadonly();

  /** Activa o desactiva el sonido y persiste la preferencia en `localStorage`. */
  setEnabled(value: boolean): void {
    this.enabledState.set(value);
    writeStoredEnabled(value);
    if (!value) {
      this.needsActivationState.set(false);
      return;
    }
    void this.unlock();
  }

  /** Alterna el interruptor de sonido. */
  toggle(): void {
    this.setEnabled(!this.enabledState());
  }

  /**
   * Desbloquea el `AudioContext` desde un gesto explícito del usuario (botón «Activar sonido»).
   * Devuelve `true` si el audio quedó listo para reproducirse.
   */
  async unlock(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const running = ctx.state === 'running';
      this.needsActivationState.set(!running);
      return running;
    } catch {
      this.needsActivationState.set(true);
      return false;
    }
  }

  /** Reproduce un aviso corto de dos tonos cuando llegan pedidos nuevos en «solicitado». */
  async playNewOrder(): Promise<boolean> {
    if (!this.enabledState()) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;

    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state !== 'running') {
        this.needsActivationState.set(true);
        return false;
      }
      this.needsActivationState.set(false);
      this.playChime(ctx);
      return true;
    } catch {
      this.needsActivationState.set(true);
      return false;
    }
  }

  ngOnDestroy(): void {
    void this.context?.close?.();
    this.context = null;
  }

  private ensureContext(): AudioContextLike | null {
    if (this.context && this.context.state !== 'closed') {
      return this.context;
    }
    this.context = this.createAudioContext();
    return this.context;
  }

  private playChime(ctx: AudioContextLike): void {
    const start = ctx.currentTime;
    this.scheduleTone(ctx, 880, start, 0.12);
    this.scheduleTone(ctx, 1174.66, start + 0.14, 0.16);
  }

  private scheduleTone(
    ctx: AudioContextLike,
    frequency: number,
    startTime: number,
    duration: number,
  ): void {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency, startTime);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.exponentialRampToValueAtTime(0.18, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.01);
  }
}

function readStoredEnabled(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true;
    const raw = localStorage.getItem(ORDERS_SOUND_STORAGE_KEY);
    if (raw === 'false' || raw === '0') return false;
    return true;
  } catch {
    return true;
  }
}

function writeStoredEnabled(enabled: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(ORDERS_SOUND_STORAGE_KEY, String(enabled));
  } catch {
    // Ignorar errores de cuota o modo privado.
  }
}
