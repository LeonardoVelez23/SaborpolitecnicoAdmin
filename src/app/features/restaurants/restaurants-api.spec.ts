import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { Restaurant, RestaurantsApi } from './restaurants-api';

const API = 'https://api.test/api/v1';

const SAMPLE: Restaurant = {
  id: 1,
  nombre: 'Sabor Politécnico',
  ruc: '1790012345001',
  telefono: '022555111',
  correo_electronico: 'contacto@sabor.test',
  estado: 'activo',
};

describe('RestaurantsApi', () => {
  let api: RestaurantsApi;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    api = TestBed.inject(RestaurantsApi);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('lista restaurantes con GET /restaurantes', async () => {
    const promise = api.list();
    const req = backend.expectOne(`${API}/restaurantes`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data: [SAMPLE] });
    expect(await promise).toEqual([SAMPLE]);
  });

  it('obtiene un restaurante con GET /restaurantes/{id}', async () => {
    const promise = api.get(1);
    const req = backend.expectOne(`${API}/restaurantes/1`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data: SAMPLE });
    expect(await promise).toEqual(SAMPLE);
  });

  it('crea un restaurante con POST /restaurantes', async () => {
    const payload = {
      nombre: 'La Hueca',
      ruc: '1799999999001',
      correo_electronico: 'hola@lahueca.test',
    };
    const promise = api.create(payload);
    const req = backend.expectOne(`${API}/restaurantes`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(payload);
    req.flush({
      success: true,
      data: { id: 2, ...payload, telefono: null, estado: 'activo' },
    });
    expect(await promise).toMatchObject({ id: 2, nombre: 'La Hueca', estado: 'activo' });
  });

  it('edita un restaurante con PUT /restaurantes/{id}', async () => {
    const changes = { nombre: 'Sabor Poli Matriz', telefono: null };
    const promise = api.update(1, changes);
    const req = backend.expectOne(`${API}/restaurantes/1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(changes);
    req.flush({ success: true, data: { ...SAMPLE, ...changes } });
    expect(await promise).toMatchObject(changes);
  });

  it('suspende y reactiva con PUT /restaurantes/{id} enviando estado', async () => {
    const suspendPromise = api.setStatus(1, 'suspendido');
    const req1 = backend.expectOne(`${API}/restaurantes/1`);
    expect(req1.request.method).toBe('PUT');
    expect(req1.request.body).toEqual({ estado: 'suspendido' });
    req1.flush({ success: true, data: { ...SAMPLE, estado: 'suspendido' } });
    expect((await suspendPromise).estado).toBe('suspendido');

    const activatePromise = api.setStatus(1, 'activo');
    const req2 = backend.expectOne(`${API}/restaurantes/1`);
    expect(req2.request.method).toBe('PUT');
    expect(req2.request.body).toEqual({ estado: 'activo' });
    req2.flush({ success: true, data: { ...SAMPLE, estado: 'activo' } });
    expect((await activatePromise).estado).toBe('activo');
  });
});
