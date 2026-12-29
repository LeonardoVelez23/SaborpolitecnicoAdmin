import { order, payment } from '../orders/testing';
import { DashboardStats } from './dashboard-api';
import {
  buildDailyChart,
  buildDailySeries,
  buildModalityBreakdown,
  buildStatusBreakdown,
  computeAverageTicket,
  computeStatsForScope,
  countApprovedPaymentsInScope,
  formatPeriodDescription,
  formatShortDate,
  resolvePeriodRange,
  shiftIsoDate,
  validateDateRange,
} from './dashboard-rules';

describe('dashboard-rules', () => {
  it('calcula los rangos de periodo en zona America/Guayaquil (RF-33)', () => {
    // 2026-12-03T02:00:00Z corresponde al 2026-12-02 en Guayaquil (UTC-5).
    const now = new Date('2026-12-03T02:00:00Z');
    expect(resolvePeriodRange('today', now)).toEqual({
      desde: '2026-12-02',
      hasta: '2026-12-02',
    });
    expect(resolvePeriodRange('7d', now)).toEqual({
      desde: '2026-11-26',
      hasta: '2026-12-02',
    });
    expect(resolvePeriodRange('month', now)).toEqual({
      desde: '2026-12-01',
      hasta: '2026-12-02',
    });
    expect(resolvePeriodRange('all', now)).toEqual({});
    expect(resolvePeriodRange('custom', now, { desde: '2026-11-01', hasta: '2026-11-15' })).toEqual(
      {
        desde: '2026-11-01',
        hasta: '2026-11-15',
      },
    );
  });

  it('valida formato y orden del rango de fechas', () => {
    expect(validateDateRange({})).toBeUndefined();
    expect(validateDateRange({ desde: '2026-11-01', hasta: '2026-11-30' })).toBeUndefined();
    expect(validateDateRange({ desde: '2026-11-30', hasta: '2026-11-01' })).toContain('posterior');
    expect(validateDateRange({ desde: '01/11/2026' })).toContain('AAAA-MM-DD');
    expect(validateDateRange({ hasta: '2026-1-1' })).toContain('AAAA-MM-DD');
  });

  it('desplaza fechas ISO a través de cambios de mes y año', () => {
    expect(shiftIsoDate('2026-01-02', -5)).toBe('2025-12-28');
    expect(shiftIsoDate('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('calcula ticket promedio con pagos aprobados o respaldo de pedidos no cancelados', () => {
    const base: DashboardStats = {
      totalOrders: 5,
      totalRevenue: 30,
      totalClients: 3,
      orderStatusDistribution: { entregado: 3, listo: 1, cancelado: 1 },
      modalityDistribution: { presencial: 5 },
      popularProducts: [],
    };

    expect(computeAverageTicket(base, 3)).toEqual({
      value: 10,
      note: 'Sobre 3 pagos aprobados',
    });
    expect(computeAverageTicket(base, 0)).toEqual({
      value: 7.5,
      note: 'Sobre 4 pedidos no cancelados',
    });
    expect(
      computeAverageTicket(
        { ...base, totalOrders: 0, totalRevenue: 0, orderStatusDistribution: {} },
        0,
      ).value,
    ).toBeNull();
  });

  it('calcula estadísticas por sucursal respetando RN-13 y RN-38 (RF-41)', () => {
    const orders = [
      order({
        id: 1,
        sucursal_id: 2,
        fecha: '2026-11-24',
        estado: 'entregado',
        modalidad: 'presencial',
        cliente_id: 10,
        valor_total: 10,
        detalles: [
          {
            id: 1,
            producto_id: 100,
            cantidad: 3,
            precio_unitario: 2,
            subtotal: 6,
            producto: { id: 100, nombre: 'Empanada' },
          },
          {
            id: 2,
            producto_id: 101,
            cantidad: 2,
            precio_unitario: 2,
            subtotal: 4,
            producto: { id: 101, nombre: 'Jugo' },
          },
        ],
      }),
      order({
        id: 2,
        sucursal_id: 2,
        fecha: '2026-11-24',
        estado: 'cancelado',
        modalidad: 'en línea',
        cliente_id: 11,
        valor_total: 50,
        detalles: [
          {
            id: 3,
            producto_id: 100,
            cantidad: 10,
            precio_unitario: 5,
            subtotal: 50,
            producto: { id: 100, nombre: 'Empanada' },
          },
        ],
      }),
      order({
        id: 3,
        sucursal_id: 2,
        fecha: '2026-11-25',
        estado: 'listo',
        modalidad: 'presencial',
        cliente_id: 99,
        cliente: { id: 99, nombres: 'Consumidor', apellidos: 'Final', es_consumidor_final: true },
        valor_total: 4,
        detalles: [
          {
            id: 4,
            producto_id: 101,
            cantidad: 2,
            precio_unitario: 2,
            subtotal: 4,
            producto: { id: 101, nombre: 'Jugo' },
          },
        ],
      }),
      order({
        id: 4,
        sucursal_id: 1, // otra sucursal
        fecha: '2026-11-24',
        estado: 'entregado',
        valor_total: 99,
      }),
    ];

    const payments = [
      payment({ id: 1, pedido_id: 1, valor: 10, estado: 'aprobado' }),
      payment({ id: 2, pedido_id: 2, valor: 50, estado: 'reembolsado' }),
      payment({ id: 3, pedido_id: 3, valor: 4, estado: 'pendiente' }),
      payment({ id: 4, pedido_id: 4, valor: 99, estado: 'aprobado' }),
    ];

    const stats = computeStatsForScope(
      orders,
      payments,
      { desde: '2026-11-24', hasta: '2026-11-25' },
      2,
    );

    expect(stats.totalOrders).toBe(3);
    expect(stats.totalRevenue).toBe(10); // solo aprobado de sucursal 2 (no reembolsado ni pendiente)
    expect(stats.totalClients).toBe(2); // excluye consumidor final (RN-38)
    expect(stats.orderStatusDistribution.entregado).toBe(1);
    expect(stats.orderStatusDistribution.cancelado).toBe(1);
    expect(stats.orderStatusDistribution.listo).toBe(1);
    expect(stats.orderStatusDistribution['en camino']).toBe(0);
    expect(stats.modalityDistribution).toEqual({ presencial: 2, 'en línea': 1, domicilio: 0 });
    // Jugo: 2+2=4, Empanada: 3 (los 10 cancelados no cuentan por RN-13)
    expect(stats.popularProducts.map((p) => [p.nombre, p.totalVendido])).toEqual([
      ['Jugo', 4],
      ['Empanada', 3],
    ]);
    expect(
      countApprovedPaymentsInScope(
        orders,
        payments,
        { desde: '2026-11-24', hasta: '2026-11-25' },
        2,
      ),
    ).toBe(1);
  });

  it('arma la serie diaria densa para rangos cortos y la geometría SVG del gráfico', () => {
    const orders = [
      order({ id: 1, fecha: '2026-11-24', estado: 'entregado', valor_total: 5 }),
      order({ id: 2, fecha: '2026-11-24', estado: 'cancelado', valor_total: 8 }),
      order({ id: 3, fecha: '2026-11-26', estado: 'entregado', valor_total: 12 }),
    ];
    const payments = [
      payment({ id: 1, pedido_id: 1, valor: 5, estado: 'aprobado' }),
      payment({ id: 2, pedido_id: 2, valor: 8, estado: 'reembolsado' }),
      payment({ id: 3, pedido_id: 3, valor: 12, estado: 'aprobado' }),
    ];

    const series = buildDailySeries(orders, payments, {
      desde: '2026-11-24',
      hasta: '2026-11-26',
    });

    expect(series).toEqual([
      { date: '2026-11-24', label: '24 nov', orders: 2, revenue: 5, cancelled: 1 },
      { date: '2026-11-25', label: '25 nov', orders: 0, revenue: 0, cancelled: 0 },
      { date: '2026-11-26', label: '26 nov', orders: 1, revenue: 12, cancelled: 0 },
    ]);

    const chartOrders = buildDailyChart(series, 'orders');
    expect(chartOrders.bars).toHaveLength(3);
    expect(chartOrders.bars[0].height).toBeGreaterThan(chartOrders.bars[2].height);
    expect(chartOrders.bars[1].height).toBe(0);

    const chartRevenue = buildDailyChart(series, 'revenue');
    expect(chartRevenue.bars[2].height).toBeGreaterThan(chartRevenue.bars[0].height);
  });

  it('calcula porcentajes de estado (incluye en camino), modalidad (domicilio aparte) y formatea fechas', () => {
    const statuses = buildStatusBreakdown({ entregado: 2, 'en camino': 1, cancelado: 1 }, 4);
    expect(statuses).toHaveLength(7);
    expect(statuses.find((s) => s.status === 'entregado')?.percentage).toBe(50);
    expect(statuses.find((s) => s.status === 'en camino')).toEqual({
      status: 'en camino',
      label: 'En camino',
      count: 1,
      percentage: 25,
    });
    expect(statuses.find((s) => s.status === 'cancelado')?.percentage).toBe(25);

    const modalities = buildModalityBreakdown({ presencial: 2, 'en línea': 1, domicilio: 1 }, 4);
    expect(modalities.map((m) => [m.label, m.count, m.percentage])).toEqual([
      ['Presencial', 2, 50],
      ['En línea', 1, 25],
      ['Domicilio', 1, 25],
    ]);

    const scoped = computeStatsForScope(
      [
        order({ id: 1, fecha: '2026-11-24', modalidad: 'domicilio', estado: 'en camino' }),
        order({ id: 2, fecha: '2026-11-24', modalidad: 'presencial', estado: 'entregado' }),
      ],
      [],
      { desde: '2026-11-24', hasta: '2026-11-24' },
    );
    expect(scoped.modalityDistribution).toEqual({ presencial: 1, 'en línea': 0, domicilio: 1 });
    expect(scoped.modalityDistribution.desconocida).toBeUndefined();
    expect(scoped.orderStatusDistribution['en camino']).toBe(1);

    expect(formatShortDate('2026-12-02')).toBe('2 dic');
    expect(formatPeriodDescription('all', {})).toBe('Todo el histórico');
    expect(formatPeriodDescription('today', { desde: '2026-12-02', hasta: '2026-12-02' })).toBe(
      '2 dic',
    );
    expect(formatPeriodDescription('7d', { desde: '2026-11-26', hasta: '2026-12-02' })).toBe(
      '26 nov – 2 dic',
    );
  });
});
