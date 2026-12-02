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
import { Restaurant, RestaurantsApi, RestaurantStatus } from './restaurants-api';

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

  readonly saved = output<Restaurant>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | undefined>(undefined);

  protected readonly isSuspending = computed(() => this.restaurant().estado === 'activo');
  protected readonly nextStatus = computed<RestaurantStatus>(() =>
    this.isSuspending() ? 'suspendido' : 'activo',
  );

  constructor() {
    afterNextRender(() => {
      const el = this.dialog().nativeElement;
      el.showModal?.();
      el.querySelector<HTMLButtonElement>('button[type="button"]')?.focus();
    });
  }

  protected onCancel(event: Event): void {
    if (this.busy()) {
      event.preventDefault();
    }
  }

  protected async onConfirm(event: Event): Promise<void> {
    event.preventDefault();
    this.busy.set(true);
    this.error.set(undefined);
    try {
      const updated = await this.api.setStatus(this.restaurant().id, this.nextStatus());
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
