import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { isValidMembershipDate } from './membership-rules';
import { Restaurant, RestaurantsApi } from './restaurants-api';

/** Cambia o quita la fecha de vencimiento de la membresía (solo superadmin). */
@Component({
  selector: 'sh-restaurant-expiry-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './restaurant-expiry-dialog.html',
  styleUrls: ['../../core/ui/dialog.css'],
})
export class RestaurantExpiryDialog {
  private readonly api = inject(RestaurantsApi);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly restaurant = input.required<Restaurant>();
  readonly saved = output<Restaurant>();
  readonly closed = output<void>();

  protected readonly date = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly dateError = signal<string | undefined>(undefined);

  constructor() {
    afterNextRender(() => {
      this.date.set(this.restaurant().membresia_vence_en ?? '');
      const el = this.dialog().nativeElement;
      el.showModal?.();
      el.querySelector<HTMLElement>('input')?.focus();
    });
  }

  protected onCancel(event: Event): void {
    if (this.busy()) event.preventDefault();
  }

  protected onInput(value: string): void {
    this.date.set(value);
    this.dateError.set(undefined);
  }

  protected clear(): void {
    this.onInput('');
  }

  protected async onConfirm(event: Event): Promise<void> {
    event.preventDefault();
    this.error.set(undefined);
    const value = this.date().trim();
    if (value && !isValidMembershipDate(value)) {
      this.dateError.set('Ingresa una fecha válida.');
      return;
    }
    this.busy.set(true);
    try {
      const updated = await this.api.setMembershipExpiry(this.restaurant().id, value || null);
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
    if (typeof el.close === 'function') el.close();
    else this.closed.emit();
  }
}
