import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { Employee, UsersApi } from './users-api';

const API = 'https://api.test/api/v1';

const SAMPLE_EMPLOYEE: Employee = {
  id: 10,
  identificacion: '1712345678',
  nombres: 'Jorge',
  apellidos: 'Torres',
  correo_electronico: 'jorge@example.com',
  telefono: '0991112222',
  cargo: 'cajero',
  turno_trabajo: 'Mañana',
  restaurante_id: 1,
  sucursal_id: 2,
};

describe('UsersApi', () => {
  let api: UsersApi;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    api = TestBed.inject(UsersApi);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('lista empleados con GET /empleados', async () => {
    const promise = api.list();
    const req = backend.expectOne(`${API}/empleados`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data: [SAMPLE_EMPLOYEE] });
    expect(await promise).toEqual([SAMPLE_EMPLOYEE]);
  });

  it('crea un empleado con POST /empleados', async () => {
    const payload = {
      identificacion: '1712345678',
      nombres: 'Jorge',
      apellidos: 'Torres',
      correo_electronico: 'jorge@example.com',
      cargo: 'cajero',
      contrasenia: 'Secreta1!',
      sucursal_id: 2,
    };
    const promise = api.create(payload);
    const req = backend.expectOne(`${API}/empleados`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(payload);
    req.flush({ success: true, data: SAMPLE_EMPLOYEE });
    expect(await promise).toEqual(SAMPLE_EMPLOYEE);
  });

  it('actualiza un empleado con PUT /empleados/{id}', async () => {
    const promise = api.update(10, { turno_trabajo: 'Tarde' });
    const req = backend.expectOne(`${API}/empleados/10`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ turno_trabajo: 'Tarde' });
    req.flush({ success: true, data: { ...SAMPLE_EMPLOYEE, turno_trabajo: 'Tarde' } });
    expect((await promise).turno_trabajo).toBe('Tarde');
  });

  it('elimina un empleado con DELETE /empleados/{id}', async () => {
    const promise = api.remove(10);
    const req = backend.expectOne(`${API}/empleados/10`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ success: true, message: 'Empleado eliminado correctamente' });
    await expect(promise).resolves.toBeUndefined();
  });

  it('consulta restaurantes con GET /restaurantes', async () => {
    const promise = api.restaurants();
    const req = backend.expectOne(`${API}/restaurantes`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data: [{ id: 1, nombre: 'Sabor Politécnico', estado: 'activo' }] });
    expect(await promise).toEqual([{ id: 1, nombre: 'Sabor Politécnico', estado: 'activo' }]);
  });
});
