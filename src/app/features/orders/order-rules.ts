import { Action, can, CARGO_REPARTIDOR, roleOfCargo, RoleSubject } from '../../core/auth/roles';
import {
  Modality,
  Order,
  OrderLine,
  OrderStatus,
  OrderUpdate,
  Payment,
  PaymentMethod,
  PaymentStatus,
} from './orders-api';

/**
 * Reglas del tablero, puras y probadas. Reflejan las de la API (RN-01 a RN-04,
 * RN-10, RN-14, RN-40, RN-89 a RN-93): el panel solo ofrece lo que el backend va a aceptar.
 */

export const ACTIVE_STATUSES: readonly OrderStatus[] = [
  'solicitado',
  'confirmado',
  'en preparación',
  'listo',
  'en camino',
];
export const FINAL_STATUSES: readonly OrderStatus[] = ['entregado', 'cancelado'];

export const STATUS_LABELS: Record<OrderStatus, string> = {
  solicitado: 'Solicitados',
  confirmado: 'Confirmados',
  'en preparación': 'En preparación',
  listo: 'Listos',
  'en camino': 'En camino',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
};

/** Etiquetas en singular de cada estado para filas, filtros y detalle del pedido. */
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  solicitado: 'Solicitado',
  confirmado: 'Confirmado',
  'en preparación': 'En preparación',
  listo: 'Listo',
  'en camino': 'En camino',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
};

/** Etiquetas legibles por modalidad de pedido. */
export const MODALITY_LABELS: Record<Modality, string> = {
  presencial: 'Presencial',
  'en línea': 'En línea',
  domicilio: 'Domicilio',
};

/** Aviso de privacidad obligatorio para pedidos a domicilio en el panel (RN-93). */
export const DELIVERY_ADDRESS_PRIVACY_NOTE = 'La dirección solo la ve el repartidor asignado';

export type OrderStatusTone = 'activo' | 'en-camino' | 'entregado' | 'cancelado';

/** Tono visual canónico para badges/píldoras de estado (siempre acompañado de texto). */
export function orderStatusTone(status: OrderStatus): OrderStatusTone {
  if (status === 'cancelado') return 'cancelado';
  if (status === 'entregado') return 'entregado';
  if (status === 'en camino') return 'en-camino';
  return 'activo';
}

export const PAYMENT_LABELS: Record<PaymentStatus | 'none', string> = {
  none: 'Sin pago',
  pendiente: 'Pago pendiente',
  aprobado: 'Pagado',
  rechazado: 'Pago rechazado',
  reembolsado: 'Reembolsado',
};

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
};

export function isFinal(status: OrderStatus): boolean {
  return FINAL_STATUSES.includes(status);
}

export interface StatusAction {
  readonly label: string;
  readonly to: OrderStatus;
  readonly permission: Action;
}

/**
 * Tabla declarativa de transiciones posibles desde cada estado (OCP: un estado o
 * transición nueva es una entrada en la tabla, sin `if`/`switch` por rol ni estado).
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly StatusAction[]> = {
  solicitado: [
    { label: 'Confirmar', to: 'confirmado', permission: 'orders.update' },
    { label: 'Pasar a preparación', to: 'en preparación', permission: 'orders.update' },
  ],
  confirmado: [{ label: 'Iniciar preparación', to: 'en preparación', permission: 'orders.update' }],
  'en preparación': [{ label: 'Marcar listo', to: 'listo', permission: 'orders.update' }],
  listo: [{ label: 'Marcar entregado', to: 'entregado', permission: 'orders.deliver' }],
  'en camino': [],
  entregado: [],
  cancelado: [],
};

/** Avances posibles desde cada estado (sin cancelar), en el orden en que se ofrecen. */
export function nextActions(status: OrderStatus): readonly StatusAction[] {
  return ORDER_TRANSITIONS[status];
}

/** Acciones de avance disponibles para `user` según su permiso (RN-40). */
export function actionsFor(status: OrderStatus, user: RoleSubject): StatusAction[] {
  return ORDER_TRANSITIONS[status].filter((action) => can(user, action.permission));
}

/** Indica si el pedido corresponde a envío a domicilio. */
export function isDeliveryOrder(order: Pick<Order, 'modalidad'>): boolean {
  return order.modalidad === 'domicilio';
}

/**
 * Indica si `user` puede usar la entrega sin código en `order` (RF-98, M14):
 * - Exige permiso de admin (`orders.deliverWithoutCode`) y `codigo_bloqueado === true`.
 * - En `domicilio`, además exige estado `'en camino'` y pago aprobado.
 */
export function canDeliverWithoutCode(
  order: Pick<Order, 'modalidad' | 'estado'> & Partial<Pick<Order, 'codigo_bloqueado'>>,
  payment: Pick<Payment, 'estado'> | undefined,
  user: RoleSubject | null | undefined,
): boolean {
  if (!can(user, 'orders.deliverWithoutCode') || !isPickupCodeLocked(order)) return false;
  if (order.modalidad === 'domicilio') {
    return order.estado === 'en camino' && payment?.estado === 'aprobado';
  }
  return order.estado === 'listo';
}

/**
 * Acciones de avance permitidas en el panel para un pedido concreto (RN-40, M14).
 * - Un pedido a domicilio `listo` NO ofrece "Marcar entregado" (lo toma el repartidor en la app).
 * - Un pedido a domicilio `en camino` solo ofrece "Entregar sin código" al admin si tiene
 *   `codigo_bloqueado` y pago aprobado.
 */
export function actionsForOrder(
  order: Pick<Order, 'modalidad' | 'estado'> & Partial<Pick<Order, 'codigo_bloqueado'>>,
  user: RoleSubject,
  payment?: Pick<Payment, 'estado'>,
): StatusAction[] {
  if (order.modalidad === 'domicilio') {
    if (order.estado === 'listo') return [];
    if (order.estado === 'en camino') {
      return canDeliverWithoutCode(order, payment, user)
        ? [
            {
              label: 'Entregar sin código',
              to: 'entregado',
              permission: 'orders.deliverWithoutCode',
            },
          ]
        : [];
    }
  }
  return actionsFor(order.estado, user);
}

/** Indica si `user` puede cancelar `order`: en `'en camino'` solo admin; nunca en finales (M14). */
export function canCancelOrder(
  order: Pick<Order, 'estado'>,
  user: RoleSubject | null | undefined,
): boolean {
  if (isFinal(order.estado)) return false;
  if (order.estado === 'en camino') return can(user, 'orders.cancelInTransit');
  return can(user, 'orders.cancel');
}

/**
 * Cambios que se envían al avanzar. Desde confirmado el pedido necesita
 * responsable (RN-02): si no tiene y el usuario puede actualizar pedidos,
 * queda quien lo avanza. Quien solo puede entregar (mesero, RN-40) envía
 * únicamente `{ estado }`. Al pasar a preparación, un cocinero sin preparador
 * asignado queda como preparador.
 */
export function advanceChanges(
  order: Order,
  to: OrderStatus,
  me: { id: number } & RoleSubject,
  pickupCode?: string,
): OrderUpdate {
  const changes: OrderUpdate = { estado: to };
  if (to !== 'cancelado' && order.empleado_id === null && can(me, 'orders.update')) {
    changes.empleado_id = me.id;
  }
  if (
    to === 'en preparación' &&
    order.empleado_preparacion_id === null &&
    can(me, 'orders.prepare')
  ) {
    changes.empleado_preparacion_id = me.id;
  }
  if (pickupCode !== undefined) {
    changes.codigo_retiro = pickupCode;
  }
  return changes;
}

/** RF-102: pedido solicitado que el sistema ya avisó como demorado (sin confirmar). */
export function estaDemorado(
  order: Pick<Order, 'estado'> & Partial<Pick<Order, 'aviso_demora_en'>>,
): boolean {
  return order.estado === 'solicitado' && !!order.aviso_demora_en;
}

/** Código de retiro de 4 dígitos exigido al entregar pedidos en línea (RF-98). */
export const PICKUP_CODE_PATTERN = /^\d{4}$/;

/** Indica si el cambio de estado exige pedir código de retiro al cliente (RF-98, M14). */
export function requiresPickupCode(
  order: Pick<Order, 'modalidad'> & Partial<Pick<Order, 'requiere_codigo'>>,
  to: OrderStatus,
): boolean {
  if (to !== 'entregado') return false;
  return (
    order.requiere_codigo ?? (order.modalidad === 'en línea' || order.modalidad === 'domicilio')
  );
}

/** El código de retiro agotó sus intentos y no se puede volver a probar. */
export function isPickupCodeLocked(order: Partial<Pick<Order, 'codigo_bloqueado'>>): boolean {
  return order.codigo_bloqueado === true;
}

/** Cambios para entregar sin código un pedido bloqueado (solo admin). */
export function deliverWithoutCodeChanges(
  order: Order,
  me: { id: number } & RoleSubject,
): OrderUpdate {
  return { ...advanceChanges(order, 'entregado', me), entrega_sin_codigo: true };
}

/** Conserva solo dígitos del código de retiro, hasta 4 caracteres. */
export function sanitizePickupCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 4);
}

/** Valida que el código de retiro tenga exactamente 4 dígitos. */
export function validatePickupCode(code: string): string | undefined {
  return PICKUP_CODE_PATTERN.test(code.trim())
    ? undefined
    : 'Ingresa el código de 4 dígitos del cliente.';
}

/**
 * Devuelve los pedidos nuevos en estado `'solicitado'` cuyos `id` no estaban en `seenIds` (RF-101).
 * Si `seenIds` es `null` (primera carga), devuelve vacío para ignorar pedidos ya existentes.
 */
export function findNewRequestedOrders(
  orders: readonly Order[],
  seenIds: ReadonlySet<number> | null,
): Order[] {
  if (seenIds === null) return [];
  return orders.filter((o) => o.estado === 'solicitado' && !seenIds.has(o.id));
}

/** Acumula en el conjunto los IDs de los pedidos recibidos. */
export function mergeSeenOrderIds(
  previous: ReadonlySet<number> | null,
  orders: readonly Pick<Order, 'id'>[],
): Set<number> {
  const next = new Set(previous ?? []);
  for (const o of orders) next.add(o.id);
  return next;
}

/** Texto del aviso visual cuando llegan pedidos nuevos en `'solicitado'` (RF-101). */
export function formatNewOrdersNotice(orders: readonly Pick<Order, 'id'>[]): string {
  if (orders.length === 0) return '';
  if (orders.length === 1) return `Nuevo pedido #${orders[0].id}`;
  return `${orders.length} pedidos nuevos (${orders.map((o) => `#${o.id}`).join(', ')})`;
}

/**
 * Se cobra en caja desde confirmado, nunca cancelado ni en camino (en domicilio el repartidor
 * cobra en efectivo al entregar si falta el pago), si no hay pago aprobado o reembolsado (RN-10, M14).
 */
export function isOrderChargeable(order: Order, payment: Payment | undefined): boolean {
  if (
    order.estado === 'solicitado' ||
    order.estado === 'cancelado' ||
    order.estado === 'en camino'
  ) {
    return false;
  }
  if (order.modalidad === 'domicilio' && order.estado === 'entregado') return false;
  return !payment || payment.estado === 'pendiente' || payment.estado === 'rechazado';
}

/** RN-14: con tarjeta o transferencia el panel exige número de referencia. */
export function referenceRequired(method: PaymentMethod): boolean {
  return method !== 'efectivo';
}

/** Fecha de hoy (AAAA-MM-DD) en la zona del restaurante. */
export function todayIn(timeZone = 'America/Guayaquil', now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Minutos desde que se creó el pedido. */
export function elapsedMinutes(order: Order, now: number): number {
  const created = Date.parse(order.createdAt);
  if (Number.isNaN(created)) return 0;
  return Math.max(0, Math.floor((now - created) / 60000));
}

export function formatElapsed(minutes: number): string {
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours >= 24) return `${Math.floor(hours / 24)} d`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** Urgencia de un pedido en curso según su espera. */
export function urgency(minutes: number): 'normal' | 'warning' | 'danger' {
  if (minutes >= 40) return 'danger';
  if (minutes >= 20) return 'warning';
  return 'normal';
}

const PICKUP_ZONE = 'America/Guayaquil';

/** Momento (ms) que ordena un pedido en cola: su hora de retiro o, sin ella, cuándo se creó. */
export function pickupSortKey(order: Pick<Order, 'hora_retiro' | 'createdAt'>): number {
  const pickup = order.hora_retiro ? Date.parse(order.hora_retiro) : NaN;
  if (!Number.isNaN(pickup)) return pickup;
  const created = Date.parse(order.createdAt);
  return Number.isNaN(created) ? 0 : created;
}

/** Orden de la cola de pedidos activos: COALESCE(hora_retiro, creación) ascendente. */
export function compareByPickup(
  a: Pick<Order, 'id' | 'hora_retiro' | 'createdAt'>,
  b: Pick<Order, 'id' | 'hora_retiro' | 'createdAt'>,
): number {
  return pickupSortKey(a) - pickupSortKey(b) || a.id - b.id;
}

/** «Lo antes posible», «Hoy 13:30», «Mañana 09:00» o «lun. 14 dic., 09:00» (hora de Guayaquil). */
export function formatPickup(pickup: string | null | undefined, now = new Date()): string {
  const at = pickup ? new Date(pickup) : undefined;
  if (!at || Number.isNaN(at.getTime())) return 'Lo antes posible';
  const time = new Intl.DateTimeFormat('es-EC', {
    timeZone: PICKUP_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(at);
  const day = todayIn(PICKUP_ZONE, at);
  if (day === todayIn(PICKUP_ZONE, now)) return `Hoy ${time}`;
  if (day === todayIn(PICKUP_ZONE, new Date(now.getTime() + 86_400_000))) return `Mañana ${time}`;
  const date = new Intl.DateTimeFormat('es-EC', {
    timeZone: PICKUP_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(at);
  return `${date}, ${time}`;
}

/** Nota del producto lista para mostrar, o `undefined` si no hay. */
export function lineNote(line: Pick<OrderLine, 'nota'>): string | undefined {
  const note = line.nota?.trim();
  return note ? note : undefined;
}

export function personName(
  person: { nombres?: string; apellidos?: string } | null | undefined,
): string {
  if (!person) return '';
  return [person.nombres, person.apellidos].filter(Boolean).join(' ');
}

export function formatMoney(value: number): string {
  return new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(value);
}

/** Costo de envío congelado en el pedido (0 si no aplica). */
export function deliveryCost(order: Partial<Pick<Order, 'costo_envio'>>): number {
  const value = Number(order.costo_envio ?? 0);
  return Number.isFinite(value) ? Math.round((value + Number.EPSILON) * 100) / 100 : 0;
}

/** Subtotal de productos del pedido (sin costo de envío, RN-90). */
export function orderProductsSubtotal(
  order: Pick<Order, 'detalles' | 'valor_total'> & Partial<Pick<Order, 'costo_envio'>>,
): number {
  if (order.detalles.length > 0) {
    const sum = order.detalles.reduce((acc, line) => acc + (Number(line.subtotal) || 0), 0);
    return Math.round((sum + Number.EPSILON) * 100) / 100;
  }
  const diff = (Number(order.valor_total) || 0) - deliveryCost(order);
  return Math.max(0, Math.round((diff + Number.EPSILON) * 100) / 100);
}

/** Formatea la distancia en km (`2,4 km`) o `—` si no está registrada. */
export function formatDistanceKm(distanceKm: number | string | null | undefined): string {
  if (distanceKm === null || distanceKm === undefined || distanceKm === '') return '—';
  const value = Number(distanceKm);
  if (!Number.isFinite(value) || value < 0) return '—';
  const formatted = new Intl.NumberFormat('es-EC', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
  return `${formatted} km`;
}

export interface CourierCandidate {
  readonly id: number;
  readonly nombres: string;
  readonly apellidos: string;
  readonly cargo: string | null;
  readonly sucursal_id: number | null;
}

/** Nombre visible del repartidor asignado al pedido, o cadena vacía si no tiene. */
export function courierDisplayName(
  order: Partial<Pick<Order, 'repartidor' | 'repartidor_id'>>,
  couriers: readonly Pick<CourierCandidate, 'id' | 'nombres' | 'apellidos'>[] = [],
): string {
  const fromOrder = personName(order.repartidor);
  if (fromOrder) return fromOrder;
  if (order.repartidor_id != null) {
    const match = couriers.find((c) => c.id === order.repartidor_id);
    if (match) return personName(match);
    return `Repartidor #${order.repartidor_id}`;
  }
  return '';
}

/** Indica si `user` (solo admin) puede asignar o reasignar repartidor en este pedido (M14). */
export function canAssignCourier(
  order: Pick<Order, 'modalidad' | 'estado'>,
  user: RoleSubject | null | undefined,
): boolean {
  return (
    order.modalidad === 'domicilio' &&
    (order.estado === 'listo' || order.estado === 'en camino') &&
    can(user, 'orders.assignCourier')
  );
}

/** Indica si `user` (solo admin) puede liberar al repartidor: solo en `listo` con repartidor asignado. */
export function canReleaseCourier(
  order: Pick<Order, 'modalidad' | 'estado'> & Partial<Pick<Order, 'repartidor_id'>>,
  user: RoleSubject | null | undefined,
): boolean {
  return canAssignCourier(order, user) && order.estado === 'listo' && order.repartidor_id != null;
}

/** Filtra y ordena los empleados con cargo `repartidor` pertenecientes a la sucursal del pedido. */
export function couriersForBranch<T extends CourierCandidate>(
  employees: readonly T[],
  branchId: number,
): T[] {
  return employees
    .filter((e) => roleOfCargo(e.cargo) === CARGO_REPARTIDOR && e.sucursal_id === branchId)
    .sort((a, b) => {
      const last = a.apellidos.localeCompare(b.apellidos, 'es');
      return last !== 0 ? last : a.nombres.localeCompare(b.nombres, 'es');
    });
}
