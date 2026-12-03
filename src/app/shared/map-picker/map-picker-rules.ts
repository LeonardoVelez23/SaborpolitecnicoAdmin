import { validateCoordinatePair } from '../../features/branches/branch-rules';

/** Reglas puras del selector de ubicación en mapa. */

export interface MapPosition {
  lat: number;
  lng: number;
}

export interface MapView extends MapPosition {
  zoom: number;
  /** `true` si hay un punto que marcar. */
  hasMarker: boolean;
}

export const DEFAULT_CENTER: MapPosition = { lat: -0.1807, lng: -78.4678 };
export const DEFAULT_ZOOM = 12;
export const POSITION_ZOOM = 17;
export const COORDINATE_DECIMALS = 6;

/** Redondea a 6 decimales (~0,1 m). */
export function roundCoordinate(value: number): number {
  const factor = 10 ** COORDINATE_DECIMALS;
  return Math.round(value * factor) / factor;
}

/** Texto para los campos del formulario: sin ceros finales ni notación científica. */
export function formatCoordinate(value: number): string {
  return roundCoordinate(value)
    .toFixed(COORDINATE_DECIMALS)
    .replace(/\.?0+$/, '');
}

/** Las coordenadas escritas son un punto válido; si no, `undefined`. */
export function parsePosition(latRaw: string, lngRaw: string): MapPosition | undefined {
  if (!latRaw.trim() || !lngRaw.trim()) return undefined;
  const errors = validateCoordinatePair(latRaw, lngRaw);
  if (errors.latitud || errors.longitud) return undefined;
  return { lat: Number(latRaw.trim()), lng: Number(lngRaw.trim()) };
}

/** Centro y zoom iniciales: las coordenadas existentes (zoom 17) o Quito (zoom 12). */
export function initialMapView(latRaw: string, lngRaw: string): MapView {
  const position = parsePosition(latRaw, lngRaw);
  return position
    ? { ...position, zoom: POSITION_ZOOM, hasMarker: true }
    : { ...DEFAULT_CENTER, zoom: DEFAULT_ZOOM, hasMarker: false };
}

/** Ajusta un punto del mapa (el mapa puede dar longitudes fuera de rango al dar la vuelta). */
export function toFormPosition(lat: number, lng: number): { latitud: string; longitud: string } {
  const wrappedLng = ((((lng + 180) % 360) + 360) % 360) - 180;
  const clampedLat = Math.max(-90, Math.min(90, lat));
  return { latitud: formatCoordinate(clampedLat), longitud: formatCoordinate(wrappedLng) };
}

/** Mensaje claro para los errores de `navigator.geolocation`. */
export function geolocationErrorMessage(code: number | undefined): string {
  switch (code) {
    case 1:
      return 'No hay permiso para usar tu ubicación. Actívalo en el navegador o marca el punto en el mapa.';
    case 2:
      return 'No se pudo determinar tu ubicación. Marca el punto en el mapa.';
    case 3:
      return 'Se agotó el tiempo al buscar tu ubicación. Inténtalo de nuevo.';
    default:
      return 'Tu navegador no permite obtener la ubicación. Marca el punto en el mapa.';
  }
}
