import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { staffUser } from '../../core/auth/testing';
import { OrdersApi } from './orders-api';
import { PickupCodeDialog } from './pickup-code-dialog';
import { order, payment } from './testing';

describe('PickupCodeDialog (RF-98)', () => {
  let updateOrder: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function () {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function () {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      };
    }

    updateOrder = vi.fn();
    TestBed.configureTestingModule({
      imports: [PickupCodeDialog],
      providers: [{ provide: OrdersApi, useValue: { updateOrder } }],
    });
  });

  async function render(
    userOverrides: Partial<ReturnType<typeof staffUser>> = {},
    orderOverrides: Partial<ReturnType<typeof order>> = {},
  ) {
    const fixture = TestBed.createComponent(PickupCodeDialog);
    const target = order({
      id: 42,
      modalidad: 'en línea',
      estado: 'listo',
      empleado_id: 2,
      ...orderOverrides,
    });
    fixture.componentRef.setInput('order', target);
    fixture.componentRef.setInput('user', staffUser({ id: 5, rol: 'cajero', ...userOverrides }));
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement, target };
  }

  function typeCode(el: HTMLElement, value: string): HTMLInputElement {
    const input = el.querySelector<HTMLInputElement>('#codigo-retiro')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    return input;
  }

  it('configura el input de 4 dígitos con inputmode numeric y autofocus', async () => {
    const { el } = await render();
    const input = el.querySelector<HTMLInputElement>('#codigo-retiro')!;
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.hasAttribute('autofocus')).toBe(true);
    expect(input.maxLength).toBe(4);
  });

  it('valida los 4 dígitos antes de llamar a la API', async () => {
    const { fixture, el } = await render();
    typeCode(el, '12');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(updateOrder).not.toHaveBeenCalled();
    expect(el.querySelector('.field__error')?.textContent).toContain('4 dígitos');
  });

  it('envía codigo_retiro conservando ceros a la izquierda, emite delivered y cierra el diálogo', async () => {
    const deliveredOrder = order({ id: 42, modalidad: 'en línea', estado: 'entregado' });
    updateOrder.mockResolvedValue(deliveredOrder);

    const { fixture, el } = await render({ id: 8, rol: 'mesero', cargo: 'mesero' });
    const onDelivered = vi.fn();
    const onClosed = vi.fn();
    fixture.componentInstance.delivered.subscribe(onDelivered);
    fixture.componentInstance.closed.subscribe(onClosed);

    typeCode(el, '0482');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(updateOrder).toHaveBeenCalledWith(42, {
      estado: 'entregado',
      codigo_retiro: '0482',
    });
    expect(onDelivered).toHaveBeenCalledWith(deliveredOrder);
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it('muestra el mensaje del servidor en 400 y 429 sin cerrar el diálogo', async () => {
    const { fixture, el } = await render();
    const onClosed = vi.fn();
    fixture.componentInstance.closed.subscribe(onClosed);

    updateOrder.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: { success: false, message: 'El código de retiro no coincide' },
      }),
    );
    typeCode(el, '1234');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'El código de retiro no coincide',
    );
    expect(onClosed).not.toHaveBeenCalled();

    updateOrder.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 429,
        error: {
          success: false,
          message: 'Demasiados intentos; verifica el pedido con el cliente',
        },
      }),
    );
    typeCode(el, '9999');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Demasiados intentos; verifica el pedido con el cliente',
    );
    expect(onClosed).not.toHaveBeenCalled();
  });

  const click = (el: HTMLElement, text: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!.click();

  it('con codigo_bloqueado, un admin entrega sin código tras confirmar', async () => {
    updateOrder.mockResolvedValue(order({ id: 42, estado: 'entregado' }));
    const { fixture, el } = await render(
      { id: 1, rol: 'admin', cargo: 'admin' },
      { codigo_bloqueado: true },
    );
    expect(el.querySelector('#codigo-retiro')).toBeNull();
    click(el, 'Entregar sin código');
    await fixture.whenStable();
    expect(el.textContent).toContain('Confirma que verificaste el pedido con el cliente');
    expect(updateOrder).not.toHaveBeenCalled();
    click(el, 'Confirmo, entregar');
    await fixture.whenStable();
    expect(updateOrder).toHaveBeenCalledWith(42, { estado: 'entregado', entrega_sin_codigo: true });
  });

  it('con 429 pide a un administrador a quien no lo es', async () => {
    updateOrder.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 429,
        error: { success: false, message: 'Demasiados intentos' },
      }),
    );
    const { fixture, el } = await render();
    typeCode(el, '1234');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(el.textContent).toContain('Pide a un administrador que entregue este pedido');
    expect(el.textContent).not.toContain('Entregar sin código');
    expect(el.querySelector('#codigo-retiro')).toBeNull();
  });

  it('en domicilio con codigo_bloqueado exige estado en camino y pago aprobado para entregar sin código', async () => {
    const fixture = TestBed.createComponent(PickupCodeDialog);
    fixture.componentRef.setInput(
      'order',
      order({ id: 44, modalidad: 'domicilio', estado: 'en camino', codigo_bloqueado: true }),
    );
    fixture.componentRef.setInput('user', staffUser({ id: 1, rol: 'admin', cargo: 'admin' }));
    fixture.componentRef.setInput('payment', payment({ pedido_id: 44, estado: 'pendiente' }));
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Entregar sin código');

    fixture.componentRef.setInput('payment', payment({ pedido_id: 44, estado: 'aprobado' }));
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Entregar sin código');
  });
});
