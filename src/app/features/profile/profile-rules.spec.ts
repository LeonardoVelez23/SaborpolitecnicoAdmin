import { HttpErrorResponse } from '@angular/common/http';
import {
  formatProfileRoleSummary,
  mapProfileServerError,
  ProfileDraft,
  toProfileUpdateInput,
  validatePasswordChangeDraft,
  validateProfileDraft,
} from './profile-rules';

const VALID_PROFILE: ProfileDraft = {
  nombres: 'Laura',
  apellidos: 'Díaz',
  identificacion: '1709998888',
  correo_electronico: 'Laura@Example.com',
  telefono: '0995554444',
  turno_trabajo: 'Tarde',
};

describe('profile-rules', () => {
  it('valida los campos obligatorios y no valida correo ni identificación', () => {
    const errors = validateProfileDraft(
      { ...VALID_PROFILE, nombres: '', correo_electronico: 'no-valido', identificacion: '' },
      false,
    );
    expect(errors).toEqual({ nombres: 'Ingresa tus nombres.' });
    expect(validateProfileDraft(VALID_PROFILE, false)).toEqual({});
  });

  it('no envía cargo nunca y omite turno_trabajo para no-admin', () => {
    const nonAdmin = toProfileUpdateInput(VALID_PROFILE, false);
    expect(nonAdmin).toEqual({
      nombres: 'Laura',
      apellidos: 'Díaz',
      telefono: '0995554444',
    });
    expect('correo_electronico' in nonAdmin).toBe(false);
    expect('identificacion' in nonAdmin).toBe(false);
    expect('turno_trabajo' in nonAdmin).toBe(false);
    expect('cargo' in nonAdmin).toBe(false);

    const admin = toProfileUpdateInput(VALID_PROFILE, true);
    expect(admin.turno_trabajo).toBe('Tarde');
    expect('cargo' in admin).toBe(false);
  });

  it('valida OTP de 6 dígitos, política de contraseña y confirmación', () => {
    const invalid = validatePasswordChangeDraft({
      otp: '12ab',
      contrasenia: 'corta',
      confirmar: 'otra',
    });
    expect(invalid.otp).toContain('6 dígitos');
    expect(invalid.contrasenia).toContain('8 caracteres');
    expect(invalid.confirmar).toContain('no coinciden');

    expect(
      validatePasswordChangeDraft({
        otp: '654321',
        contrasenia: 'NuevaClave1!',
        confirmar: 'NuevaClave1!',
      }),
    ).toEqual({});
  });

  it('muestra errores 409/400 solo en el banner', () => {
    const err = new HttpErrorResponse({
      status: 409,
      error: {
        success: false,
        message: 'Ya existe un empleado con esa identificación o correo electrónico',
      },
    });
    const mapped = mapProfileServerError(err);
    expect(mapped.banner).toContain('Ya existe un empleado');
    expect(mapped.fieldErrors).toEqual({});
  });

  it('formatea el resumen de cargo, rol y alcance', () => {
    expect(formatProfileRoleSummary('admin_restaurante')).toEqual({
      cargo: 'Administrador de restaurante',
      rol: 'Administrador',
      scope: 'Restaurante',
    });
  });
});
