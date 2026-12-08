import { CatalogProduct, ProductStatus } from './catalog-api';

/** Reglas puras del catálogo (RF-09 a RF-12). */

export const IMAGE_CODE_PATTERN = /^[a-z0-9_]{1,60}$/;
export const LOW_STOCK = 5;

export const PRODUCT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ProductImageType = (typeof PRODUCT_IMAGE_TYPES)[number];
export const PRODUCT_IMAGE_ACCEPT = PRODUCT_IMAGE_TYPES.join(',');
export const PRODUCT_IMAGE_MAX_BYTES = 1024 * 1024;
export const IMAGE_STORAGE_UNCONFIGURED_MESSAGE =
  'Las fotos aún no están configuradas en el servidor.';

export interface ProductImageFile {
  readonly type: string;
  readonly size: number;
}

export type StatusFilter = 'todos' | 'disponible' | 'no disponible' | 'sin stock';

export const STATUS_FILTERS: readonly { value: StatusFilter; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'disponible', label: 'Disponibles' },
  { value: 'no disponible', label: 'No disponibles' },
  { value: 'sin stock', label: 'Sin stock' },
];

/** Código de imagen a partir del nombre: minúsculas, sin tildes, palabras unidas con `_`. */
export function imageCodeFrom(nombre: string): string {
  return normalize(nombre)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60)
    .replace(/_+$/, '');
}

export function stockLevel(cantidad: number): 'out' | 'low' | 'ok' {
  if (cantidad <= 0) return 'out';
  if (cantidad <= LOW_STOCK) return 'low';
  return 'ok';
}

export interface ProductFilters {
  text: string;
  categoryId: number | null;
  status: StatusFilter;
}

export function filterProducts(
  products: readonly CatalogProduct[],
  filters: ProductFilters,
): CatalogProduct[] {
  const text = normalize(filters.text.trim());
  return products.filter((p) => {
    if (filters.categoryId !== null && p.categoria_id !== filters.categoryId) return false;
    if (filters.status === 'sin stock' && p.cantidad_disponible > 0) return false;
    if (
      (filters.status === 'disponible' || filters.status === 'no disponible') &&
      p.estado !== filters.status
    ) {
      return false;
    }
    return !text || normalize(p.nombre).includes(text) || normalize(p.codigo).includes(text);
  });
}

/** Productos por categoría, para los contadores de la lista. */
export function countByCategory(products: readonly CatalogProduct[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const p of products) counts.set(p.categoria_id, (counts.get(p.categoria_id) ?? 0) + 1);
  return counts;
}

/** Precio redondeado a centavos. */
export function roundPrice(value: number): number {
  return Math.round(value * 100) / 100;
}

export function isAllowedProductImageType(type: string): type is ProductImageType {
  return (PRODUCT_IMAGE_TYPES as readonly string[]).includes(type.trim().toLowerCase());
}

/** Valida tipo (JPEG, PNG o WebP) y tamaño (máx. 1 MB) antes de subir la foto. */
export function validateProductImage(file: ProductImageFile): string | undefined {
  if (!isAllowedProductImageType(file.type)) {
    return 'Formato no admitido. Usa una imagen JPEG, PNG o WebP.';
  }
  if (file.size <= 0) {
    return 'El archivo seleccionado está vacío.';
  }
  if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
    return 'La imagen supera el tamaño máximo de 1 MB.';
  }
  return undefined;
}

/** Mensaje legible para errores al gestionar fotos (503 indica almacén sin configurar). */
export function productImageErrorMessage(
  error: unknown,
  fallback: (err: unknown) => string,
): string {
  if (error && typeof error === 'object' && 'status' in error && error.status === 503) {
    return IMAGE_STORAGE_UNCONFIGURED_MESSAGE;
  }
  return fallback(error);
}

/** Estado opuesto al alternar disponibilidad rápida desde la operación (RF-99). */
export function nextProductStatus(current: ProductStatus): ProductStatus {
  return current === 'disponible' ? 'no disponible' : 'disponible';
}

/** Minúsculas sin tildes (la ñ queda como n). */
function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
