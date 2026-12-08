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

  it('muestra la nota de cada producto debajo de su nombre y el retiro', async () => {
    const base = order({ hora_retiro: null });
    const el = await render({ ...base, detalles: [{ ...base.detalles[0], nota: 'Poco picante' }] });
    expect(el.querySelector('td .line-note')?.textContent).toContain('Poco picante');
    expect(el.querySelector('.detail-subtitle')?.textContent).toContain('Lo antes posible');
  });
});
