import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../../core/api/api';

export type AffiliationStatus = 'activo' | 'bloqueado' | 'retirado';
export type AffiliationOrigin = 'app' | 'presencial' | 'pedido';

export interface ClientAffiliation {
  restaurante_id: number;
  estado: AffiliationStatus;
  origen: AffiliationOrigin;
  legal_version: string;
  afiliado_en: string;
  bloqueado_en: string | null;
  motivo_bloqueo: string | null;
}

export interface AffiliatedClient {
  id: number;
  identificacion: string;
  nombres: string;
  apellidos: string;
  correo_electronico: string;
  telefono: string | null;
  legal_version?: string | null;
  legal_aceptado_en?: string | null;
  eliminado_en?: string | null;
  clave_propia?: boolean;
  createdAt?: string;
  updatedAt?: string;
  /** Afiliación al restaurante del personal; `null` para `superadmin`. */
  afiliacion: ClientAffiliation | null;
}

export interface ClientSearchMatch {
  id: number;
  nombres: string;
  apellidos: string;
  /** Estado de la afiliación al restaurante de quien busca; `null` si no está afiliado. */
  afiliacion: AffiliationStatus | null;
}

export interface ClientBlockInput {
  bloqueado: boolean;
  motivo?: string;
  /** Obligatorio solo para `superadmin`. */
  restaurante_id?: number;
}

export interface RestaurantOption {
  id: number;
  nombre: string;
  estado?: string;
}

/** Clientes afiliados al restaurante, búsqueda exacta y bloqueo (RF-44, RN-26 a RN-28). */
@Injectable({ providedIn: 'root' })
export class ClientsApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  /** Lista clientes afiliados al restaurante del personal (o todos los activos para superadmin). */
  list(): Promise<AffiliatedClient[]> {
    return data(this.http.get<ApiResponse<AffiliatedClient[]>>(`${this.baseUrl}/clientes`));
  }

  /** Busca un cliente por identificación o correo exactos. Devuelve `null` sin coincidencia (404). */
  async searchExact(query: string): Promise<ClientSearchMatch | null> {
    const params = new HttpParams().set('q', query.trim());
    try {
      return await data(
        this.http.get<ApiResponse<ClientSearchMatch>>(`${this.baseUrl}/clientes/buscar`, {
          params,
        }),
      );
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 404) return null;
      throw e;
    }
  }

  /** Bloquea o desbloquea a un cliente en el restaurante (solo afecta esa afiliación). */
  setBlocked(clientId: number, input: ClientBlockInput): Promise<ClientAffiliation> {
    return data(
      this.http.put<ApiResponse<ClientAffiliation>>(
        `${this.baseUrl}/clientes/${clientId}/bloqueo`,
        input,
      ),
    );
  }

  /** Lista de restaurantes del alcance (para que `superadmin` elija `restaurante_id` al bloquear). */
  restaurants(): Promise<RestaurantOption[]> {
    return data(this.http.get<ApiResponse<RestaurantOption[]>>(`${this.baseUrl}/restaurantes`));
  }
}

async function data<T>(request: Observable<ApiResponse<T>>): Promise<T> {
  return (await firstValueFrom(request)).data;
}
