import { CourierCashRow } from './courier-cash-api';

/** Día actual en Ecuador (AAAA-MM-DD), sin depender de la zona del equipo. */
export function todayInEcuador(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Guayaquil',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Error del rango o `undefined` si se puede consultar. */
export function validateCashRange(from: string, to: string): string | undefined {
  if (!from || !to) return 'Elige las dos fechas.';
  if (from > to) return 'La fecha "Desde" no puede ser posterior a "Hasta".';
  return undefined;
}

/** Filas de la sucursal elegida; sin sucursal, todas las del alcance. */
export function rowsOfBranch(
  rows: readonly CourierCashRow[],
  branchId: number | undefined,
): readonly CourierCashRow[] {
  return branchId === undefined ? rows : rows.filter((r) => r.sucursal_id === branchId);
}

/** Suma en centavos para no arrastrar decimales binarios. */
export function totalCash(rows: readonly CourierCashRow[]): number {
  return rows.reduce((sum, r) => sum + Math.round(r.total * 100), 0) / 100;
}
