import { StaffUser } from '../../core/auth/session-store';
import { AffiliatedClient, AffiliationStatus } from './clients-api';

/** Reglas puras y utilidades para clientes del restaurante (RF-44, RN-26 a RN-28). */

export const MAX_BLOCK_REASON = 255;

export type ClientStatusFilter = 'todos' | 'activo' | 'bloqueado';

export const CLIENT_STATUS_FILTERS: readonly { value: ClientStatusFilter; label: string }[] = [
  { value: 'todos', label: 'Todos los estados' },
  { value: 'activo', label: 'Activos' },
  { value: 'bloqueado', label: 'Bloqueados' },
];

export const AFFILIATION_LABELS: Record<AffiliationStatus, string> = {
  activo: 'Activo',
  bloqueado: 'Bloqueado',
  retirado: 'Retirado',
};

/** Detecta si el administrador tiene alcance de plataforma (`superadmin`). */
export function isPlatformAdmin(
  user: Pick<StaffUser, 'rol' | 'cargo' | 'restaurante_id' | 'sucursal_id'> | undefined,
): boolean {
  if (!user || user.rol !== 'admin') return false;
  const cargo = user.cargo?.trim().toLowerCase() ?? '';
  return cargo === 'superadmin' || (user.restaurante_id == null && user.sucursal_id == null);
}

/** Solo el rol `admin` puede bloquear o desbloquear clientes (`PUT /clientes/{id}/bloqueo`). */
export function canBlockClients(user: Pick<StaffUser, 'rol'> | undefined): boolean {
  return user?.rol === 'admin';
}

/** Nombre completo del cliente. */
export function formatClientName(
  client: { nombres?: string; apellidos?: string } | null | undefined,
): string {
  if (!client) return '';
  return [client.nombres, client.apellidos].filter(Boolean).join(' ').trim();
}

/**
 * Muestra la identificación de forma parcial para reducir exposición en pantalla (LOPDP):
 * conserva únicamente los últimos 4 caracteres si tiene más de 4.
 */
export function maskIdentification(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return '—';
  if (trimmed.length <= 4) return '••••';
  return `••••${trimmed.slice(-4)}`;
}

/** Formatea una fecha ISO de afiliación en español para la zona del restaurante. */
export function formatAffiliationDate(
  iso: string | null | undefined,
  timeZone = 'America/Guayaquil',
): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('es-EC', {
    timeZone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

/** Valida el motivo obligatorio al bloquear un cliente (máx. 255 caracteres). */
export function validateBlockReason(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return 'Indica el motivo del bloqueo.';
  if (trimmed.length > MAX_BLOCK_REASON) {
    return `El motivo admite hasta ${MAX_BLOCK_REASON} caracteres.`;
  }
  return undefined;
}

/** Filtra los clientes afiliados ya cargados por estado de afiliación. */
export function filterClientsByStatus(
  clients: readonly AffiliatedClient[],
  status: ClientStatusFilter,
): AffiliatedClient[] {
  if (status === 'todos') return [...clients];
  return clients.filter((client) => client.afiliacion?.estado === status);
}

/** Ordena clientes por apellido y luego por nombre (como devuelve la API). */
export function sortClients(clients: readonly AffiliatedClient[]): AffiliatedClient[] {
  return [...clients].sort((a, b) => {
    const lastCmp = a.apellidos.localeCompare(b.apellidos, 'es');
    return lastCmp !== 0 ? lastCmp : a.nombres.localeCompare(b.nombres, 'es');
  });
}
