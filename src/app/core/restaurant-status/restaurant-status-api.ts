import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../api/api';
import { MyRestaurantStatus } from './restaurant-status-rules';

/** Estado del restaurante del usuario (`GET /restaurantes/mio/estado`). */
@Injectable({ providedIn: 'root' })
export class RestaurantStatusApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  /** `undefined` ante 403/404 (sin restaurante o sin acceso): no es un error para el usuario. */
  async mine(): Promise<MyRestaurantStatus | undefined> {
    try {
      const response = await firstValueFrom(
        this.http.get<ApiResponse<MyRestaurantStatus>>(`${this.baseUrl}/restaurantes/mio/estado`),
      );
      return response.data;
    } catch (e) {
      if (e instanceof HttpErrorResponse && (e.status === 403 || e.status === 404)) {
        return undefined;
      }
      throw e;
    }
  }
}
