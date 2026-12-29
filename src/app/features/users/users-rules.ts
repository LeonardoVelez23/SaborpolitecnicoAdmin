import { HttpErrorResponse } from '@angular/common/http';
import { errorMessage } from '../../core/api/api';
import { passwordPolicyError } from '../../core/auth/password-policy';
import {
  AccessScope,
  can,
  CARGO_ADMIN_RESTAURANTE,
  CARGO_REPARTIDOR,
  CARGO_SUPERADMIN,
  ELEVATED_CARGO_LABELS,
  EmployeeRole,
  ROLE_LABELS,
  roleOfCargo,
  RoleSubject,
  SCOPE_RANK,
  scopeOf,
  scopeOfCargo,
} from '../../core/auth/roles';
import { BranchOption } from '../../core/branches/branch-directory-api';
import { Employee, EmployeeCreateInput, EmployeeUpdateInput, RestaurantOption } from './users-api';

export interface ActorSubject extends RoleSubject {
  readonly id?: number;
  readonly restaurante_id?: number | null;
  readonly sucursal_id?: number | null;
}

export interface CargoOption {
  readonly value: string;
  readonly label: string;
  readonly role: EmployeeRole;
  readonly scope: Exclude<AccessScope, 'none'>;
  readonly scopeLabel: string;
}

/** Cargos estándar ordenados de menor a mayor alcance (RN-21, RN-24, M14). */
export const CARGO_OPTIONS: readonly CargoOption[] = [
  { value: 'cajero', label: 'Cajero', role: 'cajero', scope: 'branch', scopeLabel: 'Sucursal' },
  { value: 'mesero', label: 'Mesero', role: 'mesero', scope: 'branch', scopeLabel: 'Sucursal' },
  {
    value: 'cocinero',
    label: 'Cocinero',
    role: 'cocinero',
    scope: 'branch',
    scopeLabel: 'Sucursal',
  },
  {
    value: CARGO_REPARTIDOR,
    label: 'Repartidor',
    role: 'repartidor',
    scope: 'branch',
    scopeLabel: 'Sucursal',
  },
  {
    value: 'empleado',
    label: 'Empleado',
    role: 'empleado',
    scope: 'branch',
    scopeLabel: 'Sucursal',
  },
  {
    value: 'admin',
    label: 'Administrador de sucursal',
    role: 'admin',
    scope: 'branch',
    scopeLabel: 'Sucursal',
  },
  {
    value: CARGO_ADMIN_RESTAURANTE,
    label: ELEVATED_CARGO_LABELS[CARGO_ADMIN_RESTAURANTE],
    role: 'admin',
    scope: 'restaurant',
    scopeLabel: 'Restaurante',
  },
  {
    value: CARGO_SUPERADMIN,
    label: ELEVATED_CARGO_LABELS[CARGO_SUPERADMIN],
    role: 'admin',
    scope: 'platform',
    scopeLabel: 'Plataforma',
  },
];

export const CARGO_FILTER_OPTIONS: readonly { readonly value: string; readonly label: string }[] = [
  { value: 'todos', label: 'Todos los cargos' },
  ...CARGO_OPTIONS.map(({ value, label }) => ({ value, label })),
];

export const SHIFT_SUGGESTIONS: readonly string[] = [
  'Mañana',
  'Tarde',
  'Noche',
  'Tiempo completo',
  'Rotativo',
];

export const SCOPE_LABELS: Readonly<Record<AccessScope, string>> = {
  platform: 'Plataforma',
  restaurant: 'Restaurante',
  branch: 'Sucursal',
  none: 'Sin alcance',
};

/** Cargos reservados del servidor: nunca se ofrecen como asignables ni se quitan desde la API. */
export const RESERVED_CARGOS: readonly string[] = [CARGO_SUPERADMIN];

/** Indica si `cargo` está reservado al servidor (p. ej. `superadmin`). */
export function isReservedCargo(cargo: string | null | undefined): boolean {
  const normalized = cargo?.trim().toLowerCase() ?? '';
  return normalized.length > 0 && RESERVED_CARGOS.includes(normalized);
}

/**
 * ¿Puede `actor` asignar `cargo` según RN-24 y la regla de cargos reservados?
 * Exige `employees.manage`, que el cargo no sea reservado (`superadmin`) y que
 * el alcance del cargo no supere el propio.
 */
export function canAssignCargo(
  actor: RoleSubject | null | undefined,
  cargo: string | null | undefined,
): boolean {
  if (!can(actor, 'employees.manage')) return false;
  if (isReservedCargo(cargo)) return false;
  return SCOPE_RANK[scopeOfCargo(cargo)] <= SCOPE_RANK[scopeOf(actor)];
}

/**
 * Cargos que `actor` puede asignar en el diálogo (RN-24).
 * Si edita un empleado con un cargo personalizado dentro de su alcance (p. ej. "chef"),
 * lo conserva como opción seleccionable para no perder el dato existente.
 */
export function assignableCargosFor(
  actor: RoleSubject | null | undefined,
  currentCargo?: string | null,
): CargoOption[] {
  if (!can(actor, 'employees.manage')) return [];
  const options = CARGO_OPTIONS.filter((opt) => canAssignCargo(actor, opt.value));
  const trimmed = currentCargo?.trim();
  if (!trimmed) return options;
  const lower = trimmed.toLowerCase();
  const exists = options.some((opt) => opt.value === lower);
  if (!exists && canAssignCargo(actor, trimmed)) {
    const scope = scopeOfCargo(trimmed);
    options.push({
      value: trimmed,
      label: trimmed,
      role: roleOfCargo(trimmed),
      scope,
      scopeLabel: SCOPE_LABELS[scope],
    });
  }
  return options;
}

export type TargetLocationMode =
  'none' | 'branch_fixed' | 'branch_select' | 'restaurant_fixed' | 'restaurant_select';

/**
 * Determina qué ubicación debe pedirse al asignar `cargo` desde `actor` (RN-21, RN-24):
 * - `superadmin` (cargo): sin restaurante ni sucursal (`none`).
 * - `admin_restaurante` (cargo): elige restaurante si el actor es superadmin, o usa el suyo.
 * - Cargo de sucursal: elige sucursal si el actor tiene `employees.assignBranch`, o usa la suya.
 */
export function targetLocationMode(
  actor: RoleSubject | null | undefined,
  cargo: string | null | undefined,
): TargetLocationMode {
  const targetScope = scopeOfCargo(cargo);
  if (targetScope === 'platform') return 'none';
  if (targetScope === 'restaurant') {
    return can(actor, 'employees.assignRestaurant') ? 'restaurant_select' : 'restaurant_fixed';
  }
  return can(actor, 'employees.assignBranch') ? 'branch_select' : 'branch_fixed';
}

/** `actor` puede editar `target` si gestiona empleados y no queda por debajo del alcance de `target`. */
export function canEditEmployee(
  actor: ActorSubject | null | undefined,
  target: Pick<Employee, 'id' | 'cargo'>,
): boolean {
  if (!can(actor, 'employees.manage')) return false;
  return SCOPE_RANK[scopeOfCargo(target.cargo)] <= SCOPE_RANK[scopeOf(actor)];
}

/** `actor` puede eliminar `target`, excepto a sí mismo o a un cargo reservado (`superadmin`). */
export function canDeleteEmployee(
  actor: ActorSubject | null | undefined,
  target: Pick<Employee, 'id' | 'cargo'>,
): boolean {
  return (
    canEditEmployee(actor, target) && actor?.id !== target.id && !isReservedCargo(target.cargo)
  );
}

/** El administrador puede cambiar la contraseña de otro sin OTP; la suya requiere OTP en Perfil. */
export function canResetEmployeePassword(
  actor: ActorSubject | null | undefined,
  target: Pick<Employee, 'id' | 'cargo'>,
): boolean {
  return canEditEmployee(actor, target) && actor?.id !== target.id;
}

/** Etiqueta legible del cargo. */
export function cargoLabel(cargo: string | null | undefined): string {
  const normalized = cargo?.trim().toLowerCase() ?? '';
  if (!normalized) return ROLE_LABELS.empleado;
  if (normalized === 'administrador') return 'Administrador de sucursal';
  const match = CARGO_OPTIONS.find((opt) => opt.value === normalized);
  if (match) return match.label;
  return cargo!.trim();
}

/** Etiqueta legible del alcance derivado del cargo. */
export function scopeLabelForCargo(cargo: string | null | undefined): string {
  return SCOPE_LABELS[scopeOfCargo(cargo)];
}

export function formatEmployeeName(employee: Pick<Employee, 'nombres' | 'apellidos'>): string {
  return `${employee.nombres} ${employee.apellidos}`.trim();
}

export function formatEmployeeLocation(
  employee: Pick<Employee, 'cargo' | 'sucursal_id' | 'restaurante_id'>,
  branches: readonly BranchOption[],
  restaurants: readonly RestaurantOption[],
): string {
  const scope = scopeOfCargo(employee.cargo);
  if (scope === 'platform') return 'Toda la plataforma';
  if (scope === 'restaurant') {
    const rest = restaurants.find((r) => r.id === employee.restaurante_id);
    return rest ? `Todas las sucursales · ${rest.nombre}` : 'Todas las sucursales del restaurante';
  }
  if (!employee.sucursal_id) return 'Sin sucursal';
  const branch = branches.find((b) => b.id === employee.sucursal_id);
  if (!branch) return `Sucursal #${employee.sucursal_id}`;
  return branch.restaurante?.nombre
    ? `${branch.restaurante.nombre} · ${branch.nombre}`
    : branch.nombre;
}

export function sortEmployees(list: readonly Employee[]): Employee[] {
  return [...list].sort((a, b) => {
    const last = a.apellidos.localeCompare(b.apellidos, 'es');
    return last !== 0 ? last : a.nombres.localeCompare(b.nombres, 'es');
  });
}

export interface EmployeeFilters {
  readonly text: string;
  readonly cargo: string;
  readonly branchId: number | undefined;
}

export function filterEmployees(list: readonly Employee[], filters: EmployeeFilters): Employee[] {
  const needle = normalize(filters.text);
  return list.filter((e) => {
    if (filters.branchId !== undefined && e.sucursal_id !== filters.branchId) return false;
    if (filters.cargo && filters.cargo !== 'todos' && !matchesCargoFilter(e.cargo, filters.cargo)) {
      return false;
    }
    if (!needle) return true;
    const haystack = normalize(
      [
        e.nombres,
        e.apellidos,
        e.identificacion,
        e.correo_electronico,
        e.telefono ?? '',
        e.cargo ?? '',
        cargoLabel(e.cargo),
        e.turno_trabajo ?? '',
      ].join(' '),
    );
    return haystack.includes(needle);
  });
}

function matchesCargoFilter(cargo: string | null | undefined, filterValue: string): boolean {
  const normalized = cargo?.trim().toLowerCase() ?? '';
  if (filterValue === 'admin') {
    return normalized === 'admin' || normalized === 'administrador';
  }
  if (filterValue === 'empleado') {
    return roleOfCargo(cargo) === 'empleado';
  }
  return normalized === filterValue;
}

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

// -------------------------------------------------- Formulario y validaciones

export type EmployeeField =
  | 'nombres'
  | 'apellidos'
  | 'identificacion'
  | 'correo_electronico'
  | 'telefono'
  | 'cargo'
  | 'turno_trabajo'
  | 'sucursal_id'
  | 'restaurante_id'
  | 'contrasenia';

export type EmployeeFieldErrors = Partial<Record<EmployeeField, string>>;

export interface EmployeeDraft {
  readonly nombres: string;
  readonly apellidos: string;
  readonly identificacion: string;
  readonly correo_electronico: string;
  readonly telefono: string;
  readonly cargo: string;
  readonly turno_trabajo: string;
  readonly sucursal_id: string;
  readonly restaurante_id: string;
  readonly contrasenia: string;
}

export interface EmployeeValidationContext {
  readonly actor: ActorSubject | null | undefined;
  readonly mode: 'create' | 'edit';
  readonly allowPasswordChange: boolean;
  /** Cargo actual del empleado al editar (permite conservar un cargo reservado sin modificarlo). */
  readonly currentCargo?: string | null;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmployeeDraft(
  draft: EmployeeDraft,
  context: EmployeeValidationContext,
): EmployeeFieldErrors {
  const errors: EmployeeFieldErrors = {};
  const nombres = draft.nombres.trim();
  const apellidos = draft.apellidos.trim();
  const identificacion = draft.identificacion.trim();
  const correo = draft.correo_electronico.trim();
  const telefono = draft.telefono.trim();
  const turno = draft.turno_trabajo.trim();

  if (!nombres) errors.nombres = 'Ingresa los nombres.';
  else if (nombres.length > 100) errors.nombres = 'Máximo 100 caracteres.';

  if (!apellidos) errors.apellidos = 'Ingresa los apellidos.';
  else if (apellidos.length > 100) errors.apellidos = 'Máximo 100 caracteres.';

  if (!identificacion) errors.identificacion = 'Ingresa la identificación.';
  else if (identificacion.length > 20) errors.identificacion = 'Máximo 20 caracteres.';

  if (!correo) errors.correo_electronico = 'Ingresa el correo electrónico.';
  else if (correo.length > 150) errors.correo_electronico = 'Máximo 150 caracteres.';
  else if (!EMAIL_PATTERN.test(correo)) errors.correo_electronico = 'Ingresa un correo válido.';

  if (telefono.length > 20) errors.telefono = 'Máximo 20 caracteres.';
  if (turno.length > 50) errors.turno_trabajo = 'Máximo 50 caracteres.';

  const keepingReservedCargo =
    context.mode === 'edit' &&
    isReservedCargo(context.currentCargo) &&
    draft.cargo.trim().toLowerCase() === context.currentCargo!.trim().toLowerCase();

  if (keepingReservedCargo) {
    // El cargo reservado (superadmin) se mantiene intacto; solo se editan datos de contacto.
  } else if (context.mode === 'edit' && isReservedCargo(context.currentCargo)) {
    errors.cargo = 'El cargo superadmin solo se cambia desde el servidor.';
  } else if (!draft.cargo.trim()) {
    errors.cargo = 'Elige un cargo.';
  } else if (isReservedCargo(draft.cargo)) {
    errors.cargo = 'El cargo superadmin solo se asigna desde el servidor.';
  } else if (!canAssignCargo(context.actor, draft.cargo)) {
    errors.cargo = 'No puedes asignar un cargo con más alcance que el tuyo.';
  }

  const location = targetLocationMode(context.actor, draft.cargo);
  if (location === 'branch_select' && !parsePositiveInt(draft.sucursal_id)) {
    errors.sucursal_id = 'Elige una sucursal.';
  }
  if (location === 'restaurant_select' && !parsePositiveInt(draft.restaurante_id)) {
    errors.restaurante_id = 'Elige un restaurante.';
  }

  if (context.mode === 'create') {
    if (!draft.contrasenia) {
      errors.contrasenia = 'Ingresa una contraseña inicial.';
    } else {
      const policy = passwordPolicyError(draft.contrasenia);
      if (policy) errors.contrasenia = policy;
    }
  } else if (context.allowPasswordChange && draft.contrasenia.length > 0) {
    const policy = passwordPolicyError(draft.contrasenia);
    if (policy) errors.contrasenia = policy;
  }

  return errors;
}

export function toEmployeeCreateInput(
  draft: EmployeeDraft,
  actor: ActorSubject | null | undefined,
): EmployeeCreateInput {
  const location = targetLocationMode(actor, draft.cargo);
  const input: EmployeeCreateInput = {
    identificacion: draft.identificacion.trim(),
    nombres: draft.nombres.trim(),
    apellidos: draft.apellidos.trim(),
    correo_electronico: draft.correo_electronico.trim().toLowerCase(),
    telefono: draft.telefono.trim() || null,
    cargo: draft.cargo.trim() || null,
    turno_trabajo: draft.turno_trabajo.trim() || null,
    contrasenia: draft.contrasenia,
  };

  if (location === 'branch_select') {
    const branchId = parsePositiveInt(draft.sucursal_id);
    if (branchId) input.sucursal_id = branchId;
  } else if (location === 'restaurant_select') {
    const restaurantId = parsePositiveInt(draft.restaurante_id);
    if (restaurantId) input.restaurante_id = restaurantId;
  }

  return input;
}

export function toEmployeeUpdateInput(
  draft: EmployeeDraft,
  actor: ActorSubject | null | undefined,
  allowPasswordChange: boolean,
  currentCargo?: string | null,
): EmployeeUpdateInput {
  const location = targetLocationMode(actor, draft.cargo);
  const keepReserved =
    isReservedCargo(currentCargo) &&
    draft.cargo.trim().toLowerCase() === currentCargo!.trim().toLowerCase();
  const input: EmployeeUpdateInput = {
    identificacion: draft.identificacion.trim(),
    nombres: draft.nombres.trim(),
    apellidos: draft.apellidos.trim(),
    correo_electronico: draft.correo_electronico.trim().toLowerCase(),
    telefono: draft.telefono.trim() || null,
    ...(keepReserved ? {} : { cargo: draft.cargo.trim() || null }),
    turno_trabajo: draft.turno_trabajo.trim() || null,
  };

  if (location === 'branch_select') {
    const branchId = parsePositiveInt(draft.sucursal_id);
    if (branchId) input.sucursal_id = branchId;
  } else if (location === 'restaurant_select') {
    const restaurantId = parsePositiveInt(draft.restaurante_id);
    if (restaurantId) input.restaurante_id = restaurantId;
  }

  if (allowPasswordChange && draft.contrasenia) {
    input.contrasenia = draft.contrasenia;
  }

  return input;
}

export interface MappedServerError {
  readonly banner: string;
  readonly fieldErrors: EmployeeFieldErrors;
}

/**
 * Clasifica errores HTTP del servidor (409 duplicado, 400 validación, 403 alcance)
 * para mostrarlos en `role="alert"` y, cuando corresponde, junto al campo afectado.
 */
export function mapEmployeeServerError(error: unknown): MappedServerError {
  const banner = errorMessage(error);
  const fieldErrors: EmployeeFieldErrors = {};

  if (!(error instanceof HttpErrorResponse)) {
    return { banner, fieldErrors };
  }

  const normalized = normalize(banner);
  const isDuplicateOrBadRequest = error.status === 409 || error.status === 400;

  if (isDuplicateOrBadRequest) {
    const mentionsId = normalized.includes('identificacion');
    const mentionsEmail = normalized.includes('correo') || normalized.includes('email');
    if (mentionsId) fieldErrors.identificacion = banner;
    if (mentionsEmail) fieldErrors.correo_electronico = banner;
    if (normalized.includes('contrasenia') || normalized.includes('contrasena')) {
      fieldErrors.contrasenia = banner;
    }
    if (normalized.includes('sucursal')) fieldErrors.sucursal_id = banner;
    if (normalized.includes('restaurante')) fieldErrors.restaurante_id = banner;
  }

  if (error.status === 403 && (normalized.includes('cargo') || normalized.includes('superadmin'))) {
    fieldErrors.cargo = banner;
  }

  return { banner, fieldErrors };
}

function parsePositiveInt(value: string): number | undefined {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}
