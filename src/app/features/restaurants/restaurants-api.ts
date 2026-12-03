import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../../core/api/api';

export type RestaurantStatus = 'activo' | 'suspendido';

/** Restaurante según el contrato OpenAPI (`GET /restaurantes`, `/restaurantes/{id}`). */
export interface Restaurant {
  id: number;
  nombre: string;
  ruc: string | null;
  telefono: string | null;
  correo_electronico: string | null;
  estado: RestaurantStatus;
  motivo_suspension?: string | null;
  suspendido_en?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface RestaurantCreateInput {
  nombre: string;
  ruc?: string;
  telefono?: string;
  correo_electronico?: string;
}

export interface RestaurantUpdateInput {
  nombre?: string;
  ruc?: string | null;
  telefono?: string | null;
  correo_electronico?: string | null;
  estado?: RestaurantStatus;
  /** Solo con `estado: 'suspendido'` o con el restaurante ya suspendido (1–500). */
  motivo_suspension?: string;
}

/** Gestión de restaurantes de la plataforma (RF-35, RN-22, RN-24). */
@Injectable({ providedIn: 'root' })
export class RestaurantsApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  list(): Promise<Restaurant[]> {
    return data(this.http.get<ApiResponse<Restaurant[]>>(`${this.baseUrl}/restaurantes`));
  }

  get(id: number): Promise<Restaurant> {
    return data(this.http.get<ApiResponse<Restaurant>>(`${this.baseUrl}/restaurantes/${id}`));
  }

  create(input: RestaurantCreateInput): Promise<Restaurant> {
    return data(this.http.post<ApiResponse<Restaurant>>(`${this.baseUrl}/restaurantes`, input));
  }

  update(id: number, changes: RestaurantUpdateInput): Promise<Restaurant> {
    return data(
      this.http.put<ApiResponse<Restaurant>>(`${this.baseUrl}/restaurantes/${id}`, changes),
    );
  }

  setStatus(id: number, estado: RestaurantStatus): Promise<Restaurant> {
    return this.update(id, { estado });
  }

  /** Suspende con un motivo opcional (solo superadmin). */
  suspend(id: number, motivo?: string): Promise<Restaurant> {
    return this.update(
      id,
      motivo ? { estado: 'suspendido', motivo_suspension: motivo } : { estado: 'suspendido' },
    );
  }

  /** Corrige el motivo de un restaurante ya suspendido. */
  updateSuspensionReason(id: number, motivo: string): Promise<Restaurant> {
    return this.update(id, { motivo_suspension: motivo });
  }
}

async function data<T>(request: Observable<ApiResponse<T>>): Promise<T> {
  return (await firstValueFrom(request)).data;
}
