import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { StaffUser } from '../auth/session-store';
import {
  formatSuspensionDate,
  isSuspended,
  membershipNotice,
  MyRestaurantStatus,
} from './restaurant-status-rules';

/** Aviso persistente (no descartable) cuando el restaurante del usuario está suspendido. */
@Component({
  selector: 'sh-restaurant-suspension-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (notice(); as text) {
      <div class="membership" role="status">
        <p>{{ text }}</p>
      </div>
    }
    @if (visible()) {
      <div class="suspension" role="alert">
        <p class="suspension__title">
          Tu restaurante está suspendido. Los clientes no pueden hacer pedidos.
        </p>
        @if (status()?.motivo_suspension; as reason) {
          <p class="suspension__detail">Mensaje de la plataforma: {{ reason }}</p>
        }
        @if (date(); as when) {
          <p class="suspension__detail">Suspendido el {{ when }}</p>
        }
      </div>
    }
  `,
  styles: `
    .membership {
      padding: 0.75rem 1.25rem;
      background: var(--sh-warning-muted);
      border-bottom: 2px solid var(--sh-warning);
      color: var(--sh-warning);
    }
    .membership p {
      margin: 0;
    }
    .suspension {
      margin: 0;
      padding: 0.75rem 1.25rem;
      background: var(--sh-danger-muted);
      border-bottom: 2px solid var(--sh-danger);
      color: var(--sh-danger);
    }
    .suspension p {
      margin: 0;
    }
    .suspension__title {
      font-weight: 700;
    }
    .suspension__detail {
      margin-top: 0.25rem !important;
      font-size: 0.875rem;
      overflow-wrap: anywhere;
    }
  `,
})
export class RestaurantSuspensionBanner {
  readonly status = input<MyRestaurantStatus | undefined>(undefined);
  /** Usuario actual: solo admin_restaurante y admin ven el aviso de membresía. */
  readonly user = input<Pick<StaffUser, 'rol' | 'cargo'> | undefined>(undefined);
  protected readonly notice = computed(() => membershipNotice(this.status(), this.user()));
  protected readonly visible = computed(() => isSuspended(this.status()));
  protected readonly date = computed(() => formatSuspensionDate(this.status()?.suspendido_en));
}
