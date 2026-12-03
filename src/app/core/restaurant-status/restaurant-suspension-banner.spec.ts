import { TestBed } from '@angular/core/testing';
import { MyRestaurantStatus } from './restaurant-status-rules';
import { RestaurantSuspensionBanner } from './restaurant-suspension-banner';

const SUSPENDED: MyRestaurantStatus = {
  id: 1,
  nombre: 'Sabor',
  estado: 'suspendido',
  motivo_suspension: 'Pago mensual pendiente',
  suspendido_en: '2026-12-01T15:30:00Z',
};

function render(status: MyRestaurantStatus | undefined) {
  const fixture = TestBed.createComponent(RestaurantSuspensionBanner);
  fixture.componentRef.setInput('status', status);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('RestaurantSuspensionBanner', () => {
  it('muestra aviso, motivo y fecha con role=alert', () => {
    const el = render(SUSPENDED);
    const alert = el.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain('Tu restaurante está suspendido');
    expect(alert.textContent).toContain('Los clientes no pueden hacer pedidos.');
    expect(alert.textContent).toContain('Mensaje de la plataforma: Pago mensual pendiente');
    expect(alert.textContent).toContain('2026');
  });

  it('sin motivo omite el mensaje de la plataforma', () => {
    const el = render({ ...SUSPENDED, motivo_suspension: null });
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Mensaje de la plataforma');
  });

  it('se oculta si está activo o sin datos', () => {
    expect(render({ ...SUSPENDED, estado: 'activo' }).querySelector('[role="alert"]')).toBeNull();
    expect(render(undefined).querySelector('[role="alert"]')).toBeNull();
  });
});

describe('RestaurantSuspensionBanner (membresía)', () => {
  function renderWith(status: MyRestaurantStatus, rol: 'admin' | 'cajero') {
    const fixture = TestBed.createComponent(RestaurantSuspensionBanner);
    fixture.componentRef.setInput('status', status);
    fixture.componentRef.setInput('user', {
      rol,
      cargo: rol === 'admin' ? 'admin_restaurante' : 'cajero',
    });
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const due: MyRestaurantStatus = {
    ...SUSPENDED,
    estado: 'activo',
    motivo_suspension: null,
    suspendido_en: null,
    membresia_estado: 'por_vencer',
    membresia_vence_en: '2026-12-10',
  };

  it('admin ve el aviso no bloqueante; cajero no', () => {
    const el = renderWith(due, 'admin');
    expect(el.querySelector('[role="status"]')!.textContent).toContain('vence el');
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(renderWith(due, 'cajero').querySelector('[role="status"]')).toBeNull();
  });

  it('suspendido solo muestra el aviso de suspensión', () => {
    const el = renderWith({ ...due, estado: 'suspendido', membresia_estado: 'vencida' }, 'admin');
    expect(el.querySelector('[role="status"]')).toBeNull();
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
  });
});
