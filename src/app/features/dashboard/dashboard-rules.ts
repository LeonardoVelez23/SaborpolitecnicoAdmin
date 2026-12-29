import { MODALITY_LABELS, ORDER_STATUS_LABELS, todayIn } from '../orders/order-rules';
import { Order, OrderStatus, Payment } from '../orders/orders-api';
import { DashboardStats, DateRange, ModalityDistribution, PopularProduct } from './dashboard-api';

/**
 * Reglas puras del dashboard (RF-29 a RF-33, RF-41, RN-13, RN-38):
 * periodos, ticket promedio, distribución por estado/modalidad, serie diaria
 * y estadísticas por sucursal cuando `GET /pedidos/stats` no recibe `sucursal_id`.
 */

export type DashboardPeriod = 'today' | '7d' | 'month' | 'all' | 'custom';
export type ChartMetric = 'orders' | 'revenue';

export interface PeriodOption {
  readonly value: Exclude<DashboardPeriod, 'custom'>;
  readonly label: string;
}

export const PERIOD_OPTIONS: readonly PeriodOption[] = [
  { value: 'today', label: 'Hoy' },
  { value: '7d', label: 'Últimos 7 días' },
  { value: 'month', label: 'Este mes' },
  { value: 'all', label: 'Todo' },
];

export const ORDER_STATUS_ORDER: readonly OrderStatus[] = [
  'solicitado',
  'confirmado',
  'en preparación',
  'listo',
  'en camino',
  'entregado',
  'cancelado',
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DENSE_DAYS = 31;
const SHORT_MONTHS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

export interface AverageTicketResult {
  readonly value: number | null;
  readonly note: string;
}

export interface StatusBreakdownItem {
  readonly status: OrderStatus;
  readonly label: string;
  readonly count: number;
  readonly percentage: number;
}

export interface ModalityBreakdownItem {
  readonly key: 'presencial' | 'en línea' | 'domicilio' | 'desconocida';
  readonly label: string;
  readonly count: number;
  readonly percentage: number;
}

export interface DailyPoint {
  readonly date: string;
  readonly label: string;
  readonly orders: number;
  readonly revenue: number;
  readonly cancelled: number;
}

export interface ChartBar {
  readonly date: string;
  readonly label: string;
  readonly value: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly showAxisLabel: boolean;
}

export interface DailyChartModel {
  readonly viewWidth: number;
  readonly viewHeight: number;
  readonly plotBottom: number;
  readonly maxValue: number;
  readonly bars: readonly ChartBar[];
}

/** Desplaza una fecha ISO `YYYY-MM-DD` en `days` días calendario (aritmética UTC sin saltos de DST). */
export function shiftIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Diferencia en días entre dos fechas ISO (`end - start`). */
export function diffIsoDays(start: string, end: string): number {
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.round((endMs - startMs) / 86_400_000);
}

/** Convierte el periodo elegido al rango `{ desde?, hasta? }` en la zona horaria del restaurante. */
export function resolvePeriodRange(
  period: DashboardPeriod,
  now = new Date(),
  custom: DateRange = {},
  timeZone = 'America/Guayaquil',
): DateRange {
  const today = todayIn(timeZone, now);
  switch (period) {
    case 'today':
      return { desde: today, hasta: today };
    case '7d':
      return { desde: shiftIsoDate(today, -6), hasta: today };
    case 'month':
      return { desde: `${today.slice(0, 8)}01`, hasta: today };
    case 'all':
      return {};
    case 'custom':
      return {
        ...(custom.desde ? { desde: custom.desde } : {}),
        ...(custom.hasta ? { hasta: custom.hasta } : {}),
      };
  }
}

/** Valida formato `YYYY-MM-DD` y que `desde <= hasta` cuando ambos están presentes. */
export function validateDateRange(range: DateRange): string | undefined {
  if (range.desde && !ISO_DATE_RE.test(range.desde)) {
    return 'La fecha "Desde" debe tener formato AAAA-MM-DD.';
  }
  if (range.hasta && !ISO_DATE_RE.test(range.hasta)) {
    return 'La fecha "Hasta" debe tener formato AAAA-MM-DD.';
  }
  if (range.desde && range.hasta && range.desde > range.hasta) {
    return 'La fecha "Desde" no puede ser posterior a "Hasta".';
  }
  return undefined;
}

export function isOrderInRange(order: Pick<Order, 'fecha'>, range: DateRange): boolean {
  if (range.desde && order.fecha < range.desde) return false;
  if (range.hasta && order.fecha > range.hasta) return false;
  return true;
}

/** Cuenta cuántos pedidos en el alcance y rango tienen pago `aprobado` (RN-13). */
export function countApprovedPaymentsInScope(
  orders: readonly Order[],
  payments: readonly Payment[],
  range: DateRange,
  branchId?: number,
): number {
  const paymentByOrder = new Map(payments.map((p) => [p.pedido_id, p]));
  let count = 0;
  for (const order of orders) {
    if (branchId !== undefined && order.sucursal_id !== branchId) continue;
    if (!isOrderInRange(order, range)) continue;
    if (paymentByOrder.get(order.id)?.estado === 'aprobado') count += 1;
  }
  return count;
}

/**
 * Calcula el ticket promedio a partir de los ingresos aprobados.
 * Prioriza el número real de pagos aprobados; si no se dispone de pagos (p. ej. sin permiso o
 * respuesta vacía con ingresos del servidor), divide entre los pedidos no cancelados.
 */
export function computeAverageTicket(
  stats: DashboardStats,
  approvedPaymentsCount?: number,
): AverageTicketResult {
  const revenue = round2(stats.totalRevenue);
  if (approvedPaymentsCount !== undefined && approvedPaymentsCount > 0) {
    return {
      value: round2(revenue / approvedPaymentsCount),
      note: `Sobre ${approvedPaymentsCount} ${approvedPaymentsCount === 1 ? 'pago aprobado' : 'pagos aprobados'}`,
    };
  }
  const cancelled = stats.orderStatusDistribution.cancelado ?? 0;
  const activeOrders = Math.max(0, stats.totalOrders - cancelled);
  if (revenue > 0 && activeOrders > 0) {
    return {
      value: round2(revenue / activeOrders),
      note: `Sobre ${activeOrders} ${activeOrders === 1 ? 'pedido no cancelado' : 'pedidos no cancelados'}`,
    };
  }
  return {
    value: null,
    note: 'Sin pagos aprobados en el periodo',
  };
}

/**
 * Calcula las mismas métricas de `GET /pedidos/stats` filtradas por sucursal (RF-41, RN-13, RN-38),
 * usado cuando un usuario multi-sucursal elige una sucursal concreta.
 */
export function computeStatsForScope(
  orders: readonly Order[],
  payments: readonly Payment[],
  range: DateRange,
  branchId?: number,
): DashboardStats {
  const paymentByOrder = new Map(payments.map((p) => [p.pedido_id, p]));
  const branchOrders =
    branchId !== undefined ? orders.filter((o) => o.sucursal_id === branchId) : orders;

  const uniqueClients = new Set<number>();
  for (const order of branchOrders) {
    if (!order.cliente?.es_consumidor_final) {
      uniqueClients.add(order.cliente_id);
    }
  }

  const periodOrders = branchOrders.filter((o) => isOrderInRange(o, range));
  const statusCounts: Record<OrderStatus, number> = {
    solicitado: 0,
    confirmado: 0,
    'en preparación': 0,
    listo: 0,
    'en camino': 0,
    entregado: 0,
    cancelado: 0,
  };
  let presencial = 0;
  let enLinea = 0;
  let domicilio = 0;
  let desconocida = 0;
  let totalRevenue = 0;

  const productTotals = new Map<
    number,
    { id: number; nombre: string; precio: number; totalVendido: number }
  >();

  for (const order of periodOrders) {
    statusCounts[order.estado] = (statusCounts[order.estado] ?? 0) + 1;
    if (order.modalidad === 'presencial') presencial += 1;
    else if (order.modalidad === 'en línea') enLinea += 1;
    else if (order.modalidad === 'domicilio') domicilio += 1;
    else desconocida += 1;

    const payment = paymentByOrder.get(order.id);
    if (payment?.estado === 'aprobado') {
      totalRevenue += Number(payment.valor) || 0;
    }

    if (order.estado !== 'cancelado') {
      for (const line of order.detalles ?? []) {
        const existing = productTotals.get(line.producto_id);
        if (existing) {
          existing.totalVendido += line.cantidad;
        } else {
          productTotals.set(line.producto_id, {
            id: line.producto_id,
            nombre: line.producto?.nombre ?? `Producto #${line.producto_id}`,
            precio: Number(line.precio_unitario) || 0,
            totalVendido: line.cantidad,
          });
        }
      }
    }
  }

  const popularProducts: PopularProduct[] = [...productTotals.values()]
    .sort((a, b) => b.totalVendido - a.totalVendido || a.nombre.localeCompare(b.nombre, 'es'))
    .slice(0, 5);

  const modalityDistribution: ModalityDistribution = {
    presencial,
    'en línea': enLinea,
    domicilio,
    ...(desconocida > 0 ? { desconocida } : {}),
  };

  return {
    totalOrders: periodOrders.length,
    totalRevenue: round2(totalRevenue),
    totalClients: uniqueClients.size,
    orderStatusDistribution: statusCounts,
    modalityDistribution,
    popularProducts,
  };
}

/** Construye el desglose de los 7 estados en orden canónico con su porcentaje. */
export function buildStatusBreakdown(
  distribution: Partial<Record<OrderStatus, number>> | undefined,
  totalOrders: number,
): StatusBreakdownItem[] {
  return ORDER_STATUS_ORDER.map((status) => {
    const count = distribution?.[status] ?? 0;
    return {
      status,
      label: ORDER_STATUS_LABELS[status],
      count,
      percentage: totalOrders > 0 ? Math.round((count / totalOrders) * 100) : 0,
    };
  });
}

/** Construye el desglose por modalidad, contando domicilio aparte (RF-31, M14). */
export function buildModalityBreakdown(
  distribution: ModalityDistribution | undefined,
  totalOrders: number,
): ModalityBreakdownItem[] {
  const presencial = distribution?.presencial ?? 0;
  const online = distribution?.['en línea'] ?? 0;
  const delivery = distribution?.domicilio ?? 0;
  const unknown = distribution?.desconocida ?? 0;
  const items: ModalityBreakdownItem[] = [
    {
      key: 'presencial',
      label: MODALITY_LABELS.presencial,
      count: presencial,
      percentage: totalOrders > 0 ? Math.round((presencial / totalOrders) * 100) : 0,
    },
    {
      key: 'en línea',
      label: MODALITY_LABELS['en línea'],
      count: online,
      percentage: totalOrders > 0 ? Math.round((online / totalOrders) * 100) : 0,
    },
    {
      key: 'domicilio',
      label: MODALITY_LABELS.domicilio,
      count: delivery,
      percentage: totalOrders > 0 ? Math.round((delivery / totalOrders) * 100) : 0,
    },
  ];
  if (unknown > 0) {
    items.push({
      key: 'desconocida',
      label: 'Otra',
      count: unknown,
      percentage: totalOrders > 0 ? Math.round((unknown / totalOrders) * 100) : 0,
    });
  }
  return items;
}

/**
 * Construye la serie diaria de pedidos e ingresos aprobados (RN-13) para el gráfico y su tabla.
 * Si el rango es acotado (≤ 31 días), incluye todos los días del calendario aunque tengan 0 pedidos.
 */
export function buildDailySeries(
  orders: readonly Order[],
  payments: readonly Payment[],
  range: DateRange,
  branchId?: number,
): DailyPoint[] {
  const paymentByOrder = new Map(payments.map((p) => [p.pedido_id, p]));
  const buckets = new Map<string, { orders: number; revenue: number; cancelled: number }>();

  for (const order of orders) {
    if (branchId !== undefined && order.sucursal_id !== branchId) continue;
    if (!isOrderInRange(order, range)) continue;

    const bucket = buckets.get(order.fecha) ?? { orders: 0, revenue: 0, cancelled: 0 };
    bucket.orders += 1;
    if (order.estado === 'cancelado') {
      bucket.cancelled += 1;
    }
    const payment = paymentByOrder.get(order.id);
    if (payment?.estado === 'aprobado') {
      bucket.revenue = round2(bucket.revenue + (Number(payment.valor) || 0));
    }
    buckets.set(order.fecha, bucket);
  }

  let dates: string[];
  if (
    range.desde &&
    range.hasta &&
    range.desde <= range.hasta &&
    diffIsoDays(range.desde, range.hasta) < MAX_DENSE_DAYS
  ) {
    const span = diffIsoDays(range.desde, range.hasta);
    dates = [];
    for (let i = 0; i <= span; i += 1) {
      dates.push(shiftIsoDate(range.desde, i));
    }
  } else {
    dates = [...buckets.keys()].sort();
  }

  return dates.map((date) => {
    const bucket = buckets.get(date) ?? { orders: 0, revenue: 0, cancelled: 0 };
    return {
      date,
      label: formatShortDate(date),
      orders: bucket.orders,
      revenue: bucket.revenue,
      cancelled: bucket.cancelled,
    };
  });
}

/** Calcula la geometría del gráfico de barras SVG para mantener la plantilla declarativa y pura. */
export function buildDailyChart(
  series: readonly DailyPoint[],
  metric: ChartMetric,
): DailyChartModel {
  const viewWidth = 640;
  const viewHeight = 220;
  const padLeft = 16;
  const padRight = 16;
  const padTop = 24;
  const padBottom = 34;
  const plotWidth = viewWidth - padLeft - padRight;
  const plotHeight = viewHeight - padTop - padBottom;
  const plotBottom = padTop + plotHeight;

  const values = series.map((p) => (metric === 'orders' ? p.orders : p.revenue));
  const maxValue = Math.max(1, ...values);
  const count = series.length;
  const slotWidth = count > 0 ? plotWidth / count : plotWidth;
  const barWidth = Math.max(8, Math.min(44, slotWidth * 0.64));
  const labelEvery = count > 10 ? Math.ceil(count / 7) : 1;

  const bars: ChartBar[] = series.map((point, index) => {
    const value = metric === 'orders' ? point.orders : point.revenue;
    const rawHeight = value > 0 ? (value / maxValue) * plotHeight : 0;
    const height = value > 0 ? Math.max(4, Math.round(rawHeight)) : 0;
    const x = Math.round((padLeft + index * slotWidth + (slotWidth - barWidth) / 2) * 10) / 10;
    const y = Math.round((plotBottom - height) * 10) / 10;
    const showAxisLabel = index === 0 || index === count - 1 || index % labelEvery === 0;
    return {
      date: point.date,
      label: point.label,
      value,
      x,
      y,
      width: Math.round(barWidth * 10) / 10,
      height,
      showAxisLabel,
    };
  });

  return {
    viewWidth,
    viewHeight,
    plotBottom,
    maxValue,
    bars,
  };
}

/** Formatea una fecha ISO `YYYY-MM-DD` como `2 dic`. */
export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (monthIdx < 0 || monthIdx > 11 || Number.isNaN(day)) return isoDate;
  return `${day} ${SHORT_MONTHS[monthIdx]}`;
}

/** Texto legible del periodo seleccionado. */
export function formatPeriodDescription(period: DashboardPeriod, range: DateRange): string {
  if (period === 'all') return 'Todo el histórico';
  if (range.desde && range.hasta) {
    return range.desde === range.hasta
      ? formatShortDate(range.desde)
      : `${formatShortDate(range.desde)} – ${formatShortDate(range.hasta)}`;
  }
  if (range.desde) return `Desde ${formatShortDate(range.desde)}`;
  if (range.hasta) return `Hasta ${formatShortDate(range.hasta)}`;
  return 'Todo el histórico';
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
