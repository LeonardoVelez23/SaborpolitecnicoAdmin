import type { Restaurant } from './restaurants-api';

export type MembershipState = 'sin_fecha' | 'al_dia' | 'por_vencer' | 'vencida';
export type MembershipTone = 'success' | 'warning' | 'danger' | 'neutral';
export type MembershipFilter = 'todas' | MembershipState | 'suspendido';

export const RENEWAL_MONTHS: readonly number[] = [1, 3, 6, 12];
export const SUSPENSION_REASON_EXPIRED = 'Membresía vencida';
/** Zona horaria con la que el backend decide qué es "hoy" para la membresía. */
export const MEMBERSHIP_TIME_ZONE = 'America/Guayaquil';

export interface MembershipChip {
  readonly state: MembershipState;
  readonly tone: MembershipTone;
  readonly label: string;
}

export const MEMBERSHIP_FILTERS: readonly {
  readonly value: MembershipFilter;
  readonly label: string;
}[] = [
  { value: 'todas', label: 'Todos' },
  { value: 'vencida', label: 'Vencidas' },
  { value: 'por_vencer', label: 'Por vencer' },
  { value: 'al_dia', label: 'Al día' },
  { value: 'sin_fecha', label: 'Sin fecha' },
  { value: 'suspendido', label: 'Suspendidos' },
];

export interface MembershipSummary {
  readonly vencidas: number;
  readonly porVencer: number;
  readonly suspendidos: number;
}

type MembershipFields = Pick<
  Restaurant,
  'membresia_estado' | 'membresia_dias_restantes' | 'membresia_vence_en'
>;

export function membershipStateOf(r: Pick<Restaurant, 'membresia_estado'>): MembershipState {
  return r.membresia_estado ?? 'sin_fecha';
}

function plural(n: number): string {
  return n === 1 ? '1 día' : `${n} días`;
}

/** Texto y color del chip de membresía (nunca el naranja brasa). */
export function membershipChip(r: MembershipFields): MembershipChip {
  const state = membershipStateOf(r);
  const days = r.membresia_dias_restantes;
  switch (state) {
    case 'al_dia':
      return { state, tone: 'success', label: 'Al día' };
    case 'por_vencer':
      return {
        state,
        tone: 'warning',
        label: days === 0 || days == null ? 'Vence hoy' : `Vence en ${plural(days)}`,
      };
    case 'vencida': {
      const ago = Math.abs(days ?? 0);
      return { state, tone: 'danger', label: `Venció hace ${plural(ago)}` };
    }
    default:
      return { state: 'sin_fecha', tone: 'neutral', label: 'Sin fecha' };
  }
}

/** 'YYYY-MM-DD' de hoy en la zona del backend. */
export function todayInEcuador(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: MEMBERSHIP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function parseIso(iso: string): { y: number; m: number; d: number } | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return undefined;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

function pad(n: number, size = 2): string {
  return String(n).padStart(size, '0');
}

/** Suma meses calendario; si el día no existe en el mes destino queda el último día. */
export function addMonths(iso: string, months: number): string {
  const p = parseIso(iso);
  if (!p) return iso;
  const total = p.y * 12 + (p.m - 1) + months;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${pad(y, 4)}-${pad(m)}-${pad(Math.min(p.d, last))}`;
}

/** Misma regla del backend: (max(vence, hoy) o hoy si no hay fecha) + meses. */
export function renewalDate(
  current: string | null | undefined,
  months: number,
  today: string,
): string {
  const base = current && current > today ? current : today;
  return addMonths(base, months);
}

/** Fecha 'YYYY-MM-DD' legible en español, sin pasar por zonas horarias. */
export function formatMembershipDate(iso: string | null | undefined): string {
  const p = iso ? parseIso(iso) : undefined;
  if (!p) return '';
  return new Intl.DateTimeFormat('es-EC', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(p.y, p.m - 1, p.d)),
  );
}

export function isValidMembershipDate(iso: string): boolean {
  const p = parseIso(iso);
  if (!p) return false;
  const d = new Date(Date.UTC(p.y, p.m - 1, p.d));
  return d.getUTCFullYear() === p.y && d.getUTCMonth() === p.m - 1 && d.getUTCDate() === p.d;
}

export function matchesMembershipFilter(r: Restaurant, filter: MembershipFilter): boolean {
  if (filter === 'todas') return true;
  if (filter === 'suspendido') return r.estado === 'suspendido';
  return membershipStateOf(r) === filter;
}

export function summarizeMembership(list: readonly Restaurant[]): MembershipSummary {
  let vencidas = 0;
  let porVencer = 0;
  let suspendidos = 0;
  for (const r of list) {
    const s = membershipStateOf(r);
    if (s === 'vencida') vencidas += 1;
    if (s === 'por_vencer') porVencer += 1;
    if (r.estado === 'suspendido') suspendidos += 1;
  }
  return { vencidas, porVencer, suspendidos };
}

const PRIORITY: Record<MembershipState, number> = {
  vencida: 0,
  por_vencer: 1,
  al_dia: 2,
  sin_fecha: 2,
};

/** Vencidas primero, luego por vencer (más urgentes antes) y el resto por nombre. */
export function sortByMembership(list: readonly Restaurant[]): Restaurant[] {
  return [...list].sort((a, b) => {
    const pa = PRIORITY[membershipStateOf(a)];
    const pb = PRIORITY[membershipStateOf(b)];
    if (pa !== pb) return pa - pb;
    if (pa < 2) {
      const da = a.membresia_dias_restantes ?? 0;
      const db = b.membresia_dias_restantes ?? 0;
      if (da !== db) return da - db;
    }
    const cmp = a.nombre.localeCompare(b.nombre, 'es');
    return cmp !== 0 ? cmp : a.id - b.id;
  });
}

export type RenewalOutcome =
  | { readonly kind: 'reactivated' }
  | { readonly kind: 'still_suspended'; readonly reason: string }
  | { readonly kind: 'plain' };

/** Compara el estado antes y después de renovar o cambiar el vencimiento. */
export function renewalOutcome(
  before: Pick<Restaurant, 'estado'> | undefined,
  after: Pick<Restaurant, 'estado' | 'motivo_suspension'>,
): RenewalOutcome {
  if (before?.estado === 'suspendido' && after.estado === 'activo') return { kind: 'reactivated' };
  if (after.estado === 'suspendido') {
    return {
      kind: 'still_suspended',
      reason: after.motivo_suspension?.trim() || 'sin motivo registrado',
    };
  }
  return { kind: 'plain' };
}

/** Aviso del diálogo de renovar según quién suspendió; `undefined` si está activo. */
export function renewalSuspensionNote(
  r: Pick<Restaurant, 'estado' | 'suspension_origen'>,
): string | undefined {
  if (r.estado !== 'suspendido') return undefined;
  return r.suspension_origen === 'membresia'
    ? 'Al renovar se reactivará automáticamente.'
    : 'Está suspendido por otro motivo: renovar no lo reactiva.';
}

/** Texto corto de la columna Estado cuando la suspensión fue automática. */
export function isAutomaticSuspension(
  r: Pick<Restaurant, 'estado' | 'suspension_origen'>,
): boolean {
  return r.estado === 'suspendido' && r.suspension_origen === 'membresia';
}
