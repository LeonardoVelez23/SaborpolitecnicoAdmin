import { HttpErrorResponse } from '@angular/common/http';
import { Restaurant } from './restaurants-api';
import {
  countBranchesByRestaurant,
  filterRestaurants,
  formatBranchCount,
  mapRestaurantServerError,
  RestaurantDraft,
  sortRestaurants,
  toRestaurantCreateInput,
  toRestaurantUpdateInput,
  validateRestaurantDraft,
} from './restaurants-rules';

const SAMPLE_LIST: Restaurant[] = [
  {
    id: 2,
    nombre: 'Sabor Politécnico',
    ruc: '1790012345001',
    telefono: '022555111',
    correo_electronico: 'info@sabor.test',
    estado: 'activo',
  },
  {
    id: 1,
    nombre: 'Café Águila',
    ruc: null,
    telefono: null,
    correo_electronico: 'aguila@cafe.test',
    estado: 'suspendido',
  },
];

const VALID_DRAFT: RestaurantDraft = {
  nombre: '  La Hueca  ',
  ruc: '1799999999001',
  telefono: '0991112233',
  correo_electronico: 'Contacto@LaHueca.Test',
};

describe('restaurants-rules — orden, filtros y conteo de sucursales', () => {
  it('ordena restaurantes alfabéticamente en español', () => {
    expect(sortRestaurants(SAMPLE_LIST).map((r) => r.id)).toEqual([1, 2]);
  });

  it('filtra por estado y búsqueda de texto sin tildes', () => {
    expect(filterRestaurants(SAMPLE_LIST, { text: '', status: 'activo' }).map((r) => r.id)).toEqual(
      [2],
    );
    expect(
      filterRestaurants(SAMPLE_LIST, { text: '', status: 'suspendido' }).map((r) => r.id),
    ).toEqual([1]);
    expect(
      filterRestaurants(SAMPLE_LIST, { text: 'aguila', status: 'todos' }).map((r) => r.id),
    ).toEqual([1]);
    expect(
      filterRestaurants(SAMPLE_LIST, { text: '1790012345001', status: 'todos' }).map((r) => r.id),
    ).toEqual([2]);
  });

  it('cuenta y formatea sucursales totales y activas por restaurante', () => {
    const counts = countBranchesByRestaurant([
      { restaurante_id: 2, activa: true },
      { restaurante_id: 2, activa: false },
      { restaurante_id: 1, activa: true },
    ]);

    expect(counts.get(2)).toEqual({ total: 2, active: 1 });
    expect(counts.get(1)).toEqual({ total: 1, active: 1 });
    expect(counts.get(99)).toBeUndefined();

    expect(formatBranchCount(undefined)).toBe('0 sucursales');
    expect(formatBranchCount(counts.get(1))).toBe('1 sucursal');
    expect(formatBranchCount(counts.get(2))).toBe('2 sucursales');
  });
});

describe('restaurants-rules — validación, payloads y mapeo de errores', () => {
  it('valida campos obligatorios, formato de RUC y correo', () => {
    expect(validateRestaurantDraft(VALID_DRAFT)).toEqual({});
    expect(
      validateRestaurantDraft({
        nombre: 'Solo Nombre',
        ruc: '',
        telefono: '',
        correo_electronico: '',
      }),
    ).toEqual({});

    const invalid = validateRestaurantDraft({
      nombre: '   ',
      ruc: '12345',
      telefono: '1'.repeat(21),
      correo_electronico: 'no-es-correo',
    });
    expect(invalid.nombre).toContain('nombre');
    expect(invalid.ruc).toContain('13 dígitos');
    expect(invalid.telefono).toContain('20');
    expect(invalid.correo_electronico).toContain('correo');

    const longName = validateRestaurantDraft({
      ...VALID_DRAFT,
      nombre: 'A'.repeat(151),
      ruc: '179001234500A',
    });
    expect(longName.nombre).toContain('150');
    expect(longName.ruc).toContain('13 dígitos');
  });

  it('arma payloads de creación (omite vacíos) y actualización (envía null al vaciar)', () => {
    expect(toRestaurantCreateInput(VALID_DRAFT)).toEqual({
      nombre: 'La Hueca',
      ruc: '1799999999001',
      telefono: '0991112233',
      correo_electronico: 'contacto@lahueca.test',
    });
    expect(
      toRestaurantCreateInput({
        nombre: 'Simple',
        ruc: '  ',
        telefono: '',
        correo_electronico: '',
      }),
    ).toEqual({ nombre: 'Simple' });

    expect(
      toRestaurantUpdateInput({
        nombre: '  Actualizado ',
        ruc: '',
        telefono: ' ',
        correo_electronico: '',
      }),
    ).toEqual({
      nombre: 'Actualizado',
      ruc: null,
      telefono: null,
      correo_electronico: null,
    });
  });

  it('mapea errores HTTP 400 y 409 al campo correspondiente y al banner', () => {
    const dupRuc = new HttpErrorResponse({
      status: 400,
      error: { success: false, message: 'Ya existe un restaurante con ese RUC' },
    });
    const mappedRuc = mapRestaurantServerError(dupRuc);
    expect(mappedRuc.banner).toBe('Ya existe un restaurante con ese RUC');
    expect(mappedRuc.fieldErrors.ruc).toBe('Ya existe un restaurante con ese RUC');

    const conflictRuc = new HttpErrorResponse({
      status: 409,
      error: { success: false, message: 'El RUC ya está registrado' },
    });
    expect(mapRestaurantServerError(conflictRuc).fieldErrors.ruc).toBe('El RUC ya está registrado');

    const badEmail = new HttpErrorResponse({
      status: 400,
      error: { success: false, message: 'correo_electronico no es válido' },
    });
    expect(mapRestaurantServerError(badEmail).fieldErrors.correo_electronico).toBe(
      'correo_electronico no es válido',
    );

    const serverFail = new HttpErrorResponse({
      status: 500,
      error: { success: false, message: 'Error interno del servidor' },
    });
    expect(mapRestaurantServerError(serverFail)).toEqual({
      banner: 'Error interno del servidor',
      fieldErrors: {},
    });
  });
});

describe('etiquetas de cocina en el borrador', () => {
  const base: RestaurantDraft = {
    nombre: 'Sabor',
    ruc: '',
    telefono: '',
    correo_electronico: '',
  };

  it('valida el máximo de 5 y los valores del catálogo', () => {
    const six = ['pizza', 'pollo', 'postres', 'bebidas', 'parrilla', 'mariscos'];
    expect(
      validateRestaurantDraft({ ...base, etiquetas_cocina: six }).etiquetas_cocina,
    ).toBeTruthy();
    expect(
      validateRestaurantDraft({ ...base, etiquetas_cocina: ['sushi'] }).etiquetas_cocina,
    ).toBeTruthy();
    expect(validateRestaurantDraft({ ...base, etiquetas_cocina: ['pizza'] })).toEqual({});
  });

  it('solo incluye etiquetas en el cuerpo cuando el borrador las trae', () => {
    expect(toRestaurantUpdateInput(base)).not.toHaveProperty('etiquetas_cocina');
    expect(toRestaurantUpdateInput({ ...base, etiquetas_cocina: [] }).etiquetas_cocina).toEqual([]);
    expect(toRestaurantCreateInput({ ...base, etiquetas_cocina: [] })).not.toHaveProperty(
      'etiquetas_cocina',
    );
    expect(
      toRestaurantCreateInput({ ...base, etiquetas_cocina: ['pizza'] }).etiquetas_cocina,
    ).toEqual(['pizza']);
  });
});
