import { StaffUser } from '../auth/session-store';
import { CARGO_SUPERADMIN } from '../auth/roles';

export const MAX_SUSPENSION_REASON = 500;
export const SUSPENSION_REASON_EXAMPLE = 'Pago mensual pendiente';
/** Intervalo del refresco del estado del restaurante en el shell (5 minutos). */
export const STATUS_REFRESH_MS = 5 * 60 * 1000;

/** Respuesta de `GET /restaurantes/mio/estado`. */
export interface MyRestaurantStatus {
  id: number;
  nombre: string;
  estado: 'activo' | 'suspendido';
  motivo_suspension: string | null;
  suspendido_en: string | null;
  membresia_vence_en?: string | null;
  membresia_estado?: 'sin_fecha' | 'al_dia' | 'por_vencer' | 'vencida';
  membresia_dias_restantes?: number | null;
}

/** Solo se consulta para personal con restaurante; el superadmin no tiene uno (RN-21). */
export function shouldCheckRestaurantStatus(
  user: Pick<StaffUser, 'cargo' | 'restaurante_id'> | undefined,
): boolean {
  if (!user) return false;
  if (user.cargo?.trim().toLowerCase() === CARGO_SUPERADMIN) return false;
  return user.restaurante_id !== null && user.restaurante_id !== undefined;
}

export function isSuspended(status: Pick<MyRestaurantStatus, 'estado'> | undefined): boolean {
  return status?.estado === 'suspendido';
}

/** Motivo recortado; `undefined` si queda vacío (no se envía). */
export function normalizeSuspensionReason(raw: string): string | undefined {
  const trimmed = raw.trim();
  return trimmed ? trimmed : undefined;
}

/** Mensaje de error si el motivo no cumple 1–500 (`required` exige que no esté vacío). */
export function validateSuspensionReason(raw: string, required: boolean): string | undefined {
  const reason = normalizeSuspensionReason(raw);
  if (!reason) return required ? 'Escribe el motivo de la suspensión.' : undefined;
  if (reason.length > MAX_SUSPENSION_REASON) {
    return `Máximo ${MAX_SUSPENSION_REASON} caracteres.`;
  }
  return undefined;
}

/** Fecha legible en español (zona del navegador); cadena vacía si falta o es inválida. */
export function formatSuspensionDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-EC', { dateStyle: 'long', timeStyle: 'short' }).format(date);
}

/** Solo los cargos admin (restaurante o sucursal) ven el aviso de membresía; el resto del personal no. */
export function canSeeMembershipNotice(
  user: Pick<StaffUser, 'rol' | 'cargo'> | undefined,
): boolean {
  if (!user || user.rol !== 'admin') return false;
  return user.cargo?.trim().toLowerCase() !== CARGO_SUPERADMIN;
}

/**
 * Aviso informativo de membresía por vencer o vencida; `undefined` si no aplica.
 * La suspensión tiene prioridad (su propio aviso).
 */
export function membershipNotice(
  status: MyRestaurantStatus | undefined,
  user: Pick<StaffUser, 'rol' | 'cargo'> | undefined,
): string | undefined {
  if (!status || isSuspended(status) || !canSeeMembershipNotice(user)) return undefined;
  const state = status.membresia_estado;
  if (state !== 'por_vencer' && state !== 'vencida') return undefined;
  const when = formatIsoDate(status.membresia_vence_en);
  if (!when) return undefined;
  return state === 'por_vencer'
    ? `La membresía de tu restaurante vence el ${when}. Contacta a la plataforma para renovarla.`
    : `La membresía de tu restaurante venció el ${when}. Contacta a la plataforma para renovarla.`;
}

/** 'YYYY-MM-DD' legible, sin conversión de zona horaria. */
function formatIsoDate(iso: string | null | undefined): string {
  const match = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
  if (!match) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat('es-EC', { dateStyle: 'long', timeZone: 'UTC' }).format(date);
}
