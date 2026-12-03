import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_BASE_URL } from '../../core/api/api';
import { SessionStore } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { Restaurant } from './restaurants-api';
import { RestaurantsPage } from './restaurants-page';

const API = 'https://api.test/api/v1';

function rest(over: Partial<Restaurant>): Restaurant {
  return {
    id: 1,
    nombre: 'A',
    ruc: null,
    telefono: null,
    correo_electronico: null,
    estado: 'activo',
    ...over,
  };
}

const LIST: Restaurant[] = [
  rest({
    id: 1,
    nombre: 'Alfa',
    membresia_estado: 'al_dia',
    membresia_vence_en: '2027-03-01',
    membresia_dias_restantes: 90,
  }),
  rest({
    id: 2,
    nombre: 'Beta',
    membresia_estado: 'vencida',
    membresia_vence_en: '2026-11-28',
    membresia_dias_restantes: -5,
  }),
  rest({
    id: 3,
    nombre: 'Gamma',
    membresia_estado: 'por_vencer',
    membresia_vence_en: '2026-12-06',
    membresia_dias_restantes: 3,
  }),
  rest({ id: 4, nombre: 'Delta', estado: 'suspendido', membresia_estado: 'sin_fecha' }),
];

describe('RestaurantsPage membresía', () => {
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
      imports: [RestaurantsPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  async function render() {
    TestBed.inject(SessionStore).start(
      fakeJwt(3600),
      staffUser({
        id: 1,
        rol: 'admin',
        cargo: 'superadmin',
        restaurante_id: null,
        sucursal_id: null,
      }),
    );
    const fixture = TestBed.createComponent(RestaurantsPage);
    backend.expectOne(`${API}/restaurantes`).flush({ success: true, data: LIST });
    backend.expectOne(`${API}/sucursales/gestion`).flush({ success: true, data: [] });
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('ordena vencidas primero, muestra chips y resumen', async () => {
    const { el } = await render();
    const rows = Array.from(el.querySelectorAll('tbody tr'));
    expect(rows.map((x) => x.querySelector('.name')!.textContent)).toEqual([
      'Beta',
      'Gamma',
      'Alfa',
      'Delta',
    ]);
    expect(rows[0].textContent).toContain('Venció hace 5 días');
    expect(rows[1].textContent).toContain('Vence en 3 días');
    expect(rows[2].textContent).toContain('Al día');
    expect(rows[3].textContent).toContain('Sin fecha');
    const cards = el.querySelectorAll('.summary-card');
    expect(cards[0].textContent).toContain('1');
    expect(cards[2].textContent).toContain('Suspendido');
  });

  it('cada tarjeta del resumen filtra la lista', async () => {
    const { fixture, el } = await render();
    el.querySelector<HTMLButtonElement>('.summary-card--danger')!.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
    expect(el.querySelector('tbody')!.textContent).toContain('Beta');
    el.querySelector<HTMLButtonElement>('.summary-card--danger')!.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr').length).toBe(4);
  });

  it('renovar envía los meses elegidos y actualiza la fila', async () => {
    const { fixture, el } = await render();
    el.querySelector<HTMLButtonElement>('[aria-label="Renovar membresía de Beta"]')!.click();
    await fixture.whenStable();
    const select = el.querySelector<HTMLSelectElement>('#renovar-meses')!;
    select.value = '3';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(el.querySelector('.renew-result')!.textContent).toContain('2027');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    const req = backend.expectOne(`${API}/restaurantes/2/membresia/renovar`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ meses: 3 });
    req.flush({
      success: true,
      data: {
        ...LIST[1],
        membresia_estado: 'al_dia',
        membresia_vence_en: '2027-03-03',
        membresia_dias_restantes: 90,
      },
    });
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
    expect(el.textContent).not.toContain('Venció hace 5 días');
  });

  it('cambiar vencimiento envía la fecha y permite quitarla con null', async () => {
    const { fixture, el } = await render();
    el.querySelector<HTMLButtonElement>('[aria-label="Cambiar vencimiento de Gamma"]')!.click();
    await fixture.whenStable();
    const input = el.querySelector<HTMLInputElement>('#vencimiento-fecha')!;
    input.value = '2027-01-15';
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    const req = backend.expectOne(`${API}/restaurantes/3`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ membresia_vence_en: '2027-01-15' });
    req.flush({ success: true, data: { ...LIST[2], membresia_vence_en: '2027-01-15' } });
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    el.querySelector<HTMLButtonElement>('[aria-label="Cambiar vencimiento de Gamma"]')!.click();
    await fixture.whenStable();
    const again = el.querySelector<HTMLInputElement>('#vencimiento-fecha')!;
    again.value = '';
    again.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    const req2 = backend.expectOne(`${API}/restaurantes/3`);
    expect(req2.request.body).toEqual({ membresia_vence_en: null });
    req2.flush({
      success: true,
      data: { ...LIST[2], membresia_vence_en: null, membresia_estado: 'sin_fecha' },
    });
    await new Promise((r) => setTimeout(r));
  });

  it('suspender una vencida sugiere el motivo «Membresía vencida»', async () => {
    const { fixture, el } = await render();
    el.querySelector<HTMLButtonElement>('[aria-label="Suspender Beta"]')!.click();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    expect(el.querySelector<HTMLTextAreaElement>('#motivo-suspension')!.value).toBe(
      'Membresía vencida',
    );
  });
});
