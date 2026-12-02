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
