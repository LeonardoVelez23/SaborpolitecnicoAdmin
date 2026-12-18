import { TestBed } from '@angular/core/testing';
import { staffUser } from '../../core/auth/testing';
import { OrderCard } from './order-card';
import { Order } from './orders-api';
import { order } from './testing';

describe('OrderCard', () => {
  async function render(o: Order) {
    const fixture = TestBed.createComponent(OrderCard);
    fixture.componentRef.setInput('order', o);
    fixture.componentRef.setInput('user', staffUser({ id: 5, rol: 'cocinero' }));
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
});
