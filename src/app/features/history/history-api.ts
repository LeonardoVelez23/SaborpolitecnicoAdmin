import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../../core/api/api';
import { Order, Payment } from '../orders/orders-api';

/**
 * Consulta de pedidos y pagos históricos (RF-16, RF-24, RF-34).
 * El contrato (`openapi.js`) solo admite `cliente_id` en `GET /pedidos` y ningún
 * parámetro en `GET /pagos`; el resto de filtros se aplican en `history-rules.ts`.
 */
@Injectable({ providedIn: 'root' })
export class HistoryApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  orders(clienteId?: number): Promise<Order[]> {
    const params = clienteId ? new HttpParams().set('cliente_id', clienteId) : undefined;
    return data(this.http.get<ApiResponse<Order[]>>(`${this.baseUrl}/pedidos`, { params }));
  }

  payments(): Promise<Payment[]> {
    return data(this.http.get<ApiResponse<Payment[]>>(`${this.baseUrl}/pagos`));
  }
}

async function data<T>(request: Observable<ApiResponse<T>>): Promise<T> {
  return (await firstValueFrom(request)).data;
}
