import { HttpErrorResponse } from '@angular/common/http';
import { errorMessage } from '../../core/api/api';
import { validateCuisineTags } from './cuisine-tags-rules';
import { matchesMembershipFilter, MembershipFilter, sortByMembership } from './membership-rules';
import {
  Restaurant,
  RestaurantCreateInput,
  RestaurantStatus,
  RestaurantUpdateInput,
} from './restaurants-api';

export const MAX_RESTAURANT_NAME = 150;
export const RUC_LENGTH = 13;
export const MAX_RESTAURANT_PHONE = 20;
export const MAX_RESTAURANT_EMAIL = 150;

export const RESTAURANT_STATUS_LABELS: Readonly<Record<RestaurantStatus, string>> = {
  activo: 'Activo',
  suspendido: 'Suspendido',
};

export type RestaurantStatusFilter = 'todos' | RestaurantStatus;

export const RESTAURANT_STATUS_FILTERS: readonly {
  readonly value: RestaurantStatusFilter;
  readonly label: string;
}[] = [
  { value: 'todos', label: 'Todos los estados' },
  { value: 'activo', label: 'Activos' },
  { value: 'suspendido', label: 'Suspendidos' },
];

export interface RestaurantFilters {
  readonly text: string;
  readonly status: RestaurantStatusFilter;
  readonly membership?: MembershipFilter;
}

export interface BranchCountSummary {
  readonly total: number;
  readonly active: number;
}

export type RestaurantField =
  'nombre' | 'ruc' | 'telefono' | 'correo_electronico' | 'etiquetas_cocina';
export type RestaurantFieldErrors = Partial<Record<RestaurantField, string>>;

export interface RestaurantDraft {
  readonly nombre: string;
  readonly ruc: string;
  readonly telefono: string;
  readonly correo_electronico: string;
  /** Solo cuando quien edita puede cambiarlas; si falta, no se envían. */
  readonly etiquetas_cocina?: readonly string[];
}

export interface MappedRestaurantServerError {
  readonly banner: string;
  readonly fieldErrors: RestaurantFieldErrors;
}

const RUC_PATTERN = /^\d{13}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Vencidas, por vencer y el resto por nombre (ver `sortByMembership`). */
export function sortRestaurants(list: readonly Restaurant[]): Restaurant[] {
  return sortByMembership(list);
}

/** Filtra restaurantes por estado y búsqueda de texto (nombre, RUC, correo o teléfono). */
export function filterRestaurants(
  list: readonly Restaurant[],
  filters: RestaurantFilters,
): Restaurant[] {
  const needle = normalize(filters.text);
  return list.filter((r) => {
    if (filters.status !== 'todos' && r.estado !== filters.status) return false;
    if (filters.membership && !matchesMembershipFilter(r, filters.membership)) return false;
    if (!needle) return true;
    const haystack = normalize(
      [
        r.nombre,
        r.ruc ?? '',
        r.correo_electronico ?? '',
        r.telefono ?? '',
        RESTAURANT_STATUS_LABELS[r.estado],
      ].join(' '),
    );
    return haystack.includes(needle);
  });
}

/** Cuenta sucursales totales y activas por restaurante. */
export function countBranchesByRestaurant(
  branches: readonly { readonly restaurante_id: number; readonly activa: boolean }[],
): Map<number, BranchCountSummary> {
  const counts = new Map<number, { total: number; active: number }>();
  for (const branch of branches) {
    const current = counts.get(branch.restaurante_id) ?? { total: 0, active: 0 };
    current.total += 1;
    if (branch.activa) current.active += 1;
    counts.set(branch.restaurante_id, current);
  }
  return counts;
}

/** Texto legible del número de sucursales de un restaurante. */
export function formatBranchCount(summary: BranchCountSummary | undefined): string {
  const total = summary?.total ?? 0;
  return total === 1 ? '1 sucursal' : `${total} sucursales`;
}

/** Valida el borrador de restaurante según el contrato OpenAPI (`/restaurantes`). */
export function validateRestaurantDraft(draft: RestaurantDraft): RestaurantFieldErrors {
  const errors: RestaurantFieldErrors = {};
  const nombre = draft.nombre.trim();
  const ruc = draft.ruc.trim();
  const telefono = draft.telefono.trim();
  const correo = draft.correo_electronico.trim();

  if (!nombre) errors.nombre = 'Ingresa el nombre del restaurante.';
  else if (nombre.length > MAX_RESTAURANT_NAME) {
    errors.nombre = `Máximo ${MAX_RESTAURANT_NAME} caracteres.`;
  }

  if (ruc && !RUC_PATTERN.test(ruc)) {
    errors.ruc = 'El RUC debe tener 13 dígitos numéricos.';
  }

  if (telefono.length > MAX_RESTAURANT_PHONE) {
    errors.telefono = `Máximo ${MAX_RESTAURANT_PHONE} caracteres.`;
  }

  if (correo) {
    if (correo.length > MAX_RESTAURANT_EMAIL) {
      errors.correo_electronico = `Máximo ${MAX_RESTAURANT_EMAIL} caracteres.`;
    } else if (!EMAIL_PATTERN.test(correo)) {
      errors.correo_electronico = 'Ingresa un correo electrónico válido.';
    }
  }

  if (draft.etiquetas_cocina) {
    const tagsError = validateCuisineTags(draft.etiquetas_cocina);
    if (tagsError) errors.etiquetas_cocina = tagsError;
  }

  return errors;
}

/** Construye el cuerpo de `POST /restaurantes` omitiendo opcionales vacíos. */
export function toRestaurantCreateInput(draft: RestaurantDraft): RestaurantCreateInput {
  const input: RestaurantCreateInput = {
    nombre: draft.nombre.trim(),
  };
  const ruc = draft.ruc.trim();
  const telefono = draft.telefono.trim();
  const correo = draft.correo_electronico.trim().toLowerCase();

  if (ruc) input.ruc = ruc;
  if (telefono) input.telefono = telefono;
  if (correo) input.correo_electronico = correo;
  if (draft.etiquetas_cocina?.length) input.etiquetas_cocina = [...draft.etiquetas_cocina];

  return input;
}

/** Construye el cuerpo de `PUT /restaurantes/{id}` enviando `null` al vaciar opcionales. */
export function toRestaurantUpdateInput(draft: RestaurantDraft): RestaurantUpdateInput {
  const input: RestaurantUpdateInput = {
    nombre: draft.nombre.trim(),
    ruc: draft.ruc.trim() || null,
    telefono: draft.telefono.trim() || null,
    correo_electronico: draft.correo_electronico.trim().toLowerCase() || null,
  };
  if (draft.etiquetas_cocina) input.etiquetas_cocina = [...draft.etiquetas_cocina];
  return input;
}

/**
 * Clasifica errores HTTP del servidor (400 validación / duplicado, 409 conflicto)
 * para mostrarlos en `role="alert"` y junto al campo afectado.
 */
export function mapRestaurantServerError(error: unknown): MappedRestaurantServerError {
  const banner = errorMessage(error);
  const fieldErrors: RestaurantFieldErrors = {};

  if (!(error instanceof HttpErrorResponse)) {
    return { banner, fieldErrors };
  }

  if (error.status === 400 || error.status === 409) {
    const normalized = normalize(banner);
    if (normalized.includes('ruc')) fieldErrors.ruc = banner;
    if (normalized.includes('nombre')) fieldErrors.nombre = banner;
    if (normalized.includes('correo') || normalized.includes('email')) {
      fieldErrors.correo_electronico = banner;
    }
    if (normalized.includes('telefono')) fieldErrors.telefono = banner;
    if (normalized.includes('etiqueta')) fieldErrors.etiquetas_cocina = banner;
  }

  return { banner, fieldErrors };
}

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}
