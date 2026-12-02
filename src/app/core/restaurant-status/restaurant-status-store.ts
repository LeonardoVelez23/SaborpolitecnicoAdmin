import { DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { SessionStore } from '../auth/session-store';
import { RestaurantStatusApi } from './restaurant-status-api';
import {
  MyRestaurantStatus,
  shouldCheckRestaurantStatus,
  STATUS_REFRESH_MS,
} from './restaurant-status-rules';

/**
 * Estado del restaurante del usuario para el aviso del shell. Se consulta al entrar y cada
 * 5 minutos; los fallos de red no muestran nada (el aviso es informativo).
 */
@Injectable()
export class RestaurantStatusStore {
  private readonly api = inject(RestaurantStatusApi);
  private readonly session = inject(SessionStore);
  private readonly stateSignal = signal<MyRestaurantStatus | undefined>(undefined);
  private timer: ReturnType<typeof setInterval> | undefined;

  readonly status = this.stateSignal.asReadonly();

  constructor() {
    effect(() => {
      const user = this.session.user();
      untracked(() => this.restart(shouldCheckRestaurantStatus(user)));
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  async refresh(): Promise<void> {
    if (!shouldCheckRestaurantStatus(this.session.user())) {
      this.stateSignal.set(undefined);
      return;
    }
    try {
      this.stateSignal.set(await this.api.mine());
    } catch {
      // Sin aviso: se conserva el último estado conocido.
    }
  }

  private restart(enabled: boolean): void {
    this.stop();
    if (!enabled) {
      this.stateSignal.set(undefined);
      return;
    }
    void this.refresh();
    this.timer = setInterval(() => void this.refresh(), STATUS_REFRESH_MS);
  }

  private stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }
}
