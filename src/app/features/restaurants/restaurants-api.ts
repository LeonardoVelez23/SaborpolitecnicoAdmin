import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../../core/api/api';

export type RestaurantStatus = 'activo' | 'suspendido';

/** Quién suspendió: una persona (`manual`) o el sistema por membresía vencida. */
export type SuspensionOrigin = 'manual' | 'membresia';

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
  suspension_origen?: SuspensionOrigin | null;
  /** Membresía (SaaS): fecha 'YYYY-MM-DD' de vencimiento y estado calculado por el servidor. */
  membresia_vence_en?: string | null;
  membresia_estado?: 'sin_fecha' | 'al_dia' | 'por_vencer' | 'vencida';
  membresia_dias_restantes?: number | null;
  /** Etiquetas de cocina del catálogo (máx. 5). */
  etiquetas_cocina?: string[];
  sucursales_total?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface RestaurantCreateInput {
  nombre: string;
  ruc?: string;
  telefono?: string;
  correo_electronico?: string;
  etiquetas_cocina?: string[];
}

export interface RestaurantUpdateInput {
  nombre?: string;
  ruc?: string | null;
  telefono?: string | null;
  correo_electronico?: string | null;
  etiquetas_cocina?: string[];
  estado?: RestaurantStatus;
  /** Solo con `estado: 'suspendido'` o con el restaurante ya suspendido (1–500). */
  motivo_suspension?: string;
  /** Solo superadmin; `null` quita la fecha. */
  membresia_vence_en?: string | null;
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

  /** Renueva la membresía N meses (solo superadmin); el servidor lo reactiva solo si la suspensión era por membresía. */
  renew(id: number, meses: number): Promise<Restaurant> {
    return data(
      this.http.post<ApiResponse<Restaurant>>(
        `${this.baseUrl}/restaurantes/${id}/membresia/renovar`,
        {
          meses,
        },
      ),
    );
  }

  /** Fija o quita (`null`) el vencimiento de la membresía. */
  setMembershipExpiry(id: number, fecha: string | null): Promise<Restaurant> {
    return this.update(id, { membresia_vence_en: fecha });
  }

  /** Corrige el motivo de un restaurante ya suspendido. */
  updateSuspensionReason(id: number, motivo: string): Promise<Restaurant> {
    return this.update(id, { motivo_suspension: motivo });
  }
}

async function data<T>(request: Observable<ApiResponse<T>>): Promise<T> {
  return (await firstValueFrom(request)).data;
}
