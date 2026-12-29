import { TestBed } from '@angular/core/testing';
import { StaffRole } from '../../core/auth/roles';
import { staffUser } from '../../core/auth/testing';
import { OrderCard } from './order-card';
import { Order, Payment } from './orders-api';
import { order, payment } from './testing';

describe('OrderCard', () => {
  async function render(o: Order, rol: StaffRole = 'cocinero', pay?: Payment) {
    const fixture = TestBed.createComponent(OrderCard);
    fixture.componentRef.setInput('order', o);
    fixture.componentRef.setInput('payment', pay);
    fixture.componentRef.setInput('user', staffUser({ id: 5, rol, cargo: rol }));
    fixture.componentRef.setInput('now', Date.parse('2026-12-08T20:00:00Z'));
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('muestra «Lo antes posible» sin hora de retiro', async () => {
    const el = await render(order({ hora_retiro: null }));
    expect(el.querySelector('.card__pickup')?.textContent).toContain('Lo antes posible');
  });

  it('muestra la hora de retiro programada', async () => {
    const el = await render(order({ hora_retiro: '2026-12-08T18:30:00Z' }));
    expect(el.querySelector('.card__pickup')?.textContent).toContain('Hoy 13:30');
  });

  it('muestra «Demorado» con texto en un solicitado con aviso y no sin él', async () => {
    const delayed = await render(order({ aviso_demora_en: '2026-12-08T19:50:00Z' }));
    expect(delayed.querySelector('.delay-tag')?.textContent).toContain('Demorado');
    const normal = await render(order());
    expect(normal.querySelector('.delay-tag')).toBeNull();
  });

  it('muestra la nota bajo el producto, anunciada como nota, y nada si no hay', async () => {
    const base = order();
    const el = await render(
      order({
        detalles: [
          { ...base.detalles[0], nota: 'Sin cebolla' },
          { ...base.detalles[0], id: 2, nota: null },
        ],
      }),
    );
    const notes = el.querySelectorAll('li .line-note');
    expect(notes.length).toBe(1);
    expect(notes[0].textContent).toContain('Nota:');
    expect(notes[0].textContent).toContain('Sin cebolla');
  });

  it('pedido a domicilio listo no ofrece Entregar y muestra Esperando repartidor o el nombre del repartidor', async () => {
    const unassigned = await render(
      order({ modalidad: 'domicilio', estado: 'listo', repartidor_id: null }),
      'admin',
    );
    expect(unassigned.querySelector('.chip--domicilio')?.textContent?.trim()).toBe('Domicilio');
    expect(unassigned.querySelector('.card__delivery-status')?.textContent).toContain(
      'Esperando repartidor',
    );
    const buttonsUnassigned = [...unassigned.querySelectorAll('button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(buttonsUnassigned).not.toContain('Marcar entregado');
    expect(buttonsUnassigned).toContain('Cobrar');

    const assigned = await render(
      order({
        modalidad: 'domicilio',
        estado: 'listo',
        repartidor_id: 12,
        repartidor: { id: 12, nombres: 'Pedro', apellidos: 'López' },
      }),
      'mesero',
    );
    expect(assigned.querySelector('.card__delivery-status')?.textContent).toContain('Pedro López');
    expect(
      [...assigned.querySelectorAll('button')].map((b) => b.textContent?.trim()),
    ).not.toContain('Marcar entregado');
  });

  it('en camino muestra etiqueta propia, solo admin cancela y ofrece entrega sin código con bloqueo y pago aprobado', async () => {
    const inTransitOrder = order({
      modalidad: 'domicilio',
      estado: 'en camino',
      codigo_bloqueado: true,
      repartidor_id: 12,
      repartidor: { id: 12, nombres: 'Pedro', apellidos: 'López' },
    });

    const cashierEl = await render(inTransitOrder, 'cajero', payment({ estado: 'aprobado' }));
    expect(cashierEl.querySelector('.status-tag--en-camino')?.textContent?.trim()).toBe(
      'En camino',
    );
    const cashierButtons = [...cashierEl.querySelectorAll('button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(cashierButtons).not.toContain('Cancelar');
    expect(cashierButtons).not.toContain('Cobrar');
    expect(cashierButtons).not.toContain('Entregar sin código');

    const adminPaidEl = await render(inTransitOrder, 'admin', payment({ estado: 'aprobado' }));
    const adminPaidButtons = [...adminPaidEl.querySelectorAll('button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(adminPaidButtons).toContain('Entregar sin código');
    expect(adminPaidButtons).toContain('Cancelar');

    const adminUnpaidEl = await render(inTransitOrder, 'admin', payment({ estado: 'pendiente' }));
    const adminUnpaidButtons = [...adminUnpaidEl.querySelectorAll('button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(adminUnpaidButtons).not.toContain('Entregar sin código');
    expect(adminUnpaidButtons).toContain('Cancelar');
  });
});
