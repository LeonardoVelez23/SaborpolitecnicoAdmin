import { staffUser } from '../../core/auth/testing';
import {
  adminScope,
  canManageBranches,
  draftToSchedule,
  formatCoordinates,
  isSuperadmin,
  parseCoordinatePair,
  scheduleToDraft,
  toCoordinatePayload,
  validateCoordinatePair,
  validateScheduleDraft,
} from './branch-rules';

describe('branch-rules: coordenadas', () => {
  it('separa pares "lat, lng" pegados en varios formatos', () => {
    expect(parseCoordinatePair('-0.180653, -78.467834')).toEqual({
      latitud: '-0.180653',
      longitud: '-78.467834',
    });
    expect(parseCoordinatePair('-0.180653,-78.467834')).toEqual({
      latitud: '-0.180653',
      longitud: '-78.467834',
    });
    expect(parseCoordinatePair('(-0.180653, -78.467834)')).toEqual({
      latitud: '-0.180653',
      longitud: '-78.467834',
    });
    expect(parseCoordinatePair('  +1.5 ; -79.25  ')).toEqual({
      latitud: '1.5',
      longitud: '-79.25',
    });
    expect(parseCoordinatePair('0,0', true)).toEqual({ latitud: '0', longitud: '0' });
    expect(parseCoordinatePair('-0,5', false)).toBeUndefined();
    expect(parseCoordinatePair('-0.180653')).toBeUndefined();
    expect(parseCoordinatePair('texto, otro')).toBeUndefined();
  });

  it('acepta ambas vacías (null) y rechaza si falta una', () => {
    expect(validateCoordinatePair('', '')).toEqual({});
    expect(validateCoordinatePair('   ', '')).toEqual({});

    const missingLng = validateCoordinatePair('-0.180653', '');
    expect(missingLng.latitud).toBeUndefined();
    expect(missingLng.longitud).toContain('longitud');

    const missingLat = validateCoordinatePair('', '-78.467834');
    expect(missingLat.latitud).toContain('latitud');
    expect(missingLat.longitud).toBeUndefined();
  });

  it('valida rangos de latitud (-90..90) y longitud (-180..180)', () => {
    expect(validateCoordinatePair('-90', '-180')).toEqual({});
    expect(validateCoordinatePair('90', '180')).toEqual({});
    expect(validateCoordinatePair('0', '0')).toEqual({});

    expect(validateCoordinatePair('-90.000001', '-78.467834').latitud).toContain('-90 y 90');
    expect(validateCoordinatePair('91', '-78.467834').latitud).toContain('-90 y 90');
    expect(validateCoordinatePair('-0.180653', '-180.000001').longitud).toContain('-180 y 180');
    expect(validateCoordinatePair('-0.180653', '181').longitud).toContain('-180 y 180');
  });

  it('valida hasta 6 decimales y formato numérico', () => {
    expect(validateCoordinatePair('-0.180653', '-78.467834')).toEqual({});
    expect(validateCoordinatePair('-0.1806531', '-78.467834').latitud).toContain('6 decimales');
    expect(validateCoordinatePair('-0.180653', '-78.4678349').longitud).toContain('6 decimales');
    expect(validateCoordinatePair('abc', '-78.46').latitud).toContain('número válido');
  });

  it('convierte a payload numérico o ambos null y formatea', () => {
    expect(toCoordinatePayload('', '')).toEqual({ latitud: null, longitud: null });
    expect(toCoordinatePayload(' -0.180653 ', ' -78.467834 ')).toEqual({
      latitud: -0.180653,
      longitud: -78.467834,
    });
    expect(formatCoordinates(-0.180653, -78.467834)).toBe('-0.180653, -78.467834');
    expect(formatCoordinates(null, null)).toBe('');
  });
});

describe('branch-rules: alcance y horario', () => {
  it('distingue superadmin, admin de restaurante y admin de sucursal', () => {
    const superAdmin = staffUser({
      rol: 'admin',
      cargo: 'superadmin',
      restaurante_id: null,
      sucursal_id: null,
    });
    const restAdmin = staffUser({
      rol: 'admin',
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    });
    const branchAdmin = staffUser({
      rol: 'admin',
      cargo: 'admin',
      restaurante_id: 1,
      sucursal_id: 2,
    });

    expect(adminScope(superAdmin)).toBe('platform');
    expect(isSuperadmin(superAdmin)).toBe(true);
    expect(canManageBranches(superAdmin)).toBe(true);

    expect(adminScope(restAdmin)).toBe('restaurant');
    expect(isSuperadmin(restAdmin)).toBe(false);
    expect(canManageBranches(restAdmin)).toBe(true);

    expect(adminScope(branchAdmin)).toBe('branch');
    expect(canManageBranches(branchAdmin)).toBe(false);
    expect(adminScope(staffUser({ rol: 'cajero' }))).toBe('none');
  });

  it('convierte y valida el horario de atención', () => {
    const empty = scheduleToDraft(null);
    expect(empty.unrestricted).toBe(true);
    expect(draftToSchedule(empty.unrestricted, empty.days)).toBeNull();

    const parsed = scheduleToDraft({
      lunes: [
        ['07:00', '12:00'],
        ['14:00', '18:00'],
      ],
    });
    expect(parsed.unrestricted).toBe(false);
    expect(validateScheduleDraft(false, parsed.days)).toBeUndefined();
    expect(draftToSchedule(false, parsed.days)).toEqual({
      lunes: [
        ['07:00', '12:00'],
        ['14:00', '18:00'],
      ],
    });

    parsed.days[0].start = '18:00';
    parsed.days[0].end = '08:00';
    expect(validateScheduleDraft(false, parsed.days)).toContain('Lunes');
  });
});
