import { StaffRole } from '../../core/auth/roles';
import { DiningTable } from './tables-api';

/** Reglas puras de mesas por sucursal (M9: RF-55, RN-39). */

export const MAX_TABLE_NAME = 30;

export type TableStatusFilter = 'todas' | 'activas' | 'inactivas';

export const TABLE_STATUS_FILTERS: readonly { value: TableStatusFilter; label: string }[] = [
  { value: 'todas', label: 'Todas' },
  { value: 'activas', label: 'Activas' },
  { value: 'inactivas', label: 'Inactivas' },
];

/** Solo el admin elimina una mesa sin pedidos (RF-55). */
export function canDeleteTable(role: StaffRole): boolean {
  return role === 'admin';
}

export function validateTableName(raw: string): string | undefined {
  const nombre = raw.trim();
  if (!nombre) return 'Escribe un nombre para la mesa.';
  if (nombre.length > MAX_TABLE_NAME) return `Máximo ${MAX_TABLE_NAME} caracteres.`;
  return undefined;
}

/** Orden natural por nombre: "Mesa 2" antes que "Mesa 10". */
export function sortTables(tables: readonly DiningTable[]): DiningTable[] {
  return [...tables].sort((a, b) =>
    a.nombre.localeCompare(b.nombre, 'es', { numeric: true, sensitivity: 'base' }),
  );
}

export function filterTables(
  tables: readonly DiningTable[],
  text: string,
  status: TableStatusFilter,
): DiningTable[] {
  const query = normalize(text.trim());
  return tables.filter((table) => {
    if (status === 'activas' && !table.activa) return false;
    if (status === 'inactivas' && table.activa) return false;
    return !query || normalize(table.nombre).includes(query);
  });
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}
