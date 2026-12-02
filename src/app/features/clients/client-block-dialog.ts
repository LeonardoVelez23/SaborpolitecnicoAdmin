import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { ClientAffiliation, ClientBlockInput, ClientsApi, RestaurantOption } from './clients-api';
import { MAX_BLOCK_REASON, validateBlockReason } from './clients-rules';

export interface ClientBlockTarget {
  readonly id: number;
  readonly nombre: string;
  /** `true` para bloquear al cliente; `false` para desbloquearlo. */
  readonly bloqueado: boolean;
  /** Motivo actual del bloqueo (se muestra como contexto al desbloquear). */
  readonly motivoActual?: string | null;
}

/** Diálogo de confirmación para bloquear o desbloquear un cliente en el restaurante (RF-44, RN-28). */
@Component({
  selector: 'sh-client-block-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './client-block-dialog.html',
  styleUrls: ['../../core/ui/dialog.css', './client-block-dialog.css'],
})
export class ClientBlockDialog {
  private readonly api = inject(ClientsApi);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly target = input.required<ClientBlockTarget>();
  /** Solo `superadmin` debe elegir `restaurante_id`. */
  readonly needsRestaurant = input(false);
  readonly restaurants = input<RestaurantOption[]>([]);
  readonly saved = output<ClientAffiliation>();
  readonly closed = output<void>();

  protected readonly restaurantId = signal('');
  protected readonly restaurantError = signal<string | undefined>(undefined);
  protected readonly reason = signal('');
  protected readonly reasonError = signal<string | undefined>(undefined);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | undefined>(undefined);

  protected readonly maxReasonLength = MAX_BLOCK_REASON;
  protected readonly isBlocking = computed(() => this.target().bloqueado);
  protected readonly reasonLength = computed(() => this.reason().trim().length);

  constructor() {
    afterNextRender(() => {
      if (this.needsRestaurant() && this.restaurants().length === 1) {
        this.restaurantId.set(String(this.restaurants()[0].id));
      }
      const el = this.dialog().nativeElement;
      el.showModal?.();
      this.focusInitialControl(el);
    });
  }

  protected onCancel(event: Event): void {
    if (this.busy()) {
      event.preventDefault();
    }
  }

  protected onRestaurantChange(value: string): void {
    this.restaurantId.set(value);
    this.restaurantError.set(undefined);
    this.error.set(undefined);
  }

  protected onReasonInput(value: string): void {
    this.reason.set(value);
    this.reasonError.set(undefined);
  }

  protected async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    this.error.set(undefined);

    let hasError = false;
    if (this.needsRestaurant() && !this.restaurantId()) {
      this.restaurantError.set('Elige un restaurante.');
      hasError = true;
    }

    if (this.isBlocking()) {
      const reasonErr = validateBlockReason(this.reason());
      this.reasonError.set(reasonErr);
      if (reasonErr) hasError = true;
    }

    if (hasError) {
      this.focusFirstInvalidControl();
      return;
    }

    const input: ClientBlockInput = {
      bloqueado: this.isBlocking(),
      ...(this.isBlocking() ? { motivo: this.reason().trim() } : {}),
      ...(this.needsRestaurant() ? { restaurante_id: Number(this.restaurantId()) } : {}),
    };

    this.busy.set(true);
    try {
      const updated = await this.api.setBlocked(this.target().id, input);
      this.saved.emit(updated);
      this.close();
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected close(): void {
    const el = this.dialog().nativeElement;
    if (typeof el.close === 'function') {
      el.close();
    } else {
      this.closed.emit();
    }
  }

  private focusInitialControl(dialog: HTMLDialogElement): void {
    const selector = this.needsRestaurant()
      ? '#b-restaurante'
      : this.isBlocking()
        ? '#b-motivo'
        : 'button[type="button"]';
    dialog.querySelector<HTMLElement>(selector)?.focus();
  }

  private focusFirstInvalidControl(): void {
    const dialog = this.dialog().nativeElement;
    if (this.restaurantError()) {
      dialog.querySelector<HTMLElement>('#b-restaurante')?.focus();
    } else if (this.reasonError()) {
      dialog.querySelector<HTMLElement>('#b-motivo')?.focus();
    }
  }
}
