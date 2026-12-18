import {
  addMonths,
  formatMembershipDate,
  isAutomaticSuspension,
  matchesMembershipFilter,
  membershipChip,
  renewalDate,
  renewalOutcome,
  renewalSuspensionNote,
  sortByMembership,
  summarizeMembership,
  todayInEcuador,
} from './membership-rules';
import { Restaurant } from './restaurants-api';

function r(over: Partial<Restaurant>): Restaurant {
  return {
    id: 1,
    nombre: 'A',
    ruc: null,
    telefono: null,
    correo_electronico: null,
    estado: 'activo',
    ...over,
  };
}

describe('membership-rules', () => {
  it('chip por estado', () => {
    expect(membershipChip(r({ membresia_estado: 'al_dia', membresia_dias_restantes: 40 }))).toEqual(
      {
        state: 'al_dia',
        tone: 'success',
        label: 'Al día',
      },
    );
    expect(
      membershipChip(r({ membresia_estado: 'por_vencer', membresia_dias_restantes: 3 })),
    ).toMatchObject({
      tone: 'warning',
      label: 'Vence en 3 días',
    });
    expect(
      membershipChip(r({ membresia_estado: 'por_vencer', membresia_dias_restantes: 1 })).label,
    ).toBe('Vence en 1 día');
    expect(
      membershipChip(r({ membresia_estado: 'por_vencer', membresia_dias_restantes: 0 })).label,
    ).toBe('Vence hoy');
    expect(
      membershipChip(r({ membresia_estado: 'vencida', membresia_dias_restantes: -5 })),
    ).toMatchObject({
      tone: 'danger',
      label: 'Venció hace 5 días',
    });
    expect(membershipChip(r({})).tone).toBe('neutral');
    expect(membershipChip(r({})).label).toBe('Sin fecha');
  });

  it('suma meses con fin de mes', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('2026-12-15', 12)).toBe('2027-12-15');
  });

  it('renovación parte del mayor entre vencimiento y hoy', () => {
    expect(renewalDate('2026-12-20', 1, '2026-12-03')).toBe('2027-01-20');
    expect(renewalDate('2026-11-01', 1, '2026-12-03')).toBe('2027-01-03');
    expect(renewalDate(null, 6, '2026-12-31')).toBe('2027-06-30');
  });

  it('hoy en Ecuador y formato de fecha', () => {
    expect(todayInEcuador(new Date('2026-12-03T03:00:00Z'))).toBe('2026-12-02');
    expect(formatMembershipDate('2026-12-20')).toContain('20');
    expect(formatMembershipDate(null)).toBe('');
  });

  it('ordena vencidas, por vencer y el resto por nombre', () => {
    const list = [
      r({ id: 1, nombre: 'Zeta', membresia_estado: 'al_dia' }),
      r({ id: 2, nombre: 'Beta', membresia_estado: 'por_vencer', membresia_dias_restantes: 5 }),
      r({ id: 3, nombre: 'Alfa', membresia_estado: 'sin_fecha' }),
      r({ id: 4, nombre: 'Omega', membresia_estado: 'vencida', membresia_dias_restantes: -2 }),
      r({ id: 5, nombre: 'Gamma', membresia_estado: 'por_vencer', membresia_dias_restantes: 1 }),
    ];
    expect(sortByMembership(list).map((x) => x.id)).toEqual([4, 5, 2, 3, 1]);
  });

  it('filtra y resume', () => {
    const list = [
      r({ id: 1, membresia_estado: 'vencida', estado: 'suspendido' }),
      r({ id: 2, membresia_estado: 'por_vencer' }),
      r({ id: 3, membresia_estado: 'al_dia' }),
      r({ id: 4 }),
    ];
    expect(list.filter((x) => matchesMembershipFilter(x, 'vencida')).map((x) => x.id)).toEqual([1]);
    expect(list.filter((x) => matchesMembershipFilter(x, 'sin_fecha')).map((x) => x.id)).toEqual([
      4,
    ]);
    expect(list.filter((x) => matchesMembershipFilter(x, 'suspendido')).map((x) => x.id)).toEqual([
      1,
    ]);
    expect(list.filter((x) => matchesMembershipFilter(x, 'todas'))).toHaveLength(4);
    expect(summarizeMembership(list)).toEqual({ vencidas: 1, porVencer: 1, suspendidos: 1 });
  });
});

describe('renovación y suspensión', () => {
  it('renewalOutcome compara antes y después', () => {
    expect(renewalOutcome({ estado: 'suspendido' }, { estado: 'activo' })).toEqual({
      kind: 'reactivated',
    });
    expect(
      renewalOutcome(
        { estado: 'suspendido' },
        { estado: 'suspendido', motivo_suspension: 'Pago pendiente' },
      ),
    ).toEqual({ kind: 'still_suspended', reason: 'Pago pendiente' });
    expect(renewalOutcome({ estado: 'activo' }, { estado: 'activo' })).toEqual({ kind: 'plain' });
  });

  it('renewalSuspensionNote y suspensión automática', () => {
    expect(renewalSuspensionNote({ estado: 'activo' })).toBeUndefined();
    expect(renewalSuspensionNote({ estado: 'suspendido', suspension_origen: 'membresia' })).toBe(
      'Al renovar se reactivará automáticamente.',
    );
    expect(renewalSuspensionNote({ estado: 'suspendido', suspension_origen: 'manual' })).toBe(
      'Está suspendido por otro motivo: renovar no lo reactiva.',
    );
    expect(isAutomaticSuspension({ estado: 'suspendido', suspension_origen: 'membresia' })).toBe(
      true,
    );
    expect(isAutomaticSuspension({ estado: 'suspendido', suspension_origen: 'manual' })).toBe(
      false,
    );
  });
});
