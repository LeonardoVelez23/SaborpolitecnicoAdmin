import { TestBed } from '@angular/core/testing';
import { OrderDetailDialog } from './order-detail-dialog';
import { Order } from './orders-api';
import { order } from './testing';

describe('OrderDetailDialog', () => {
  async function render(o: Order) {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function () {
        this.setAttribute('open', '');
      };
    }
    const fixture = TestBed.createComponent(OrderDetailDialog);
    fixture.componentRef.setInput('order', o);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('muestra «Demorado» solo si el pedido solicitado tiene aviso de demora', async () => {
    const el = await render(order({ aviso_demora_en: '2026-11-24T14:10:00Z' }));
    expect(el.querySelector('.status-pill--demorado')?.textContent).toContain('Demorado');
    const ok = await render(order());
    expect(ok.querySelector('.status-pill--demorado')).toBeNull();
  });

  it('muestra la nota de cada producto debajo de su nombre y el retiro', async () => {
    const base = order({ hora_retiro: null });
    const el = await render({ ...base, detalles: [{ ...base.detalles[0], nota: 'Poco picante' }] });
    expect(el.querySelector('td .line-note')?.textContent).toContain('Poco picante');
    expect(el.querySelector('.detail-subtitle')?.textContent).toContain('Lo antes posible');
  });
});
