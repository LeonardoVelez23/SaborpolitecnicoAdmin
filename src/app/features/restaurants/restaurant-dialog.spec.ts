import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { SessionStore, StaffUser } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { CUISINE_TAGS_HELP } from './cuisine-tags-rules';
import { RestaurantDialog } from './restaurant-dialog';
import { Restaurant } from './restaurants-api';

const API = 'https://api.test/api/v1';

const RESTAURANT: Restaurant = {
  id: 1,
  nombre: 'Sabor Politécnico',
  ruc: null,
  telefono: null,
  correo_electronico: null,
  estado: 'activo',
  etiquetas_cocina: ['pizza'],
};

const SUPERADMIN: Partial<StaffUser> = { rol: 'admin', cargo: 'superadmin', restaurante_id: null };
const ADMIN_RESTAURANTE: Partial<StaffUser> = { rol: 'admin', cargo: 'admin_restaurante' };
const ADMIN_SUCURSAL: Partial<StaffUser> = { rol: 'admin', cargo: 'admin' };

describe('RestaurantDialog: etiquetas de cocina', () => {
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
  });

  afterEach(() => backend.verify());

  async function render(user: Partial<StaffUser>, restaurant: Restaurant | null = RESTAURANT) {
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser(user));
    const fixture = TestBed.createComponent(RestaurantDialog);
    if (restaurant) fixture.componentRef.setInput('restaurant', restaurant);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const checkbox = (el: HTMLElement, value: string) =>
    el.querySelector<HTMLInputElement>(`#r-etiquetas input[value="${value}"]`)!;
  const submit = (el: HTMLElement) =>
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));

  it.each([
    ['superadmin', SUPERADMIN],
    ['admin_restaurante', ADMIN_RESTAURANTE],
  ])('%s ve el selector con ayuda, contador y estado marcado', async (_name, user) => {
    const { el } = await render(user);
    expect(el.querySelectorAll('#r-etiquetas input[type="checkbox"]')).toHaveLength(12);
    expect(checkbox(el, 'pizza').checked).toBe(true);
    expect(checkbox(el, 'pollo').checked).toBe(false);
    expect(el.querySelector('#r-etiquetas-contador')!.textContent).toContain('1 de 5');
    expect(el.querySelector('#r-etiquetas-ayuda')!.textContent).toContain(CUISINE_TAGS_HELP);
    expect(el.querySelector('#r-etiquetas legend')!.textContent).toContain('Etiquetas de cocina');
  });

  it('un admin de sucursal no ve el selector ni envía etiquetas', async () => {
    const { el } = await render(ADMIN_SUCURSAL);
    expect(el.querySelector('#r-etiquetas')).toBeNull();
    submit(el);
    const req = backend.expectOne(`${API}/restaurantes/1`);
    expect(req.request.body).not.toHaveProperty('etiquetas_cocina');
    req.flush({ success: true, data: RESTAURANT });
  });

  it('envía las etiquetas elegidas en PUT', async () => {
    const { fixture, el } = await render(ADMIN_RESTAURANTE);
    checkbox(el, 'mariscos').click();
    await fixture.whenStable();
    expect(el.querySelector('#r-etiquetas-contador')!.textContent).toContain('2 de 5');
    submit(el);
    const req = backend.expectOne(`${API}/restaurantes/1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.etiquetas_cocina).toEqual(['pizza', 'mariscos']);
    req.flush({ success: true, data: RESTAURANT });
  });

  it('al crear, el superadmin envía las etiquetas elegidas', async () => {
    const { fixture, el } = await render(SUPERADMIN, null);
    const name = el.querySelector<HTMLInputElement>('#r-nombre')!;
    name.value = 'Nuevo';
    name.dispatchEvent(new Event('input'));
    checkbox(el, 'postres').click();
    await fixture.whenStable();
    submit(el);
    const req = backend.expectOne(`${API}/restaurantes`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ nombre: 'Nuevo', etiquetas_cocina: ['postres'] });
    req.flush({ success: true, data: { ...RESTAURANT, nombre: 'Nuevo' } });
  });

  it('muestra error y no envía si se pasan de 5', async () => {
    const { fixture, el } = await render(SUPERADMIN);
    for (const v of ['pollo', 'parrilla', 'postres', 'bebidas', 'mariscos']) {
      checkbox(el, v).click();
    }
    await fixture.whenStable();
    expect(el.querySelector('#r-etiquetas-contador')!.textContent).toContain('6 de 5');
    submit(el);
    await fixture.whenStable();
    expect(el.querySelector('#r-etiquetas-error')!.textContent).toContain('máximo 5');
    backend.expectNone(`${API}/restaurantes/1`);
  });
});
