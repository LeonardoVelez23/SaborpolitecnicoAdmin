import { order, payment } from '../orders/testing';
import {
  emptyHistoryFilters,
  filterHistory,
  formatHistoryClient,
  hasActiveHistoryFilters,
  HISTORY_STATUS_OPTIONS,
  joinOrdersWithPayments,
  paginateHistory,
  summarizeHistory,
  validateHistoryDateRange,
} from './history-rules';

describe('history-rules', () => {
  const entries = joinOrdersWithPayments(
    [
      order({
        id: 10,
        fecha: '2026-11-20',
        hora: '10:00:00',
        estado: 'entregado',
        valor_total: 12.5,
        sucursal_id: 1,
        cliente: { id: 1, nombres: 'María', apellidos: 'José', identificacion: '0102030405' },
      }),
      order({
        id: 11,
        fecha: '2026-11-24',
        hora: '14:30:00',
        estado: 'cancelado',
        valor_total: 8,
        sucursal_id: 1,
        cliente: { id: 2, nombres: 'Carlos', apellidos: 'Ruiz' },
      }),
      order({
        id: 12,
        fecha: '2026-11-25',
        hora: '09:15:00',
        estado: 'listo',
        valor_total: 6,
        sucursal_id: 2,
        mesa: { id: 4, nombre: 'Mesa 4' },
        cliente: {
          id: 99,
          nombres: 'Consumidor',
          apellidos: 'Final',
          es_consumidor_final: true,
        },
      }),
    ],
    [
      payment({
        id: 1,
        pedido_id: 10,
        valor: 12.5,
        metodo_pago: 'tarjeta',
        numero_referencia: 'Payphone 9981',
        estado: 'aprobado',
      }),
      payment({
        id: 2,
        pedido_id: 11,
        valor: 8,
        metodo_pago: 'transferencia',
        numero_referencia: 'TRF-77',
        estado: 'reembolsado',
      }),
    ],
  );

  it('une pedidos con pagos y ordena del más reciente al más antiguo', () => {
    expect(entries.map((e) => e.order.id)).toEqual([12, 11, 10]);
    expect(entries[0].payment).toBeUndefined();
    expect(entries[1].payment?.estado).toBe('reembolsado');
    expect(entries[2].payment?.estado).toBe('aprobado');
  });

  it('filtra por rango de fechas, estado, método de pago, texto y sucursal', () => {
    expect(
      filterHistory(entries, {
        ...emptyHistoryFilters(),
        from: '2026-11-21',
        to: '2026-11-24',
      }).map((e) => e.order.id),
    ).toEqual([11]);

    expect(
      filterHistory(entries, { ...emptyHistoryFilters(), status: 'cancelado' }).map(
        (e) => e.order.id,
      ),
    ).toEqual([11]);

    expect(
      filterHistory(entries, { ...emptyHistoryFilters(), paymentMethod: 'tarjeta' }).map(
        (e) => e.order.id,
      ),
    ).toEqual([10]);

    expect(
      filterHistory(entries, { ...emptyHistoryFilters(), paymentMethod: 'sin_pago' }).map(
        (e) => e.order.id,
      ),
    ).toEqual([12]);

    // Búsqueda por #pedido, cliente sin tildes, mesa y referencia
    expect(
      filterHistory(entries, { ...emptyHistoryFilters(), text: '#11' }).map((e) => e.order.id),
    ).toEqual([11]);
    expect(
      filterHistory(entries, { ...emptyHistoryFilters(), text: 'maria jose' }).map(
        (e) => e.order.id,
      ),
    ).toEqual([10]);
    expect(
      filterHistory(entries, { ...emptyHistoryFilters(), text: 'Mesa 4' }).map((e) => e.order.id),
    ).toEqual([12]);
    expect(
      filterHistory(entries, { ...emptyHistoryFilters(), text: '9981' }).map((e) => e.order.id),
    ).toEqual([10]);

    expect(
      filterHistory(entries, { ...emptyHistoryFilters(), branchId: 2 }).map((e) => e.order.id),
    ).toEqual([12]);
  });

  it('calcula los totales del filtro separando vigentes, aprobados, cancelados y reembolsados', () => {
    expect(summarizeHistory(entries)).toEqual({
      count: 3,
      ordersTotal: 18.5, // 12.5 + 6 (sin el pedido #11 cancelado)
      approvedRevenue: 12.5,
      approvedCount: 1,
      cancelledCount: 1,
      refundedCount: 1,
      refundedTotal: 8,
    });
  });

  it('pagina la lista y acota páginas fuera de rango', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({
      order: order({ id: i + 1 }),
      payment: undefined,
    }));

    const p1 = paginateHistory(many, 1, 10);
    expect(p1.items).toHaveLength(10);
    expect(p1.totalPages).toBe(3);
    expect(p1.start).toBe(1);
    expect(p1.end).toBe(10);

    const p3 = paginateHistory(many, 99, 10);
    expect(p3.page).toBe(3);
    expect(p3.items).toHaveLength(5);
    expect(p3.start).toBe(21);
    expect(p3.end).toBe(25);

    const empty = paginateHistory([], 1, 10);
    expect(empty.totalPages).toBe(1);
    expect(empty.start).toBe(0);
    expect(empty.end).toBe(0);
  });

  it('valida rango de fechas, detecta filtros activos y formatea cliente', () => {
    expect(validateHistoryDateRange('2026-11-25', '2026-11-20')).toContain('posterior');
    expect(validateHistoryDateRange('2026-11-20', '2026-11-25')).toBeUndefined();

    expect(hasActiveHistoryFilters(emptyHistoryFilters())).toBe(false);
    expect(hasActiveHistoryFilters({ ...emptyHistoryFilters(), text: 'Ana' })).toBe(true);

    expect(formatHistoryClient(entries[0].order)).toBe('Consumidor final');
    expect(formatHistoryClient(entries[2].order)).toBe('María José');
    expect(formatHistoryClient(order({ id: 5, cliente_id: 77, cliente: null }))).toBe(
      'Cliente #77',
    );
  });

  it('incluye «en camino» en opciones de filtro de estado y filtra pedidos en camino', () => {
    expect(
      HISTORY_STATUS_OPTIONS.some((o) => o.value === 'en camino' && o.label === 'En camino'),
    ).toBe(true);
    const withTransit = joinOrdersWithPayments(
      [
        order({ id: 30, modalidad: 'domicilio', estado: 'en camino' }),
        order({ id: 31, modalidad: 'presencial', estado: 'listo' }),
      ],
      [],
    );
    expect(
      filterHistory(withTransit, { ...emptyHistoryFilters(), status: 'en camino' }).map(
        (e) => e.order.id,
      ),
    ).toEqual([30]);
  });
});
