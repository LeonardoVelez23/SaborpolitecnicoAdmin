import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../../core/api/api';

/** Empleado tal como lo devuelve `/empleados` (sin contraseña ni campos OTP). */
export interface Employee {
  id: number;
  identificacion: string;
  nombres: string;
  apellidos: string;
  correo_electronico: string;
  telefono: string | null;
  cargo: string | null;
  turno_trabajo: string | null;
  restaurante_id: number | null;
  sucursal_id: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface EmployeeCreateInput {
  identificacion: string;
  nombres: string;
  apellidos: string;
  correo_electronico: string;
  telefono?: string | null;
  cargo?: string | null;
  turno_trabajo?: string | null;
  contrasenia: string;
  sucursal_id?: number;
  restaurante_id?: number;
}

export interface EmployeeUpdateInput {
  identificacion?: string;
  nombres?: string;
  apellidos?: string;
  correo_electronico?: string;
  telefono?: string | null;
  cargo?: string | null;
  turno_trabajo?: string | null;
  contrasenia?: string;
  sucursal_id?: number;
  restaurante_id?: number;
}

export interface RestaurantOption {
  id: number;
  nombre: string;
  estado?: string;
}

/** Gestión de empleados del alcance (`GET/POST/PUT/DELETE /empleados`, RF-07, RF-40). */
@Injectable({ providedIn: 'root' })
export class UsersApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  list(): Promise<Employee[]> {
    return data(this.http.get<ApiResponse<Employee[]>>(`${this.baseUrl}/empleados`));
  }

  create(input: EmployeeCreateInput): Promise<Employee> {
    return data(this.http.post<ApiResponse<Employee>>(`${this.baseUrl}/empleados`, input));
  }

  update(id: number, changes: EmployeeUpdateInput): Promise<Employee> {
    return data(this.http.put<ApiResponse<Employee>>(`${this.baseUrl}/empleados/${id}`, changes));
  }

  async remove(id: number): Promise<void> {
    await firstValueFrom(
      this.http.delete<ApiResponse<undefined>>(`${this.baseUrl}/empleados/${id}`),
    );
  }

  /** Restaurantes disponibles (solo superadmin, al crear o mostrar `admin_restaurante`). */
  restaurants(): Promise<RestaurantOption[]> {
    return data(this.http.get<ApiResponse<RestaurantOption[]>>(`${this.baseUrl}/restaurantes`));
  }
}

async function data<T>(request: Observable<ApiResponse<T>>): Promise<T> {
  return (await firstValueFrom(request)).data;
}
