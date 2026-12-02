import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../../core/api/api';
import { AuthApi } from '../../core/auth/auth-api';
import { Employee } from '../users/users-api';

export interface ProfileUpdateInput {
  identificacion: string;
  nombres: string;
  apellidos: string;
  correo_electronico: string;
  telefono: string | null;
  turno_trabajo?: string | null;
}

/** Perfil del personal (`GET/PUT /empleados/{id}`) y solicitud de OTP (`/auth/forgot-password`, RF-06). */
@Injectable({ providedIn: 'root' })
export class ProfileApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly authApi = inject(AuthApi);

  get(id: number): Promise<Employee> {
    return data(this.http.get<ApiResponse<Employee>>(`${this.baseUrl}/empleados/${id}`));
  }

  update(id: number, changes: ProfileUpdateInput): Promise<Employee> {
    return data(this.http.put<ApiResponse<Employee>>(`${this.baseUrl}/empleados/${id}`, changes));
  }

  /** Envía el código OTP de 6 dígitos al correo del empleado (`POST /auth/forgot-password`). */
  requestPasswordCode(email: string): Promise<string> {
    return this.authApi.requestCode(email);
  }

  /** Cambia la contraseña propia validando el código OTP (`PUT /empleados/{id}`). */
  changePassword(id: number, otp: string, contrasenia: string): Promise<Employee> {
    return data(
      this.http.put<ApiResponse<Employee>>(`${this.baseUrl}/empleados/${id}`, {
        otp: otp.trim(),
        contrasenia,
      }),
    );
  }
}

async function data<T>(request: Observable<ApiResponse<T>>): Promise<T> {
  return (await firstValueFrom(request)).data;
}
