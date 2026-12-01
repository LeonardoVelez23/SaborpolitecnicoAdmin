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
import {
  BranchCreateInput,
  BranchesApi,
  BranchUpdateInput,
  DayKey,
  ManagedBranch,
  RestaurantRef,
} from './branches-api';
import {
  COORDINATES_HELP,
  DayScheduleDraft,
  draftToSchedule,
  formatCoordinates,
  parseCoordinatePair,
  scheduleToDraft,
  toCoordinatePayload,
  validateCoordinatePair,
  validateScheduleDraft,
} from './branch-rules';

interface BranchModel {
  restaurante: string;
  nombre: string;
  direccion: string;
  telefono: string;
  payphone_store_id: string;
  activa: boolean;
  latitud: string;
  longitud: string;
}

/** Crear o editar una sucursal con ubicación y horario (RF-36, RN-24). */
@Component({
  selector: 'sh-branch-dialog',
  imports: [FormField],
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
  readonly closed = output<void>();
  readonly saved = output<ManagedBranch>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly scheduleError = signal<string | undefined>(undefined);
  protected readonly coordinatesHelp = COORDINATES_HELP;

  protected readonly model = signal<BranchModel>({
    restaurante: '',
    nombre: '',
    direccion: '',
    telefono: '',
    payphone_store_id: '',
    activa: true,
    latitud: '',
    longitud: '',
  });

  private readonly initialSchedule = scheduleToDraft(null);
  protected readonly unrestrictedSchedule = signal(this.initialSchedule.unrestricted);
  protected readonly scheduleDays = signal<DayScheduleDraft[]>(this.initialSchedule.days);

  protected readonly isEditing = computed(() => this.branch() !== undefined);
  protected readonly hasCoordinates = computed(
    () => this.model().latitud.trim().length > 0 || this.model().longitud.trim().length > 0,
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
          activa: b.activa,
          latitud: b.latitud !== null && b.latitud !== undefined ? String(b.latitud) : '',
          longitud: b.longitud !== null && b.longitud !== undefined ? String(b.longitud) : '',
        });
        const draft = scheduleToDraft(b.horario);
        this.unrestrictedSchedule.set(draft.unrestricted);
        this.scheduleDays.set(draft.days);
      } else if (this.needsRestaurant() && this.restaurants().length === 1) {
        this.model.update((m) => ({ ...m, restaurante: String(this.restaurants()[0].id) }));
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

  protected clearCoordinates(): void {
    this.model.update((m) => ({ ...m, latitud: '', longitud: '' }));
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
        const m = this.model();
        const horario = draftToSchedule(this.unrestrictedSchedule(), this.scheduleDays());
        const existing = this.branch();
        let result: ManagedBranch;

        if (existing && !this.fullEdit()) {
          const changes: BranchUpdateInput = {
            telefono: m.telefono.trim() || null,
            horario,
          };
          result = await this.api.update(existing.id, changes);
        } else if (existing) {
          const coords = toCoordinatePayload(m.latitud, m.longitud);
          const changes: BranchUpdateInput = {
            nombre: m.nombre.trim(),
            direccion: m.direccion.trim(),
            telefono: m.telefono.trim() || null,
            payphone_store_id: m.payphone_store_id.trim() || null,
            activa: m.activa,
            horario,
            latitud: coords.latitud,
            longitud: coords.longitud,
          };
          result = await this.api.update(existing.id, changes);
        } else {
          const coords = toCoordinatePayload(m.latitud, m.longitud);
          const telefono = m.telefono.trim();
          const storeId = m.payphone_store_id.trim();
          const input: BranchCreateInput = {
            ...(this.needsRestaurant() ? { restaurante_id: Number(m.restaurante) } : {}),
            nombre: m.nombre.trim(),
            direccion: m.direccion.trim(),
            ...(telefono ? { telefono } : {}),
            ...(storeId ? { payphone_store_id: storeId } : {}),
            activa: m.activa,
            horario,
            latitud: coords.latitud,
            longitud: coords.longitud,
          };
          result = await this.api.create(input);
        }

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
