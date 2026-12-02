import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { SessionStore, StaffUser } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { ToastService } from '../../core/ui/toast.service';
import { AffiliatedClient, RestaurantOption } from './clients-api';
import { ClientsPage } from './clients-page';

const API = 'https://api.test/api/v1';

const CLIENTS: AffiliatedClient[] = [
  {
    id: 1,
    identificacion: '1712345678',
    nombres: 'Carlos',
    apellidos: 'Zapata',
    correo_electronico: 'carlos@example.com',
    telefono: '0991112222',
    afiliacion: {
      restaurante_id: 1,
      estado: 'activo',
      origen: 'pedido',
      legal_version: '2026-11-16.4',
      afiliado_en: '2026-11-20T15:30:00Z',
      bloqueado_en: null,
      motivo_bloqueo: null,
    },
  },
  {
    id: 2,
    identificacion: '0987654321',
    nombres: 'Ana',
    apellidos: 'Benítez',
    correo_electronico: 'ana@example.com',
    telefono: null,
    afiliacion: {
      restaurante_id: 1,
      estado: 'bloqueado',
      origen: 'presencial',
      legal_version: '2026-11-16.4',
      afiliado_en: '2026-11-15T14:00:00Z',
      bloqueado_en: '2026-11-21T18:00:00Z',
      motivo_bloqueo: 'Pedidos sin retirar reiterados',
    },
  },
];

const PLATFORM_CLIENTS: AffiliatedClient[] = CLIENTS.map((c) => ({ ...c, afiliacion: null }));

const RESTAURANTS: RestaurantOption[] = [
  { id: 1, nombre: 'Sabor Politécnico', estado: 'activo' },
  { id: 2, nombre: 'La Hueca', estado: 'activo' },
];

describe('ClientsPage', () => {
  let backend: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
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
      imports: [ClientsPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    backend.verify();
  });

  async function render(
    userOverrides: Partial<StaffUser> = {
      rol: 'admin',
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    },
    clients: AffiliatedClient[] = CLIENTS,
    restaurants?: RestaurantOption[],
  ) {
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser(userOverrides));
    const fixture = TestBed.createComponent(ClientsPage);
    backend.expectOne(`${API}/clientes`).flush({ success: true, data: clients });
    if (restaurants) {
      backend.expectOne(`${API}/restaurantes`).flush({ success: true, data: restaurants });
    }
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const type = (el: HTMLElement, selector: string, value: string) => {
    const field = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
  };

  it('lista clientes ordenados por apellido con identificación parcial, estado y filtro', async () => {
    const { fixture, el } = await render();
    const rows = [...el.querySelectorAll('tbody tr')];
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Ana Benítez');
    expect(rows[0].textContent).toContain('••••4321');
    expect(rows[0].textContent).toContain('Bloqueado');
    expect(rows[0].textContent).toContain('Pedidos sin retirar reiterados');
    expect(rows[1].textContent).toContain('Carlos Zapata');
    expect(rows[1].textContent).toContain('••••5678');
    expect(rows[1].textContent).toContain('Activo');
    expect(el.textContent).toContain('1 activo · 1 bloqueado');

    const filter = el.querySelector<HTMLSelectElement>('#clientes-estado')!;
    filter.value = 'bloqueado';
    filter.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    const filteredRows = el.querySelectorAll('tbody tr');
    expect(filteredRows.length).toBe(1);
    expect(filteredRows[0].textContent).toContain('Ana Benítez');
  });

  it('muestra estados de carga, vacío y error con reintento', async () => {
    TestBed.inject(SessionStore).start(
      fakeJwt(3600),
      staffUser({ rol: 'admin', cargo: 'admin', restaurante_id: 1, sucursal_id: 1 }),
    );
    const fixture = TestBed.createComponent(ClientsPage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('[role="status"]')?.textContent).toContain('Cargando clientes');

    backend
      .expectOne(`${API}/clientes`)
      .flush(
        { success: false, message: 'Error de servidor' },
        { status: 500, statusText: 'Error' },
      );
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Error de servidor');

    const retry = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Reintentar'),
    )!;
    retry.click();
    backend.expectOne(`${API}/clientes`).flush({ success: true, data: [] });
    await fixture.whenStable();

    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('Aún no hay clientes afiliados a este restaurante.');
  });

  it('busca un cliente exacto y trata 404 como sin coincidencia', async () => {
    const { fixture, el } = await render();

    // Envío vacío: muestra validación sin llamar a la API
    el.querySelector<HTMLFormElement>('.search-form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    backend.expectNone(`${API}/clientes/buscar`);
    expect(el.querySelector('#cliente-busqueda')?.getAttribute('aria-invalid')).toBe('true');

    // Búsqueda con 404 = sin coincidencia
    type(el, '#cliente-busqueda', '1700000000');
    el.querySelector<HTMLFormElement>('.search-form')!.dispatchEvent(new Event('submit'));
    backend
      .expectOne(`${API}/clientes/buscar?q=1700000000`)
      .flush(
        { success: false, message: 'No encontrado' },
        { status: 404, statusText: 'Not Found' },
      );
    await fixture.whenStable();

    expect(el.querySelector('.search-feedback')?.textContent).toContain(
      'No se encontró ningún cliente',
    );
    expect(el.querySelector('#cliente-busqueda-error')).toBeNull();

    // Búsqueda exitosa
    type(el, '#cliente-busqueda', 'carlos@example.com');
    el.querySelector<HTMLFormElement>('.search-form')!.dispatchEvent(new Event('submit'));
    backend.expectOne(`${API}/clientes/buscar?q=carlos@example.com`).flush({
      success: true,
      data: { id: 1, nombres: 'Carlos', apellidos: 'Zapata', afiliacion: 'activo' },
    });
    await fixture.whenStable();

    expect(el.querySelector('.match-card')?.textContent).toContain('Carlos Zapata');
    expect(el.querySelector('.match-card')?.textContent).toContain('Afiliado · Activo');
    expect(el.querySelector('.match-card [aria-label="Bloquear a Carlos Zapata"]')).not.toBeNull();
  });

  it('bloquea un cliente exigiendo motivo obligatorio y actualiza la tabla', async () => {
    const { fixture, el } = await render();
    const toast = vi.spyOn(TestBed.inject(ToastService), 'success');

    (el.querySelector('[aria-label="Bloquear a Carlos Zapata"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    // Sin motivo no envía la petición
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    backend.expectNone(`${API}/clientes/1/bloqueo`);
    expect(el.textContent).toContain('Indica el motivo del bloqueo.');
    expect(el.querySelector('#b-motivo')?.getAttribute('aria-invalid')).toBe('true');

    // Con motivo envía PUT /clientes/1/bloqueo
    type(el, '#b-motivo', '  Múltiples cancelaciones  ');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/clientes/1/bloqueo`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      bloqueado: true,
      motivo: 'Múltiples cancelaciones',
    });
    req.flush({
      success: true,
      data: {
        restaurante_id: 1,
        estado: 'bloqueado',
        origen: 'pedido',
        legal_version: '2026-11-16.4',
        afiliado_en: '2026-11-20T15:30:00Z',
        bloqueado_en: '2026-12-02T12:00:00Z',
        motivo_bloqueo: 'Múltiples cancelaciones',
      },
    });
    await fixture.whenStable();

    expect(el.querySelector('dialog')).toBeNull();
    expect(el.querySelector('[aria-label="Desbloquear a Carlos Zapata"]')).not.toBeNull();
    expect(el.textContent).toContain('Motivo: Múltiples cancelaciones');
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('bloqueado'));
  });

  it('desbloquea un cliente mostrando su motivo actual y sin enviar motivo en el payload', async () => {
    const { fixture, el } = await render();

    (el.querySelector('[aria-label="Desbloquear a Ana Benítez"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(el.querySelector('dialog')?.textContent).toContain('Pedidos sin retirar reiterados');
    expect(el.querySelector('#b-motivo')).toBeNull();

    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    const req = backend.expectOne(`${API}/clientes/2/bloqueo`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ bloqueado: false });
    req.flush({
      success: true,
      data: {
        restaurante_id: 1,
        estado: 'activo',
        origen: 'presencial',
        legal_version: '2026-11-16.4',
        afiliado_en: '2026-11-15T14:00:00Z',
        bloqueado_en: null,
        motivo_bloqueo: null,
      },
    });
    await fixture.whenStable();

    expect(el.querySelector('dialog')).toBeNull();
    expect(el.querySelector('[aria-label="Bloquear a Ana Benítez"]')).not.toBeNull();
  });

  it('el superadmin elige restaurante al bloquear y envía restaurante_id', async () => {
    const { fixture, el } = await render(
      { rol: 'admin', cargo: 'superadmin', restaurante_id: null, sucursal_id: null },
      PLATFORM_CLIENTS,
      RESTAURANTS,
    );

    expect(el.textContent).toContain('Vista de plataforma');
    const blockBtn = el.querySelector<HTMLButtonElement>(
      '[aria-label="Bloquear a Carlos Zapata en un restaurante"]',
    )!;
    blockBtn.click();
    await fixture.whenStable();

    const select = el.querySelector<HTMLSelectElement>('#b-restaurante')!;
    expect(select).not.toBeNull();
    expect(document.activeElement).toBe(select);

    // Exige elegir restaurante y motivo
    type(el, '#b-motivo', 'Uso indebido');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    backend.expectNone(`${API}/clientes/1/bloqueo`);
    expect(el.textContent).toContain('Elige un restaurante.');

    select.value = '2';
    select.dispatchEvent(new Event('change'));
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/clientes/1/bloqueo`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      bloqueado: true,
      motivo: 'Uso indebido',
      restaurante_id: 2,
    });
    req.flush({
      success: true,
      data: {
        restaurante_id: 2,
        estado: 'bloqueado',
        origen: 'pedido',
        legal_version: '2026-11-16.4',
        afiliado_en: '2026-11-20T15:30:00Z',
        bloqueado_en: '2026-12-02T12:00:00Z',
        motivo_bloqueo: 'Uso indebido',
      },
    });
    await fixture.whenStable();
    expect(el.querySelector('dialog')).toBeNull();
  });

  it('un admin sin restaurante ni sucursal asignados no entra a la vista de plataforma', async () => {
    const { el } = await render(
      { rol: 'admin', cargo: 'admin', restaurante_id: null, sucursal_id: null },
      [],
    );
    backend.expectNone(`${API}/restaurantes`);
    expect(el.textContent).not.toContain('Vista de plataforma');
    expect(el.textContent).toContain('Clientes afiliados');
  });

  it('personal no admin consulta y busca clientes pero no ve acciones de bloqueo', async () => {
    const { fixture, el } = await render({
      rol: 'cajero',
      cargo: 'cajero',
      restaurante_id: 1,
      sucursal_id: 1,
    });

    expect(el.querySelectorAll('tbody tr').length).toBe(2);
    expect(el.querySelector('[aria-label^="Bloquear"]')).toBeNull();
    expect(el.querySelector('[aria-label^="Desbloquear"]')).toBeNull();

    type(el, '#cliente-busqueda', 'carlos@example.com');
    el.querySelector<HTMLFormElement>('.search-form')!.dispatchEvent(new Event('submit'));
    backend.expectOne(`${API}/clientes/buscar?q=carlos@example.com`).flush({
      success: true,
      data: { id: 1, nombres: 'Carlos', apellidos: 'Zapata', afiliacion: 'activo' },
    });
    await fixture.whenStable();

    expect(el.querySelector('.match-card')?.textContent).toContain('Carlos Zapata');
    expect(el.querySelector('.match-card button')).toBeNull();
  });

  it('gestiona el foco al abrir y cerrar el diálogo y todos los botones tienen nombre accesible', async () => {
    const { fixture, el } = await render();
    document.body.appendChild(el);
    try {
      for (const btn of el.querySelectorAll('button')) {
        const name = (btn.getAttribute('aria-label') || btn.textContent || '').trim();
        expect(name.length).toBeGreaterThan(0);
      }

      const blockBtn = el.querySelector<HTMLButtonElement>(
        '[aria-label="Bloquear a Carlos Zapata"]',
      )!;
      blockBtn.focus();
      blockBtn.click();
      await fixture.whenStable();

      expect(document.activeElement).toBe(el.querySelector('#b-motivo'));

      // Al cancelar, el foco vuelve al botón que abrió el diálogo
      const cancelBtn = el.querySelector<HTMLButtonElement>('dialog button[type="button"]')!;
      cancelBtn.click();
      await fixture.whenStable();

      expect(el.querySelector('dialog')).toBeNull();
      expect(document.activeElement).toBe(blockBtn);

      // Al confirmar un bloqueo (el botón cambia de Bloquear a Desbloquear), el foco pasa al nuevo botón
      blockBtn.click();
      await fixture.whenStable();
      type(el, '#b-motivo', 'Motivo de prueba');
      el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
      backend.expectOne(`${API}/clientes/1/bloqueo`).flush({
        success: true,
        data: {
          restaurante_id: 1,
          estado: 'bloqueado',
          origen: 'pedido',
          legal_version: '2026-11-16.4',
          afiliado_en: '2026-11-20T15:30:00Z',
          bloqueado_en: '2026-12-02T12:00:00Z',
          motivo_bloqueo: 'Motivo de prueba',
        },
      });
      await fixture.whenStable();

      const unblockBtn = el.querySelector<HTMLButtonElement>(
        '[aria-label="Desbloquear a Carlos Zapata"]',
      )!;
      expect(document.activeElement).toBe(unblockBtn);
    } finally {
      el.remove();
    }
  });
});
