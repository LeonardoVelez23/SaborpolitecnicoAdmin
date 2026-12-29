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
import { form, FormField, maxLength, submit, validate } from '@angular/forms/signals';
import { errorMessage } from '../../core/api/api';
import { MapPicker, PickedPosition } from '../../shared/map-picker/map-picker';
import { BranchesApi, DayKey, ManagedBranch, RestaurantRef } from './branches-api';
import {
  BranchDraft,
  COORDINATES_HELP,
  DayScheduleDraft,
  deliveryFromManagedBranch,
  draftToSchedule,
  EMPTY_DELIVERY_DRAFT,
  formatCoordinates,
  GOOGLE_PLACE_ID_HELP_URL,
  googleMapsPlaceUrl,
  hasValidCoordinates,
  parseCoordinatePair,
  scheduleToDraft,
  toBranchCreate,
  toBranchUpdate,
  validateCoordinatePair,
  validateDeliveryConfig,
  validateGooglePlaceId,
  validateScheduleDraft,
} from './branch-rules';

/** Crear o editar una sucursal con ubicación y horario (RF-36, RN-24). */
@Component({
  selector: 'sh-branch-dialog',
  imports: [FormField, MapPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './branch-dialog.html',
  styleUrls: ['../../core/ui/dialog.css', './branch-dialog.css'],
})
export class BranchDialog {
  private readonly api = inject(BranchesApi);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  /** Sucursal a editar; sin ella se crea una nueva. */
  readonly branch = input<ManagedBranch | undefined>(undefined);
  /** `true` para `admin_restaurante` y `superadmin`; `false` para admin de sucursal. */
  readonly fullEdit = input(true);
  /** Solo para `superadmin` al crear una sucursal. */
  readonly needsRestaurant = input(false);
  readonly restaurants = input<RestaurantRef[]>([]);
  /** Restaurante preseleccionado al crear (p. ej. acceso rápido desde Restaurantes). */
  readonly defaultRestaurantId = input<number | undefined>(undefined);
  readonly closed = output<void>();
  readonly saved = output<ManagedBranch>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly scheduleError = signal<string | undefined>(undefined);
  protected readonly coordinatesHelp = COORDINATES_HELP;
  protected readonly placeIdHelpUrl = GOOGLE_PLACE_ID_HELP_URL;

  protected readonly model = signal<BranchDraft>({
    restaurante: '',
    nombre: '',
    direccion: '',
    telefono: '',
    payphone_store_id: '',
    google_place_id: '',
    activa: true,
    latitud: '',
    longitud: '',
    ...EMPTY_DELIVERY_DRAFT,
  });

  private readonly initialSchedule = scheduleToDraft(null);
  protected readonly unrestrictedSchedule = signal(this.initialSchedule.unrestricted);
  protected readonly scheduleDays = signal<DayScheduleDraft[]>(this.initialSchedule.days);

  protected readonly isEditing = computed(() => this.branch() !== undefined);
  protected readonly hasCoordinates = computed(
    () => this.model().latitud.trim().length > 0 || this.model().longitud.trim().length > 0,
  );
  protected readonly hasValidLocation = computed(() =>
    hasValidCoordinates(this.model().latitud, this.model().longitud),
  );
  protected readonly placeTestUrl = computed(() =>
    googleMapsPlaceUrl(this.model().nombre, this.model().google_place_id),
  );
  protected readonly readOnlyCoords = computed(() => {
    const b = this.branch();
    return b ? formatCoordinates(b.latitud, b.longitud) : '';
  });

  protected readonly branchForm = form(this.model, (path) => {
    validate(path.restaurante, ({ value }) =>
      this.fullEdit() && !this.isEditing() && this.needsRestaurant() && !value()
        ? { kind: 'required', message: 'Elige un restaurante.' }
        : undefined,
    );
    validate(path.nombre, ({ value }) =>
      this.fullEdit() && !value().trim()
        ? { kind: 'required', message: 'El nombre es obligatorio.' }
        : undefined,
    );
    maxLength(path.nombre, 150, { message: 'Máximo 150 caracteres.' });
    validate(path.direccion, ({ value }) =>
      this.fullEdit() && !value().trim()
        ? { kind: 'required', message: 'La dirección es obligatoria.' }
        : undefined,
    );
    maxLength(path.direccion, 255, { message: 'Máximo 255 caracteres.' });
    maxLength(path.telefono, 20, { message: 'Máximo 20 caracteres.' });
    maxLength(path.payphone_store_id, 100, { message: 'Máximo 100 caracteres.' });
    validate(path.google_place_id, ({ value }) => {
      if (!this.fullEdit()) return undefined;
      const err = validateGooglePlaceId(value());
      return err ? { kind: 'google_place_id', message: err } : undefined;
    });
    validate(path.latitud, ({ value, valueOf }) => {
      if (!this.fullEdit()) return undefined;
      const err = validateCoordinatePair(value(), valueOf(path.longitud)).latitud;
      return err ? { kind: 'latitud', message: err } : undefined;
    });
    validate(path.longitud, ({ value, valueOf }) => {
      if (!this.fullEdit()) return undefined;
      const err = validateCoordinatePair(valueOf(path.latitud), value()).longitud;
      return err ? { kind: 'longitud', message: err } : undefined;
    });
    validate(path.envio_activo, ({ value, valueOf }) => {
      const hasLocation = hasValidCoordinates(valueOf(path.latitud), valueOf(path.longitud));
      const err = validateDeliveryConfig(
        {
          envio_activo: value(),
          envio_radio_km: valueOf(path.envio_radio_km),
          envio_costo: valueOf(path.envio_costo),
          envio_minimo: valueOf(path.envio_minimo),
          envio_minutos_extra: valueOf(path.envio_minutos_extra),
        },
        hasLocation,
      ).envio_activo;
      return err ? { kind: 'envio_activo', message: err } : undefined;
    });
    validate(path.envio_radio_km, ({ value, valueOf }) => {
      const hasLocation = hasValidCoordinates(valueOf(path.latitud), valueOf(path.longitud));
      const err = validateDeliveryConfig(
        {
          envio_activo: valueOf(path.envio_activo),
          envio_radio_km: value(),
          envio_costo: valueOf(path.envio_costo),
          envio_minimo: valueOf(path.envio_minimo),
          envio_minutos_extra: valueOf(path.envio_minutos_extra),
        },
        hasLocation,
      ).envio_radio_km;
      return err ? { kind: 'envio_radio_km', message: err } : undefined;
    });
    validate(path.envio_costo, ({ value, valueOf }) => {
      const hasLocation = hasValidCoordinates(valueOf(path.latitud), valueOf(path.longitud));
      const err = validateDeliveryConfig(
        {
          envio_activo: valueOf(path.envio_activo),
          envio_radio_km: valueOf(path.envio_radio_km),
          envio_costo: value(),
          envio_minimo: valueOf(path.envio_minimo),
          envio_minutos_extra: valueOf(path.envio_minutos_extra),
        },
        hasLocation,
      ).envio_costo;
      return err ? { kind: 'envio_costo', message: err } : undefined;
    });
    validate(path.envio_minimo, ({ value, valueOf }) => {
      const hasLocation = hasValidCoordinates(valueOf(path.latitud), valueOf(path.longitud));
      const err = validateDeliveryConfig(
        {
          envio_activo: valueOf(path.envio_activo),
          envio_radio_km: valueOf(path.envio_radio_km),
          envio_costo: valueOf(path.envio_costo),
          envio_minimo: value(),
          envio_minutos_extra: valueOf(path.envio_minutos_extra),
        },
        hasLocation,
      ).envio_minimo;
      return err ? { kind: 'envio_minimo', message: err } : undefined;
    });
    validate(path.envio_minutos_extra, ({ value, valueOf }) => {
      const hasLocation = hasValidCoordinates(valueOf(path.latitud), valueOf(path.longitud));
      const err = validateDeliveryConfig(
        {
          envio_activo: valueOf(path.envio_activo),
          envio_radio_km: valueOf(path.envio_radio_km),
          envio_costo: valueOf(path.envio_costo),
          envio_minimo: valueOf(path.envio_minimo),
          envio_minutos_extra: value(),
        },
        hasLocation,
      ).envio_minutos_extra;
      return err ? { kind: 'envio_minutos_extra', message: err } : undefined;
    });
  });

  constructor() {
    afterNextRender(() => {
      const b = this.branch();
      if (b) {
        this.model.set({
          restaurante: String(b.restaurante_id),
          nombre: b.nombre,
          direccion: b.direccion,
          telefono: b.telefono ?? '',
          payphone_store_id: b.payphone_store_id ?? '',
          google_place_id: b.google_place_id ?? '',
          activa: b.activa,
          latitud: b.latitud !== null && b.latitud !== undefined ? String(b.latitud) : '',
          longitud: b.longitud !== null && b.longitud !== undefined ? String(b.longitud) : '',
          ...deliveryFromManagedBranch(b),
        });
        const draft = scheduleToDraft(b.horario);
        this.unrestrictedSchedule.set(draft.unrestricted);
        this.scheduleDays.set(draft.days);
      } else if (this.needsRestaurant()) {
        const preset = this.defaultRestaurantId();
        if (preset !== undefined) {
          this.model.update((m) => ({ ...m, restaurante: String(preset) }));
        } else if (this.restaurants().length === 1) {
          this.model.update((m) => ({ ...m, restaurante: String(this.restaurants()[0].id) }));
        }
      }
      this.dialog().nativeElement.showModal?.();
    });
  }

  protected onCoordinatePaste(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text') ?? '';
    const pair = parseCoordinatePair(text, true);
    if (!pair) return;
    event.preventDefault();
    this.applyCoordinatePair(pair.latitud, pair.longitud);
  }

  protected onCoordinateInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    const pair = parseCoordinatePair(value, false);
    if (!pair) return;
    this.applyCoordinatePair(pair.latitud, pair.longitud);
  }

  protected onMapPosition(position: PickedPosition): void {
    this.applyCoordinatePair(position.latitud, position.longitud);
  }

  protected clearCoordinates(): void {
    this.model.update((m) => ({ ...m, latitud: '', longitud: '' }));
  }

  protected onDeliveryToggle(): void {
    this.branchForm.envio_activo().markAsTouched();
  }

  protected toggleDay(key: DayKey, open: boolean): void {
    this.scheduleDays.update((days) => days.map((d) => (d.key === key ? { ...d, open } : d)));
    this.scheduleError.set(undefined);
  }

  protected setDayTime(key: DayKey, field: 'start' | 'end', value: string): void {
    this.scheduleDays.update((days) =>
      days.map((d) => (d.key === key ? { ...d, [field]: value } : d)),
    );
    this.scheduleError.set(undefined);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    const schedErr = validateScheduleDraft(this.unrestrictedSchedule(), this.scheduleDays());
    this.scheduleError.set(schedErr);
    if (schedErr) return;

    void submit(this.branchForm, async () => {
      this.busy.set(true);
      this.error.set(undefined);
      try {
        const horario = draftToSchedule(this.unrestrictedSchedule(), this.scheduleDays());
        const existing = this.branch();
        const result = existing
          ? await this.api.update(
              existing.id,
              toBranchUpdate(this.model(), horario, this.fullEdit()),
            )
          : await this.api.create(toBranchCreate(this.model(), horario, this.needsRestaurant()));

        this.saved.emit(result);
        this.close();
      } catch (e) {
        this.error.set(errorMessage(e));
      } finally {
        this.busy.set(false);
      }
    });
  }

  protected close(): void {
    const el = this.dialog().nativeElement;
    if (typeof el.close === 'function') {
      el.close();
    } else {
      this.closed.emit();
    }
  }

  private applyCoordinatePair(latitud: string, longitud: string): void {
    this.model.update((m) => ({ ...m, latitud, longitud }));
    this.branchForm.latitud().markAsTouched();
    this.branchForm.longitud().markAsTouched();
  }
}
