import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../../core/api/api';

export type ProductStatus = 'disponible' | 'no disponible';

export interface Category {
  id: number;
  nombre: string;
  sucursal_id: number;
}

export interface CatalogProduct {
  id: number;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  precio: number;
  cantidad_disponible: number;
  estado: ProductStatus;
  categoria_id: number;
  sucursal_id: number;
  imagen_codigo: string | null;
  imagen_url?: string | null;
  categoria?: { id: number; nombre: string } | null;
}

export interface ProductInput {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  precio: number;
  cantidad_disponible: number;
  estado: ProductStatus;
  categoria_id: number;
  imagen_codigo: string | null;
}

/** Categorías y productos del catálogo (RF-09 a RF-12). */
@Injectable({ providedIn: 'root' })
export class CatalogApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  categories(sucursalId: number): Promise<Category[]> {
    return data(
      this.http.get<ApiResponse<Category[]>>(`${this.baseUrl}/categorias`, {
        params: bySucursal(sucursalId),
      }),
    );
  }

  /** `sucursalId` solo se envía si quien crea no tiene sucursal propia (admin de restaurante, superadmin). */
  createCategory(nombre: string, sucursalId?: number): Promise<Category> {
    return data(
      this.http.post<ApiResponse<Category>>(`${this.baseUrl}/categorias`, {
        nombre,
        ...(sucursalId && { sucursal_id: sucursalId }),
      }),
    );
  }

  renameCategory(id: number, nombre: string): Promise<Category> {
    return data(
      this.http.put<ApiResponse<Category>>(`${this.baseUrl}/categorias/${id}`, { nombre }),
    );
  }

  deleteCategory(id: number): Promise<void> {
    return data(this.http.delete<ApiResponse<void>>(`${this.baseUrl}/categorias/${id}`));
  }

  products(sucursalId: number): Promise<CatalogProduct[]> {
    return data(
      this.http.get<ApiResponse<CatalogProduct[]>>(`${this.baseUrl}/productos`, {
        params: bySucursal(sucursalId),
      }),
    );
  }

  createProduct(input: ProductInput, sucursalId?: number): Promise<CatalogProduct> {
    return data(
      this.http.post<ApiResponse<CatalogProduct>>(`${this.baseUrl}/productos`, {
        ...input,
        ...(sucursalId && { sucursal_id: sucursalId }),
      }),
    );
  }

  updateProduct(id: number, changes: Partial<ProductInput>): Promise<CatalogProduct> {
    return data(
      this.http.put<ApiResponse<CatalogProduct>>(`${this.baseUrl}/productos/${id}`, changes),
    );
  }

  /** Cambia rápidamente la disponibilidad operativa de un producto (RF-99). */
  updateProductStatus(id: number, estado: ProductStatus): Promise<CatalogProduct> {
    return data(
      this.http.patch<ApiResponse<CatalogProduct>>(`${this.baseUrl}/productos/${id}/estado`, {
        estado,
      }),
    );
  }

  deleteProduct(id: number): Promise<void> {
    return data(this.http.delete<ApiResponse<void>>(`${this.baseUrl}/productos/${id}`));
  }

  async uploadImage(id: number, file: File): Promise<CatalogProduct> {
    const imagen = await fileToBase64(file);
    const tipo = file.type.trim().toLowerCase();
    return data(
      this.http.put<ApiResponse<CatalogProduct>>(`${this.baseUrl}/productos/${id}/imagen`, {
        imagen,
        ...(tipo ? { tipo } : {}),
      }),
    );
  }

  removeImage(id: number): Promise<CatalogProduct> {
    return data(
      this.http.delete<ApiResponse<CatalogProduct>>(`${this.baseUrl}/productos/${id}/imagen`),
    );
  }
}

/** Codifica bytes en base64 sin prefijo `data:`. */
export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/** Convierte un archivo (`File`/`Blob`) en base64 sin el prefijo `data:`. */
export async function fileToBase64(file: Blob): Promise<string> {
  if (typeof file.arrayBuffer === 'function') {
    const buffer = await file.arrayBuffer();
    return bytesToBase64(new Uint8Array(buffer));
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma === -1 ? result : result.slice(comma + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
}

function bySucursal(sucursalId: number): HttpParams {
  return new HttpParams().set('sucursal_id', sucursalId);
}

async function data<T>(request: Observable<ApiResponse<T>>): Promise<T> {
  return (await firstValueFrom(request)).data;
}
