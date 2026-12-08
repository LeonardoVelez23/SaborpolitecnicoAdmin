import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { SessionStore } from '../../core/auth/session-store';
import { ToastService } from '../../core/ui/toast.service';
import { cuisineTagLabel } from './cuisine-tags-rules';
import { RestaurantDialog } from './restaurant-dialog';
import { Restaurant, RestaurantsApi } from './restaurants-api';

/** «Mi restaurante»: el admin de restaurante edita los datos y etiquetas del suyo. */
@Component({
  selector: 'sh-my-restaurant-page',
  imports: [RestaurantDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error(); as message) {
      <div class="banner banner--error" role="alert">
        {{ message }}
        <button type="button" class="link-button" (click)="load()">Reintentar</button>
      </div>
    }

    <section class="panel" aria-labelledby="mi-restaurante-titulo">
      <div class="panel__head">
        <h2 id="mi-restaurante-titulo">Mi restaurante</h2>
        @if (restaurant()) {
          <button type="button" class="btn btn--primary" (click)="editing.set(true)">Editar</button>
        }
      </div>
      @if (restaurant(); as r) {
        <p class="name">{{ r.nombre }}</p>
        @if (r.ruc) {
          <p class="meta">RUC {{ r.ruc }}</p>
        }
        @if (r.correo_electronico || r.telefono) {
          <p class="meta">{{ r.correo_electronico }} {{ r.telefono }}</p>
        }
        <p class="meta">
          Etiquetas de cocina:
          {{ tagLabels().length ? tagLabels().join(', ') : 'Sin etiquetas' }}
        </p>
      } @else if (!error()) {
        <p class="empty" role="status">Cargando restaurante…</p>
      }
    </section>

    @if (editing() && restaurant(); as r) {
      <sh-restaurant-dialog
        [restaurant]="r"
        (saved)="onSaved($event)"
        (closed)="editing.set(false)"
      />
    }
  `,
})
export class MyRestaurantPage {
  private readonly api = inject(RestaurantsApi);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);

  protected readonly restaurant = signal<Restaurant | undefined>(undefined);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly editing = signal(false);
  protected readonly tagLabels = computed(() =>
    (this.restaurant()?.etiquetas_cocina ?? []).map(cuisineTagLabel),
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    const id = this.session.user()?.restaurante_id;
    if (!id) {
      this.error.set('Tu cuenta no tiene un restaurante asignado.');
      return;
    }
    try {
      this.restaurant.set(await this.api.get(id));
      this.error.set(undefined);
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }

  protected onSaved(updated: Restaurant): void {
    this.restaurant.set(updated);
    this.toast.success('Restaurante actualizado.');
  }
}
