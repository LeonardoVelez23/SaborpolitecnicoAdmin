import { staffUser } from '../../core/auth/testing';
import { AffiliatedClient } from './clients-api';
import {
  canBlockClients,
  filterClientsByStatus,
  formatAffiliationDate,
  formatClientName,
  isPlatformAdmin,
  maskIdentification,
  MAX_BLOCK_REASON,
  sortClients,
  validateBlockReason,
} from './clients-rules';

function client(overrides: Partial<AffiliatedClient>): AffiliatedClient {
  return {
    id: 1,
    identificacion: '1712345678',
    nombres: 'Ana',
    apellidos: 'Pérez',
    correo_electronico: 'ana@example.com',
    telefono: '0991234567',
    afiliacion: {
      restaurante_id: 1,
      estado: 'activo',
      origen: 'pedido',
      legal_version: '2026-11-16.4',
      afiliado_en: '2026-11-20T15:30:00Z',
      bloqueado_en: null,
      motivo_bloqueo: null,
    },
    ...overrides,
  };
}

describe('clients-rules: permisos y alcance', () => {
  it('detecta superadmin por cargo o sin restaurante ni sucursal asignados', () => {
    expect(
      isPlatformAdmin(
        staffUser({ rol: 'admin', cargo: 'superadmin', restaurante_id: null, sucursal_id: null }),
      ),
    ).toBe(true);
    expect(
      isPlatformAdmin(
        staffUser({ rol: 'admin', cargo: 'admin', restaurante_id: null, sucursal_id: null }),
      ),
    ).toBe(true);
    expect(
      isPlatformAdmin(
        staffUser({
          rol: 'admin',
          cargo: 'admin_restaurante',
          restaurante_id: 1,
          sucursal_id: null,
        }),
      ),
    ).toBe(false);
    expect(
      isPlatformAdmin(staffUser({ rol: 'cajero', restaurante_id: null, sucursal_id: null })),
    ).toBe(false);
    expect(isPlatformAdmin(undefined)).toBe(false);
  });

  it('solo el rol admin puede bloquear o desbloquear clientes', () => {
    expect(canBlockClients(staffUser({ rol: 'admin' }))).toBe(true);
    expect(canBlockClients(staffUser({ rol: 'cajero' }))).toBe(false);
    expect(canBlockClients(staffUser({ rol: 'empleado' }))).toBe(false);
    expect(canBlockClients(staffUser({ rol: 'mesero' }))).toBe(false);
    expect(canBlockClients(staffUser({ rol: 'cocinero' }))).toBe(false);
    expect(canBlockClients(undefined)).toBe(false);
  });
});

describe('clients-rules: formato y validación', () => {
  it('construye el nombre completo y soporta valores vacíos', () => {
    expect(formatClientName({ nombres: 'Ana', apellidos: 'Pérez' })).toBe('Ana Pérez');
    expect(formatClientName({ nombres: 'Ana' })).toBe('Ana');
    expect(formatClientName(null)).toBe('');
    expect(formatClientName(undefined)).toBe('');
  });

  it('enmascara la identificación dejando visibles solo los últimos 4 caracteres', () => {
    expect(maskIdentification('1712345678')).toBe('••••5678');
    expect(maskIdentification('  09123  ')).toBe('••••9123');
    expect(maskIdentification('1234')).toBe('••••');
    expect(maskIdentification('12')).toBe('••••');
    expect(maskIdentification('')).toBe('—');
    expect(maskIdentification('   ')).toBe('—');
    expect(maskIdentification(null)).toBe('—');
  });

  it('formatea la fecha de afiliación y devuelve "—" si falta o es inválida', () => {
    const formatted = formatAffiliationDate('2026-11-20T15:30:00Z');
    expect(formatted).toContain('2026');
    expect(formatted).toContain('20');
    expect(formatAffiliationDate(null)).toBe('—');
    expect(formatAffiliationDate('')).toBe('—');
    expect(formatAffiliationDate('no-es-fecha')).toBe('—');
  });

  it('exige un motivo no vacío de hasta 255 caracteres al bloquear', () => {
    expect(validateBlockReason('')).toContain('motivo');
    expect(validateBlockReason('   ')).toContain('motivo');
    expect(validateBlockReason('Pedidos falsos reiterados')).toBeUndefined();
    expect(validateBlockReason('a'.repeat(MAX_BLOCK_REASON))).toBeUndefined();
    expect(validateBlockReason('a'.repeat(MAX_BLOCK_REASON + 1))).toContain(`${MAX_BLOCK_REASON}`);
  });
});

describe('clients-rules: filtrado y orden', () => {
  const list: AffiliatedClient[] = [
    client({ id: 1, nombres: 'Carlos', apellidos: 'Zapata' }),
    client({
      id: 2,
      nombres: 'Beatriz',
      apellidos: 'Alvarado',
      afiliacion: {
        restaurante_id: 1,
        estado: 'bloqueado',
        origen: 'pedido',
        legal_version: '2026-11-16.4',
        afiliado_en: '2026-11-18T10:00:00Z',
        bloqueado_en: '2026-11-21T12:00:00Z',
        motivo_bloqueo: 'Incumplimiento',
      },
    }),
    client({ id: 3, nombres: 'Ana', apellidos: 'Alvarado' }),
  ];

  it('filtra por estado sin mutar la lista original', () => {
    expect(filterClientsByStatus(list, 'todos').map((c) => c.id)).toEqual([1, 2, 3]);
    expect(filterClientsByStatus(list, 'activo').map((c) => c.id)).toEqual([1, 3]);
    expect(filterClientsByStatus(list, 'bloqueado').map((c) => c.id)).toEqual([2]);
  });

  it('ordena por apellido y luego por nombre sin mutar la lista original', () => {
    const sorted = sortClients(list);
    expect(sorted.map((c) => c.id)).toEqual([3, 2, 1]);
    expect(list.map((c) => c.id)).toEqual([1, 2, 3]);
  });
});
