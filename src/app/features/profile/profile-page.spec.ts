import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { SessionStore, StaffUser } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { ToastService } from '../../core/ui/toast.service';
import { Employee } from '../users/users-api';
import { ProfilePage } from './profile-page';

const API = 'https://api.test/api/v1';

const ME: Employee = {
  id: 7,
  identificacion: '1709998888',
  nombres: 'Laura',
  apellidos: 'Díaz',
  correo_electronico: 'laura@example.com',
  telefono: '0995554444',
  cargo: 'cajero',
  turno_trabajo: 'Mañana',
  restaurante_id: 1,
  sucursal_id: 2,
};

describe('ProfilePage', () => {
  let backend: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [ProfilePage],
      providers: [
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
      id: 7,
      rol: 'cajero',
      cargo: 'cajero',
      nombres: 'Laura',
      apellidos: 'Díaz',
      correo_electronico: 'laura@example.com',
    },
    remoteEmployee: Employee | null = ME,
  ) {
    TestBed.inject(SessionStore).start(fakeJwt(3600), staffUser(userOverrides));
    const fixture = TestBed.createComponent(ProfilePage);
    if (remoteEmployee !== null) {
      backend.expectOne(`${API}/empleados/${userOverrides.id ?? 7}`).flush({
        success: true,
        data: remoteEmployee,
      });
    }
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const type = (el: HTMLElement, selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  it('carga los datos con GET /empleados/{id}, permite editar los campos permitidos y actualiza la sesión', async () => {
    const { fixture, el } = await render();
    const toast = vi.spyOn(TestBed.inject(ToastService), 'success');

    // No-admin no puede editar turno ni cargo, y no existe botón de cerrar sesión duplicado
    expect(el.querySelector('#p-turno')).toBeNull();
    for (const [id, help] of [
      ['#p-correo', 'p-correo-ayuda'],
      ['#p-identificacion', 'p-identificacion-ayuda'],
    ]) {
      const input = el.querySelector<HTMLInputElement>(id)!;
      expect(input.readOnly).toBe(true);
      expect(input.hasAttribute('aria-invalid')).toBe(false);
      expect(input.getAttribute('aria-describedby')).toBe(help);
      expect(el.querySelector(`#${help}`)?.textContent).toContain(
        'No se puede cambiar desde tu perfil. Pídelo a un administrador.',
      );
    }
    expect(el.textContent).not.toContain('Cerrar sesión');
    expect(el.textContent).toContain('Cajero');
    expect(el.textContent).toContain('Mañana');

    type(el, '#p-nombres', 'Laura María');
    type(el, '#p-telefono', '');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/empleados/7`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      nombres: 'Laura María',
      apellidos: 'Díaz',
      telefono: null,
    });
    req.flush({ success: true, data: { ...ME, nombres: 'Laura María', telefono: null } });
    await fixture.whenStable();

    expect(TestBed.inject(SessionStore).user()?.nombres).toBe('Laura María');
    expect(toast).toHaveBeenCalledWith('Perfil actualizado.');
  });

  it('el admin puede editar su turno de trabajo y muestra el error 409 en el banner', async () => {
    const adminEmployee: Employee = { ...ME, id: 1, cargo: 'admin', turno_trabajo: 'Mañana' };
    const { fixture, el } = await render(
      { id: 1, rol: 'admin', cargo: 'admin', correo_electronico: 'laura@example.com' },
      adminEmployee,
    );

    expect(el.querySelector('#p-turno')).not.toBeNull();
    type(el, '#p-turno', 'Noche');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/empleados/1`);
    expect(req.request.body.turno_trabajo).toBe('Noche');
    req.flush(
      {
        success: false,
        message: 'Ya existe un empleado con esa identificación o correo electrónico',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Ya existe un empleado');
    expect(el.querySelector('#p-correo')?.hasAttribute('aria-invalid')).toBe(false);
  });

  it('cambia la contraseña solicitando código OTP y enviándolo a PUT /empleados/{id}', async () => {
    const { fixture, el } = await render();
    const toast = vi.spyOn(TestBed.inject(ToastService), 'success');

    const sendBtn = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Enviar código'),
    )!;
    sendBtn.click();

    const forgotReq = backend.expectOne(`${API}/auth/forgot-password`);
    expect(forgotReq.request.method).toBe('POST');
    expect(forgotReq.request.body).toEqual({ email: 'laura@example.com' });
    forgotReq.flush({
      success: true,
      message: 'Si el correo está registrado, recibirás un código.',
    });
    await fixture.whenStable();

    expect(el.querySelector('[role="status"]')?.textContent).toContain('recibirás un código');
    expect(el.querySelector('#p-otp')).not.toBeNull();

    type(el, '#p-otp', '654321');
    type(el, '#p-nueva-clave', 'ClaveNueva1!');
    type(el, '#p-confirmar-clave', 'ClaveNueva1!');
    await fixture.whenStable();

    expect(el.querySelectorAll('.policy-list__item--met').length).toBe(4);

    const forms = el.querySelectorAll<HTMLFormElement>('form');
    forms[1].dispatchEvent(new Event('submit'));

    const putReq = backend.expectOne(`${API}/empleados/7`);
    expect(putReq.request.method).toBe('PUT');
    expect(putReq.request.body).toEqual({ otp: '654321', contrasenia: 'ClaveNueva1!' });
    putReq.flush({ success: true, data: ME });
    await fixture.whenStable();

    expect(toast).toHaveBeenCalledWith('Contraseña actualizada.');
    expect(el.querySelector('#p-otp')).toBeNull();
  });

  it('el cocinero usa los datos de sesión sin disparar 403 en GET /empleados/{id} y puede guardar con PUT', async () => {
    const { fixture, el } = await render(
      {
        id: 12,
        rol: 'cocinero',
        cargo: 'cocinero',
        nombres: 'Roberto',
        apellidos: 'Sánchez',
        correo_electronico: 'roberto@example.com',
      },
      null,
    );

    backend.expectNone(`${API}/empleados/12`);
    expect(el.querySelector<HTMLInputElement>('#p-nombres')?.value).toBe('Roberto');

    type(el, '#p-telefono', '0991234567');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));

    const req = backend.expectOne(`${API}/empleados/12`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.telefono).toBe('0991234567');
    req.flush({
      success: true,
      data: {
        ...ME,
        id: 12,
        nombres: 'Roberto',
        apellidos: 'Sánchez',
        cargo: 'cocinero',
        telefono: '0991234567',
      },
    });
    await fixture.whenStable();
    expect(TestBed.inject(SessionStore).user()?.telefono).toBe('0991234567');
  });
});
