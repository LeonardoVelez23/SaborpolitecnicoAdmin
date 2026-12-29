import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { StaffRole } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { todayIn } from '../orders/order-rules';
import { Order, Payment } from '../orders/orders-api';
import { order, payment } from '../orders/testing';
import { DashboardStats } from './dashboard-api';
import { DashboardPage } from './dashboard-page';

const API = 'https://api.test/api/v1';

const TODAY = todayIn();

const SAMPLE_STATS: DashboardStats = {
  totalOrders: 3,
  totalRevenue: 15.5,
  totalClients: 2,
  orderStatusDistribution: {
    solicitado: 0,
    confirmado: 0,
    'en preparación': 1,
    listo: 0,
    entregado: 1,
    cancelado: 1,
  },
  modalityDistribution: { presencial: 2, 'en línea': 1 },
  popularProducts: [
    { id: 21, nombre: 'Café Espresso', precio: 1.75, totalVendido: 4 },
    { id: 22, nombre: 'Empanada de queso', precio: 1.5, totalVendido: 2 },
  ],
};

const EMPTY_STATS: DashboardStats = {
  totalOrders: 0,
  totalRevenue: 0,
  totalClients: 0,
  orderStatusDistribution: {
    solicitado: 0,
    confirmado: 0,
    'en preparación': 0,
    listo: 0,
    entregado: 0,
    cancelado: 0,
  },
  modalityDistribution: { presencial: 0, 'en línea': 0 },
  popularProducts: [],
};

describe('DashboardPage', () => {
  let backend: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [DashboardPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  function flushInitial(
    stats: DashboardStats = SAMPLE_STATS,
    orders: Order[] = [
      order({ id: 1, fecha: TODAY, estado: 'entregado', valor_total: 10, sucursal_id: 1 }),
      order({ id: 2, fecha: TODAY, estado: 'en preparación', valor_total: 5.5, sucursal_id: 1 }),
      order({ id: 3, fecha: TODAY, estado: 'cancelado', valor_total: 4, sucursal_id: 1 }),
    ],
    payments: Payment[] = [
      payment({ id: 1, pedido_id: 1, valor: 10, estado: 'aprobado' }),
      payment({ id: 2, pedido_id: 2, valor: 5.5, estado: 'aprobado' }),
      payment({ id: 3, pedido_id: 3, valor: 4, estado: 'reembolsado' }),
    ],
    expectPayments = true,
  ) {
    backend
      .expectOne((req) => req.url === `${API}/pedidos/stats`)
      .flush({ success: true, data: stats });
    backend.expectOne(`${API}/pedidos`).flush({ success: true, data: orders });
    if (expectPayments) {
      backend.expectOne(`${API}/pagos`).flush({ success: true, data: payments });
    } else {
      backend.expectNone(`${API}/pagos`);
    }
  }

  async function render(
    rol: StaffRole = 'cajero',
    overrides: {
      sucursal_id?: number | null;
      cargo?: string | null;
      restaurante_id?: number | null;
    } = {},
  ) {
    TestBed.inject(SessionStore).start(
      fakeJwt(3600),
      staffUser({
        rol,
        cargo: overrides.cargo !== undefined ? overrides.cargo : rol,
        ...(overrides.sucursal_id !== undefined ? { sucursal_id: overrides.sucursal_id } : {}),
        ...(overrides.restaurante_id !== undefined
          ? { restaurante_id: overrides.restaurante_id }
          : {}),
      }),
    );
    const fixture = TestBed.createComponent(DashboardPage);
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('muestra estado de carga y luego KPIs, estados, populares, gráfico SVG y tabla alternativa', async () => {
    const { fixture, el } = await render('cajero');
    await fixture.whenStable();
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Cargando estadísticas');

    flushInitial();
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    expect(el.textContent).toContain('Pedidos del periodo');
    expect(el.textContent).toContain('15,50');
    expect(el.textContent).toContain('7,75'); // ticket promedio sobre 2 pagos aprobados
    expect(el.textContent).toContain('Café Espresso');
    expect(el.textContent).toContain('Empanada de queso');
    expect(el.textContent).toContain('En camino');
    expect(el.textContent).toContain('Domicilio');

    const svg = el.querySelector('svg[role="img"]');
    expect(svg).not.toBeNull();
    expect(svg?.querySelectorAll('rect.chart-bar').length).toBeGreaterThan(0);

    // La tabla alternativa existe en el DOM para lectores de pantalla y se puede mostrar visualmente
    const tableWrap = el.querySelector('#tabla-actividad-diaria')!;
    expect(tableWrap.classList.contains('sr-only')).toBe(true);

    const toggleBtn = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Ver tabla de datos',
    )!;
    toggleBtn.click();
    await fixture.whenStable();
    expect(tableWrap.classList.contains('sr-only')).toBe(false);
    expect(tableWrap.querySelectorAll('tbody tr').length).toBe(7);
  });

  it('muestra estado vacío cuando no hay pedidos en el periodo y permite cambiar a Todo', async () => {
    const { fixture, el } = await render('cajero');
    flushInitial(EMPTY_STATS, [], []);
    await fixture.whenStable();

    expect(el.textContent).toContain('Sin pedidos en este periodo');
    const allBtn = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Ver todo el histórico',
    )!;
    allBtn.click();

    const statsReq = backend.expectOne(`${API}/pedidos/stats`);
    expect(statsReq.request.params.keys()).toEqual([]);
    statsReq.flush({ success: true, data: SAMPLE_STATS });
    backend.expectOne(`${API}/pedidos`).flush({ success: true, data: [] });
    backend.expectOne(`${API}/pagos`).flush({ success: true, data: [] });
    await fixture.whenStable();

    expect(el.textContent).toContain('Café Espresso');
  });

  it('muestra error con botón Reintentar y se recupera al reintentar', async () => {
    const { fixture, el } = await render('cajero');
    backend
      .expectOne((req) => req.url === `${API}/pedidos/stats`)
      .flush(
        { success: false, message: 'No se pudo calcular el reporte' },
        { status: 500, statusText: 'Error' },
      );
    backend.expectOne(`${API}/pedidos`).flush({ success: true, data: [] });
    backend.expectOne(`${API}/pagos`).flush({ success: true, data: [] });
    await fixture.whenStable();

    const alert = el.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('No se pudo calcular el reporte');

    const retryBtn = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Reintentar',
    )!;
    retryBtn.click();
    flushInitial();
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('Café Espresso');
  });

  it('cambia el periodo a Hoy enviando desde=hoy y hasta=hoy', async () => {
    const { fixture, el } = await render('cajero');
    flushInitial();
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    const todayBtn = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Hoy',
    )!;
    todayBtn.click();

    const req = backend.expectOne(`${API}/pedidos/stats?desde=${TODAY}&hasta=${TODAY}`);
    req.flush({ success: true, data: SAMPLE_STATS });
    backend.expectOne(`${API}/pedidos`).flush({ success: true, data: [] });
    backend.expectOne(`${API}/pagos`).flush({ success: true, data: [] });
    await fixture.whenStable();

    expect(todayBtn.getAttribute('aria-pressed')).toBe('true');
  });

  it('admin_restaurante ve selector de sucursal y filtra métricas por sucursal (RF-41)', async () => {
    const { fixture, el } = await render('admin', {
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    });

    backend.expectOne(`${API}/sucursales`).flush({
      success: true,
      data: [
        { id: 1, nombre: 'Principal', restaurante_id: 1 },
        { id: 2, nombre: 'Norte', restaurante_id: 1 },
      ],
    });
    flushInitial(
      SAMPLE_STATS,
      [
        order({ id: 1, fecha: TODAY, sucursal_id: 1, estado: 'entregado', valor_total: 10 }),
        order({ id: 2, fecha: TODAY, sucursal_id: 2, estado: 'entregado', valor_total: 22 }),
      ],
      [
        payment({ id: 1, pedido_id: 1, valor: 10, estado: 'aprobado' }),
        payment({ id: 2, pedido_id: 2, valor: 22, estado: 'aprobado' }),
      ],
    );
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    const select = el.querySelector<HTMLSelectElement>('#dashboard-sucursal')!;
    expect(select).not.toBeNull();
    expect(select.textContent).toContain('Todas las sucursales');

    select.value = '2';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(el.textContent).toContain('Norte');
    expect(el.textContent).toContain('22,00');
  });

  it('personal sin sucursal asignada ve aviso y no hace peticiones', async () => {
    const { fixture, el } = await render('cajero', { sucursal_id: null, cargo: 'cajero' });
    await fixture.whenStable();

    expect(el.querySelector('[role="status"]')?.textContent?.trim()).toBe(
      'No tienes una sucursal asignada. Pide a un administrador que te asigne una.',
    );
    expect(el.querySelector('#dashboard-sucursal')).toBeNull();
  });

  it('un rol sin permiso payments.view no consulta GET /pagos (evita 403)', async () => {
    const { fixture } = await render('mesero');
    flushInitial(SAMPLE_STATS, [], [], false);
    await fixture.whenStable();
  });
});
