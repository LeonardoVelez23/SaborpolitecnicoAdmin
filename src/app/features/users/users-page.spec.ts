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
import { BranchOption } from '../../core/branches/branch-directory-api';
import { ToastService } from '../../core/ui/toast.service';
import { Employee, RestaurantOption } from './users-api';
import { UsersPage } from './users-page';

const API = 'https://api.test/api/v1';

const BRANCHES: BranchOption[] = [
  { id: 10, nombre: 'Matriz', restaurante_id: 1, restaurante: { id: 1, nombre: 'Sabor Poli' } },
  { id: 20, nombre: 'Norte', restaurante_id: 1, restaurante: { id: 1, nombre: 'Sabor Poli' } },
];

const RESTAURANTS: RestaurantOption[] = [
  { id: 1, nombre: 'Sabor Poli', estado: 'activo' },
  { id: 2, nombre: 'La Hueca', estado: 'activo' },
];

const EMPLOYEES: Employee[] = [
  {
    id: 1,
    identificacion: '1700000001',
    nombres: 'Andrea',
    apellidos: 'Vega',
    correo_electronico: 'andrea@example.com',
    telefono: '0991112222',
    cargo: 'admin_restaurante',
    turno_trabajo: 'Tiempo completo',
    restaurante_id: 1,
    sucursal_id: null,
  },
  {
    id: 2,
    identificacion: '1700000002',
    nombres: 'Jorge',
    apellidos: 'Torres',
    correo_electronico: 'jorge@example.com',
    telefono: null,
    cargo: 'cajero',
    turno_trabajo: 'Mañana',
    restaurante_id: 1,
    sucursal_id: 10,
  },
  {
    id: 3,
    identificacion: '1700000003',
    nombres: 'Sofía',
    apellidos: 'Ramírez',
    correo_electronico: 'sofia@example.com',
    telefono: '0987654321',
    cargo: 'mesero',
    turno_trabajo: 'Tarde',
    restaurante_id: 1,
    sucursal_id: 20,
  },
];

describe('UsersPage', () => {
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
      imports: [UsersPage],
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
    userOverrides: Partial<StaffUser> = {
      id: 1,
      rol: 'admin',
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    },
    options: {
      employees?: Employee[];
      branches?: BranchOption[];
      restaurants?: RestaurantOption[];
    } = {},
  ) {
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser(userOverrides));
    const fixture = TestBed.createComponent(UsersPage);

    if (options.branches) {
      backend.expectOne(`${API}/sucursales`).flush({ success: true, data: options.branches });
    }
    if (options.employees) {
      backend.expectOne(`${API}/empleados`).flush({ success: true, data: options.employees });
    }
    if (options.restaurants) {
      backend.expectOne(`${API}/restaurantes`).flush({ success: true, data: options.restaurants });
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

  it('lista personal del alcance y filtra por búsqueda, cargo y sucursal (BranchContext)', async () => {
    const { fixture, el } = await render(undefined, {
      employees: EMPLOYEES,
      branches: BRANCHES,
    });

    expect(el.querySelectorAll('tbody tr').length).toBe(3);
    expect(el.textContent).toContain('Sofía Ramírez');
    expect(el.textContent).toContain('Jorge Torres');
    expect(el.textContent).toContain('Andrea Vega');

    // Filtro por búsqueda
    type(el, '#usuarios-buscar', 'sofia');
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
    expect(el.querySelector('tbody')?.textContent).toContain('Sofía Ramírez');

    // Limpiar y filtrar por cargo
    type(el, '#usuarios-buscar', '');
    select(el, '#usuarios-cargo', 'cajero');
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
    expect(el.querySelector('tbody')?.textContent).toContain('Jorge Torres');

    // Limpiar cargo y filtrar por sucursal vía BranchContext
    select(el, '#usuarios-cargo', 'todos');
    select(el, '#usuarios-sucursal', '20');
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
    expect(el.querySelector('tbody')?.textContent).toContain('Sofía Ramírez');
  });

  it('crea un empleado con política de contraseña en vivo y actualiza la tabla', async () => {
    const { fixture, el } = await render(undefined, {
      employees: EMPLOYEES,
      branches: BRANCHES,
    });
    const toast = vi.spyOn(TestBed.inject(ToastService), 'success');

    el.querySelector<HTMLButtonElement>('[data-user-action="create"]')!.click();
    await fixture.whenStable();

    // Cargos disponibles respetan RN-24 (sin superadmin para admin_restaurante)
    const cargoValues = [...el.querySelectorAll<HTMLOptionElement>('#u-cargo option')].map(
      (o) => o.value,
    );
    expect(cargoValues).toContain('admin_restaurante');
    expect(cargoValues).not.toContain('superadmin');

    type(el, '#u-nombres', 'Carlos');
    type(el, '#u-apellidos', 'Méndez');
    type(el, '#u-identificacion', '1755667788');
    type(el, '#u-correo', 'carlos@example.com');
    type(el, '#u-telefono', '0990001111');
    select(el, '#u-cargo', 'cocinero');
    type(el, '#u-turno', 'Noche');
    select(el, '#u-sucursal', '10');

    // Contraseña débil: requisitos en vivo marcan pendientes y no envía
    type(el, '#u-contrasenia', 'debil');
    await fixture.whenStable();
    expect(el.querySelectorAll('.policy-list__item--met').length).toBe(0);

    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    backend.expectNone(`${API}/empleados`);
    expect(el.querySelector('#u-contrasenia-error')?.textContent).toContain('8 caracteres');

    // Contraseña válida cumple los 4 requisitos en vivo
    type(el, '#u-contrasenia', 'Cocina2026!');
    await fixture.whenStable();
    expect(el.querySelectorAll('.policy-list__item--met').length).toBe(4);

    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    const req = backend.expectOne(`${API}/empleados`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      identificacion: '1755667788',
      nombres: 'Carlos',
      apellidos: 'Méndez',
      correo_electronico: 'carlos@example.com',
      telefono: '0990001111',
      cargo: 'cocinero',
      turno_trabajo: 'Noche',
      contrasenia: 'Cocina2026!',
      sucursal_id: 10,
    });
    req.flush({
      success: true,
      data: {
        id: 4,
        identificacion: '1755667788',
        nombres: 'Carlos',
        apellidos: 'Méndez',
        correo_electronico: 'carlos@example.com',
        telefono: '0990001111',
        cargo: 'cocinero',
        turno_trabajo: 'Noche',
        restaurante_id: 1,
        sucursal_id: 10,
      },
    });
    await fixture.whenStable();

    expect(el.querySelector('dialog')).toBeNull();
    expect(el.querySelectorAll('tbody tr').length).toBe(4);
    expect(el.textContent).toContain('Carlos Méndez');
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('creado'));
  });

  it('edita un empleado existente con PUT /empleados/{id}', async () => {
    const { fixture, el } = await render(
      { id: 99, rol: 'admin', cargo: 'admin', restaurante_id: 1, sucursal_id: 10 },
      { employees: [EMPLOYEES[1]] },
    );

    // Admin de sucursal no ve selector de sucursal
    expect(el.querySelector('#usuarios-sucursal')).toBeNull();

    el.querySelector<HTMLButtonElement>('[aria-label="Editar a Jorge Torres"]')!.click();
    await fixture.whenStable();

    expect(el.querySelector('#u-sucursal')).toBeNull();
    type(el, '#u-turno', 'Tarde');
    select(el, '#u-cargo', 'mesero');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/empleados/2`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      identificacion: '1700000002',
      nombres: 'Jorge',
      apellidos: 'Torres',
      correo_electronico: 'jorge@example.com',
      telefono: null,
      cargo: 'mesero',
      turno_trabajo: 'Tarde',
    });
    req.flush({
      success: true,
      data: { ...EMPLOYEES[1], cargo: 'mesero', turno_trabajo: 'Tarde' },
    });
    await fixture.whenStable();

    expect(el.querySelector('dialog')).toBeNull();
    expect(el.textContent).toContain('Mesero');
    expect(el.textContent).toContain('Tarde');
  });

  it('permite crear y editar un empleado con cargo repartidor (nivel sucursal)', async () => {
    const { fixture, el } = await render(
      { id: 99, rol: 'admin', cargo: 'admin', restaurante_id: 1, sucursal_id: 10 },
      { employees: [EMPLOYEES[1]] },
    );

    el.querySelector<HTMLButtonElement>('[data-user-action="create"]')!.click();
    await fixture.whenStable();

    const cargoOptions = [...el.querySelectorAll<HTMLOptionElement>('#u-cargo option')];
    const repOpt = cargoOptions.find((o) => o.value === 'repartidor');
    expect(repOpt?.textContent).toContain('Repartidor (Sucursal)');

    type(el, '#u-nombres', 'Diego');
    type(el, '#u-apellidos', 'Paredes');
    type(el, '#u-identificacion', '1788990011');
    type(el, '#u-correo', 'diego@example.com');
    select(el, '#u-cargo', 'repartidor');
    type(el, '#u-contrasenia', 'Reparto1!');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/empleados`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body.cargo).toBe('repartidor');
    req.flush({
      success: true,
      data: {
        id: 15,
        identificacion: '1788990011',
        nombres: 'Diego',
        apellidos: 'Paredes',
        correo_electronico: 'diego@example.com',
        telefono: null,
        cargo: 'repartidor',
        turno_trabajo: null,
        restaurante_id: 1,
        sucursal_id: 10,
      },
    });
    await fixture.whenStable();
    expect(el.textContent).toContain('Diego Paredes');
    expect(el.textContent).toContain('Repartidor');
  });

  it('muestra error 409 duplicado en role="alert" y junto al campo afectado', async () => {
    const { fixture, el } = await render(
      { id: 99, rol: 'admin', cargo: 'admin', restaurante_id: 1, sucursal_id: 10 },
      { employees: [EMPLOYEES[1]] },
    );

    el.querySelector<HTMLButtonElement>('[data-user-action="create"]')!.click();
    await fixture.whenStable();

    type(el, '#u-nombres', 'Duplicado');
    type(el, '#u-apellidos', 'Test');
    type(el, '#u-identificacion', '1700000002');
    type(el, '#u-correo', 'jorge@example.com');
    type(el, '#u-contrasenia', 'Valida123!');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    backend.expectOne(`${API}/empleados`).flush(
      {
        success: false,
        message: 'Ya existe un empleado con esa identificación o correo electrónico',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    expect(el.querySelector('dialog')).not.toBeNull();
    const alerts = [...el.querySelectorAll('dialog [role="alert"]')].map(
      (n) => n.textContent ?? '',
    );
    expect(alerts.some((t) => t.includes('Ya existe un empleado'))).toBe(true);
    expect(el.querySelector('#u-identificacion')?.getAttribute('aria-invalid')).toBe('true');
    expect(el.querySelector('#u-correo')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('elimina a otro empleado tras confirmación y no ofrece eliminar la propia cuenta', async () => {
    const { fixture, el } = await render(undefined, {
      employees: EMPLOYEES,
      branches: BRANCHES,
    });

    // El usuario autenticado (id 1, Andrea Vega) no tiene botón Eliminar
    expect(el.querySelector('[aria-label="Eliminar a Andrea Vega"]')).toBeNull();

    // Eliminar a Jorge Torres (id 2)
    el.querySelector<HTMLButtonElement>('[aria-label="Eliminar a Jorge Torres"]')!.click();
    await fixture.whenStable();
    el.querySelector<HTMLButtonElement>(
      '[aria-label="Confirmar eliminación de Jorge Torres"]',
    )!.click();

    const req = backend.expectOne(`${API}/empleados/2`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ success: true, message: 'Empleado eliminado correctamente' });
    await fixture.whenStable();

    expect(el.querySelectorAll('tbody tr').length).toBe(2);
    expect(el.textContent).not.toContain('Jorge Torres');
  });

  it('superadmin puede crear un admin_restaurante eligiendo restaurante', async () => {
    const { fixture, el } = await render(
      { id: 1, rol: 'admin', cargo: 'superadmin', restaurante_id: null, sucursal_id: null },
      { employees: EMPLOYEES, branches: BRANCHES, restaurants: RESTAURANTS },
    );

    el.querySelector<HTMLButtonElement>('[data-user-action="create"]')!.click();
    await fixture.whenStable();

    // Ni siquiera el superadmin ve superadmin como cargo asignable
    const cargoValues = [...el.querySelectorAll<HTMLOptionElement>('#u-cargo option')].map(
      (o) => o.value,
    );
    expect(cargoValues).toContain('admin_restaurante');
    expect(cargoValues).not.toContain('superadmin');

    type(el, '#u-nombres', 'Luis');
    type(el, '#u-apellidos', 'Paredes');
    type(el, '#u-identificacion', '1799887766');
    type(el, '#u-correo', 'luis@lahueca.com');
    select(el, '#u-cargo', 'admin_restaurante');
    await fixture.whenStable();

    expect(el.querySelector('#u-restaurante')).not.toBeNull();
    expect(el.querySelector('#u-sucursal')).toBeNull();

    select(el, '#u-restaurante', '2');
    type(el, '#u-contrasenia', 'AdminHueca1!');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/empleados`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      identificacion: '1799887766',
      nombres: 'Luis',
      apellidos: 'Paredes',
      correo_electronico: 'luis@lahueca.com',
      telefono: null,
      cargo: 'admin_restaurante',
      turno_trabajo: null,
      contrasenia: 'AdminHueca1!',
      restaurante_id: 2,
    });
    req.flush({
      success: true,
      data: {
        id: 20,
        identificacion: '1799887766',
        nombres: 'Luis',
        apellidos: 'Paredes',
        correo_electronico: 'luis@lahueca.com',
        telefono: null,
        cargo: 'admin_restaurante',
        turno_trabajo: null,
        restaurante_id: 2,
        sucursal_id: null,
      },
    });
    await fixture.whenStable();
    expect(el.textContent).toContain('Todas las sucursales · La Hueca');
  });

  it('un no-admin no ve Usuarios en el menú ni puede cargar empleados', async () => {
    for (const rol of ['cajero', 'empleado', 'mesero', 'cocinero'] as const) {
      expect(menuFor(rol).some((item) => item.path === '/usuarios')).toBe(false);
    }

    const { el } = await render({
      id: 4,
      rol: 'cajero',
      cargo: 'cajero',
      restaurante_id: 1,
      sucursal_id: 10,
    });
    backend.expectNone(`${API}/empleados`);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('No tienes permisos');
  });
});

describe('permisos de ruta /usuarios (CA-08)', () => {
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

  it('redirige a un no-admin si intenta navegar directamente a /usuarios', async () => {
    TestBed.inject(SessionStore).start(
      fakeJwt(3600),
      staffUser({ rol: 'cajero', cargo: 'cajero', sucursal_id: 10 }),
    );
    const toast = vi.spyOn(TestBed.inject(ToastService), 'error');
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/usuarios');
    expect(TestBed.inject(Router).url).toBe('/dashboard');
    expect(toast).toHaveBeenCalled();
  });
});
