import {
  BranchDraft,
  draftToSchedule,
  formatCoordinates,
  parseCoordinatePair,
  scheduleToDraft,
  toBranchCreate,
  toBranchUpdate,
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

describe('branch-rules: horario', () => {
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

describe('branch-rules: payloads de creación y edición', () => {
  const baseDraft: BranchDraft = {
    restaurante: '3',
    nombre: '  Sucursal Norte  ',
    direccion: '  Av. Amazonas 100  ',
    telefono: '  099111222  ',
    payphone_store_id: '  ST-42  ',
    activa: true,
    latitud: ' -0.180653 ',
    longitud: ' -78.467834 ',
  };

  it('toBranchCreate recorta textos, incluye restaurante_id solo cuando corresponde y omite opcionales vacíos', () => {
    expect(toBranchCreate(baseDraft, { lunes: [['08:00', '17:00']] }, true)).toEqual({
      restaurante_id: 3,
      nombre: 'Sucursal Norte',
      direccion: 'Av. Amazonas 100',
      telefono: '099111222',
      payphone_store_id: 'ST-42',
      activa: true,
      horario: { lunes: [['08:00', '17:00']] },
      latitud: -0.180653,
      longitud: -78.467834,
    });

    const minimal = toBranchCreate(
      {
        ...baseDraft,
        telefono: '   ',
        payphone_store_id: '',
        activa: false,
        latitud: '',
        longitud: '',
      },
      null,
      false,
    );
    expect(minimal).toEqual({
      nombre: 'Sucursal Norte',
      direccion: 'Av. Amazonas 100',
      activa: false,
      horario: null,
      latitud: null,
      longitud: null,
    });
    expect('restaurante_id' in minimal).toBe(false);
    expect('telefono' in minimal).toBe(false);
    expect('payphone_store_id' in minimal).toBe(false);
  });

  it('toBranchUpdate envía solo teléfono y horario sin fullEdit, y todos los campos con fullEdit', () => {
    const horario = { martes: [['09:00', '18:00']] as [string, string][] };

    expect(toBranchUpdate(baseDraft, horario, false)).toEqual({
      telefono: '099111222',
      horario,
    });

    expect(toBranchUpdate({ ...baseDraft, telefono: '   ' }, null, false)).toEqual({
      telefono: null,
      horario: null,
    });

    expect(toBranchUpdate(baseDraft, horario, true)).toEqual({
      nombre: 'Sucursal Norte',
      direccion: 'Av. Amazonas 100',
      telefono: '099111222',
      payphone_store_id: 'ST-42',
      activa: true,
      horario,
      latitud: -0.180653,
      longitud: -78.467834,
    });

    expect(
      toBranchUpdate(
        {
          ...baseDraft,
          telefono: '',
          payphone_store_id: '  ',
          latitud: '',
          longitud: '',
        },
        null,
        true,
      ),
    ).toEqual({
      nombre: 'Sucursal Norte',
      direccion: 'Av. Amazonas 100',
      telefono: null,
      payphone_store_id: null,
      activa: true,
      horario: null,
      latitud: null,
      longitud: null,
    });
  });
});
