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
import {
  MAX_SUSPENSION_REASON,
  normalizeSuspensionReason,
  SUSPENSION_REASON_EXAMPLE,
  validateSuspensionReason,
} from '../../core/restaurant-status/restaurant-status-rules';
import { SUSPENSION_REASON_EXPIRED } from './membership-rules';
import { Restaurant, RestaurantsApi } from './restaurants-api';

/** Diálogo de confirmación para suspender o reactivar un restaurante (RF-35, RN-22). */
@Component({
  selector: 'sh-restaurant-status-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './restaurant-status-dialog.html',
  styleUrls: ['../../core/ui/dialog.css', './restaurant-status-dialog.css'],
})
export class RestaurantStatusDialog {
  private readonly api = inject(RestaurantsApi);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly restaurant = input.required<Restaurant>();
  readonly branchCount = input(0);
  /** Con el restaurante suspendido, edita solo el motivo en vez de reactivar. */
  readonly editReason = input(false);

  readonly saved = output<Restaurant>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | undefined>(undefined);

  protected readonly reason = signal('');
  protected readonly reasonError = signal<string | undefined>(undefined);
  protected readonly maxReason = MAX_SUSPENSION_REASON;
  protected readonly reasonExample = SUSPENSION_REASON_EXAMPLE;

  protected readonly isSuspending = computed(() => this.restaurant().estado === 'activo');
  protected readonly isEditingReason = computed(() => !this.isSuspending() && this.editReason());
  protected readonly showsReason = computed(() => this.isSuspending() || this.isEditingReason());

  constructor() {
    afterNextRender(() => {
      const r = this.restaurant();
      const suggested =
        r.estado === 'activo' && r.membresia_estado === 'vencida' ? SUSPENSION_REASON_EXPIRED : '';
      this.reason.set(r.motivo_suspension ?? suggested);
      const el = this.dialog().nativeElement;
      el.showModal?.();
      el.querySelector<HTMLButtonElement>('button[type="button"]')?.focus();
    });
  }

  protected onReasonInput(value: string): void {
    this.reason.set(value);
    if (this.reasonError()) this.reasonError.set(undefined);
  }

  protected onCancel(event: Event): void {
    if (this.busy()) {
      event.preventDefault();
    }
  }

  protected async onConfirm(event: Event): Promise<void> {
    event.preventDefault();
    this.error.set(undefined);
    if (this.showsReason()) {
      const invalid = validateSuspensionReason(this.reason(), this.isEditingReason());
      this.reasonError.set(invalid);
      if (invalid) return;
    }
    this.busy.set(true);
    try {
      const id = this.restaurant().id;
      const motivo = normalizeSuspensionReason(this.reason());
      const updated = this.isEditingReason()
        ? await this.api.updateSuspensionReason(id, motivo as string)
        : this.isSuspending()
          ? await this.api.suspend(id, motivo)
          : await this.api.setStatus(id, 'activo');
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
}
