import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../api/api';
import { SessionStore, StaffUser } from '../auth/session-store';
import { fakeJwt, staffUser } from '../auth/testing';
import { RestaurantStatusStore } from './restaurant-status-store';

const API = 'https://api.test/api/v1';
const URL = `${API}/restaurantes/mio/estado`;

describe('RestaurantStatusStore', () => {
  let backend: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
        RestaurantStatusStore,
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  function start(user: Partial<StaffUser>) {
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser(user));
    const store = TestBed.inject(RestaurantStatusStore);
    TestBed.tick();
    return store;
  }

  it('consulta al entrar y expone el estado suspendido', async () => {
    const store = start({});
    backend.expectOne(URL).flush({
      success: true,
      data: {
        id: 1,
        nombre: 'S',
        estado: 'suspendido',
        motivo_suspension: 'x',
        suspendido_en: null,
      },
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(store.status()?.estado).toBe('suspendido');
  });

  it('no consulta para superadmin ni sin restaurante', () => {
    start({ cargo: 'superadmin', restaurante_id: null });
    backend.expectNone(URL);
  });

  it('un 404 no muestra nada', async () => {
    const store = start({});
    backend.expectOne(URL).flush({ success: false }, { status: 404, statusText: 'Not Found' });
    await new Promise((r) => setTimeout(r, 0));
    expect(store.status()).toBeUndefined();
  });
});
