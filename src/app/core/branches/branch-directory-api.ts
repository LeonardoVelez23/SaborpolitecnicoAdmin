import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../api/api';

export interface BranchOption {
  id: number;
  nombre: string;
  restaurante_id: number;
  pausada_hasta?: string | null;
  motivo_pausa?: string | null;
  restaurante?: { id: number; nombre: string } | null;
}

/** Sucursales activas para el selector de alcance multi-sucursal (`GET /sucursales`). */
@Injectable({ providedIn: 'root' })
export class BranchDirectoryApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  async list(): Promise<BranchOption[]> {
    const res = await firstValueFrom(
      this.http.get<ApiResponse<BranchOption[]>>(`${this.baseUrl}/sucursales`),
    );
    return res.data;
  }
}
