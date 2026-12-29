import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../../core/api/api';

export type DayKey = 'lunes' | 'martes' | 'miercoles' | 'jueves' | 'viernes' | 'sabado' | 'domingo';

export type TimeRange = [string, string];
export type Schedule = Partial<Record<DayKey, TimeRange[]>>;

export interface RestaurantRef {
  id: number;
  nombre: string;
  estado?: string;
}

export interface ManagedBranch {
  id: number;
  restaurante_id: number;
  nombre: string;
  direccion: string;
  telefono: string | null;
  horario: Schedule | null;
  activa: boolean;
  payphone_store_id: string | null;
  google_place_id?: string | null;
  latitud: number | null;
  longitud: number | null;
  /** Tiempo estimado de preparación en minutos (opcional). */
  tiempo_estimado_min?: number | null;
  restaurante?: RestaurantRef | null;
  /** Promedio de 1 decimal o `null` sin calificaciones. */
  calificacion_promedio?: number | null;
  calificaciones_total?: number;
  /** Fecha ISO hasta la cual la sucursal tiene pausados los pedidos en línea (RF-100). */
  pausada_hasta?: string | null;
  /** Motivo opcional de la pausa vigente (máx. 80 caracteres, RF-100). */
  motivo_pausa?: string | null;
  /** Configuración de envíos a domicilio desde gestión (`GET /sucursales/gestion`, M14). */
  envio_activo?: boolean;
  envio_radio_km?: number | null;
  envio_costo?: number | null;
  envio_minimo?: number | null;
  envio_minutos_extra?: number | null;
}

export type PauseMinutes = 10 | 20 | 30 | 60;

export interface PauseBranchInput {
  minutos: PauseMinutes;
  motivo?: string | null;
}

export interface BranchCreateInput {
  restaurante_id?: number;
  nombre: string;
  direccion: string;
  telefono?: string;
  horario: Schedule | null;
  activa: boolean;
  payphone_store_id?: string;
  google_place_id?: string;
  latitud: number | null;
  longitud: number | null;
  envio_activo?: boolean;
  envio_radio_km?: number | null;
  envio_costo?: number;
  envio_minimo?: number;
  envio_minutos_extra?: number;
}

export interface BranchUpdateInput {
  nombre?: string;
  direccion?: string;
  telefono?: string | null;
  horario?: Schedule | null;
  activa?: boolean;
  payphone_store_id?: string | null;
  google_place_id?: string | null;
  latitud?: number | null;
  longitud?: number | null;
  envio_activo?: boolean;
  envio_radio_km?: number | null;
  envio_costo?: number;
  envio_minimo?: number;
  envio_minutos_extra?: number;
}

/** Sucursales y restaurantes de gestión (RF-35, RF-36). */
@Injectable({ providedIn: 'root' })
export class BranchesApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  list(): Promise<ManagedBranch[]> {
    return data(this.http.get<ApiResponse<ManagedBranch[]>>(`${this.baseUrl}/sucursales/gestion`));
  }

  restaurants(): Promise<RestaurantRef[]> {
    return data(this.http.get<ApiResponse<RestaurantRef[]>>(`${this.baseUrl}/restaurantes`));
  }

  create(input: BranchCreateInput): Promise<ManagedBranch> {
    return data(this.http.post<ApiResponse<ManagedBranch>>(`${this.baseUrl}/sucursales`, input));
  }

  update(id: number, changes: BranchUpdateInput): Promise<ManagedBranch> {
    return data(
      this.http.put<ApiResponse<ManagedBranch>>(`${this.baseUrl}/sucursales/${id}`, changes),
    );
  }

  /** Consulta una sucursal por ID, incluyendo `pausada_hasta` y `motivo_pausa` (RF-100). */
  get(id: number): Promise<ManagedBranch> {
    return data(this.http.get<ApiResponse<ManagedBranch>>(`${this.baseUrl}/sucursales/${id}`));
  }

  /** Pausa los pedidos en línea de la sucursal durante 10, 20, 30 o 60 minutos (RF-100). */
  pause(id: number, input: PauseBranchInput): Promise<ManagedBranch> {
    const motivo = input.motivo?.trim();
    return data(
      this.http.put<ApiResponse<ManagedBranch>>(`${this.baseUrl}/sucursales/${id}/pausa`, {
        minutos: input.minutos,
        ...(motivo ? { motivo } : {}),
      }),
    );
  }

  /** Reanuda los pedidos en línea de la sucursal (RF-100). */
  resume(id: number): Promise<ManagedBranch> {
    return data(
      this.http.delete<ApiResponse<ManagedBranch>>(`${this.baseUrl}/sucursales/${id}/pausa`),
    );
  }
}

async function data<T>(request: Observable<ApiResponse<T>>): Promise<T> {
  return (await firstValueFrom(request)).data;
}
