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
import { RouterLink } from '@angular/router';
import { passwordRequirements } from '../../core/auth/password-policy';
import { StaffUser } from '../../core/auth/session-store';
import { BranchOption } from '../../core/branches/branch-directory-api';
import { Employee, RestaurantOption, UsersApi } from './users-api';
import {
  assignableCargosFor,
  canAssignCargo,
  canResetEmployeePassword,
  cargoLabel,
  EmployeeDraft,
  EmployeeField,
  EmployeeFieldErrors,
  isReservedCargo,
  mapEmployeeServerError,
  scopeLabelForCargo,
  SHIFT_SUGGESTIONS,
  targetLocationMode,
  toEmployeeCreateInput,
  toEmployeeUpdateInput,
  validateEmployeeDraft,
} from './users-rules';

const EMPTY_DRAFT: EmployeeDraft = {
  nombres: '',
  apellidos: '',
  identificacion: '',
  correo_electronico: '',
  telefono: '',
  cargo: 'cajero',
  turno_trabajo: '',
  sucursal_id: '',
  restaurante_id: '',
  contrasenia: '',
};

/** Diálogo modal para crear o editar un empleado (RF-07, RF-40, RN-24). */
@Component({
  selector: 'sh-employee-dialog',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './employee-dialog.html',
  styleUrls: ['../../core/ui/dialog.css', './employee-dialog.css'],
})
export class EmployeeDialog {
  private readonly api = inject(UsersApi);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  /** Empleado a editar; si se omite, crea uno nuevo. */
  readonly employee = input<Employee | undefined>(undefined);
  readonly actor = input.required<StaffUser>();
  readonly branches = input<readonly BranchOption[]>([]);
  readonly restaurants = input<readonly RestaurantOption[]>([]);
  readonly defaultBranchId = input<number | undefined>(undefined);
  /** Cargo preseleccionado al crear (p. ej. `admin_restaurante` desde Restaurantes). */
  readonly defaultCargo = input<string | undefined>(undefined);
  /** Restaurante preseleccionado al crear un `admin_restaurante`. */
  readonly defaultRestaurantId = input<number | undefined>(undefined);

  readonly saved = output<Employee>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly serverError = signal<string | undefined>(undefined);
  protected readonly fieldErrors = signal<EmployeeFieldErrors>({});
  protected readonly draft = signal<EmployeeDraft>(EMPTY_DRAFT);

  protected readonly shiftSuggestions = SHIFT_SUGGESTIONS;

  protected readonly isEditing = computed(() => this.employee() !== undefined);
  protected readonly isReservedTarget = computed(() => isReservedCargo(this.employee()?.cargo));
  protected readonly reservedCargoDisplay = computed(() => {
    const cargo = this.employee()?.cargo;
    return `${cargoLabel(cargo)} (${scopeLabelForCargo(cargo)})`;
  });
  protected readonly isSelf = computed(() => {
    const target = this.employee();
    return target !== undefined && target.id === this.actor().id;
  });
  protected readonly canResetPassword = computed(() => {
    const target = this.employee();
    if (!target) return true;
    return canResetEmployeePassword(this.actor(), target);
  });
  protected readonly cargoOptions = computed(() =>
    assignableCargosFor(this.actor(), this.employee()?.cargo),
  );
  protected readonly locationMode = computed(() =>
    targetLocationMode(this.actor(), this.draft().cargo),
  );
  protected readonly requirements = computed(() => passwordRequirements(this.draft().contrasenia));
  protected readonly showLivePolicy = computed(
    () => !this.isEditing() || (this.canResetPassword() && this.draft().contrasenia.length > 0),
  );

  constructor() {
    afterNextRender(() => {
      this.initDraft();
      this.dialog().nativeElement.showModal?.();
      this.dialog().nativeElement.querySelector<HTMLInputElement>('#u-nombres')?.focus();
    });
  }

  protected setField<K extends EmployeeField>(field: K, value: string): void {
    this.draft.update((d) => ({ ...d, [field]: value }));
    this.clearFieldError(field);
    if (field === 'cargo') {
      this.clearFieldError('sucursal_id');
      this.clearFieldError('restaurante_id');
    }
  }

  protected togglePasswordVisibility(): void {
    this.showPassword.update((v) => !v);
  }

  protected async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    const actor = this.actor();
    const mode = this.isEditing() ? 'edit' : 'create';
    const allowPasswordChange = this.canResetPassword();

    const existing = this.employee();
    const errors = validateEmployeeDraft(this.draft(), {
      actor,
      mode,
      allowPasswordChange,
      currentCargo: existing?.cargo,
    });
    this.fieldErrors.set(errors);
    this.serverError.set(undefined);
    if (Object.keys(errors).length > 0) {
      this.focusFirstInvalid(errors);
      return;
    }

    this.busy.set(true);
    try {
      const result = existing
        ? await this.api.update(
            existing.id,
            toEmployeeUpdateInput(this.draft(), actor, allowPasswordChange, existing.cargo),
          )
        : await this.api.create(toEmployeeCreateInput(this.draft(), actor));

      this.saved.emit(result);
      this.close();
    } catch (e) {
      const mapped = mapEmployeeServerError(e);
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

  private initDraft(): void {
    const existing = this.employee();
    const branches = this.branches();
    const restaurants = this.restaurants();

    if (existing) {
      this.draft.set({
        nombres: existing.nombres,
        apellidos: existing.apellidos,
        identificacion: existing.identificacion,
        correo_electronico: existing.correo_electronico,
        telefono: existing.telefono ?? '',
        cargo: existing.cargo ?? 'empleado',
        turno_trabajo: existing.turno_trabajo ?? '',
        sucursal_id: existing.sucursal_id ? String(existing.sucursal_id) : '',
        restaurante_id: existing.restaurante_id ? String(existing.restaurante_id) : '',
        contrasenia: '',
      });
      return;
    }

    const defaultBranch =
      this.defaultBranchId() ?? (branches.length === 1 ? branches[0].id : undefined);
    const defaultRestaurant =
      this.defaultRestaurantId() ?? (restaurants.length === 1 ? restaurants[0].id : undefined);
    const presetCargo = this.defaultCargo()?.trim();
    const initialCargo =
      presetCargo && canAssignCargo(this.actor(), presetCargo) ? presetCargo : EMPTY_DRAFT.cargo;

    this.draft.set({
      ...EMPTY_DRAFT,
      cargo: initialCargo,
      sucursal_id: defaultBranch ? String(defaultBranch) : '',
      restaurante_id: defaultRestaurant ? String(defaultRestaurant) : '',
    });
  }

  private clearFieldError(field: EmployeeField): void {
    if (!this.fieldErrors()[field]) return;
    this.fieldErrors.update((errs) => {
      const next = { ...errs };
      delete next[field];
      return next;
    });
  }

  private focusFirstInvalid(errors: EmployeeFieldErrors): void {
    const order: readonly EmployeeField[] = [
      'nombres',
      'apellidos',
      'identificacion',
      'correo_electronico',
      'telefono',
      'cargo',
      'turno_trabajo',
      'sucursal_id',
      'restaurante_id',
      'contrasenia',
    ];
    const idMap: Record<EmployeeField, string> = {
      nombres: '#u-nombres',
      apellidos: '#u-apellidos',
      identificacion: '#u-identificacion',
      correo_electronico: '#u-correo',
      telefono: '#u-telefono',
      cargo: '#u-cargo',
      turno_trabajo: '#u-turno',
      sucursal_id: '#u-sucursal',
      restaurante_id: '#u-restaurante',
      contrasenia: '#u-contrasenia',
    };
    for (const field of order) {
      if (errors[field]) {
        this.dialog().nativeElement.querySelector<HTMLElement>(idMap[field])?.focus();
        return;
      }
    }
  }
}
