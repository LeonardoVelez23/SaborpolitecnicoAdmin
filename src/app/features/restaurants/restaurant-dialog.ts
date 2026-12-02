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
import { Restaurant, RestaurantsApi } from './restaurants-api';
import {
  mapRestaurantServerError,
  MAX_RESTAURANT_EMAIL,
  MAX_RESTAURANT_NAME,
  MAX_RESTAURANT_PHONE,
  RestaurantDraft,
  RestaurantField,
  RestaurantFieldErrors,
  RUC_LENGTH,
  toRestaurantCreateInput,
  toRestaurantUpdateInput,
  validateRestaurantDraft,
} from './restaurants-rules';

const EMPTY_DRAFT: RestaurantDraft = {
  nombre: '',
  ruc: '',
  telefono: '',
  correo_electronico: '',
};

/** Diálogo modal para crear o editar un restaurante (RF-35, RN-24). */
@Component({
  selector: 'sh-restaurant-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './restaurant-dialog.html',
  styleUrls: ['../../core/ui/dialog.css', './restaurant-dialog.css'],
})
export class RestaurantDialog {
  private readonly api = inject(RestaurantsApi);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  /** Restaurante a editar; sin él se crea uno nuevo. */
  readonly restaurant = input<Restaurant | undefined>(undefined);

  readonly saved = output<Restaurant>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);
  protected readonly serverError = signal<string | undefined>(undefined);
  protected readonly fieldErrors = signal<RestaurantFieldErrors>({});
  protected readonly draft = signal<RestaurantDraft>(EMPTY_DRAFT);

  protected readonly maxName = MAX_RESTAURANT_NAME;
  protected readonly rucLength = RUC_LENGTH;
  protected readonly maxPhone = MAX_RESTAURANT_PHONE;
  protected readonly maxEmail = MAX_RESTAURANT_EMAIL;

  protected readonly isEditing = computed(() => this.restaurant() !== undefined);

  constructor() {
    afterNextRender(() => {
      const existing = this.restaurant();
      if (existing) {
        this.draft.set({
          nombre: existing.nombre,
          ruc: existing.ruc ?? '',
          telefono: existing.telefono ?? '',
          correo_electronico: existing.correo_electronico ?? '',
        });
      }
      const el = this.dialog().nativeElement;
      el.showModal?.();
      el.querySelector<HTMLInputElement>('#r-nombre')?.focus();
    });
  }

  protected onCancel(event: Event): void {
    if (this.busy()) {
      event.preventDefault();
    }
  }

  protected setField<K extends RestaurantField>(field: K, value: string): void {
    this.draft.update((d) => ({ ...d, [field]: value }));
    if (this.fieldErrors()[field]) {
      this.fieldErrors.update((errs) => {
        const next = { ...errs };
        delete next[field];
        return next;
      });
    }
  }

  protected async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    const errors = validateRestaurantDraft(this.draft());
    this.fieldErrors.set(errors);
    this.serverError.set(undefined);
    if (Object.keys(errors).length > 0) {
      this.focusFirstInvalid(errors);
      return;
    }

    this.busy.set(true);
    try {
      const existing = this.restaurant();
      const result = existing
        ? await this.api.update(existing.id, toRestaurantUpdateInput(this.draft()))
        : await this.api.create(toRestaurantCreateInput(this.draft()));

      this.saved.emit(result);
      this.close();
    } catch (e) {
      const mapped = mapRestaurantServerError(e);
      this.serverError.set(mapped.banner);
      this.fieldErrors.set(mapped.fieldErrors);
      this.focusFirstInvalid(mapped.fieldErrors);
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

  private focusFirstInvalid(errors: RestaurantFieldErrors): void {
    const order: readonly RestaurantField[] = ['nombre', 'ruc', 'telefono', 'correo_electronico'];
    const idMap: Record<RestaurantField, string> = {
      nombre: '#r-nombre',
      ruc: '#r-ruc',
      telefono: '#r-telefono',
      correo_electronico: '#r-correo',
    };
    for (const field of order) {
      if (errors[field]) {
        this.dialog().nativeElement.querySelector<HTMLElement>(idMap[field])?.focus();
        return;
      }
    }
  }
}
