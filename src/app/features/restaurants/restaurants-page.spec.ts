import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { API_BASE_URL } from '../../core/api/api';
import { menuFor } from '../../core/auth/roles';
import { SessionStore, StaffUser } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { ToastService } from '../../core/ui/toast.service';
import { ManagedBranch } from '../branches/branches-api';
import { Shell } from '../shell/shell';
import { Restaurant } from './restaurants-api';
import { RestaurantsPage } from './restaurants-page';

const API = 'https://api.test/api/v1';

const SUPERADMIN_OVERRIDES: Partial<StaffUser> = {
  id: 1,
  rol: 'admin',
  cargo: 'superadmin',
  restaurante_id: null,
  sucursal_id: null,
};

const RESTAURANTS: Restaurant[] = [
  {
    id: 1,
    nombre: 'Sabor Politécnico',
    ruc: '1790012345001',
    telefono: '022555111',
    correo_electronico: 'info@sabor.test',
    estado: 'activo',
  },
  {
    id: 2,
    nombre: 'Café Central',
    ruc: null,
    telefono: null,
    correo_electronico: 'hola@central.test',
    estado: 'suspendido',
  },
];

const BRANCHES: ManagedBranch[] = [
  {
    id: 10,
    restaurante_id: 1,
    nombre: 'Matriz',
    direccion: 'Av. Ladrón de Guevara',
    telefono: '022555111',
    horario: null,
    activa: true,
    payphone_store_id: null,
    latitud: null,
    longitud: null,
    restaurante: { id: 1, nombre: 'Sabor Politécnico', estado: 'activo' },
  },
  {
    id: 11,
    restaurante_id: 1,
    nombre: 'Norte',
    direccion: 'Av. Amazonas',
    telefono: null,
    horario: null,
    activa: false,
    payphone_store_id: null,
    latitud: null,
    longitud: null,
    restaurante: { id: 1, nombre: 'Sabor Politécnico', estado: 'activo' },
  },
];

describe('RestaurantsPage', () => {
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
      imports: [RestaurantsPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  async function render(
    userOverrides: Partial<StaffUser> = SUPERADMIN_OVERRIDES,
    options: { restaurants?: Restaurant[]; branches?: ManagedBranch[] } = {
      restaurants: RESTAURANTS,
      branches: BRANCHES,
    },
  ) {
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser(userOverrides));
    const fixture = TestBed.createComponent(RestaurantsPage);

    if (options.restaurants) {
      backend.expectOne(`${API}/restaurantes`).flush({ success: true, data: options.restaurants });
    }
    if (options.branches) {
      backend
        .expectOne(`${API}/sucursales/gestion`)
        .flush({ success: true, data: options.branches });
    }

    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const type = (el: HTMLElement, selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  const select = (el: HTMLElement, selector: string, value: string) => {
    const field = el.querySelector<HTMLSelectElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('change'));
  };

  it('lista restaurantes con nombre, estado en texto y nº de sucursales', async () => {
    const { fixture, el } = await render();

    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    // Orden alfabético: Café Central primero, Sabor Politécnico segundo
    expect(rows[0].textContent).toContain('Café Central');
    expect(rows[0].textContent).toContain('Suspendido');
    expect(rows[0].textContent).toContain('0 sucursales');

    expect(rows[1].textContent).toContain('Sabor Politécnico');
    expect(rows[1].textContent).toContain('Activo');
    expect(rows[1].textContent).toContain('2 sucursales');
    expect(rows[1].textContent).toContain('1 activa');

    // Filtra por estado
    select(el, '#restaurantes-estado', 'suspendido');
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
    expect(el.querySelector('tbody')?.textContent).toContain('Café Central');
  });

  it('las acciones de cada fila son íconos con nombre accesible y descripción al pasar el mouse', async () => {
    const { el } = await render();

    const [suspended, active] = Array.from(el.querySelectorAll('tbody tr'));
    const tips = (row: Element) =>
      Array.from(row.querySelectorAll<HTMLButtonElement>('.actions button')).map((b) => {
        expect(b.getAttribute('aria-label')).toBeTruthy();
        expect(b.querySelector('sh-icon')).not.toBeNull();
        expect(b.textContent?.trim()).toBe('');
        return b.dataset['tooltip'];
      });

    expect(tips(active)).toEqual([
      'Renovar membresía',
      'Cambiar vencimiento',
      'Agregar sucursal',
      'Crear administrador',
      'Editar datos',
      'Suspender restaurante',
    ]);
    expect(tips(suspended)).toContain('Editar motivo de suspensión');
    expect(tips(suspended).at(-1)).toBe('Reactivar restaurante');
  });

  it('crea un restaurante, muestra error 400/409 junto al campo RUC y actualiza la lista', async () => {
    const { fixture, el } = await render();
    const toast = vi.spyOn(TestBed.inject(ToastService), 'success');

    el.querySelector<HTMLButtonElement>('[data-restaurant-action="create"]')!.click();
    await fixture.whenStable();

    // Validación en cliente
    type(el, '#r-ruc', '123');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    backend.expectNone(`${API}/restaurantes`);
    expect(el.querySelector('#r-nombre-error')?.textContent).toContain('nombre');
    expect(el.querySelector('#r-ruc-error')?.textContent).toContain('13 dígitos');

    // Error 409/400 del servidor por RUC duplicado
    type(el, '#r-nombre', 'La Hueca');
    type(el, '#r-ruc', '1790012345001');
    type(el, '#r-correo', 'admin@lahueca.test');
    type(el, '#r-telefono', '0998887766');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    backend
      .expectOne(`${API}/restaurantes`)
      .flush(
        { success: false, message: 'Ya existe un restaurante con ese RUC' },
        { status: 409, statusText: 'Conflict' },
      );
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    expect(el.querySelector('dialog')).not.toBeNull();
    expect(el.querySelector('#r-ruc')?.getAttribute('aria-invalid')).toBe('true');
    expect(el.querySelector('#r-ruc-error')?.textContent).toContain('Ya existe un restaurante');

    // Corrige RUC y guarda
    type(el, '#r-ruc', '1799999999001');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/restaurantes`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      nombre: 'La Hueca',
      ruc: '1799999999001',
      telefono: '0998887766',
      correo_electronico: 'admin@lahueca.test',
    });
    req.flush({
      success: true,
      data: {
        id: 3,
        nombre: 'La Hueca',
        ruc: '1799999999001',
        telefono: '0998887766',
        correo_electronico: 'admin@lahueca.test',
        estado: 'activo',
      },
    });
    await fixture.whenStable();

    expect(el.querySelector('dialog')).toBeNull();
    expect(el.querySelectorAll('tbody tr').length).toBe(3);
    expect(el.textContent).toContain('La Hueca');
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('creado'));
  });

  it('edita un restaurante existente con PUT /restaurantes/{id}', async () => {
    const { fixture, el } = await render();

    el.querySelector<HTMLButtonElement>('[aria-label="Editar Sabor Politécnico"]')!.click();
    await fixture.whenStable();

    type(el, '#r-nombre', 'Sabor Politécnico EPN');
    type(el, '#r-telefono', '');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/restaurantes/1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      nombre: 'Sabor Politécnico EPN',
      ruc: '1790012345001',
      telefono: null,
      correo_electronico: 'info@sabor.test',
      etiquetas_cocina: [],
    });
    req.flush({
      success: true,
      data: { ...RESTAURANTS[0], nombre: 'Sabor Politécnico EPN', telefono: null },
    });
    await fixture.whenStable();

    expect(el.querySelector('dialog')).toBeNull();
    expect(el.textContent).toContain('Sabor Politécnico EPN');
  });

  it('suspende un restaurante tras confirmación explicando RN-22 y permite reactivar', async () => {
    const { fixture, el } = await render();
    const toast = vi.spyOn(TestBed.inject(ToastService), 'success');

    el.querySelector<HTMLButtonElement>('[aria-label="Suspender Sabor Politécnico"]')!.click();
    await fixture.whenStable();

    const dialog = el.querySelector('dialog')!;
    expect(dialog.textContent).toContain('no recibe pedidos');
    expect(dialog.textContent).toContain('2 sucursales');

    // Confirmar suspensión
    dialog.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    const suspendReq = backend.expectOne(`${API}/restaurantes/1`);
    expect(suspendReq.request.method).toBe('PUT');
    expect(suspendReq.request.body).toEqual({ estado: 'suspendido' });
    suspendReq.flush({ success: true, data: { ...RESTAURANTS[0], estado: 'suspendido' } });
    await fixture.whenStable();

    expect(el.querySelector('dialog')).toBeNull();
    expect(el.querySelector('[aria-label="Reactivar Sabor Politécnico"]')).not.toBeNull();
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('suspendido'));

    // Reactivar Café Central
    el.querySelector<HTMLButtonElement>('[aria-label="Reactivar Café Central"]')!.click();
    await fixture.whenStable();
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    const activateReq = backend.expectOne(`${API}/restaurantes/2`);
    expect(activateReq.request.method).toBe('PUT');
    expect(activateReq.request.body).toEqual({ estado: 'activo' });
    activateReq.flush({ success: true, data: { ...RESTAURANTS[1], estado: 'activo' } });
    await fixture.whenStable();

    expect(el.querySelector('[aria-label="Suspender Café Central"]')).not.toBeNull();
  });

  it('suspender envía el motivo recortado y valida el máximo de 500', async () => {
    const { fixture, el } = await render();
    el.querySelector<HTMLButtonElement>('[aria-label="Suspender Sabor Politécnico"]')!.click();
    await fixture.whenStable();

    const area = el.querySelector<HTMLTextAreaElement>('#motivo-suspension')!;
    area.value = 'x'.repeat(501);
    area.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(el.querySelector('#motivo-suspension-error')?.textContent).toContain('500');
    backend.expectNone(`${API}/restaurantes/1`);

    area.value = '  Pago mensual pendiente  ';
    area.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    const req = backend.expectOne(`${API}/restaurantes/1`);
    expect(req.request.body).toEqual({
      estado: 'suspendido',
      motivo_suspension: 'Pago mensual pendiente',
    });
    req.flush({
      success: true,
      data: {
        ...RESTAURANTS[0],
        estado: 'suspendido',
        motivo_suspension: 'Pago mensual pendiente',
        suspendido_en: '2026-12-01T15:30:00Z',
      },
    });
    await fixture.whenStable();
    expect(el.textContent).toContain('Motivo: Pago mensual pendiente');
    expect(el.textContent).toContain('Suspendido el');
  });

  it('«Editar motivo» envía solo motivo_suspension', async () => {
    const restaurants = [
      RESTAURANTS[0],
      { ...RESTAURANTS[1], motivo_suspension: 'Viejo', suspendido_en: '2026-12-01T15:30:00Z' },
    ];
    const { fixture, el } = await render(SUPERADMIN_OVERRIDES, { restaurants, branches: BRANCHES });
    el.querySelector<HTMLButtonElement>(
      '[aria-label="Editar motivo de suspensión de Café Central"]',
    )!.click();
    await fixture.whenStable();
    const area = el.querySelector<HTMLTextAreaElement>('#motivo-suspension')!;
    expect(area.value).toBe('Viejo');
    area.value = 'Nuevo';
    area.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    const req = backend.expectOne(`${API}/restaurantes/2`);
    expect(req.request.body).toEqual({ motivo_suspension: 'Nuevo' });
    req.flush({ success: true, data: { ...restaurants[1], motivo_suspension: 'Nuevo' } });
    await fixture.whenStable();
    expect(el.textContent).toContain('Motivo: Nuevo');
  });

  it('acceso rápido «Agregar sucursal» reutiliza BranchDialog con restaurante preseleccionado', async () => {
    const { fixture, el } = await render();

    el.querySelector<HTMLButtonElement>('[aria-label="Agregar sucursal en Café Central"]')!.click();
    await fixture.whenStable();

    const restSelect = el.querySelector<HTMLSelectElement>('#s-restaurante')!;
    expect(restSelect.value).toBe('2');

    type(el, '#s-nombre', 'Sucursal Centro');
    type(el, '#s-direccion', 'Calle Sucre 100');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/sucursales`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({
      restaurante_id: 2,
      nombre: 'Sucursal Centro',
      direccion: 'Calle Sucre 100',
    });
    req.flush({
      success: true,
      data: {
        id: 20,
        restaurante_id: 2,
        nombre: 'Sucursal Centro',
        direccion: 'Calle Sucre 100',
        telefono: null,
        horario: null,
        activa: true,
        payphone_store_id: null,
        latitud: null,
        longitud: null,
      },
    });
    await fixture.whenStable();

    // El contador de sucursales de Café Central sube a 1 sucursal
    const firstRow = el.querySelectorAll('tbody tr')[0];
    expect(firstRow.textContent).toContain('Café Central');
    expect(firstRow.textContent).toContain('1 sucursal');
  });

  it('acceso rápido «Crear administrador» reutiliza EmployeeDialog preseleccionando admin_restaurante y restaurante', async () => {
    const { fixture, el } = await render();
    const toast = vi.spyOn(TestBed.inject(ToastService), 'success');

    el.querySelector<HTMLButtonElement>(
      '[aria-label="Crear administrador para Café Central"]',
    )!.click();
    await fixture.whenStable();

    const cargoSelect = el.querySelector<HTMLSelectElement>('#u-cargo')!;
    expect(cargoSelect.value).toBe('admin_restaurante');
    const cargoOptions = [...cargoSelect.querySelectorAll('option')].map((o) => o.value);
    expect(cargoOptions).not.toContain('superadmin');

    const restSelect = el.querySelector<HTMLSelectElement>('#u-restaurante')!;
    expect(restSelect.value).toBe('2');

    type(el, '#u-nombres', 'Lucía');
    type(el, '#u-apellidos', 'Cárdenas');
    type(el, '#u-identificacion', '1722334455');
    type(el, '#u-correo', 'lucia@central.test');
    type(el, '#u-contrasenia', 'AdminCentral1!');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/empleados`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      identificacion: '1722334455',
      nombres: 'Lucía',
      apellidos: 'Cárdenas',
      correo_electronico: 'lucia@central.test',
      telefono: null,
      cargo: 'admin_restaurante',
      turno_trabajo: null,
      contrasenia: 'AdminCentral1!',
      restaurante_id: 2,
    });
    req.flush({
      success: true,
      data: {
        id: 50,
        identificacion: '1722334455',
        nombres: 'Lucía',
        apellidos: 'Cárdenas',
        correo_electronico: 'lucia@central.test',
        telefono: null,
        cargo: 'admin_restaurante',
        turno_trabajo: null,
        restaurante_id: 2,
        sucursal_id: null,
      },
    });
    await fixture.whenStable();

    expect(el.querySelector('dialog')).toBeNull();
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Lucía Cárdenas'));
  });

  it('un no-superadmin no carga restaurantes ni ve el menú de Restaurantes', async () => {
    const nonSuperadmins = [
      staffUser({ rol: 'admin', cargo: 'admin_restaurante', restaurante_id: 1, sucursal_id: null }),
      staffUser({ rol: 'admin', cargo: 'admin', restaurante_id: 1, sucursal_id: 10 }),
      staffUser({ rol: 'cajero', cargo: 'cajero', restaurante_id: 1, sucursal_id: 10 }),
      staffUser({ rol: 'empleado', cargo: 'empleado', restaurante_id: 1, sucursal_id: 10 }),
      staffUser({ rol: 'mesero', cargo: 'mesero', restaurante_id: 1, sucursal_id: 10 }),
      staffUser({ rol: 'cocinero', cargo: 'cocinero', restaurante_id: 1, sucursal_id: 10 }),
    ];

    for (const u of nonSuperadmins) {
      expect(menuFor(u).some((item) => item.path === '/restaurantes')).toBe(false);
    }
    expect(
      menuFor(staffUser(SUPERADMIN_OVERRIDES)).some((item) => item.path === '/restaurantes'),
    ).toBe(true);

    const { el } = await render(
      { rol: 'admin', cargo: 'admin_restaurante', restaurante_id: 1, sucursal_id: null },
      {},
    );
    backend.expectNone(`${API}/restaurantes`);
    backend.expectNone(`${API}/sucursales/gestion`);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('No tienes permisos');
  });
});

describe('permisos de ruta /restaurantes y menú en Shell', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
  });

  it('redirige a un no-superadmin que intenta abrir /restaurantes y oculta el enlace en el menú', async () => {
    TestBed.inject(SessionStore).start(
      fakeJwt(3600),
      staffUser({ rol: 'admin', cargo: 'admin_restaurante', restaurante_id: 1, sucursal_id: null }),
    );
    const toast = vi.spyOn(TestBed.inject(ToastService), 'error');
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/restaurantes');
    expect(TestBed.inject(Router).url).toBe('/dashboard');
    expect(toast).toHaveBeenCalled();

    const shellFixture = TestBed.createComponent(Shell);
    await shellFixture.whenStable();
    const links = [...(shellFixture.nativeElement as HTMLElement).querySelectorAll('nav a')].map(
      (a) => a.textContent?.trim(),
    );
    expect(links).not.toContain('Restaurantes');
  });

  it('permite al superadmin abrir /restaurantes y muestra la entrada en el menú', async () => {
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser(SUPERADMIN_OVERRIDES));
    const shellFixture = TestBed.createComponent(Shell);
    await shellFixture.whenStable();
    const links = [...(shellFixture.nativeElement as HTMLElement).querySelectorAll('nav a')].map(
      (a) => a.textContent?.trim(),
    );
    expect(links).toContain('Restaurantes');
    expect(
      (shellFixture.nativeElement as HTMLElement).querySelector('.topbar__role')?.textContent,
    ).toContain('Superadministrador');

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/restaurantes');
    const backend = TestBed.inject(HttpTestingController);
    backend.expectOne(`${API}/restaurantes`).flush({ success: true, data: RESTAURANTS });
    backend.expectOne(`${API}/sucursales/gestion`).flush({ success: true, data: BRANCHES });
    expect(TestBed.inject(Router).url).toBe('/restaurantes');
    backend.verify();
  });
});
