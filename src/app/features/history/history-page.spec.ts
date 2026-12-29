import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { StaffRole } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { Order, Payment } from '../orders/orders-api';
import { order, payment } from '../orders/testing';
import { HistoryPage } from './history-page';

const API = 'https://api.test/api/v1';

const ORDERS: Order[] = [
  order({
    id: 101,
    fecha: '2026-11-25',
    hora: '12:10:00',
    estado: 'entregado',
    valor_total: 14,
    sucursal_id: 1,
    cliente: { id: 1, nombres: 'Ana', apellidos: 'Pérez' },
  }),
  order({
    id: 102,
    fecha: '2026-11-24',
    hora: '10:00:00',
    estado: 'cancelado',
    valor_total: 9.5,
    sucursal_id: 1,
    cliente: { id: 2, nombres: 'Luis', apellidos: 'Gómez' },
  }),
  order({
    id: 103,
    fecha: '2026-11-20',
    hora: '08:45:00',
    estado: 'entregado',
    valor_total: 6,
    sucursal_id: 2,
    cliente: { id: 3, nombres: 'Sofía', apellidos: 'Mora' },
  }),
];

const PAYMENTS: Payment[] = [
  payment({
    id: 1,
    pedido_id: 101,
    valor: 14,
    metodo_pago: 'tarjeta',
    numero_referencia: 'Payphone 551',
    estado: 'aprobado',
  }),
  payment({
    id: 2,
    pedido_id: 102,
    valor: 9.5,
    metodo_pago: 'transferencia',
    numero_referencia: 'TRF-200',
    estado: 'reembolsado',
  }),
];

describe('HistoryPage', () => {
  let backend: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [HistoryPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  async function render(
    rol: StaffRole = 'cajero',
    orders: Order[] = ORDERS,
    payments: Payment[] = PAYMENTS,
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
    const fixture = TestBed.createComponent(HistoryPage);
    const expectPayments = rol === 'admin' || rol === 'empleado' || rol === 'cajero';

    if (
      overrides.sucursal_id !== null ||
      overrides.cargo === 'admin_restaurante' ||
      overrides.cargo === 'superadmin'
    ) {
      if (overrides.cargo === 'admin_restaurante' || overrides.cargo === 'superadmin') {
        backend.expectOne(`${API}/sucursales`).flush({
          success: true,
          data: [
            { id: 1, nombre: 'Principal', restaurante_id: 1 },
            { id: 2, nombre: 'Norte', restaurante_id: 1 },
          ],
        });
      }
      backend.expectOne(`${API}/pedidos`).flush({ success: true, data: orders });
      if (expectPayments) {
        backend.expectOne(`${API}/pagos`).flush({ success: true, data: payments });
      } else {
        backend.expectNone(`${API}/pagos`);
      }
    }

    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('muestra pedidos, totales del filtro y destaca cancelados y reembolsados claramente', async () => {
    const { el } = await render('cajero');

    const rows = [...el.querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(3);
    expect(el.textContent).toContain('#101');
    expect(el.textContent).toContain('#102');
    expect(el.textContent).toContain('Cancelado');
    expect(el.textContent).toContain('Reembolsado');
    expect(el.querySelector('tr.row--cancelled')).not.toBeNull();
    expect(el.querySelector('.badge--pay-reembolsado')).not.toBeNull();

    const summary = el.querySelector('.summary-bar')!;
    expect(summary.textContent).toContain('20,00'); // 14 + 6 vigentes
    expect(summary.textContent).toContain('14,00'); // ingresos aprobados
    expect(summary.textContent).toContain('9,50'); // reembolsados
  });

  it('filtra por texto, estado, método de pago y rango de fechas actualizando totales', async () => {
    const { fixture, el } = await render('cajero');

    const search = el.querySelector<HTMLInputElement>('#historial-texto')!;
    search.value = '#102';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(el.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(el.querySelector('tbody tr')!.textContent).toContain('Luis Gómez');

    // Limpiar filtros restaura los 3
    const clearBtn = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Limpiar filtros',
    )!;
    clearBtn.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr')).toHaveLength(3);

    // Filtrar por método de pago tarjeta
    const methodSelect = el.querySelector<HTMLSelectElement>('#historial-metodo')!;
    methodSelect.value = 'tarjeta';
    methodSelect.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(el.querySelector('tbody tr')!.textContent).toContain('#101');

    // Rango de fechas inválido muestra alerta
    const from = el.querySelector<HTMLInputElement>('#historial-desde')!;
    const to = el.querySelector<HTMLInputElement>('#historial-hasta')!;
    from.value = '2026-11-26';
    from.dispatchEvent(new Event('input'));
    to.value = '2026-11-20';
    to.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('posterior');
  });

  it('pagina cuando hay más de 20 pedidos', async () => {
    const manyOrders = Array.from({ length: 24 }, (_, idx) =>
      order({
        id: 200 + idx,
        fecha: '2026-11-24',
        hora: `${String(Math.floor(idx / 60)).padStart(2, '0')}:${String(idx % 60).padStart(2, '0')}:00`,
      }),
    );
    const { fixture, el } = await render('cajero', manyOrders, []);

    expect(el.querySelectorAll('tbody tr')).toHaveLength(20);
    expect(el.textContent).toContain('Página 1 de 2');

    const nextBtn = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Siguiente',
    )!;
    nextBtn.click();
    await fixture.whenStable();

    expect(el.querySelectorAll('tbody tr')).toHaveLength(4);
    expect(el.textContent).toContain('Página 2 de 2');
  });

  it('abre y cierra el detalle del pedido reutilizando OrderDetailDialog', async () => {
    const { fixture, el } = await render('cajero');

    const detailBtn = el.querySelector<HTMLButtonElement>('[data-order-detail="102"]')!;
    detailBtn.click();
    await fixture.whenStable();

    const dialog = el.querySelector('sh-order-detail-dialog');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Pedido #102');
    expect(dialog?.textContent).toContain('Café Espresso');
    expect(dialog?.textContent).toContain('Reembolsado');
    expect(dialog?.textContent).toContain('TRF-200');

    const closeBtn = dialog!.querySelector<HTMLButtonElement>('.detail-close')!;
    closeBtn.click();
    await fixture.whenStable();
    expect(el.querySelector('sh-order-detail-dialog')).toBeNull();
  });

  it('muestra estado vacío cuando no hay pedidos', async () => {
    const { el } = await render('cajero', [], []);
    expect(el.textContent).toContain('Aún no hay pedidos registrados en tu alcance.');
  });

  it('muestra error con Reintentar y recupera al reintentar', async () => {
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser({ rol: 'cajero' }));
    const fixture = TestBed.createComponent(HistoryPage);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role="status"]')?.textContent).toContain(
      'Cargando historial',
    );

    backend
      .expectOne(`${API}/pedidos`)
      .flush(
        { success: false, message: 'Error consultando historial' },
        { status: 500, statusText: 'Error' },
      );
    backend.expectOne(`${API}/pagos`).flush({ success: true, data: [] });
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Error consultando historial',
    );

    const retryBtn = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Reintentar',
    )!;
    retryBtn.click();
    backend.expectOne(`${API}/pedidos`).flush({ success: true, data: ORDERS });
    backend.expectOne(`${API}/pagos`).flush({ success: true, data: PAYMENTS });
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.querySelectorAll('tbody tr')).toHaveLength(3);
  });

  it('un rol sin permiso payments.view (mesero) no pide GET /pagos ni muestra columna o filtro de pagos', async () => {
    const { fixture, el } = await render('mesero', ORDERS, []);

    expect(el.querySelector('#historial-metodo')).toBeNull();
    expect(el.textContent).not.toContain('Ingresos aprobados');
    expect(el.querySelectorAll('tbody tr')).toHaveLength(3);

    // Al abrir el detalle tampoco muestra sección de pago
    el.querySelector<HTMLButtonElement>('[data-order-detail="101"]')!.click();
    await fixture.whenStable();
    expect(el.querySelector('sh-order-detail-dialog')?.textContent).not.toContain('Referencia');
  });

  it('admin_restaurante filtra el historial por sucursal con BranchContext', async () => {
    const { fixture, el } = await render('admin', ORDERS, PAYMENTS, {
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    });

    const select = el.querySelector<HTMLSelectElement>('#historial-sucursal')!;
    expect(select).not.toBeNull();
    select.value = '2';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    const rows = el.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('#103');
  });

  it('personal sin sucursal asignada ve aviso y no hace peticiones', async () => {
    const { el } = await render('cajero', [], [], { sucursal_id: null, cargo: 'cajero' });
    expect(el.querySelector('[role="status"]')?.textContent?.trim()).toBe(
      'No tienes una sucursal asignada. Pide a un administrador que te asigne una.',
    );
  });

  it('muestra modalidad Domicilio y permite filtrar por estado En camino', async () => {
    const deliveryOrders = [
      ...ORDERS,
      order({
        id: 104,
        fecha: '2026-11-26',
        hora: '13:00:00',
        modalidad: 'domicilio',
        estado: 'en camino',
        valor_total: 12,
        costo_envio: 2,
        distancia_km: 1.8,
        sucursal_id: 1,
      }),
    ];
    const { fixture, el } = await render('cajero', deliveryOrders, PAYMENTS);

    const statusSelect = el.querySelector<HTMLSelectElement>('#historial-estado')!;
    expect([...statusSelect.options].some((o) => o.value === 'en camino')).toBe(true);

    statusSelect.value = 'en camino';
    statusSelect.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    const rows = el.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('#104');
    expect(rows[0].textContent).toContain('Domicilio');
    expect(rows[0].querySelector('.badge--en-camino')?.textContent?.trim()).toBe('En camino');
  });
});
