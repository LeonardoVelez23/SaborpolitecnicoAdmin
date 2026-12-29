import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../../core/api/api';

/** Efectivo cobrado por un repartidor en una sucursal. */
export interface CourierCashRow {
  readonly repartidor: {
    readonly id: number;
    readonly nombres: string;
    readonly apellidos: string;
  };
  readonly sucursal_id: number;
  /** Pedidos cobrados. */
  readonly cobros: number;
  readonly total: number;
}

export interface CourierCashSummary {
  readonly desde: string;
  readonly hasta: string;
  readonly total: number;
  readonly repartidores: readonly CourierCashRow[];
}

/** Cobros en efectivo de los repartidores para el cierre de caja (RF-108). */
@Injectable({ providedIn: 'root' })
export class CourierCashApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  async summary(from: string, to: string): Promise<CourierCashSummary> {
    const params = new HttpParams().set('desde', from).set('hasta', to);
    const response = await firstValueFrom(
      this.http.get<ApiResponse<CourierCashSummary>>(`${this.baseUrl}/entregas/cobros`, { params }),
    );
    return response.data;
  }
}
