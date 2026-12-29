import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { StaffRole } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { ManagedBranch } from '../branches/branches-api';
import { formatOrdersPausedNotice } from '../branches/branch-rules';
import { todayIn } from './order-rules';
import { Order, Payment } from './orders-api';
import { OrdersBoard } from './orders-board';
import { OrderSoundService } from './order-sound.service';
import { order, payment } from './testing';

const API = 'https://api.test/api/v1';

function branchData(overrides: Partial<ManagedBranch> = {}): ManagedBranch {
  return {
    id: 1,
    restaurante_id: 1,
    nombre: 'Principal',
    direccion: 'Av. Central',
    telefono: null,
    horario: null,
    activa: true,
    payphone_store_id: null,
    latitud: null,
    longitud: null,
    pausada_hasta: null,
    motivo_pausa: null,
    ...overrides,
  };
}

describe('OrdersBoard', () => {
  let backend: HttpTestingController;
  let soundEnabled: ReturnType<typeof signal<boolean>>;
  let soundNeedsActivation: ReturnType<typeof signal<boolean>>;
  let soundMock: {
    enabled: ReturnType<ReturnType<typeof signal<boolean>>['asReadonly']>;
    needsActivation: ReturnType<ReturnType<typeof signal<boolean>>['asReadonly']>;
    playNewOrder: ReturnType<typeof vi.fn>;
    unlock: ReturnType<typeof vi.fn>;
    toggle: ReturnType<typeof vi.fn>;
    setEnabled: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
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

    soundEnabled = signal(true);
    soundNeedsActivation = signal(false);
    soundMock = {
      enabled: soundEnabled.asReadonly(),
      needsActivation: soundNeedsActivation.asReadonly(),
      playNewOrder: vi.fn(async () => true),
      unlock: vi.fn(async () => {
        soundNeedsActivation.set(false);
        return true;
      }),
      toggle: vi.fn(() => soundEnabled.update((v) => !v)),
      setEnabled: vi.fn((v: boolean) => soundEnabled.set(v)),
    };

    TestBed.configureTestingModule({
      imports: [OrdersBoard],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
        { provide: OrderSoundService, useValue: soundMock },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  const CAJA: StaffRole[] = ['admin', 'empleado', 'cajero'];

  function flushBoardLoad(
    rol: StaffRole,
    orders: Order[],
    payments: Payment[] = [],
    branch: ManagedBranch = branchData(),
  ) {
    backend.expectOne(`${API}/pedidos`).flush({ success: true, data: orders });
    if (CAJA.includes(rol)) {
      backend.expectOne(`${API}/pagos`).flush({ success: true, data: payments });
    } else {
      backend.expectNone(`${API}/pagos`);
    }
    backend.expectOne(`${API}/sucursales/1`).flush({ success: true, data: branch });
  }

  async function render(
    rol: StaffRole,
    orders: Order[],
    payments: Payment[] = [],
    branch: ManagedBranch = branchData(),
  ) {
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser({ id: 5, rol, cargo: rol }));
    const fixture = TestBed.createComponent(OrdersBoard);
    flushBoardLoad(rol, orders, payments, branch);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const buttons = (el: HTMLElement) =>
    [...el.querySelectorAll('button')].map((b) => b.textContent?.trim());
  const today = todayIn();

  it('reparte los pedidos de hoy en sus columnas', async () => {
    const { el } = await render('cajero', [
      order({ id: 1, fecha: today, estado: 'solicitado' }),
      order({ id: 2, fecha: today, estado: 'listo' }),
      order({ id: 3, fecha: '2020-01-01', estado: 'solicitado' }),
    ]);
    const columns = [...el.querySelectorAll('section.column')];
    expect(columns[0].textContent).toContain('#1');
    expect(columns[0].textContent).not.toContain('#3');
    expect(columns[3].textContent).toContain('#2');
  });

  it('ordena cada columna por hora de retiro o, sin ella, por creación', async () => {
    const { el } = await render('cajero', [
      order({
        id: 1,
        fecha: today,
        createdAt: '2026-12-08T15:00:00Z',
        hora_retiro: '2026-12-08T19:00:00Z',
      }),
      order({ id: 2, fecha: today, createdAt: '2026-12-08T16:00:00Z', hora_retiro: null }),
      order({
        id: 3,
        fecha: today,
        createdAt: '2026-12-08T14:00:00Z',
        hora_retiro: '2026-12-08T17:00:00Z',
      }),
    ]);
    const ids = [...el.querySelectorAll('section.column')[0].querySelectorAll('h3')].map((h) =>
      h.textContent?.trim(),
    );
    expect(ids).toEqual(['#2', '#3', '#1']);
  });

  it('al confirmar asigna como responsable a quien avanza', async () => {
    const { fixture, el } = await render('cajero', [order({ id: 1, fecha: today })]);
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Confirmar')!.click();
    const req = backend.expectOne(`${API}/pedidos/1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ estado: 'confirmado', empleado_id: 5 });
    req.flush({ success: true, data: order({ id: 1, estado: 'confirmado', empleado_id: 5 }) });
    await fixture.whenStable();
    flushBoardLoad('cajero', []);
    backend.verify();
  });

  it('el mesero no ve acciones en pedidos que no están listos ni pausa, pero sí crea pedidos', async () => {
    const { el } = await render('mesero', [
      order({ id: 1, fecha: today, estado: 'solicitado' }),
      order({ id: 2, fecha: today, estado: 'confirmado' }),
      order({ id: 3, fecha: today, estado: 'en preparación' }),
    ]);
    const labels = buttons(el);
    expect(labels).not.toContain('Confirmar');
    expect(labels).not.toContain('Iniciar preparación');
    expect(labels).not.toContain('Marcar listo');
    expect(labels).not.toContain('Marcar entregado');
    expect(labels).not.toContain('Asignarme');
    expect(labels).not.toContain('Cobrar');
    expect(labels).not.toContain('Cancelar');
    expect(labels).not.toContain('Pausar pedidos');
    expect(labels).toContain('+ Nuevo pedido');
  });

  it('el mesero puede marcar como entregado un pedido presencial sin diálogo de código (RN-40)', async () => {
    const { fixture, el } = await render('mesero', [
      order({ id: 4, fecha: today, modalidad: 'presencial', estado: 'listo', empleado_id: 2 }),
    ]);
    const cardButtons = [...el.querySelectorAll('sh-order-card button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(cardButtons).toEqual(['Marcar entregado', 'Ver detalle']);

    el.querySelector<HTMLButtonElement>('sh-order-card button')!.click();
    expect(el.querySelector('sh-pickup-code-dialog')).toBeNull();
    const req = backend.expectOne(`${API}/pedidos/4`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ estado: 'entregado' });
    req.flush({ success: true, data: order({ id: 4, estado: 'entregado', empleado_id: 2 }) });
    await fixture.whenStable();
    flushBoardLoad('mesero', []);
    backend.verify();
  });

  it('al entregar un pedido en línea pide el código de retiro y lo envía en el PUT (RF-98)', async () => {
    const { fixture, el } = await render('mesero', [
      order({ id: 14, fecha: today, modalidad: 'en línea', estado: 'listo', empleado_id: 2 }),
    ]);

    el.querySelector<HTMLButtonElement>('sh-order-card button')!.click();
    await fixture.whenStable();
    backend.expectNone(`${API}/pedidos/14`);

    const codeInput = el.querySelector<HTMLInputElement>('sh-pickup-code-dialog #codigo-retiro')!;
    expect(codeInput).not.toBeNull();
    codeInput.value = '4821';
    codeInput.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    el.querySelector<HTMLFormElement>('sh-pickup-code-dialog form')!.dispatchEvent(
      new Event('submit'),
    );
    const req = backend.expectOne(`${API}/pedidos/14`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ estado: 'entregado', codigo_retiro: '4821' });
    req.flush({
      success: true,
      data: order({ id: 14, modalidad: 'en línea', estado: 'entregado', empleado_id: 2 }),
    });
    await fixture.whenStable();
    flushBoardLoad('mesero', []);
    await fixture.whenStable();
    expect(el.querySelector('sh-pickup-code-dialog')).toBeNull();
    backend.verify();
  });

  it('el cocinero avanza pedidos y puede pausar, pero no cancela, cobra ni crea', async () => {
    const { el } = await render('cocinero', [order({ id: 1, fecha: today, estado: 'confirmado' })]);
    const labels = buttons(el);
    expect(labels).toContain('Iniciar preparación');
    expect(labels).toContain('Pausar pedidos');
    expect(labels).not.toContain('Cobrar');
    expect(labels).not.toContain('Cancelar');
    expect(labels).not.toContain('+ Nuevo pedido');
  });

  it('pausa pedidos enviando PUT /sucursales/:id/pausa, muestra aviso y permite reanudar con DELETE (RF-100)', async () => {
    const { fixture, el } = await render('cajero', []);
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Pausar pedidos')!
      .click();
    await fixture.whenStable();

    const radio20 = el.querySelector<HTMLInputElement>(
      'sh-pause-orders-dialog input[type="radio"][value="20"]',
    )!;
    radio20.click();
    radio20.dispatchEvent(new Event('input'));
    radio20.dispatchEvent(new Event('change'));
    const motivo = el.querySelector<HTMLInputElement>('sh-pause-orders-dialog #pausa-motivo')!;
    motivo.value = 'Alta demanda';
    motivo.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    el.querySelector<HTMLFormElement>('sh-pause-orders-dialog form')!.dispatchEvent(
      new Event('submit'),
    );

    const futureIso = new Date(Date.now() + 20 * 60_000).toISOString();
    const expectedNotice = formatOrdersPausedNotice(futureIso)!;
    const pauseReq = backend.expectOne(`${API}/sucursales/1/pausa`);
    expect(pauseReq.request.method).toBe('PUT');
    expect(pauseReq.request.body).toEqual({ minutos: 20, motivo: 'Alta demanda' });
    pauseReq.flush({
      success: true,
      data: branchData({ pausada_hasta: futureIso, motivo_pausa: 'Alta demanda' }),
    });
    await fixture.whenStable();

    expect(el.querySelector('.pause-banner')?.textContent).toContain(expectedNotice);
    expect(el.querySelector('.pause-banner')?.textContent).toContain('Alta demanda');

    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Reanudar')!.click();
    const resumeReq = backend.expectOne(`${API}/sucursales/1/pausa`);
    expect(resumeReq.request.method).toBe('DELETE');
    resumeReq.flush({
      success: true,
      data: branchData({ pausada_hasta: null, motivo_pausa: null }),
    });
    await fixture.whenStable();

    expect(el.querySelector('.pause-banner')).toBeNull();
    backend.verify();
  });

  it('llama al servicio de sonido solo cuando la recarga trae pedidos nuevos en solicitado (RF-101)', async () => {
    const initial = [order({ id: 1, fecha: today, estado: 'solicitado' })];
    const { fixture, el } = await render('cajero', initial);

    // Primera carga: ignorada
    expect(soundMock.playNewOrder).not.toHaveBeenCalled();
    expect(el.querySelector('.new-orders-banner')).toBeNull();

    // Recarga con un pedido nuevo ya confirmado: no suena
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Actualizar')!.click();
    flushBoardLoad('cajero', [...initial, order({ id: 2, fecha: today, estado: 'confirmado' })]);
    await fixture.whenStable();
    expect(soundMock.playNewOrder).not.toHaveBeenCalled();
    expect(el.querySelector('.new-orders-banner')).toBeNull();

    // Recarga con un pedido nuevo en solicitado: suena y muestra aviso visual
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Actualizar')!.click();
    const withNew = [
      ...initial,
      order({ id: 2, fecha: today, estado: 'confirmado' }),
      order({ id: 99, fecha: today, estado: 'solicitado' }),
    ];
    flushBoardLoad('cajero', withNew);
    await fixture.whenStable();
    expect(soundMock.playNewOrder).toHaveBeenCalledTimes(1);
    expect(el.querySelector('.new-orders-banner')?.textContent).toContain('Nuevo pedido #99');

    // Recarga siguiente con el mismo pedido ya visto: no vuelve a sonar
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Actualizar')!.click();
    flushBoardLoad('cajero', withNew);
    await fixture.whenStable();
    expect(soundMock.playNewOrder).toHaveBeenCalledTimes(1);
    backend.verify();
  });

  it('muestra el botón Activar sonido cuando el navegador bloquea el audio', async () => {
    soundNeedsActivation.set(true);
    const { fixture, el } = await render('cajero', []);

    const activateBtn = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Activar sonido',
    )!;
    expect(activateBtn).not.toBeUndefined();
    activateBtn.click();
    await fixture.whenStable();
    expect(soundMock.unlock).toHaveBeenCalledTimes(1);
    expect(buttons(el)).not.toContain('Activar sonido');
  });

  it('muestra la columna En camino y permite al admin entregar sin código con bloqueo y pago aprobado', async () => {
    const inTransit = order({
      id: 77,
      fecha: today,
      modalidad: 'domicilio',
      estado: 'en camino',
      codigo_bloqueado: true,
      empleado_id: 2,
      repartidor_id: 10,
      repartidor: { id: 10, nombres: 'Pedro', apellidos: 'López' },
    });
    const { fixture, el } = await render(
      'admin',
      [inTransit],
      [payment({ pedido_id: 77, estado: 'aprobado' })],
    );

    const columns = [...el.querySelectorAll('section.column')];
    expect(columns).toHaveLength(5);
    expect(columns[4].textContent).toContain('En camino');
    expect(columns[4].textContent).toContain('#77');
    expect(columns[4].textContent).toContain('Pedro López');

    const bypassBtn = [...columns[4].querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Entregar sin código',
    )!;
    bypassBtn.click();
    await fixture.whenStable();

    const dialog = el.querySelector('sh-pickup-code-dialog')!;
    expect(dialog).not.toBeNull();
    [...dialog.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Entregar sin código'))!
      .click();
    await fixture.whenStable();
    [...dialog.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Confirmo, entregar'))!
      .click();

    const req = backend.expectOne(`${API}/pedidos/77`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ estado: 'entregado', entrega_sin_codigo: true });
    req.flush({ success: true, data: { ...inTransit, estado: 'entregado' } });
    await fixture.whenStable();
    flushBoardLoad('admin', []);
    backend.verify();
  });

  it('muestra el error del servidor', async () => {
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser({ rol: 'cajero' }));
    const fixture = TestBed.createComponent(OrdersBoard);
    backend
      .expectOne(`${API}/pedidos`)
      .flush(
        { success: false, message: 'Fallo del servidor' },
        { status: 500, statusText: 'Error' },
      );
    backend.expectOne(`${API}/pagos`).flush({ success: true, data: [] });
    backend.expectOne(`${API}/sucursales/1`).flush({ success: true, data: branchData() });
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Fallo del servidor');
  });
});
