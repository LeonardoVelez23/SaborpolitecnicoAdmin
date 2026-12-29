import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MapPicker } from '../../shared/map-picker/map-picker';
import { API_BASE_URL } from '../../core/api/api';
import { SessionStore, StaffUser } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { ManagedBranch } from './branches-api';
import { BranchesPage } from './branches-page';
import { COORDINATES_HELP, formatBranchPauseLabel } from './branch-rules';

const API = 'https://api.test/api/v1';

const BRANCHES: ManagedBranch[] = [
  {
    id: 1,
    restaurante_id: 1,
    nombre: 'Principal',
    direccion: 'Av. Ladrón de Guevara E11-253',
    telefono: '022555111',
    horario: { lunes: [['07:00', '16:00']] },
    activa: true,
    payphone_store_id: 'ST-1',
    latitud: -0.210345,
    longitud: -78.488512,
    tiempo_estimado_min: 15,
    calificacion_promedio: 4.6,
    calificaciones_total: 32,
    restaurante: { id: 1, nombre: 'Sabor Politécnico' },
  },
  {
    id: 2,
    restaurante_id: 1,
    nombre: 'Norte',
    direccion: 'Av. Amazonas y Colón',
    telefono: null,
    horario: null,
    activa: false,
    payphone_store_id: null,
    latitud: null,
    longitud: null,
    calificacion_promedio: null,
    calificaciones_total: 0,
    restaurante: { id: 1, nombre: 'Sabor Politécnico' },
  },
];

describe('BranchesPage', () => {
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
      imports: [BranchesPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  async function render(userOverrides: Partial<StaffUser>, withRestaurants = false) {
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser(userOverrides));
    const fixture = TestBed.createComponent(BranchesPage);
    backend.expectOne(`${API}/sucursales/gestion`).flush({ success: true, data: BRANCHES });
    if (withRestaurants) {
      backend
        .expectOne(`${API}/restaurantes`)
        .flush({ success: true, data: [{ id: 1, nombre: 'Sabor Politécnico' }] });
    }
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const type = (el: HTMLElement, selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  it('lista las sucursales con sus coordenadas y estado', async () => {
    const { el } = await render({
      rol: 'admin',
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    });
    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(el.textContent).toContain('-0.210345, -78.488512');
    expect(el.textContent).toContain('Sin coordenadas');
  });

  it('muestra el tiempo estimado de cada sucursal o «—»', async () => {
    const { el } = await render({
      rol: 'admin',
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    });
    const cells = Array.from(el.querySelectorAll('tbody td.eta')).map((c) => c.textContent?.trim());
    expect(cells.sort()).toEqual(['sin', '~15 min'].map((x) => (x === 'sin' ? '—' : x)).sort());
  });

  it('muestra la calificación promedio de cada sucursal o «Sin calificaciones»', async () => {
    const { el } = await render({
      rol: 'admin',
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    });
    const cells = Array.from(el.querySelectorAll('tbody td.rating')).map((c) =>
      c.textContent?.trim(),
    );
    expect(cells).toEqual(['Sin calificaciones', '4,6 ★ (32 calificaciones)']);
  });

  it('crea una sucursal pegando "lat, lng" en un solo campo', async () => {
    const { fixture, el } = await render({
      rol: 'admin',
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    });

    (el.querySelector('.btn--primary') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(el.textContent).toContain(COORDINATES_HELP);

    type(el, '#s-nombre', 'Sur');
    type(el, '#s-direccion', 'Av. Maldonado 123');

    const latInput = el.querySelector<HTMLInputElement>('#s-latitud')!;
    const pasteEvent = new Event('paste', { cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: () => '-0.180653, -78.467834' },
    });
    latInput.dispatchEvent(pasteEvent);
    await fixture.whenStable();

    expect(latInput.value).toBe('-0.180653');
    expect(el.querySelector<HTMLInputElement>('#s-longitud')!.value).toBe('-78.467834');

    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    const req = backend.expectOne(`${API}/sucursales`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      nombre: 'Sur',
      direccion: 'Av. Maldonado 123',
      activa: true,
      horario: null,
      latitud: -0.180653,
      longitud: -78.467834,
    });
    req.flush({
      success: true,
      data: {
        id: 3,
        restaurante_id: 1,
        nombre: 'Sur',
        direccion: 'Av. Maldonado 123',
        telefono: null,
        horario: null,
        activa: true,
        payphone_store_id: null,
        latitud: -0.180653,
        longitud: -78.467834,
      },
    });
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr').length).toBe(3);
  });

  it('impide guardar coordenadas incompletas o fuera de rango', async () => {
    const { fixture, el } = await render({
      rol: 'admin',
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    });

    (el.querySelector('.btn--primary') as HTMLButtonElement).click();
    await fixture.whenStable();

    type(el, '#s-nombre', 'Valle');
    type(el, '#s-direccion', 'Av. Ilaló');
    type(el, '#s-latitud', '-0.180653');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    backend.expectNone(`${API}/sucursales`);
    expect(el.textContent).toContain('Ingresa también la longitud');

    type(el, '#s-latitud', '95');
    type(el, '#s-longitud', '-78.467834');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    backend.expectNone(`${API}/sucursales`);
    expect(el.textContent).toContain('La latitud debe estar entre -90 y 90.');

    type(el, '#s-latitud', '-0.1806534');
    type(el, '#s-longitud', '-78.467834');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    backend.expectNone(`${API}/sucursales`);
    expect(el.textContent).toContain('Máximo 6 decimales.');
  });

  it('permite quitar las coordenadas al editar enviando ambos valores en null', async () => {
    const { fixture, el } = await render({
      rol: 'admin',
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    });

    (el.querySelector('[aria-label="Editar Principal"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    (el.querySelector('.coords__clear') as HTMLButtonElement).click();
    await fixture.whenStable();

    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    const req = backend.expectOne(`${API}/sucursales/1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.latitud).toBeNull();
    expect(req.request.body.longitud).toBeNull();
    req.flush({ success: true, data: { ...BRANCHES[0], latitud: null, longitud: null } });
    await fixture.whenStable();
  });

  it('el admin de restaurante guarda el ID de Google Maps y ve el enlace de prueba', async () => {
    const { fixture, el } = await render({
      rol: 'admin',
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    });

    (el.querySelector('[aria-label="Editar Principal"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(el.querySelector('a[href*="place-id"][rel="noopener"]')).not.toBeNull();
    expect(el.querySelector('a[href*="query_place_id"]')).toBeNull();

    type(el, '#s-place-id', 'corto');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    backend.expectNone(`${API}/sucursales/1`);
    expect(el.querySelector('#s-place-id')!.getAttribute('aria-invalid')).toBe('true');

    type(el, '#s-place-id', 'ChIJN1t_tDeuEmsRUsoyG83frY4');
    await fixture.whenStable();
    const test = el.querySelector<HTMLAnchorElement>('a[href*="query_place_id"]')!;
    expect(test.href).toContain('query=Principal&query_place_id=ChIJN1t_tDeuEmsRUsoyG83frY4');
    expect(test.target).toBe('_blank');

    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    const req = backend.expectOne(`${API}/sucursales/1`);
    expect(req.request.body.google_place_id).toBe('ChIJN1t_tDeuEmsRUsoyG83frY4');
    req.flush({ success: true, data: BRANCHES[0] });
    await fixture.whenStable();
  });

  it('el admin de sucursal solo edita teléfono, horario y campos envio_* (nunca campos protegidos)', async () => {
    const { fixture, el } = await render({
      rol: 'admin',
      cargo: 'admin',
      restaurante_id: 1,
      sucursal_id: 1,
    });

    expect(el.querySelector('.btn--primary')).toBeNull();
    expect(el.querySelector('[aria-label="Desactivar Principal"]')).toBeNull();

    (el.querySelector('[aria-label="Editar Principal"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(el.querySelector('#s-latitud')).toBeNull();
    expect(el.querySelector('#s-place-id')).toBeNull();
    expect(el.querySelector('#s-envio-activo')).not.toBeNull();

    type(el, '#s-telefono', '099888777');
    const toggle = el.querySelector<HTMLInputElement>('#s-envio-activo')!;
    toggle.click();
    await fixture.whenStable();
    type(el, '#s-envio-radio', '4.5');
    type(el, '#s-envio-costo', '2.5');
    type(el, '#s-envio-minimo', '10');
    type(el, '#s-envio-minutos', '20');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/sucursales/1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      telefono: '099888777',
      horario: { lunes: [['07:00', '16:00']] },
      envio_activo: true,
      envio_radio_km: 4.5,
      envio_costo: 2.5,
      envio_minimo: 10,
      envio_minutos_extra: 20,
    });
    expect('nombre' in req.request.body).toBe(false);
    expect('direccion' in req.request.body).toBe(false);
    expect('latitud' in req.request.body).toBe(false);
    expect('activa' in req.request.body).toBe(false);
    req.flush({
      success: true,
      data: {
        ...BRANCHES[0],
        telefono: '099888777',
        envio_activo: true,
        envio_radio_km: 4.5,
        envio_costo: 2.5,
        envio_minimo: 10,
        envio_minutos_extra: 20,
      },
    });
    await fixture.whenStable();
    expect(el.textContent).toContain('Envíos activos');
  });

  it('impide activar envíos a domicilio sin ubicación o sin radio y muestra errores en los campos', async () => {
    const { fixture, el } = await render({
      rol: 'admin',
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    });

    // Sucursal Norte (id 2) no tiene coordenadas
    (el.querySelector('[aria-label="Editar Norte"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    const toggle = el.querySelector<HTMLInputElement>('#s-envio-activo')!;
    toggle.click();
    await fixture.whenStable();

    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    backend.expectNone(`${API}/sucursales/2`);
    expect(el.querySelector('#s-envio-activo-error')?.textContent).toContain('ubicación');
    expect(el.querySelector('#s-envio-radio-error')?.textContent).toContain('0,1 y 50');
    expect(el.querySelector('#s-envio-activo')?.getAttribute('aria-invalid')).toBe('true');
    expect(el.querySelector('#s-envio-radio')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('lee la configuración de envíos desde los campos envio_* de gestión y no desde el objeto público envio', async () => {
    TestBed.inject(SessionStore).start(
      fakeJwt(3600),
      staffUser({
        rol: 'admin',
        cargo: 'admin_restaurante',
        restaurante_id: 1,
        sucursal_id: null,
      }),
    );
    const fixture = TestBed.createComponent(BranchesPage);
    backend.expectOne(`${API}/sucursales/gestion`).flush({
      success: true,
      data: [
        {
          ...BRANCHES[0],
          envio_activo: true,
          envio_radio_km: 6,
          envio_costo: 1.75,
          envio_minimo: 12,
          envio_minutos_extra: 15,
          envio: { radio_km: 99, costo: 99, minimo: 99, minutos_extra: 99 },
        },
      ],
    });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    (el.querySelector('[aria-label="Editar Principal"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(el.querySelector<HTMLInputElement>('#s-envio-activo')!.checked).toBe(true);
    expect(el.querySelector<HTMLInputElement>('#s-envio-radio')!.value).toBe('6');
    expect(el.querySelector<HTMLInputElement>('#s-envio-costo')!.value).toBe('1.75');
    expect(el.querySelector<HTMLInputElement>('#s-envio-minimo')!.value).toBe('12');
    expect(el.querySelector<HTMLInputElement>('#s-envio-minutos')!.value).toBe('15');
  });

  it('el admin de restaurante activa una sucursal inactiva', async () => {
    const { fixture, el } = await render({
      rol: 'admin',
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    });

    (el.querySelector('[aria-label="Activar Norte"]') as HTMLButtonElement).click();
    const req = backend.expectOne(`${API}/sucursales/2`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ activa: true });
    req.flush({ success: true, data: { ...BRANCHES[1], activa: true } });
    await fixture.whenStable();
    expect(el.querySelector('[aria-label="Desactivar Norte"]')).not.toBeNull();
  });

  it('el superadmin elige restaurante al crear una sucursal', async () => {
    const { fixture, el } = await render(
      { rol: 'admin', cargo: 'superadmin', restaurante_id: null, sucursal_id: null },
      true,
    );

    (el.querySelector('.btn--primary') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(el.querySelector('#s-restaurante')).not.toBeNull();
    type(el, '#s-nombre', 'Matriz');
    type(el, '#s-direccion', 'Calle 10');
    el.querySelector<HTMLFormElement>('dialog form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/sucursales`);
    expect(req.request.body).toEqual({
      restaurante_id: 1,
      nombre: 'Matriz',
      direccion: 'Calle 10',
      activa: true,
      horario: null,
      latitud: null,
      longitud: null,
    });
    req.flush({
      success: true,
      data: {
        id: 4,
        restaurante_id: 1,
        nombre: 'Matriz',
        direccion: 'Calle 10',
        telefono: null,
        horario: null,
        activa: true,
        payphone_store_id: null,
        latitud: null,
        longitud: null,
      },
    });
    await fixture.whenStable();
  });

  it('un admin sin restaurante ni sucursal asignados no sube a plataforma ni gestiona sucursales', async () => {
    const { el } = await render({
      rol: 'admin',
      cargo: 'admin',
      restaurante_id: null,
      sucursal_id: null,
    });
    backend.expectNone(`${API}/restaurantes`);
    expect(el.querySelector('.btn--primary')).toBeNull();
    expect(el.querySelector('[aria-label="Desactivar Principal"]')).toBeNull();
  });

  it('el selector de mapa actualiza latitud y longitud, y los campos le pasan el punto', async () => {
    const { fixture, el } = await render({
      rol: 'admin',
      cargo: 'admin_restaurante',
      restaurante_id: 1,
      sucursal_id: null,
    });
    (el.querySelector('.btn--primary') as HTMLButtonElement).click();
    await fixture.whenStable();

    const picker = fixture.debugElement.query(By.directive(MapPicker));
    picker.componentInstance.positionChange.emit({ latitud: '-0.18', longitud: '-78.46' });
    await fixture.whenStable();
    expect(el.querySelector<HTMLInputElement>('#s-latitud')!.value).toBe('-0.18');
    expect(el.querySelector<HTMLInputElement>('#s-longitud')!.value).toBe('-78.46');

    type(el, '#s-latitud', '-1.5');
    await fixture.whenStable();
    expect(picker.componentInstance.latitud()).toBe('-1.5');
  });

  it('muestra «Pausada hasta HH:MM» solo en las sucursales con pausa vigente (RF-100)', async () => {
    const futurePause = new Date(Date.now() + 25 * 60_000).toISOString();
    const expiredPause = new Date(Date.now() - 10 * 60_000).toISOString();
    const expectedLabel = formatBranchPauseLabel(futurePause)!;

    TestBed.inject(SessionStore).start(
      fakeJwt(3600),
      staffUser({
        rol: 'admin',
        cargo: 'admin_restaurante',
        restaurante_id: 1,
        sucursal_id: null,
      }),
    );
    const fixture = TestBed.createComponent(BranchesPage);
    backend.expectOne(`${API}/sucursales/gestion`).flush({
      success: true,
      data: [
        { ...BRANCHES[0], pausada_hasta: futurePause, motivo_pausa: 'Cocina llena' },
        { ...BRANCHES[1], pausada_hasta: expiredPause, motivo_pausa: null },
      ],
    });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const pauseBadges = [...el.querySelectorAll('.badge--paused')].map((b) =>
      b.textContent?.trim(),
    );
    expect(pauseBadges).toEqual([expectedLabel]);
  });
});
