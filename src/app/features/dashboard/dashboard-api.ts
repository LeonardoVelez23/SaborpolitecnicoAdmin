import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../../core/api/api';
import { Order, OrderStatus, Payment } from '../orders/orders-api';

export interface DateRange {
  readonly desde?: string;
  readonly hasta?: string;
}

export interface PopularProduct {
  readonly id: number;
  readonly nombre: string;
  readonly precio: number;
  readonly totalVendido: number;
}

export interface ModalityDistribution {
  readonly presencial?: number;
  readonly 'en línea'?: number;
  readonly domicilio?: number;
  readonly desconocida?: number;
}

export interface DashboardStats {
  readonly totalOrders: number;
  readonly totalRevenue: number;
  readonly totalClients: number;
  readonly orderStatusDistribution: Partial<Record<OrderStatus, number>>;
  readonly modalityDistribution: ModalityDistribution;
  readonly popularProducts: readonly PopularProduct[];
}

/**
 * Estadísticas del dashboard y datos base de pedidos/pagos para la serie diaria
 * y el desglose por sucursal (RF-29 a RF-33, RF-41).
 */
@Injectable({ providedIn: 'root' })
export class DashboardApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  stats(range?: DateRange): Promise<DashboardStats> {
    let params = new HttpParams();
    if (range?.desde) params = params.set('desde', range.desde);
    if (range?.hasta) params = params.set('hasta', range.hasta);
    return data(
      this.http.get<ApiResponse<DashboardStats>>(`${this.baseUrl}/pedidos/stats`, { params }),
    );
  }

  orders(): Promise<Order[]> {
    return data(this.http.get<ApiResponse<Order[]>>(`${this.baseUrl}/pedidos`));
  }

  payments(): Promise<Payment[]> {
    return data(this.http.get<ApiResponse<Payment[]>>(`${this.baseUrl}/pagos`));
  }
}

async function data<T>(request: Observable<ApiResponse<T>>): Promise<T> {
  return (await firstValueFrom(request)).data;
}
