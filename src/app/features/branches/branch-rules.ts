import {
  BranchCreateInput,
  BranchUpdateInput,
  DayKey,
  PauseMinutes,
  Schedule,
  TimeRange,
} from './branches-api';

/** Reglas puras de sucursales: coordenadas y horario (RF-36). */

export const COORDINATES_HELP =
  'En Google Maps, mantén presionado el local y copia las coordenadas';

export const MAX_COORDINATE_DECIMALS = 6;

const NUMBER_PATTERN = /^[+-]?\d+(?:\.\d+)?$/;
const TIME_PATTERN = /^\d{2}:\d{2}$/;

export const DAYS: readonly { key: DayKey; label: string }[] = [
  { key: 'lunes', label: 'Lunes' },
  { key: 'martes', label: 'Martes' },
  { key: 'miercoles', label: 'Miércoles' },
  { key: 'jueves', label: 'Jueves' },
  { key: 'viernes', label: 'Viernes' },
  { key: 'sabado', label: 'Sábado' },
  { key: 'domingo', label: 'Domingo' },
];

export interface CoordinatePair {
  latitud: string;
  longitud: string;
}

export interface CoordinateErrors {
  latitud?: string;
  longitud?: string;
}

export interface DayScheduleDraft {
  key: DayKey;
  label: string;
  open: boolean;
  start: string;
  end: string;
  extraRanges: TimeRange[];
}

export interface BranchDraft {
  restaurante: string;
  nombre: string;
  direccion: string;
  telefono: string;
  payphone_store_id: string;
  google_place_id: string;
  activa: boolean;
  latitud: string;
  longitud: string;
}

/**
 * Extrae `latitud` y `longitud` si el texto pegado o escrito tiene la forma `"lat, lng"`
 * (también admite paréntesis exteriores, espacios opcionales o `;`).
 */
export function parseCoordinatePair(
  raw: string,
  allowCompactIntegers = true,
): CoordinatePair | undefined {
  let cleaned = raw.trim();
  if (!cleaned) return undefined;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  const separator = cleaned.includes(';') ? ';' : ',';
  const parts = cleaned.split(separator);
  if (parts.length !== 2) return undefined;

  const left = parts[0].trim();
  const right = parts[1].trim();
  if (!NUMBER_PATTERN.test(left) || !NUMBER_PATTERN.test(right)) return undefined;

  if (!allowCompactIntegers) {
    const hasDecimal = left.includes('.') || right.includes('.');
    const hasWhitespace = /\s/.test(cleaned);
    const hasSecondSign = right.startsWith('-') || right.startsWith('+');
    if (separator === ',' && !hasDecimal && !hasWhitespace && !hasSecondSign) {
      return undefined;
    }
  }

  return {
    latitud: left.replace(/^\+/, ''),
    longitud: right.replace(/^\+/, ''),
  };
}

/** Valida una coordenada individual: número finito, máximo 6 decimales y rango WGS84. */
export function validateCoordinateValue(
  raw: string,
  kind: 'latitud' | 'longitud',
): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!NUMBER_PATTERN.test(trimmed)) {
    return 'Ingresa un número válido (ej. -0.180653).';
  }
  const dot = trimmed.indexOf('.');
  if (dot !== -1 && trimmed.length - dot - 1 > MAX_COORDINATE_DECIMALS) {
    return `Máximo ${MAX_COORDINATE_DECIMALS} decimales.`;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) {
    return 'Ingresa un número válido (ej. -0.180653).';
  }
  if (kind === 'latitud' && (value < -90 || value > 90)) {
    return 'La latitud debe estar entre -90 y 90.';
  }
  if (kind === 'longitud' && (value < -180 || value > 180)) {
    return 'La longitud debe estar entre -180 y 180.';
  }
  return undefined;
}

/** Valida el par de coordenadas: juntas (ambas con valor o ambas vacías), rango y decimales. */
export function validateCoordinatePair(latRaw: string, lngRaw: string): CoordinateErrors {
  const hasLat = latRaw.trim().length > 0;
  const hasLng = lngRaw.trim().length > 0;
  if (!hasLat && !hasLng) return {};

  const errors: CoordinateErrors = {};
  if (!hasLat) {
    errors.latitud = 'Ingresa también la latitud o deja ambas vacías.';
  } else {
    const err = validateCoordinateValue(latRaw, 'latitud');
    if (err) errors.latitud = err;
  }

  if (!hasLng) {
    errors.longitud = 'Ingresa también la longitud o deja ambas vacías.';
  } else {
    const err = validateCoordinateValue(lngRaw, 'longitud');
    if (err) errors.longitud = err;
  }
  return errors;
}

/** Convierte los textos validados al formato que espera la API (`number | null`). */
export function toCoordinatePayload(
  latRaw: string,
  lngRaw: string,
): { latitud: number | null; longitud: number | null } {
  const lat = latRaw.trim();
  const lng = lngRaw.trim();
  if (!lat && !lng) return { latitud: null, longitud: null };
  return { latitud: Number(lat), longitud: Number(lng) };
}

export function formatCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined,
): string {
  if (lat == null || lng == null) return '';
  return `${lat}, ${lng}`;
}

export function scheduleToDraft(horario: Schedule | null | undefined): {
  unrestricted: boolean;
  days: DayScheduleDraft[];
} {
  if (!horario) {
    return {
      unrestricted: true,
      days: DAYS.map((d) => ({
        key: d.key,
        label: d.label,
        open: false,
        start: '08:00',
        end: '17:00',
        extraRanges: [],
      })),
    };
  }
  return {
    unrestricted: false,
    days: DAYS.map((d) => {
      const ranges = horario[d.key] ?? [];
      const first = ranges[0];
      return {
        key: d.key,
        label: d.label,
        open: ranges.length > 0,
        start: first?.[0] ?? '08:00',
        end: first?.[1] ?? '17:00',
        extraRanges: ranges.slice(1),
      };
    }),
  };
}

export function validateScheduleDraft(
  unrestricted: boolean,
  days: readonly DayScheduleDraft[],
): string | undefined {
  if (unrestricted) return undefined;
  for (const day of days) {
    if (!day.open) continue;
    if (!TIME_PATTERN.test(day.start) || !TIME_PATTERN.test(day.end)) {
      return `En ${day.label}, indica las horas en formato HH:mm.`;
    }
    if (day.start >= day.end) {
      return `En ${day.label}, la hora de cierre debe ser posterior a la de apertura.`;
    }
  }
  return undefined;
}

export function draftToSchedule(
  unrestricted: boolean,
  days: readonly DayScheduleDraft[],
): Schedule | null {
  if (unrestricted) return null;
  const schedule: Schedule = {};
  for (const day of days) {
    if (!day.open) continue;
    schedule[day.key] = [[day.start, day.end], ...day.extraRanges];
  }
  return schedule;
}

/** Arma el cuerpo de creación de una sucursal (RF-36). */
export function toBranchCreate(
  draft: BranchDraft,
  horario: Schedule | null,
  includeRestaurant: boolean,
): BranchCreateInput {
  const coords = toCoordinatePayload(draft.latitud, draft.longitud);
  const telefono = draft.telefono.trim();
  const storeId = draft.payphone_store_id.trim();
  const placeId = draft.google_place_id.trim();
  return {
    ...(includeRestaurant ? { restaurante_id: Number(draft.restaurante) } : {}),
    nombre: draft.nombre.trim(),
    direccion: draft.direccion.trim(),
    ...(telefono ? { telefono } : {}),
    ...(storeId ? { payphone_store_id: storeId } : {}),
    ...(placeId ? { google_place_id: placeId } : {}),
    activa: draft.activa,
    horario,
    latitud: coords.latitud,
    longitud: coords.longitud,
  };
}

/**
 * Arma el cuerpo de actualización de una sucursal (RF-36, RN-24).
 * Con `fullEdit = false` (admin de sucursal) solo incluye teléfono y horario.
 */
export function toBranchUpdate(
  draft: BranchDraft,
  horario: Schedule | null,
  fullEdit: boolean,
): BranchUpdateInput {
  if (!fullEdit) {
    return {
      telefono: draft.telefono.trim() || null,
      horario,
    };
  }
  const coords = toCoordinatePayload(draft.latitud, draft.longitud);
  return {
    nombre: draft.nombre.trim(),
    direccion: draft.direccion.trim(),
    telefono: draft.telefono.trim() || null,
    payphone_store_id: draft.payphone_store_id.trim() || null,
    google_place_id: draft.google_place_id.trim() || null,
    activa: draft.activa,
    horario,
    latitud: coords.latitud,
    longitud: coords.longitud,
  };
}

/** Formato del identificador de Google Maps (RN-75). */
const GOOGLE_PLACE_ID_PATTERN = /^[A-Za-z0-9_-]{10,255}$/;

export const GOOGLE_PLACE_ID_HELP_URL =
  'https://developers.google.com/maps/documentation/places/web-service/place-id';

/** Valida el ID de Google Maps (opcional; vacío es válido). Devuelve el mensaje o `undefined` (RN-75). */
export function validateGooglePlaceId(raw: string): string | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  return GOOGLE_PLACE_ID_PATTERN.test(value)
    ? undefined
    : 'El ID de Google Maps debe tener entre 10 y 255 caracteres: letras, números, guion y guion bajo.';
}

/** URL para probar el ID en Google Maps; `null` si no hay ID válido (RF-88). */
export function googleMapsPlaceUrl(nombre: string, placeId: string): string | null {
  const id = placeId.trim();
  if (validateGooglePlaceId(id) !== undefined || !id) return null;
  return (
    'https://www.google.com/maps/search/?api=1' +
    `&query=${encodeURIComponent(nombre.trim() || 'Sucursal')}` +
    `&query_place_id=${encodeURIComponent(id)}`
  );
}

/** «4,6 ★ (32 calificaciones)» o «Sin calificaciones». */
export function formatRating(
  average: number | null | undefined,
  total: number | null | undefined,
): string {
  const count = total ?? 0;
  if (average === null || average === undefined || count <= 0) return 'Sin calificaciones';
  const value = average.toFixed(1).replace('.', ',');
  return `${value} ★ (${count} ${count === 1 ? 'calificación' : 'calificaciones'})`;
}

/** «~15 min» o «—» si la sucursal no tiene tiempo estimado. */
export function formatEstimatedTime(minutes: number | null | undefined): string {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) return '—';
  return `~${Math.round(minutes)} min`;
}

// ------------------------------------------------ Pausa de pedidos (RF-100)

export const PAUSE_DURATIONS: readonly PauseMinutes[] = [10, 20, 30, 60];
export const PAUSE_REASON_MAX_LENGTH = 80;
const PAUSE_TIME_ZONE = 'America/Guayaquil';

export interface PauseValidationErrors {
  minutos?: string;
  motivo?: string;
}

/** Verifica si la duración corresponde a una opción admitida (10, 20, 30 o 60 min). */
export function isValidPauseMinutes(value: unknown): value is PauseMinutes {
  return typeof value === 'number' && (PAUSE_DURATIONS as readonly number[]).includes(value);
}

/** Valida el motivo opcional de la pausa (máximo 80 caracteres). */
export function validatePauseReason(raw: string): string | undefined {
  return raw.trim().length > PAUSE_REASON_MAX_LENGTH
    ? `El motivo no puede superar los ${PAUSE_REASON_MAX_LENGTH} caracteres.`
    : undefined;
}

/** Valida duración y motivo antes de pausar pedidos de una sucursal (RF-100). */
export function validatePauseInput(minutos: unknown, motivo: string): PauseValidationErrors {
  const errors: PauseValidationErrors = {};
  if (!isValidPauseMinutes(minutos)) {
    errors.minutos = 'Elige una duración de 10, 20, 30 o 60 minutos.';
  }
  const reasonError = validatePauseReason(motivo);
  if (reasonError) errors.motivo = reasonError;
  return errors;
}

/** Indica si `pausada_hasta` representa una pausa vigente respecto a `now` (ms). */
export function isBranchPaused(
  pausadaHasta: string | null | undefined,
  now = Date.now(),
): boolean {
  if (!pausadaHasta) return false;
  const until = Date.parse(pausadaHasta);
  return Number.isFinite(until) && until > now;
}

/** Hora `HH:MM` (America/Guayaquil, es-EC) de una pausa vigente, o `null` si ya venció o no existe. */
export function formatPauseTime(
  pausadaHasta: string | null | undefined,
  now = Date.now(),
): string | null {
  if (!isBranchPaused(pausadaHasta, now)) return null;
  return new Intl.DateTimeFormat('es-EC', {
    timeZone: PAUSE_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(pausadaHasta!));
}

/** Etiqueta para la tabla de sucursales: «Pausada hasta HH:MM» o `null` si no aplica. */
export function formatBranchPauseLabel(
  pausadaHasta: string | null | undefined,
  now = Date.now(),
): string | null {
  const time = formatPauseTime(pausadaHasta, now);
  return time ? `Pausada hasta ${time}` : null;
}

/** Aviso para el tablero de pedidos: «Pedidos pausados hasta HH:MM» o `null` si no aplica. */
export function formatOrdersPausedNotice(
  pausadaHasta: string | null | undefined,
  now = Date.now(),
): string | null {
  const time = formatPauseTime(pausadaHasta, now);
  return time ? `Pedidos pausados hasta ${time}` : null;
}
