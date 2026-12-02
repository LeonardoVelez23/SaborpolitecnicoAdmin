import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { StaffRole } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { DiningTable } from './tables-api';
import { TablesPage } from './tables-page';

const API = 'https://api.test/api/v1';

const TABLES: DiningTable[] = [
  {
    id: 10,
    sucursal_id: 1,
    nombre: 'Mesa 10',
    activa: true,
    creado_en: '2026-11-24T12:00:00Z',
    ocupada: false,
    pedidos_abiertos: 0,
    total_pendiente: 0,
  },
  {
    id: 2,
    sucursal_id: 1,
    nombre: 'Mesa 2',
    activa: true,
    creado_en: '2026-11-24T12:00:00Z',
    ocupada: true,
    pedidos_abiertos: 2,
    total_pendiente: 14.5,
  },
  {
    id: 3,
    sucursal_id: 1,
    nombre: 'Terraza',
    activa: false,
    creado_en: '2026-11-24T12:00:00Z',
    ocupada: false,
    pedidos_abiertos: 0,
    total_pendiente: 0,
  },
];

describe('TablesPage', () => {
  let backend: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [TablesPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  async function render(rol: StaffRole, sucursal_id: number | null = 1, cargo?: string | null) {
    TestBed.inject(SessionStore).start(
      fakeJwt(3600),
      staffUser({ rol, sucursal_id, cargo: cargo !== undefined ? cargo : rol }),
    );
    const fixture = TestBed.createComponent(TablesPage);
    if (sucursal_id) {
      backend
        .expectOne(`${API}/mesas?sucursal_id=${sucursal_id}&incluir_inactivas=true`)
        .flush({ success: true, data: TABLES });
    }
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const button = (el: HTMLElement, label: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);

  it('lista mesas ordenadas naturalmente (Mesa 2 antes que Mesa 10) con ocupación y estado', async () => {
    const { el } = await render('cajero');
    const rows = [...el.querySelectorAll('tbody tr')];
    expect(rows.length).toBe(3);
    expect(rows[0].textContent).toContain('Mesa 2');
    expect(rows[0].textContent).toContain('Ocupada');
    expect(rows[0].textContent).toContain('2 pedidos');
    expect(rows[1].textContent).toContain('Mesa 10');
    expect(rows[2].textContent).toContain('Terraza');
    expect(rows[2].textContent).toContain('Inactiva');
  });

  it('crea una mesa en la sucursal fija sin enviar sucursal_id', async () => {
    const { fixture, el } = await render('cajero');
    const input = el.querySelector<HTMLInputElement>('#nueva-mesa')!;
    input.value = 'Mesa 11';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    el.querySelector<HTMLFormElement>('.create-form')!.dispatchEvent(new Event('submit'));
    const req = backend.expectOne(`${API}/mesas`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ nombre: 'Mesa 11' });
    req.flush({
      success: true,
      data: {
        id: 11,
        sucursal_id: 1,
        nombre: 'Mesa 11',
        activa: true,
        creado_en: '2026-11-24T13:00:00Z',
      },
    });
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr').length).toBe(4);
    expect(el.textContent).toContain('Mesa 11');
  });

  it('renombra una mesa', async () => {
    const { fixture, el } = await render('cajero');
    (el.querySelector('[aria-label="Renombrar Mesa 10"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    const input = el.querySelector<HTMLInputElement>('.rename-input')!;
    input.value = 'Mesa VIP';
    input.dispatchEvent(new Event('input'));
    button(el, 'Guardar')!.click();

    const req = backend.expectOne(`${API}/mesas/10`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ nombre: 'Mesa VIP' });
    req.flush({ success: true, data: { ...TABLES[0], nombre: 'Mesa VIP' } });
    await fixture.whenStable();
    expect(el.textContent).toContain('Mesa VIP');
  });

  it('activa y desactiva una mesa', async () => {
    const { fixture, el } = await render('cajero');
    (el.querySelector('[aria-label="Activar Terraza"]') as HTMLButtonElement).click();

    const req = backend.expectOne(`${API}/mesas/3`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ activa: true });
    req.flush({ success: true, data: { ...TABLES[2], activa: true } });
    await fixture.whenStable();
    expect(el.querySelector('[aria-label="Desactivar Terraza"]')).not.toBeNull();
  });

  it('el cajero no ve Eliminar; el admin elimina tras confirmar', async () => {
    const cajeroView = await render('cajero');
    expect(cajeroView.el.querySelector('[aria-label="Eliminar Terraza"]')).toBeNull();
    cajeroView.fixture.destroy();

    const { fixture, el } = await render('admin');
    (el.querySelector('[aria-label="Eliminar Terraza"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    button(el, 'Sí')!.click();

    const req = backend.expectOne(`${API}/mesas/3`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ success: true, data: null });
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr').length).toBe(2);
  });

  it('filtra mesas por estado (activas / inactivas)', async () => {
    const { fixture, el } = await render('cajero');
    const select = el.querySelector<HTMLSelectElement>('#estado-mesa')!;
    select.value = 'inactivas';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('Terraza');
  });

  it('admin_restaurante usa el selector de sucursal y envía sucursal_id al crear', async () => {
    const { fixture, el } = await render('admin', null, 'admin_restaurante');
    backend.expectOne(`${API}/sucursales`).flush({
      success: true,
      data: [
        { id: 1, nombre: 'Principal', restaurante_id: 1 },
        { id: 2, nombre: 'Norte', restaurante_id: 1 },
      ],
    });
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(el.textContent).toContain('Elige una sucursal');

    const select = el.querySelector<HTMLSelectElement>('#sucursal')!;
    select.value = '2';
    select.dispatchEvent(new Event('change'));
    backend
      .expectOne(`${API}/mesas?sucursal_id=2&incluir_inactivas=true`)
      .flush({ success: true, data: [] });
    await fixture.whenStable();
    expect(el.textContent).toContain('Aún no hay mesas en esta sucursal.');

    const input = el.querySelector<HTMLInputElement>('#nueva-mesa')!;
    input.value = 'Barra 1';
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('.create-form')!.dispatchEvent(new Event('submit'));

    const postReq = backend.expectOne(`${API}/mesas`);
    expect(postReq.request.body).toEqual({ nombre: 'Barra 1', sucursal_id: 2 });
    postReq.flush({
      success: true,
      data: {
        id: 20,
        sucursal_id: 2,
        nombre: 'Barra 1',
        activa: true,
        creado_en: '2026-11-24T13:00:00Z',
      },
    });
    await fixture.whenStable();
    expect(el.textContent).toContain('Barra 1');
  });

  it('personal sin alcance multi-sucursal y sin sucursal asignada ve aviso y no consulta datos', async () => {
    const { el } = await render('cajero', null, 'cajero');
    const status = el.querySelector('[role="status"]');
    expect(status?.textContent?.trim()).toBe(
      'No tienes una sucursal asignada. Pide a un administrador que te asigne una.',
    );
    expect(el.querySelector('#sucursal')).toBeNull();
    expect(el.textContent).not.toContain('Elige una sucursal');
    backend.verify();
  });

  it('admin de sucursal sin sucursal asignada ve aviso y no ve selector', async () => {
    const { el } = await render('admin', null, 'admin');
    const status = el.querySelector('[role="status"]');
    expect(status?.textContent?.trim()).toBe(
      'No tienes una sucursal asignada. Pide a un administrador que te asigne una.',
    );
    expect(el.querySelector('#sucursal')).toBeNull();
    backend.verify();
  });
});
