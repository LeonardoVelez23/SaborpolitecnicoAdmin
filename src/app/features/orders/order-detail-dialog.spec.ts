import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { RoleSubject } from '../../core/auth/roles';
import { Employee } from '../users/users-api';
import { OrderDetailDialog } from './order-detail-dialog';
import { Order } from './orders-api';
import { order } from './testing';

const API = 'https://api.test/api/v1';

const EMPLOYEES: Employee[] = [
  {
    id: 10,
    identificacion: '1700000010',
    nombres: 'Pedro',
    apellidos: 'López',
    correo_electronico: 'pedro@example.com',
    telefono: '0991111111',
    cargo: 'repartidor',
    turno_trabajo: 'Tarde',
    restaurante_id: 1,
    sucursal_id: 1,
  },
  {
    id: 11,
    identificacion: '1700000011',
    nombres: 'Marta',
    apellidos: 'Díaz',
    correo_electronico: 'marta@example.com',
    telefono: null,
    cargo: 'repartidor',
    turno_trabajo: 'Mañana',
    restaurante_id: 1,
    sucursal_id: 1,
  },
  {
    id: 12,
    identificacion: '1700000012',
    nombres: 'Otro',
    apellidos: 'Sucursal',
    correo_electronico: 'otro@example.com',
    telefono: null,
    cargo: 'repartidor',
    turno_trabajo: null,
    restaurante_id: 1,
    sucursal_id: 2,
  },
  {
    id: 13,
    identificacion: '1700000013',
    nombres: 'Ana',
    apellidos: 'Caja',
    correo_electronico: 'ana@example.com',
    telefono: null,
    cargo: 'cajero',
    turno_trabajo: null,
    restaurante_id: 1,
    sucursal_id: 1,
  },
];

describe('OrderDetailDialog', () => {
  async function render(o: Order, user?: RoleSubject) {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function () {
        this.setAttribute('open', '');
      };
    }
    const fixture = TestBed.createComponent(OrderDetailDialog);
    fixture.componentRef.setInput('order', o);
    if (user) fixture.componentRef.setInput('user', user);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('muestra «Demorado» solo si el pedido solicitado tiene aviso de demora', async () => {
    const { el } = await render(order({ aviso_demora_en: '2026-11-24T14:10:00Z' }));
    expect(el.querySelector('.status-pill--demorado')?.textContent).toContain('Demorado');
    const { el: ok } = await render(order());
    expect(ok.querySelector('.status-pill--demorado')).toBeNull();
  });

  it('muestra la nota de cada producto debajo de su nombre y el retiro', async () => {
    const base = order({ hora_retiro: null });
    const { el } = await render({
      ...base,
      detalles: [{ ...base.detalles[0], nota: 'Poco picante' }],
    });
    expect(el.querySelector('td .line-note')?.textContent).toContain('Poco picante');
    expect(el.querySelector('.detail-subtitle')?.textContent).toContain('Lo antes posible');
  });

  it('en un pedido a domicilio muestra subtotal, envío, total, distancia, repartidor y aviso de privacidad sin dirección ni teléfono', async () => {
    const deliveryOrder = order({
      id: 50,
      modalidad: 'domicilio',
      estado: 'en camino',
      valor_total: 6,
      costo_envio: 2.5,
      distancia_km: 2.4,
      repartidor_id: 10,
      repartidor: { id: 10, nombres: 'Pedro', apellidos: 'López' },
      cliente: {
        id: 1,
        nombres: 'Ana',
        apellidos: 'Pérez',
        telefono: '0999888777',
      },
    });
    const { el } = await render(deliveryOrder, { rol: 'cajero', cargo: 'cajero' });

    expect(el.querySelector('.modality-tag--domicilio')?.textContent?.trim()).toBe('Domicilio');
    expect(el.querySelector('.status-pill--en-camino')?.textContent?.trim()).toBe('En camino');
    expect(el.textContent).toContain('La dirección solo la ve el repartidor asignado');
    expect(el.textContent).toContain('2,4 km');
    expect(el.textContent).toContain('Pedro López');
    expect(el.textContent).toContain('Subtotal');
    expect(el.textContent).toContain('3,50');
    expect(el.textContent).toContain('Envío');
    expect(el.textContent).toContain('2,50');
    expect(el.textContent).toContain('6,00');
    expect(el.textContent).not.toContain('0999888777');
    expect(el.querySelector('#detalle-repartidor')).toBeNull();
  });

  describe('asignación de repartidor (solo admin)', () => {
    let backend: HttpTestingController;

    beforeEach(() => {
      TestBed.configureTestingModule({
        imports: [OrderDetailDialog],
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: API_BASE_URL, useValue: API },
        ],
      });
      backend = TestBed.inject(HttpTestingController);
    });

    afterEach(() => backend.verify());

    it('admin en pedido a domicilio listo asigna un repartidor de la sucursal y luego puede liberarlo', async () => {
      const deliveryOrder = order({
        id: 60,
        modalidad: 'domicilio',
        estado: 'listo',
        sucursal_id: 1,
        repartidor_id: null,
      });
      const { fixture, el } = await render(deliveryOrder, { rol: 'admin', cargo: 'admin' });

      backend.expectOne(`${API}/empleados`).flush({ success: true, data: EMPLOYEES });
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();

      const options = [...el.querySelectorAll<HTMLOptionElement>('#detalle-repartidor option')].map(
        (o) => o.textContent?.trim(),
      );
      expect(options).toEqual(['Elige un repartidor', 'Marta Díaz', 'Pedro López']);
      expect(el.textContent).not.toContain('Otro Sucursal');
      expect(el.textContent).not.toContain('Ana Caja');

      // Seleccionar Pedro López (id 10) y asignar
      const select = el.querySelector<HTMLSelectElement>('#detalle-repartidor')!;
      select.value = '10';
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();

      const assignBtn = [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Asignar',
      )!;
      assignBtn.click();

      const assignReq = backend.expectOne(`${API}/entregas/60/repartidor`);
      expect(assignReq.request.method).toBe('PUT');
      expect(assignReq.request.body).toEqual({ repartidor_id: 10 });
      assignReq.flush({
        success: true,
        data: { ...deliveryOrder, repartidor_id: 10 },
      });
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();

      expect(el.textContent).toContain('Pedro López');

      // Ahora aparece "Liberar" porque el pedido está en listo
      const releaseBtn = [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Liberar',
      )!;
      expect(releaseBtn).toBeDefined();
      releaseBtn.click();

      const releaseReq = backend.expectOne(`${API}/entregas/60/repartidor`);
      expect(releaseReq.request.method).toBe('PUT');
      expect(releaseReq.request.body).toEqual({ repartidor_id: null });
      releaseReq.flush({
        success: true,
        data: { ...deliveryOrder, repartidor_id: null, repartidor: null },
      });
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
      expect(el.textContent).toContain('Esperando repartidor');
    });

    it('admin en pedido a domicilio en camino puede reasignar pero NO ve Liberar', async () => {
      const deliveryOrder = order({
        id: 61,
        modalidad: 'domicilio',
        estado: 'en camino',
        sucursal_id: 1,
        repartidor_id: 10,
        repartidor: { id: 10, nombres: 'Pedro', apellidos: 'López' },
      });
      const { fixture, el } = await render(deliveryOrder, { rol: 'admin', cargo: 'admin' });

      backend.expectOne(`${API}/empleados`).flush({ success: true, data: EMPLOYEES });
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();

      expect(el.querySelector('#detalle-repartidor')).not.toBeNull();
      const buttons = [...el.querySelectorAll('button')].map((b) => b.textContent?.trim());
      expect(buttons).toContain('Reasignar');
      expect(buttons).not.toContain('Liberar');
    });
  });
});
