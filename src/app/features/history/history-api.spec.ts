import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { order, payment } from '../orders/testing';
import { HistoryApi } from './history-api';

const API = 'https://api.test/api/v1';

describe('HistoryApi', () => {
  let api: HistoryApi;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    api = TestBed.inject(HistoryApi);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('orders consulta GET /pedidos con y sin cliente_id', async () => {
    const all$ = api.orders();
    const req1 = backend.expectOne(`${API}/pedidos`);
    expect(req1.request.method).toBe('GET');
    req1.flush({ success: true, data: [order()] });
    await expect(all$).resolves.toHaveLength(1);

    const byClient$ = api.orders(42);
    const req2 = backend.expectOne(`${API}/pedidos?cliente_id=42`);
    expect(req2.request.method).toBe('GET');
    req2.flush({ success: true, data: [order({ cliente_id: 42 })] });
    await expect(byClient$).resolves.toHaveLength(1);
  });

  it('payments consulta GET /pagos', async () => {
    const res$ = api.payments();
    const req = backend.expectOne(`${API}/pagos`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data: [payment()] });
    await expect(res$).resolves.toHaveLength(1);
  });
});
