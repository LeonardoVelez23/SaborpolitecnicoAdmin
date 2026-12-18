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
  formatMembershipDate,
  RENEWAL_MONTHS,
  renewalDate,
  renewalSuspensionNote,
  todayInEcuador,
} from './membership-rules';
import { Restaurant, RestaurantsApi } from './restaurants-api';

/** Renovación de la membresía por 1, 3, 6 o 12 meses (solo superadmin). */
@Component({
  selector: 'sh-restaurant-renew-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './restaurant-renew-dialog.html',
  styleUrls: ['../../core/ui/dialog.css'],
})
export class RestaurantRenewDialog {
  private readonly api = inject(RestaurantsApi);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly restaurant = input.required<Restaurant>();
  readonly saved = output<Restaurant>();
  readonly closed = output<void>();

  protected readonly months = RENEWAL_MONTHS;
  protected readonly selected = signal(1);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | undefined>(undefined);

  protected readonly result = computed(() =>
    formatMembershipDate(
      renewalDate(this.restaurant().membresia_vence_en, this.selected(), todayInEcuador()),
    ),
  );
  protected readonly suspensionNote = computed(() => renewalSuspensionNote(this.restaurant()));
  protected readonly current = computed(() =>
    formatMembershipDate(this.restaurant().membresia_vence_en),
  );

  constructor() {
    afterNextRender(() => {
      const el = this.dialog().nativeElement;
      el.showModal?.();
      el.querySelector<HTMLElement>('select')?.focus();
    });
  }

  protected onCancel(event: Event): void {
    if (this.busy()) event.preventDefault();
  }

  protected async onConfirm(event: Event): Promise<void> {
    event.preventDefault();
    this.error.set(undefined);
    this.busy.set(true);
    try {
      const updated = await this.api.renew(this.restaurant().id, this.selected());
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
