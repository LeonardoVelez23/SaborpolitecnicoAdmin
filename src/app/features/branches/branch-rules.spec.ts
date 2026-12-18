import {
  BranchDraft,
  draftToSchedule,
  formatBranchPauseLabel,
  formatCoordinates,
  formatOrdersPausedNotice,
  formatPauseTime,
  googleMapsPlaceUrl,
  isBranchPaused,
  isValidPauseMinutes,
  parseCoordinatePair,
  PAUSE_REASON_MAX_LENGTH,
  scheduleToDraft,
  toBranchCreate,
  toBranchUpdate,
  toCoordinatePayload,
  validateCoordinatePair,
  validateGooglePlaceId,
  validatePauseInput,
  validatePauseReason,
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
    google_place_id: '  ChIJ-abcdefgh_12  ',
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
      google_place_id: 'ChIJ-abcdefgh_12',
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
        google_place_id: '  ',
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
    expect('google_place_id' in minimal).toBe(false);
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
      google_place_id: 'ChIJ-abcdefgh_12',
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
          google_place_id: '',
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
      google_place_id: null,
      activa: true,
      horario: null,
      latitud: null,
      longitud: null,
    });
  });
});

describe('branch-rules: ID de Google Maps (RN-75)', () => {
  it('vacío es válido y los formatos correctos pasan', () => {
    expect(validateGooglePlaceId('')).toBeUndefined();
    expect(validateGooglePlaceId('   ')).toBeUndefined();
    expect(validateGooglePlaceId(' ChIJN1t_tDeuEmsRUsoyG83frY4 ')).toBeUndefined();
    expect(validateGooglePlaceId('a'.repeat(255))).toBeUndefined();
  });

  it('rechaza cortos, largos y caracteres no permitidos', () => {
    expect(validateGooglePlaceId('corto')).toContain('10 y 255');
    expect(validateGooglePlaceId('a'.repeat(256))).toBeDefined();
    expect(validateGooglePlaceId('ChIJ con espacios')).toBeDefined();
    expect(validateGooglePlaceId('ChIJ12345678$%')).toBeDefined();
  });

  it('googleMapsPlaceUrl codifica nombre e ID y devuelve null sin ID válido', () => {
    expect(googleMapsPlaceUrl('Sabor & Más', ' ChIJN1t_tDeuEmsRUsoyG83frY4 ')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Sabor%20%26%20M%C3%A1s&query_place_id=ChIJN1t_tDeuEmsRUsoyG83frY4',
    );
    expect(googleMapsPlaceUrl('X', '')).toBeNull();
    expect(googleMapsPlaceUrl('X', 'corto')).toBeNull();
  });
});

describe('formatRating', () => {
  it('muestra promedio con coma, estrella y total', async () => {
    const { formatRating } = await import('./branch-rules');
    expect(formatRating(4.6, 32)).toBe('4,6 ★ (32 calificaciones)');
    expect(formatRating(5, 1)).toBe('5,0 ★ (1 calificación)');
  });

  it('muestra «Sin calificaciones» si no hay promedio o total', async () => {
    const { formatRating } = await import('./branch-rules');
    expect(formatRating(null, 0)).toBe('Sin calificaciones');
    expect(formatRating(undefined, undefined)).toBe('Sin calificaciones');
  });
});

describe('formatEstimatedTime', () => {
  it('formatea «~15 min» o «—» sin dato', async () => {
    const { formatEstimatedTime } = await import('./branch-rules');
    expect(formatEstimatedTime(15)).toBe('~15 min');
    expect(formatEstimatedTime(null)).toBe('—');
    expect(formatEstimatedTime(undefined)).toBe('—');
    expect(formatEstimatedTime(0)).toBe('—');
  });
});

describe('branch-rules: pausa de pedidos (RF-100)', () => {
  const now = Date.parse('2026-12-08T18:00:00Z'); // 13:00 en America/Guayaquil

  it('valida duraciones permitidas (10, 20, 30, 60) y motivo opcional <= 80', () => {
    for (const mins of [10, 20, 30, 60]) {
      expect(isValidPauseMinutes(mins)).toBe(true);
      expect(validatePauseInput(mins, '')).toEqual({});
    }
    expect(isValidPauseMinutes(15)).toBe(false);
    expect(isValidPauseMinutes(0)).toBe(false);
    expect(isValidPauseMinutes(null)).toBe(false);

    expect(validatePauseReason('a'.repeat(PAUSE_REASON_MAX_LENGTH))).toBeUndefined();
    expect(validatePauseReason('a'.repeat(PAUSE_REASON_MAX_LENGTH + 1))).toContain('80');
    expect(validatePauseInput(15, 'a'.repeat(81))).toEqual({
      minutos: expect.stringContaining('10, 20, 30 o 60'),
      motivo: expect.stringContaining('80'),
    });
  });

  it('trata pausas vencidas o vacías como no pausadas', () => {
    expect(isBranchPaused(null, now)).toBe(false);
    expect(isBranchPaused(undefined, now)).toBe(false);
    expect(isBranchPaused('2026-12-08T17:59:59Z', now)).toBe(false);
    expect(isBranchPaused('2026-12-08T18:00:00Z', now)).toBe(false);
    expect(isBranchPaused('2026-12-08T18:30:00Z', now)).toBe(true);
  });

  it('formatea la hora en America/Guayaquil (es-EC) para tablero y tabla de sucursales', () => {
    expect(formatPauseTime('2026-12-08T18:30:00Z', now)).toBe('13:30');
    expect(formatBranchPauseLabel('2026-12-08T18:30:00Z', now)).toBe('Pausada hasta 13:30');
    expect(formatOrdersPausedNotice('2026-12-08T18:30:00Z', now)).toBe(
      'Pedidos pausados hasta 13:30',
    );

    // 05:15Z equivale a 00:15 en Guayaquil (UTC-5)
    expect(formatPauseTime('2026-12-09T05:15:00Z', now)).toBe('00:15');
    expect(formatBranchPauseLabel('2026-12-08T17:00:00Z', now)).toBeNull();
    expect(formatOrdersPausedNotice(null, now)).toBeNull();
  });
});
