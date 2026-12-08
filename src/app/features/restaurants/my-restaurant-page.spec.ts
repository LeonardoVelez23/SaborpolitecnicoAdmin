import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { menuFor } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { MyRestaurantPage } from './my-restaurant-page';
import { Restaurant } from './restaurants-api';

const API = 'https://api.test/api/v1';
const RESTAURANT: Restaurant = {
  id: 7,
  nombre: 'Mar y Tierra',
  ruc: null,
  telefono: null,
  correo_electronico: null,
  estado: 'activo',
  etiquetas_cocina: ['mariscos', 'comida_tipica'],
};
const OWNER = {
  rol: 'admin',
  cargo: 'admin_restaurante',
  restaurante_id: 7,
  sucursal_id: null,
} as const;

describe('MyRestaurantPage', () => {
  let backend: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    HTMLDialogElement.prototype.showModal ??= function () {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function () {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser(OWNER));
  });

  afterEach(() => backend.verify());

  it('carga su restaurante, muestra sus etiquetas y guarda desde el diálogo', async () => {
    const fixture = TestBed.createComponent(MyRestaurantPage);
    backend.expectOne(`${API}/restaurantes/7`).flush({ success: true, data: RESTAURANT });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Mar y Tierra');
    expect(el.textContent).toContain('Mariscos, Comida típica');

    el.querySelector<HTMLButtonElement>('.btn--primary')!.click();
    await fixture.whenStable();
    el.querySelector<HTMLInputElement>('#r-etiquetas input[value="pizza"]')!.click();
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    const req = backend.expectOne(`${API}/restaurantes/7`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.etiquetas_cocina).toEqual(['mariscos', 'comida_tipica', 'pizza']);
    req.flush({
      success: true,
      data: { ...RESTAURANT, etiquetas_cocina: ['mariscos', 'comida_tipica', 'pizza'] },
    });
    await fixture.whenStable();
    expect(el.textContent).toContain('Pizza');
  });

  it('el menú muestra «Mi restaurante» solo al admin de restaurante', () => {
    const has = (u: Parameters<typeof menuFor>[0]) =>
      menuFor(u).some((i) => i.path === '/mi-restaurante');
    expect(has({ rol: 'admin', cargo: 'admin_restaurante' })).toBe(true);
    expect(has({ rol: 'admin', cargo: 'superadmin' })).toBe(false);
    expect(has({ rol: 'admin', cargo: 'admin' })).toBe(false);
    expect(has({ rol: 'cajero', cargo: 'cajero' })).toBe(false);
  });
});
