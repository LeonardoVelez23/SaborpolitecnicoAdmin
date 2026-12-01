import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../../core/api/api';

export interface DiningTable {
  id: number;
  sucursal_id: number;
  nombre: string;
  activa: boolean;
  creado_en: string;
  ocupada?: boolean;
  pedidos_abiertos?: number;
  total_pendiente?: number;
}

export interface TableUpdateInput {
  nombre?: string;
  activa?: boolean;
}

export interface BranchOption {
  id: number;
  nombre: string;
  restaurante_id: number;
  restaurante?: { id: number; nombre: string } | null;
}

/** Mesas de una sucursal (M9: RF-55, RF-56). */
@Injectable({ providedIn: 'root' })
export class TablesApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  branches(): Promise<BranchOption[]> {
    return data(this.http.get<ApiResponse<BranchOption[]>>(`${this.baseUrl}/sucursales`));
  }

  list(sucursalId: number, includeInactive = true): Promise<DiningTable[]> {
    let params = new HttpParams().set('sucursal_id', sucursalId);
    if (includeInactive) params = params.set('incluir_inactivas', 'true');
    return data(this.http.get<ApiResponse<DiningTable[]>>(`${this.baseUrl}/mesas`, { params }));
  }

  /** `sucursalId` solo se envía si quien crea no tiene sucursal fija (admin de restaurante, superadmin). */
  create(nombre: string, sucursalId?: number): Promise<DiningTable> {
    return data(
      this.http.post<ApiResponse<DiningTable>>(`${this.baseUrl}/mesas`, {
        nombre,
        ...(sucursalId && { sucursal_id: sucursalId }),
      }),
    );
  }

  update(id: number, changes: TableUpdateInput): Promise<DiningTable> {
    return data(this.http.put<ApiResponse<DiningTable>>(`${this.baseUrl}/mesas/${id}`, changes));
  }

  remove(id: number): Promise<void> {
    return data(this.http.delete<ApiResponse<void>>(`${this.baseUrl}/mesas/${id}`));
  }
}

async function data<T>(request: Observable<ApiResponse<T>>): Promise<T> {
  return (await firstValueFrom(request)).data;
}
