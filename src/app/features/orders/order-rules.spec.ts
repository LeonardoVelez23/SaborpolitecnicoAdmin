import {
  actionsFor,
  advanceChanges,
  compareByPickup,
  findNewRequestedOrders,
  formatElapsed,
  formatNewOrdersNotice,
  formatPickup,
  isOrderChargeable,
  lineNote,
  mergeSeenOrderIds,
  nextActions,
  ORDER_TRANSITIONS,
  referenceRequired,
  requiresPickupCode,
  isPickupCodeLocked,
  deliverWithoutCodeChanges,
  estaDemorado,
  sanitizePickupCode,
  todayIn,
  urgency,
  validatePickupCode,
} from './order-rules';
import { order, payment } from './testing';

describe('reglas del tablero de pedidos', () => {
  it('ofrece los avances de cada estado desde la tabla de transiciones y ninguno en los finales', () => {
    expect(Object.keys(ORDER_TRANSITIONS)).toEqual([
      'solicitado',
      'confirmado',
      'en preparación',
      'listo',
      'entregado',
      'cancelado',
    ]);
    expect(nextActions('solicitado').map((a) => a.to)).toEqual(['confirmado', 'en preparación']);
    expect(nextActions('confirmado').map((a) => a.to)).toEqual(['en preparación']);
    expect(nextActions('en preparación').map((a) => a.to)).toEqual(['listo']);
    expect(nextActions('listo').map((a) => a.to)).toEqual(['entregado']);
    expect(nextActions('entregado')).toEqual([]);
    expect(nextActions('cancelado')).toEqual([]);
  });

  it('asigna como responsable a quien avanza si el pedido no tiene (RN-02)', () => {
    expect(advanceChanges(order(), 'confirmado', { id: 5, rol: 'cajero' })).toEqual({
      estado: 'confirmado',
      empleado_id: 5,
    });
    expect(
      advanceChanges(order({ empleado_id: 2 }), 'confirmado', { id: 5, rol: 'cajero' }),
    ).toEqual({
      estado: 'confirmado',
    });
  });

  it('el cocinero que inicia la preparación queda como preparador', () => {
    expect(
      advanceChanges(order({ empleado_id: 2 }), 'en preparación', { id: 9, rol: 'cocinero' }),
    ).toEqual({
      estado: 'en preparación',
      empleado_preparacion_id: 9,
    });
    expect(
      advanceChanges(order({ empleado_id: 2 }), 'en preparación', { id: 5, rol: 'cajero' }),
    ).toEqual({
      estado: 'en preparación',
    });
  });

  it('el mesero solo tiene la acción "Marcar entregado" cuando el pedido está listo (RN-40)', () => {
    const mesero = { rol: 'mesero' as const, cargo: 'mesero' };
    expect(actionsFor('solicitado', mesero)).toEqual([]);
    expect(actionsFor('confirmado', mesero)).toEqual([]);
    expect(actionsFor('en preparación', mesero)).toEqual([]);
    expect(actionsFor('listo', mesero)).toEqual([
      { label: 'Marcar entregado', to: 'entregado', permission: 'orders.deliver' },
    ]);
    expect(actionsFor('entregado', mesero)).toEqual([]);
    expect(actionsFor('cancelado', mesero)).toEqual([]);

    const cajero = { rol: 'cajero' as const, cargo: 'cajero' };
    expect(actionsFor('listo', cajero).map((a) => a.label)).toEqual(['Marcar entregado']);
    expect(actionsFor('confirmado', cajero).map((a) => a.to)).toEqual(['en preparación']);
  });

  it('al entregar como mesero envía únicamente { estado: "entregado" } sin asignar responsable (RN-40)', () => {
    expect(
      advanceChanges(order({ estado: 'listo', empleado_id: null }), 'entregado', {
        id: 8,
        rol: 'mesero',
      }),
    ).toEqual({
      estado: 'entregado',
    });
  });

  it('se cobra desde confirmado y sin pago aprobado (RN-10)', () => {
    expect(isOrderChargeable(order(), undefined)).toBe(false);
    expect(isOrderChargeable(order({ estado: 'confirmado' }), undefined)).toBe(true);
    expect(isOrderChargeable(order({ estado: 'listo' }), payment())).toBe(true);
    expect(isOrderChargeable(order({ estado: 'listo' }), payment({ estado: 'aprobado' }))).toBe(
      false,
    );
    expect(isOrderChargeable(order({ estado: 'listo' }), payment({ estado: 'reembolsado' }))).toBe(
      false,
    );
    expect(isOrderChargeable(order({ estado: 'cancelado' }), undefined)).toBe(false);
  });

  it('exige referencia con tarjeta o transferencia (RN-14)', () => {
    expect(referenceRequired('efectivo')).toBe(false);
    expect(referenceRequired('tarjeta')).toBe(true);
    expect(referenceRequired('transferencia')).toBe(true);
  });

  it('formatea el tiempo transcurrido y la urgencia', () => {
    expect(formatElapsed(0)).toBe('ahora');
    expect(formatElapsed(8)).toBe('8 min');
    expect(formatElapsed(60)).toBe('1 h');
    expect(formatElapsed(65)).toBe('1 h 5 min');
    expect(urgency(19)).toBe('normal');
    expect(urgency(20)).toBe('warning');
    expect(urgency(40)).toBe('danger');
  });

  it('calcula el día en la zona del restaurante', () => {
    // 03:00 UTC del 25 es aún el 24 en Guayaquil (UTC-5).
    expect(todayIn('America/Guayaquil', new Date('2026-11-25T03:00:00Z'))).toBe('2026-11-24');
  });
});

describe('hora de retiro y notas', () => {
  // 2026-12-08 15:00 en Guayaquil (UTC-5) = 20:00Z
  const now = new Date('2026-12-08T20:00:00Z');

  it('formatea «Lo antes posible», hoy, mañana y otros días en hora de Guayaquil', () => {
    expect(formatPickup(null, now)).toBe('Lo antes posible');
    expect(formatPickup(undefined, now)).toBe('Lo antes posible');
    expect(formatPickup('2026-12-08T18:30:00Z', now)).toBe('Hoy 13:30');
    expect(formatPickup('2026-12-09T14:00:00Z', now)).toBe('Mañana 09:00');
    expect(formatPickup('2026-12-12T14:00:00Z', now)).toContain('09:00');
    expect(formatPickup('2026-12-12T14:00:00Z', now)).not.toMatch(/Hoy|Mañana/);
  });

  it('usa el día local: 23:30 de Guayaquil sigue siendo hoy aunque en UTC sea mañana', () => {
    expect(formatPickup('2026-12-09T04:30:00Z', now)).toBe('Hoy 23:30');
  });

  it('ordena por COALESCE(hora_retiro, creación) ascendente y desempata por id', () => {
    const list = [
      order({ id: 1, createdAt: '2026-12-08T15:00:00Z', hora_retiro: '2026-12-08T19:00:00Z' }),
      order({ id: 2, createdAt: '2026-12-08T16:00:00Z', hora_retiro: null }),
      order({ id: 3, createdAt: '2026-12-08T14:00:00Z', hora_retiro: '2026-12-08T17:00:00Z' }),
      order({ id: 4, createdAt: '2026-12-08T16:00:00Z' }),
    ];
    expect([...list].sort(compareByPickup).map((o) => o.id)).toEqual([2, 4, 3, 1]);
  });

  it('descarta notas vacías', () => {
    expect(lineNote({ nota: '  sin cebolla ' })).toBe('sin cebolla');
    expect(lineNote({ nota: '   ' })).toBeUndefined();
    expect(lineNote({ nota: null })).toBeUndefined();
    expect(lineNote({})).toBeUndefined();
  });
});

describe('código de retiro (RF-98)', () => {
  it('solo exige código al pasar a entregado un pedido en línea', () => {
    expect(requiresPickupCode({ modalidad: 'en línea' }, 'entregado')).toBe(true);
    expect(requiresPickupCode({ modalidad: 'presencial' }, 'entregado')).toBe(false);
    expect(requiresPickupCode({ modalidad: 'en línea' }, 'listo')).toBe(false);
    expect(requiresPickupCode({ modalidad: 'en línea' }, 'cancelado')).toBe(false);
  });

  it('prefiere requiere_codigo del servidor y entrega sin diálogo si es false', () => {
    expect(requiresPickupCode({ modalidad: 'en línea', requiere_codigo: false }, 'entregado')).toBe(
      false,
    );
    expect(
      requiresPickupCode({ modalidad: 'presencial', requiere_codigo: true }, 'entregado'),
    ).toBe(true);
  });

  it('detecta el bloqueo y arma la entrega sin código', () => {
    expect(isPickupCodeLocked({ codigo_bloqueado: true })).toBe(true);
    expect(isPickupCodeLocked({})).toBe(false);
    expect(
      deliverWithoutCodeChanges(order({ estado: 'listo', empleado_id: 2 }), {
        id: 1,
        rol: 'admin',
      }),
    ).toEqual({ estado: 'entregado', entrega_sin_codigo: true });
  });

  it('limpia y valida códigos de exactamente 4 dígitos conservando ceros a la izquierda', () => {
    expect(sanitizePickupCode('04a8-29')).toBe('0482');
    expect(validatePickupCode('0042')).toBeUndefined();
    expect(validatePickupCode('4821')).toBeUndefined();
    expect(validatePickupCode('482')).toBeDefined();
    expect(validatePickupCode('48210')).toBeDefined();
    expect(validatePickupCode('abcd')).toBeDefined();
  });

  it('incluye codigo_retiro en advanceChanges cuando se proporciona', () => {
    expect(
      advanceChanges(
        order({ modalidad: 'en línea', estado: 'listo', empleado_id: null }),
        'entregado',
        { id: 8, rol: 'mesero' },
        '0482',
      ),
    ).toEqual({
      estado: 'entregado',
      codigo_retiro: '0482',
    });

    expect(
      advanceChanges(
        order({ modalidad: 'en línea', estado: 'listo', empleado_id: null }),
        'entregado',
        { id: 5, rol: 'cajero' },
        '4821',
      ),
    ).toEqual({
      estado: 'entregado',
      empleado_id: 5,
      codigo_retiro: '4821',
    });
  });
});

describe('detección de pedidos nuevos en solicitado (RF-101)', () => {
  it('ignora la primera carga cuando seenIds es null', () => {
    const initial = [
      order({ id: 1, estado: 'solicitado' }),
      order({ id: 2, estado: 'confirmado' }),
    ];
    expect(findNewRequestedOrders(initial, null)).toEqual([]);
  });

  it('detecta solo pedidos en solicitado con IDs no vistos y acumula los vistos', () => {
    const first = [order({ id: 1, estado: 'solicitado' }), order({ id: 2, estado: 'confirmado' })];
    const seenAfterFirst = mergeSeenOrderIds(null, first);

    const second = [
      ...first,
      order({ id: 3, estado: 'solicitado' }),
      order({ id: 4, estado: 'confirmado' }),
    ];
    expect(findNewRequestedOrders(second, seenAfterFirst).map((o) => o.id)).toEqual([3]);

    const seenAfterSecond = mergeSeenOrderIds(seenAfterFirst, second);
    expect(findNewRequestedOrders(second, seenAfterSecond)).toEqual([]);
  });

  it('formatea el aviso visual de pedidos nuevos', () => {
    expect(formatNewOrdersNotice([])).toBe('');
    expect(formatNewOrdersNotice([{ id: 12 }])).toBe('Nuevo pedido #12');
    expect(formatNewOrdersNotice([{ id: 12 }, { id: 15 }])).toBe('2 pedidos nuevos (#12, #15)');
  });
});

describe('estaDemorado (RF-102)', () => {
  it('es verdadero solo en solicitado con aviso de demora', () => {
    expect(
      estaDemorado(order({ estado: 'solicitado', aviso_demora_en: '2026-11-24T14:10:00Z' })),
    ).toBe(true);
  });

  it('es falso sin aviso, con aviso nulo o en otro estado', () => {
    expect(estaDemorado(order({ estado: 'solicitado' }))).toBe(false);
    expect(estaDemorado(order({ estado: 'solicitado', aviso_demora_en: null }))).toBe(false);
    expect(
      estaDemorado(order({ estado: 'confirmado', aviso_demora_en: '2026-11-24T14:10:00Z' })),
    ).toBe(false);
  });
});
