import { METHOD_LABELS, ORDER_STATUS_LABELS, personName } from '../orders/order-rules';
import { Order, OrderStatus, Payment, PaymentMethod } from '../orders/orders-api';

/**
 * Reglas puras del historial de pedidos y pagos (RF-24, RF-34, RN-13):
 * cruce pedido-pago, filtros en cliente, totales del filtro y paginación.
 */

export type HistoryStatusFilter = OrderStatus | 'todos';
export type HistoryPaymentMethodFilter = PaymentMethod | 'sin_pago' | 'todos';

export interface HistoryEntry {
  readonly order: Order;
  readonly payment: Payment | undefined;
}

export interface HistoryFilters {
  readonly from: string;
  readonly to: string;
  readonly status: HistoryStatusFilter;
  readonly paymentMethod: HistoryPaymentMethodFilter;
  readonly text: string;
  readonly branchId?: number;
}

export interface HistorySummary {
  readonly count: number;
  readonly ordersTotal: number;
  readonly approvedRevenue: number;
  readonly approvedCount: number;
  readonly cancelledCount: number;
  readonly refundedCount: number;
  readonly refundedTotal: number;
}

export interface HistoryPageSlice {
  readonly items: readonly HistoryEntry[];
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly totalPages: number;
  readonly start: number;
  readonly end: number;
}

export const DEFAULT_HISTORY_PAGE_SIZE = 20;

export const HISTORY_STATUS_OPTIONS: readonly { value: HistoryStatusFilter; label: string }[] = [
  { value: 'todos', label: 'Todos los estados' },
  { value: 'solicitado', label: ORDER_STATUS_LABELS.solicitado },
  { value: 'confirmado', label: ORDER_STATUS_LABELS.confirmado },
  { value: 'en preparación', label: ORDER_STATUS_LABELS['en preparación'] },
  { value: 'listo', label: ORDER_STATUS_LABELS.listo },
  { value: 'en camino', label: ORDER_STATUS_LABELS['en camino'] },
  { value: 'entregado', label: ORDER_STATUS_LABELS.entregado },
  { value: 'cancelado', label: ORDER_STATUS_LABELS.cancelado },
];

export const HISTORY_PAYMENT_METHOD_OPTIONS: readonly {
  value: HistoryPaymentMethodFilter;
  label: string;
}[] = [
  { value: 'todos', label: 'Todos los métodos' },
  { value: 'efectivo', label: METHOD_LABELS.efectivo },
  { value: 'tarjeta', label: METHOD_LABELS.tarjeta },
  { value: 'transferencia', label: METHOD_LABELS.transferencia },
  { value: 'sin_pago', label: 'Sin pago registrado' },
];

export function emptyHistoryFilters(): HistoryFilters {
  return {
    from: '',
    to: '',
    status: 'todos',
    paymentMethod: 'todos',
    text: '',
    branchId: undefined,
  };
}

/** Valida que el rango de fechas sea coherente (`from <= to`). */
export function validateHistoryDateRange(from: string, to: string): string | undefined {
  if (from && to && from > to) {
    return 'La fecha "Desde" no puede ser posterior a "Hasta".';
  }
  return undefined;
}

/** Une pedidos y pagos por `pedido_id` y ordena del más reciente al más antiguo. */
export function joinOrdersWithPayments(
  orders: readonly Order[],
  payments: readonly Payment[],
): HistoryEntry[] {
  const byOrder = new Map(payments.map((p) => [p.pedido_id, p]));
  return [...orders]
    .sort((a, b) => {
      const dateCmp = b.fecha.localeCompare(a.fecha);
      if (dateCmp !== 0) return dateCmp;
      const timeCmp = b.hora.localeCompare(a.hora);
      if (timeCmp !== 0) return timeCmp;
      return b.id - a.id;
    })
    .map((order) => ({ order, payment: byOrder.get(order.id) }));
}

/** Aplica todos los filtros activos sobre el historial (fechas, estado, método, texto y sucursal). */
export function filterHistory(
  entries: readonly HistoryEntry[],
  filters: HistoryFilters,
): HistoryEntry[] {
  const query = normalizeText(filters.text);
  const numericQuery = query.startsWith('#') ? query.slice(1) : query;

  return entries.filter(({ order, payment }) => {
    if (filters.branchId !== undefined && order.sucursal_id !== filters.branchId) return false;
    if (filters.from && order.fecha < filters.from) return false;
    if (filters.to && order.fecha > filters.to) return false;
    if (filters.status !== 'todos' && order.estado !== filters.status) return false;

    if (filters.paymentMethod === 'sin_pago') {
      if (payment) return false;
    } else if (filters.paymentMethod !== 'todos') {
      if (payment?.metodo_pago !== filters.paymentMethod) return false;
    }

    if (query) {
      const idStr = String(order.id);
      const clientText = normalizeText(formatHistoryClient(order));
      const identText = normalizeText(order.cliente?.identificacion ?? '');
      const tableText = normalizeText(order.mesa?.nombre ?? '');
      const refText = normalizeText(payment?.numero_referencia ?? '');
      const matchesId =
        numericQuery.length > 0 && (idStr === numericQuery || idStr.includes(numericQuery));
      const matchesText =
        clientText.includes(query) ||
        identText.includes(query) ||
        tableText.includes(query) ||
        refText.includes(query);
      if (!matchesId && !matchesText) return false;
    }

    return true;
  });
}

/** Resume el conjunto filtrado: pedidos, total vigente, ingresos aprobados, cancelados y reembolsos. */
export function summarizeHistory(entries: readonly HistoryEntry[]): HistorySummary {
  let ordersTotal = 0;
  let approvedRevenue = 0;
  let approvedCount = 0;
  let cancelledCount = 0;
  let refundedCount = 0;
  let refundedTotal = 0;

  for (const { order, payment } of entries) {
    if (order.estado === 'cancelado') {
      cancelledCount += 1;
    } else {
      ordersTotal += Number(order.valor_total) || 0;
    }

    if (payment?.estado === 'aprobado') {
      approvedCount += 1;
      approvedRevenue += Number(payment.valor) || 0;
    } else if (payment?.estado === 'reembolsado') {
      refundedCount += 1;
      refundedTotal += Number(payment.valor) || 0;
    }
  }

  return {
    count: entries.length,
    ordersTotal: round2(ordersTotal),
    approvedRevenue: round2(approvedRevenue),
    approvedCount,
    cancelledCount,
    refundedCount,
    refundedTotal: round2(refundedTotal),
  };
}

/** Pagina la lista filtrada devolviendo el segmento de la página solicitada. */
export function paginateHistory(
  entries: readonly HistoryEntry[],
  page: number,
  pageSize = DEFAULT_HISTORY_PAGE_SIZE,
): HistoryPageSlice {
  const safeSize = Math.max(1, Math.floor(pageSize));
  const totalItems = entries.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, Math.floor(page)), totalPages);
  const startIndex = (safePage - 1) * safeSize;
  const items = entries.slice(startIndex, startIndex + safeSize);

  return {
    items,
    page: safePage,
    pageSize: safeSize,
    totalItems,
    totalPages,
    start: totalItems === 0 ? 0 : startIndex + 1,
    end: startIndex + items.length,
  };
}

/** Indica si hay algún filtro de contenido activo (excluyendo la sucursal del contexto). */
export function hasActiveHistoryFilters(filters: HistoryFilters): boolean {
  return Boolean(
    filters.from ||
    filters.to ||
    filters.status !== 'todos' ||
    filters.paymentMethod !== 'todos' ||
    filters.text.trim(),
  );
}

/** Nombre legible del cliente para la tabla y búsqueda. */
export function formatHistoryClient(order: Order): string {
  if (order.cliente?.es_consumidor_final) return 'Consumidor final';
  return personName(order.cliente) || `Cliente #${order.cliente_id}`;
}

function normalizeText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
