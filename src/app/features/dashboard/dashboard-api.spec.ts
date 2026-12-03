import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { order, payment } from '../orders/testing';
import { DashboardApi, DashboardStats } from './dashboard-api';

const API = 'https://api.test/api/v1';

const STATS: DashboardStats = {
  totalOrders: 4,
  totalRevenue: 25.5,
  totalClients: 3,
  orderStatusDistribution: {
    solicitado: 1,
    confirmado: 0,
    'en preparación': 0,
    listo: 0,
    entregado: 2,
    cancelado: 1,
  },
  modalityDistribution: { presencial: 3, 'en línea': 1 },
  popularProducts: [{ id: 21, nombre: 'Café Espresso', precio: 1.75, totalVendido: 5 }],
};

describe('DashboardApi', () => {
  let api: DashboardApi;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    api = TestBed.inject(DashboardApi);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('stats envía GET /pedidos/stats sin query params cuando el rango está vacío', async () => {
    const promise = api.stats({});
    const req = backend.expectOne(`${API}/pedidos/stats`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.keys()).toEqual([]);
    req.flush({ success: true, data: STATS });

    await expect(promise).resolves.toEqual(STATS);
  });

  it('stats envía desde y hasta en GET /pedidos/stats cuando se indican', async () => {
    const promise = api.stats({ desde: '2026-11-20', hasta: '2026-11-26' });
    const req = backend.expectOne(`${API}/pedidos/stats?desde=2026-11-20&hasta=2026-11-26`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data: STATS });

    await expect(promise).resolves.toEqual(STATS);
  });

  it('orders y payments consultan GET /pedidos y GET /pagos', async () => {
    const orders$ = api.orders();
    const payments$ = api.payments();

    const oReq = backend.expectOne(`${API}/pedidos`);
    expect(oReq.request.method).toBe('GET');
    oReq.flush({ success: true, data: [order()] });

    const pReq = backend.expectOne(`${API}/pagos`);
    expect(pReq.request.method).toBe('GET');
    pReq.flush({ success: true, data: [payment()] });

    await expect(orders$).resolves.toHaveLength(1);
    await expect(payments$).resolves.toHaveLength(1);
  });
});
