import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { AssistedOrderDialog } from './assisted-order-dialog';
import { ClientMatch, Product } from './orders-api';
import { order } from './testing';

const API = 'https://api.test/api/v1';

const PRODUCTS: Product[] = [
  {
    id: 10,
    codigo: 'P010',
    nombre: 'Café Espresso',
    precio: 1.75,
    cantidad_disponible: 5,
    estado: 'disponible',
  },
];

describe('AssistedOrderDialog', () => {
  let backend: HttpTestingController;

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
    TestBed.configureTestingModule({
      imports: [AssistedOrderDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  async function render() {
    const fixture = TestBed.createComponent(AssistedOrderDialog);
    fixture.componentRef.setInput('sucursalId', 1);
    await fixture.whenStable();
    backend.expectOne(`${API}/productos?sucursal_id=1`).flush({ success: true, data: PRODUCTS });
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  async function findClient(
    fixture: ReturnType<typeof TestBed.createComponent<AssistedOrderDialog>>,
    el: HTMLElement,
    client: ClientMatch,
  ) {
    const input = el.querySelector<HTMLInputElement>('#cliente-q')!;
    input.value = '0102030405';
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form.row')!.dispatchEvent(new Event('submit'));
    backend.expectOne(`${API}/clientes/buscar?q=0102030405`).flush({ success: true, data: client });
    await fixture.whenStable();
  }

  async function addCoffee(
    fixture: ReturnType<typeof TestBed.createComponent<AssistedOrderDialog>>,
    el: HTMLElement,
  ) {
    const select = el.querySelector<HTMLSelectElement>('#producto')!;
    select.value = '10';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const addBtn = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Agregar',
    )!;
    addBtn.click();
    await fixture.whenStable();
  }

  it('crea pedido para cliente sin afiliación sin casilla ni consentimiento_presencial', async () => {
    const { fixture, el } = await render();
    await findClient(fixture, el, {
      id: 7,
      nombres: 'Ana',
      apellidos: 'Pérez',
      afiliacion: null,
    });

    expect(el.querySelector('input[type="checkbox"]')).toBeNull();
    expect(el.textContent).not.toContain('aceptó en persona');

    await addCoffee(fixture, el);
    const submitBtn = el.querySelector<HTMLButtonElement>('button.btn--primary')!;
    expect(submitBtn.disabled).toBe(false);

    const forms = el.querySelectorAll<HTMLFormElement>('form');
    forms[1].dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/pedidos`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      cliente_id: 7,
      modalidad: 'presencial',
      detalles: [{ producto_id: 10, cantidad: 1 }],
    });
    expect('consentimiento_presencial' in req.request.body).toBe(false);
    req.flush({ success: true, data: order({ id: 99, cliente_id: 7 }) });
    await fixture.whenStable();
  });

  it('crea pedido para cliente con afiliación retirada sin pedir consentimiento', async () => {
    const { fixture, el } = await render();
    await findClient(fixture, el, {
      id: 8,
      nombres: 'Luis',
      apellidos: 'Mora',
      afiliacion: 'retirado',
    });

    expect(el.querySelector('input[type="checkbox"]')).toBeNull();
    await addCoffee(fixture, el);

    const forms = el.querySelectorAll<HTMLFormElement>('form');
    forms[1].dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/pedidos`);
    expect(req.request.body).toEqual({
      cliente_id: 8,
      modalidad: 'presencial',
      detalles: [{ producto_id: 10, cantidad: 1 }],
    });
    req.flush({ success: true, data: order({ id: 100, cliente_id: 8 }) });
    await fixture.whenStable();
  });

  it('mantiene bloqueado el envío si el cliente está bloqueado en el restaurante', async () => {
    const { fixture, el } = await render();
    await findClient(fixture, el, {
      id: 9,
      nombres: 'Carlos',
      apellidos: 'Ruiz',
      afiliacion: 'bloqueado',
    });

    expect(el.querySelector('input[type="checkbox"]')).toBeNull();
    expect(el.textContent).toContain('está bloqueado');
    await addCoffee(fixture, el);

    const submitBtn = el.querySelector<HTMLButtonElement>('button.btn--primary')!;
    expect(submitBtn.disabled).toBe(true);
  });

  it('muestra aviso de cliente no encontrado ante 404 y el mensaje del backend ante otro error', async () => {
    const { fixture, el } = await render();
    const input = el.querySelector<HTMLInputElement>('#cliente-q')!;

    input.value = '9999999999';
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form.row')!.dispatchEvent(new Event('submit'));
    backend
      .expectOne(`${API}/clientes/buscar?q=9999999999`)
      .flush(
        { success: false, message: 'No encontrado' },
        { status: 404, statusText: 'Not Found' },
      );
    await fixture.whenStable();

    expect(el.querySelector('#cliente-q-error')?.textContent).toContain(
      'No hay un cliente con esa identificación o correo.',
    );

    input.value = 'error@example.com';
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form.row')!.dispatchEvent(new Event('submit'));
    backend
      .expectOne(`${API}/clientes/buscar?q=error@example.com`)
      .flush(
        { success: false, message: 'Servicio no disponible' },
        { status: 500, statusText: 'Error' },
      );
    await fixture.whenStable();

    expect(el.querySelector('#cliente-q-error')?.textContent).toContain('Servicio no disponible');
  });

  it('no ofrece la modalidad domicilio (solo presencial y en línea)', async () => {
    const { el } = await render();
    const modalityLabels = [...el.querySelectorAll('fieldset .option')].map((l) =>
      l.textContent?.trim(),
    );
    expect(modalityLabels).toEqual(['Presencial', 'En línea']);
    expect(el.textContent).not.toContain('Domicilio');
  });
});
