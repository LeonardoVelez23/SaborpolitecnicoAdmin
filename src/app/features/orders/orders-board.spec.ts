import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { StaffRole } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { todayIn } from './order-rules';
import { Order, Payment } from './orders-api';
import { OrdersBoard } from './orders-board';
import { order } from './testing';

const API = 'https://api.test/api/v1';

describe('OrdersBoard', () => {
  let backend: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [OrdersBoard],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  const CAJA: StaffRole[] = ['admin', 'empleado', 'cajero'];

  async function render(rol: StaffRole, orders: Order[], payments: Payment[] = []) {
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser({ id: 5, rol }));
    const fixture = TestBed.createComponent(OrdersBoard);
    backend.expectOne(`${API}/pedidos`).flush({ success: true, data: orders });
    if (CAJA.includes(rol)) {
      backend.expectOne(`${API}/pagos`).flush({ success: true, data: payments });
    } else {
      backend.expectNone(`${API}/pagos`);
    }
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const buttons = (el: HTMLElement) =>
    [...el.querySelectorAll('button')].map((b) => b.textContent?.trim());
  const today = todayIn();

  it('reparte los pedidos de hoy en sus columnas', async () => {
    const { el } = await render('cajero', [
      order({ id: 1, fecha: today, estado: 'solicitado' }),
      order({ id: 2, fecha: today, estado: 'listo' }),
      order({ id: 3, fecha: '2020-01-01', estado: 'solicitado' }),
    ]);
    const columns = [...el.querySelectorAll('section.column')];
    expect(columns[0].textContent).toContain('#1');
    expect(columns[0].textContent).not.toContain('#3');
    expect(columns[3].textContent).toContain('#2');
  });

  it('ordena cada columna por hora de retiro o, sin ella, por creación', async () => {
    const { el } = await render('cajero', [
      order({
        id: 1,
        fecha: today,
        createdAt: '2026-12-08T15:00:00Z',
        hora_retiro: '2026-12-08T19:00:00Z',
      }),
      order({ id: 2, fecha: today, createdAt: '2026-12-08T16:00:00Z', hora_retiro: null }),
      order({
        id: 3,
        fecha: today,
        createdAt: '2026-12-08T14:00:00Z',
        hora_retiro: '2026-12-08T17:00:00Z',
      }),
    ]);
    const ids = [...el.querySelectorAll('section.column')[0].querySelectorAll('h3')].map((h) =>
      h.textContent?.trim(),
    );
    expect(ids).toEqual(['#2', '#3', '#1']);
  });

  it('al confirmar asigna como responsable a quien avanza', async () => {
    const { fixture, el } = await render('cajero', [order({ id: 1, fecha: today })]);
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Confirmar')!.click();
    const req = backend.expectOne(`${API}/pedidos/1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ estado: 'confirmado', empleado_id: 5 });
    req.flush({ success: true, data: order({ id: 1, estado: 'confirmado', empleado_id: 5 }) });
    await fixture.whenStable();
    backend.expectOne(`${API}/pedidos`).flush({ success: true, data: [] });
    backend.expectOne(`${API}/pagos`).flush({ success: true, data: [] });
    backend.verify();
  });

  it('el mesero no ve acciones en pedidos que no están listos, pero sí crea pedidos', async () => {
    const { el } = await render('mesero', [
      order({ id: 1, fecha: today, estado: 'solicitado' }),
      order({ id: 2, fecha: today, estado: 'confirmado' }),
      order({ id: 3, fecha: today, estado: 'en preparación' }),
    ]);
    const labels = buttons(el);
    expect(labels).not.toContain('Confirmar');
    expect(labels).not.toContain('Iniciar preparación');
    expect(labels).not.toContain('Marcar listo');
    expect(labels).not.toContain('Marcar entregado');
    expect(labels).not.toContain('Asignarme');
    expect(labels).not.toContain('Cobrar');
    expect(labels).not.toContain('Cancelar');
    expect(labels).toContain('+ Nuevo pedido');
  });

  it('el mesero puede marcar como entregado un pedido listo y no ve otras acciones en la tarjeta (RN-40)', async () => {
    const { fixture, el } = await render('mesero', [
      order({ id: 4, fecha: today, estado: 'listo', empleado_id: 2 }),
    ]);
    const cardButtons = [...el.querySelectorAll('sh-order-card button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(cardButtons).toEqual(['Marcar entregado']);

    el.querySelector<HTMLButtonElement>('sh-order-card button')!.click();
    const req = backend.expectOne(`${API}/pedidos/4`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ estado: 'entregado' });
    req.flush({ success: true, data: order({ id: 4, estado: 'entregado', empleado_id: 2 }) });
    await fixture.whenStable();
    backend.expectOne(`${API}/pedidos`).flush({ success: true, data: [] });
    backend.expectNone(`${API}/pagos`);
    backend.verify();
  });

  it('el cocinero avanza pedidos pero no cancela, cobra ni crea', async () => {
    const { el } = await render('cocinero', [order({ id: 1, fecha: today, estado: 'confirmado' })]);
    const labels = buttons(el);
    expect(labels).toContain('Iniciar preparación');
    expect(labels).not.toContain('Cobrar');
    expect(labels).not.toContain('Cancelar');
    expect(labels).not.toContain('+ Nuevo pedido');
  });

  it('muestra el error del servidor', async () => {
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser({ rol: 'cajero' }));
    const fixture = TestBed.createComponent(OrdersBoard);
    backend
      .expectOne(`${API}/pedidos`)
      .flush(
        { success: false, message: 'Fallo del servidor' },
        { status: 500, statusText: 'Error' },
      );
    backend.expectOne(`${API}/pagos`).flush({ success: true, data: [] });
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Fallo del servidor');
  });
});
