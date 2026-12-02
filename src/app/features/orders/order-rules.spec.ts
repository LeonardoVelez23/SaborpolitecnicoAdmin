import {
  actionsFor,
  advanceChanges,
  formatElapsed,
  isOrderChargeable,
  nextActions,
  ORDER_TRANSITIONS,
  referenceRequired,
  todayIn,
  urgency,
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
