import { staffUser } from '../auth/testing';
import {
  formatSuspensionDate,
  isSuspended,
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
