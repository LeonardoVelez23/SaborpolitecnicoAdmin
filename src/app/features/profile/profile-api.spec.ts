import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { Employee } from '../users/users-api';
import { ProfileApi } from './profile-api';

const API = 'https://api.test/api/v1';

const ME: Employee = {
  id: 7,
  identificacion: '1709998888',
  nombres: 'Laura',
  apellidos: 'Díaz',
  correo_electronico: 'laura@example.com',
  telefono: '0995554444',
  cargo: 'cajero',
  turno_trabajo: 'Mañana',
  restaurante_id: 1,
  sucursal_id: 2,
};

describe('ProfileApi', () => {
  let api: ProfileApi;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    api = TestBed.inject(ProfileApi);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('consulta el propio perfil con GET /empleados/{id}', async () => {
    const promise = api.get(7);
    const req = backend.expectOne(`${API}/empleados/7`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data: ME });
    expect(await promise).toEqual(ME);
  });

  it('actualiza datos permitidos con PUT /empleados/{id}', async () => {
    const changes = {
      identificacion: '1709998888',
      nombres: 'Laura María',
      apellidos: 'Díaz',
      correo_electronico: 'laura@example.com',
      telefono: null,
    };
    const promise = api.update(7, changes);
    const req = backend.expectOne(`${API}/empleados/7`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(changes);
    req.flush({ success: true, data: { ...ME, nombres: 'Laura María', telefono: null } });
    expect((await promise).nombres).toBe('Laura María');
  });

  it('solicita código OTP con POST /auth/forgot-password', async () => {
    const promise = api.requestPasswordCode('  LAURA@Example.com ');
    const req = backend.expectOne(`${API}/auth/forgot-password`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'laura@example.com' });
    req.flush({ success: true, message: 'Código enviado.' });
    expect(await promise).toBe('Código enviado.');
  });

  it('cambia la contraseña con PUT /empleados/{id} enviando otp y contrasenia', async () => {
    const promise = api.changePassword(7, ' 123456 ', 'NuevaClave1!');
    const req = backend.expectOne(`${API}/empleados/7`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ otp: '123456', contrasenia: 'NuevaClave1!' });
    req.flush({ success: true, data: ME });
    expect(await promise).toEqual(ME);
  });
});
