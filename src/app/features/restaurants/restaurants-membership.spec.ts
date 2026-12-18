import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_BASE_URL } from '../../core/api/api';
import { SessionStore } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { ToastService } from '../../core/ui/toast.service';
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
  rest({
    id: 5,
    nombre: 'Epsilon',
    estado: 'suspendido',
    suspension_origen: 'membresia',
    motivo_suspension: 'Membresía vencida',
    membresia_estado: 'vencida',
    membresia_vence_en: '2026-11-01',
    membresia_dias_restantes: -30,
  }),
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
      'Epsilon',
      'Beta',
      'Gamma',
      'Alfa',
      'Delta',
    ]);
    expect(rows[1].textContent).toContain('Venció hace 5 días');
    expect(rows[2].textContent).toContain('Vence en 3 días');
    expect(rows[3].textContent).toContain('Al día');
    expect(rows[4].textContent).toContain('Sin fecha');
    expect(rows[0].textContent).toContain('Automática');
    expect(rows[4].textContent).not.toContain('Automática');
    const cards = el.querySelectorAll('.summary-card');
    expect(cards[0].textContent).toContain('2');
    expect(cards[2].textContent).toContain('Suspendido');
  });

  it('cada tarjeta del resumen filtra la lista', async () => {
    const { fixture, el } = await render();
    el.querySelector<HTMLButtonElement>('.summary-card--danger')!.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr').length).toBe(2);
    expect(el.querySelector('tbody')!.textContent).toContain('Beta');
    el.querySelector<HTMLButtonElement>('.summary-card--danger')!.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr').length).toBe(5);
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

  async function renew(el: HTMLElement, fixture: { whenStable(): Promise<unknown> }, name: string) {
    el.querySelector<HTMLButtonElement>(`[aria-label="Renovar membresía de ${name}"]`)!.click();
    await fixture.whenStable();
  }

  it('el diálogo de renovar explica si la suspensión es automática o manual', async () => {
    const { fixture, el } = await render();
    await renew(el, fixture, 'Epsilon');
    expect(el.querySelector('#renovar-suspension')!.textContent).toContain(
      'Al renovar se reactivará automáticamente',
    );
    el.querySelector<HTMLButtonElement>('dialog .btn--ghost')!.click();
    await fixture.whenStable();
    await renew(el, fixture, 'Delta');
    expect(el.querySelector('#renovar-suspension')!.textContent).toContain(
      'renovar no lo reactiva',
    );
    el.querySelector<HTMLButtonElement>('dialog .btn--ghost')!.click();
    await fixture.whenStable();
    await renew(el, fixture, 'Beta');
    expect(el.querySelector('#renovar-suspension')).toBeNull();
  });

  it('renovar una suspendida por membresía avisa que se reactivó', async () => {
    const { fixture, el } = await render();
    const toast = TestBed.inject(ToastService);
    await renew(el, fixture, 'Epsilon');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    backend.expectOne(`${API}/restaurantes/5/membresia/renovar`).flush({
      success: true,
      data: { ...LIST[4], estado: 'activo', suspension_origen: null, motivo_suspension: null },
    });
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
    expect(toast.toasts().map((t) => t.message)).toContain(
      'Membresía renovada y restaurante reactivado',
    );
    expect(el.querySelector('.renewal-notice')).toBeNull();
  });

  it('renovar una suspendida manualmente muestra aviso persistente con «Reactivar ahora»', async () => {
    const { fixture, el } = await render();
    await renew(el, fixture, 'Delta');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    backend.expectOne(`${API}/restaurantes/4/membresia/renovar`).flush({
      success: true,
      data: {
        ...LIST[3],
        suspension_origen: 'manual',
        motivo_suspension: 'Pago pendiente',
        membresia_estado: 'al_dia',
      },
    });
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
    const notice = el.querySelector('.renewal-notice')!;
    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.textContent).toContain(
      'Membresía renovada. El restaurante «Delta» sigue suspendido por: Pago pendiente',
    );
    notice.querySelector<HTMLButtonElement>('.btn--primary')!.click();
    await fixture.whenStable();
    expect(el.querySelector('sh-restaurant-status-dialog')).not.toBeNull();
  });

  it('renovar una activa mantiene el aviso habitual', async () => {
    const { fixture, el } = await render();
    const toast = TestBed.inject(ToastService);
    await renew(el, fixture, 'Alfa');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    backend.expectOne(`${API}/restaurantes/1/membresia/renovar`).flush({
      success: true,
      data: { ...LIST[0], membresia_vence_en: '2027-04-01' },
    });
    await new Promise((r) => setTimeout(r));
    expect(toast.toasts()[0].message).toContain('vigente hasta el');
    expect(el.querySelector('.renewal-notice')).toBeNull();
  });
});
