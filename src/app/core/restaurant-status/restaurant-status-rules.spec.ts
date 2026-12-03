import { staffUser } from '../auth/testing';
import {
  formatSuspensionDate,
  isSuspended,
  membershipNotice,
  MAX_SUSPENSION_REASON,
  normalizeSuspensionReason,
  shouldCheckRestaurantStatus,
  validateSuspensionReason,
} from './restaurant-status-rules';

describe('restaurant-status-rules', () => {
  it('consulta solo con restaurante y nunca para superadmin', () => {
    expect(shouldCheckRestaurantStatus(staffUser({ restaurante_id: 1 }))).toBe(true);
    expect(shouldCheckRestaurantStatus(staffUser({ restaurante_id: null }))).toBe(false);
    expect(shouldCheckRestaurantStatus(staffUser({ cargo: 'superadmin', restaurante_id: 1 }))).toBe(
      false,
    );
    expect(shouldCheckRestaurantStatus(undefined)).toBe(false);
  });

  it('detecta la suspensión', () => {
    expect(isSuspended({ estado: 'suspendido' })).toBe(true);
    expect(isSuspended({ estado: 'activo' })).toBe(false);
    expect(isSuspended(undefined)).toBe(false);
  });

  it('recorta el motivo y descarta el vacío', () => {
    expect(normalizeSuspensionReason('  Pago pendiente  ')).toBe('Pago pendiente');
    expect(normalizeSuspensionReason('   ')).toBeUndefined();
  });

  it('valida 1–500 caracteres', () => {
    expect(validateSuspensionReason('', false)).toBeUndefined();
    expect(validateSuspensionReason('  ', true)).toBeDefined();
    expect(validateSuspensionReason('a'.repeat(MAX_SUSPENSION_REASON), true)).toBeUndefined();
    expect(validateSuspensionReason('a'.repeat(MAX_SUSPENSION_REASON + 1), false)).toContain('500');
    expect(
      validateSuspensionReason(` ${'a'.repeat(MAX_SUSPENSION_REASON)} `, false),
    ).toBeUndefined();
  });

  it('formatea la fecha o devuelve vacío', () => {
    expect(formatSuspensionDate('2026-12-01T15:30:00Z')).toContain('2026');
    expect(formatSuspensionDate(null)).toBe('');
    expect(formatSuspensionDate('no es fecha')).toBe('');
  });
});

describe('membershipNotice', () => {
  const base = {
    id: 1,
    nombre: 'Sabor',
    estado: 'activo' as const,
    motivo_suspension: null,
    suspendido_en: null,
    membresia_vence_en: '2026-12-10',
  };
  const admin = { rol: 'admin' as const, cargo: 'admin_restaurante' };

  it('avisa por vencer y vencida solo a admins', () => {
    expect(membershipNotice({ ...base, membresia_estado: 'por_vencer' }, admin)).toContain(
      'vence el',
    );
    expect(membershipNotice({ ...base, membresia_estado: 'vencida' }, admin)).toContain(
      'venció el',
    );
    expect(
      membershipNotice({ ...base, membresia_estado: 'vencida' }, { rol: 'admin', cargo: 'admin' }),
    ).toBeDefined();
    expect(
      membershipNotice(
        { ...base, membresia_estado: 'vencida' },
        { rol: 'cajero', cargo: 'cajero' },
      ),
    ).toBeUndefined();
    expect(
      membershipNotice(
        { ...base, membresia_estado: 'vencida' },
        { rol: 'mesero', cargo: 'mesero' },
      ),
    ).toBeUndefined();
  });

  it('no avisa al día, sin fecha ni suspendido', () => {
    expect(membershipNotice({ ...base, membresia_estado: 'al_dia' }, admin)).toBeUndefined();
    expect(
      membershipNotice({ ...base, membresia_estado: 'sin_fecha', membresia_vence_en: null }, admin),
    ).toBeUndefined();
    expect(
      membershipNotice({ ...base, estado: 'suspendido', membresia_estado: 'vencida' }, admin),
    ).toBeUndefined();
  });
});
