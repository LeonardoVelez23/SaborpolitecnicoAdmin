import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { can, isStaffRole, roleOfCargo, scopeOf } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { BranchContext } from '../../core/branches/branch-context';
import { ToastService } from '../../core/ui/toast.service';
import { EmployeeDialog } from './employee-dialog';
import { Employee, RestaurantOption, UsersApi } from './users-api';
import {
  canDeleteEmployee,
  canEditEmployee,
  CARGO_FILTER_OPTIONS,
  cargoLabel,
  filterEmployees,
  formatEmployeeLocation,
  formatEmployeeName,
  scopeLabelForCargo,
  sortEmployees,
} from './users-rules';

/** Gestión del personal del alcance (RF-07, RF-40, RN-21, RN-24). */
@Component({
  selector: 'sh-users-page',
  imports: [EmployeeDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './users-page.html',
  styleUrl: './users-page.css',
})
export class UsersPage {
  private readonly api = inject(UsersApi);
  private readonly session = inject(SessionStore);
  protected readonly branch = inject(BranchContext);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  private dialogOpener: { trigger: HTMLElement | null; actionKey: string } | undefined;

  protected readonly user = computed(() => this.session.user());
  protected readonly canManage = computed(() => can(this.user(), 'employees.manage'));
  protected readonly canAssignRestaurant = computed(() =>
    can(this.user(), 'employees.assignRestaurant'),
  );
  protected readonly userScope = computed(() => scopeOf(this.user()));

  protected readonly employees = signal<Employee[]>([]);
  protected readonly restaurants = signal<RestaurantOption[]>([]);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly displayError = computed(() => this.branch.error() ?? this.error());

  protected readonly searchText = signal('');
  protected readonly cargoFilter = signal('todos');
  protected readonly cargoFilterOptions = CARGO_FILTER_OPTIONS;

  protected readonly creating = signal(false);
  protected readonly editing = signal<Employee | undefined>(undefined);
  protected readonly confirmingId = signal<number | undefined>(undefined);
  protected readonly busyId = signal<number | undefined>(undefined);

  protected readonly selectedBranchId = computed(() =>
    this.branch.canSelect() ? this.branch.chosenBranch() : undefined,
  );

  protected readonly hasActiveFilters = computed(
    () =>
      this.searchText().trim().length > 0 ||
      this.cargoFilter() !== 'todos' ||
      this.selectedBranchId() !== undefined,
  );

  protected readonly filtered = computed(() =>
    filterEmployees(this.employees(), {
      text: this.searchText(),
      cargo: this.cargoFilter(),
      branchId: this.selectedBranchId(),
    }),
  );

  protected readonly cargoLabel = cargoLabel;
  protected readonly scopeLabelForCargo = scopeLabelForCargo;
  protected readonly formatEmployeeName = formatEmployeeName;

  constructor() {
    if (!this.canManage() || this.branch.unassigned()) return;
    if (this.branch.canSelect() && !this.branch.loaded()) {
      void this.branch.loadBranches();
    }
    void this.load();
  }

  protected async load(): Promise<void> {
    if (!this.canManage() || this.branch.unassigned()) return;
    this.loading.set(true);
    try {
      const [employees, restaurants] = await Promise.all([
        this.api.list(),
        this.canAssignRestaurant() ? this.api.restaurants() : Promise.resolve([]),
      ]);
      this.employees.set(sortEmployees(employees));
      this.restaurants.set(restaurants);
      this.error.set(undefined);
      this.loaded.set(true);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected retry(): void {
    if (this.branch.canSelect() && !this.branch.loaded()) {
      void this.branch.loadBranches();
    }
    void this.load();
  }

  protected chooseBranch(value: string): void {
    this.branch.choose(value);
  }

  protected clearFilters(): void {
    this.searchText.set('');
    this.cargoFilter.set('todos');
    if (this.branch.canSelect()) {
      this.branch.choose('');
    }
  }

  protected locationFor(employee: Employee): string {
    return formatEmployeeLocation(employee, this.branch.branches(), this.restaurants());
  }

  protected canEdit(employee: Employee): boolean {
    return canEditEmployee(this.user(), employee);
  }

  protected canDelete(employee: Employee): boolean {
    return canDeleteEmployee(this.user(), employee);
  }

  protected openCreate(trigger?: EventTarget | null): void {
    if (!this.canManage()) return;
    this.confirmingId.set(undefined);
    this.rememberOpener('create', trigger);
    this.creating.set(true);
  }

  protected openEdit(employee: Employee, trigger?: EventTarget | null): void {
    if (!this.canEdit(employee)) return;
    this.confirmingId.set(undefined);
    this.rememberOpener(`edit-${employee.id}`, trigger);
    this.editing.set(employee);
  }

  protected onDialogClosed(): void {
    const opener = this.dialogOpener;
    this.dialogOpener = undefined;
    this.creating.set(false);
    this.editing.set(undefined);
    afterNextRender(
      () => {
        if (opener?.trigger?.isConnected) {
          opener.trigger.focus();
          return;
        }
        const replacement = opener
          ? this.host.nativeElement.querySelector<HTMLElement>(
              `[data-user-action="${opener.actionKey}"]`,
            )
          : null;
        if (replacement) {
          replacement.focus();
          return;
        }
        this.host.nativeElement.querySelector<HTMLElement>('#usuarios-titulo')?.focus();
      },
      { injector: this.injector },
    );
  }

  protected onSaved(saved: Employee): void {
    const existed = this.employees().some((e) => e.id === saved.id);
    if (existed) {
      this.employees.update((list) =>
        sortEmployees(list.map((e) => (e.id === saved.id ? saved : e))),
      );
      this.toast.success(`Empleado "${formatEmployeeName(saved)}" actualizado.`);
    } else {
      this.employees.update((list) => sortEmployees([...list, saved]));
      this.toast.success(`Empleado "${formatEmployeeName(saved)}" creado.`);
    }

    if (this.user()?.id === saved.id) {
      const nextRole = roleOfCargo(saved.cargo);
      this.session.updateUser({
        identificacion: saved.identificacion,
        nombres: saved.nombres,
        apellidos: saved.apellidos,
        correo_electronico: saved.correo_electronico,
        telefono: saved.telefono,
        cargo: saved.cargo,
        turno_trabajo: saved.turno_trabajo,
        restaurante_id: saved.restaurante_id,
        sucursal_id: saved.sucursal_id,
        ...(isStaffRole(nextRole) ? { rol: nextRole } : {}),
      });
    }
  }

  protected async deleteEmployee(employee: Employee): Promise<void> {
    if (!this.canDelete(employee)) return;
    this.confirmingId.set(undefined);
    this.busyId.set(employee.id);
    try {
      await this.api.remove(employee.id);
      this.employees.update((list) => list.filter((e) => e.id !== employee.id));
      this.toast.success(`Empleado "${formatEmployeeName(employee)}" eliminado.`);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busyId.set(undefined);
    }
  }

  private rememberOpener(actionKey: string, trigger?: EventTarget | null): void {
    const element =
      trigger instanceof HTMLElement
        ? trigger
        : typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    this.dialogOpener = { trigger: element, actionKey };
  }
}
