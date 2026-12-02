import { HttpErrorResponse } from '@angular/common/http';
import { errorMessage } from '../../core/api/api';
import { passwordPolicyError } from '../../core/auth/password-policy';
import { ROLE_LABELS, roleOfCargo, scopeOfCargo } from '../../core/auth/roles';
import { StaffUser } from '../../core/auth/session-store';
import { Employee } from '../users/users-api';
import { cargoLabel, SCOPE_LABELS } from '../users/users-rules';
import { ProfileUpdateInput } from './profile-api';

export type ProfileField =
  | 'nombres'
  | 'apellidos'
  | 'identificacion'
  | 'correo_electronico'
  | 'telefono'
  | 'turno_trabajo';

export type ProfileFieldErrors = Partial<Record<ProfileField, string>>;

export interface ProfileDraft {
  readonly nombres: string;
  readonly apellidos: string;
  readonly identificacion: string;
  readonly correo_electronico: string;
  readonly telefono: string;
  readonly turno_trabajo: string;
}

export type PasswordField = 'otp' | 'contrasenia' | 'confirmar';
export type PasswordFieldErrors = Partial<Record<PasswordField, string>>;

export interface PasswordChangeDraft {
  readonly otp: string;
  readonly contrasenia: string;
  readonly confirmar: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_PATTERN = /^\d{6}$/;

export function employeeToProfileDraft(
  source: Pick<
    Employee | StaffUser,
    'nombres' | 'apellidos' | 'identificacion' | 'correo_electronico' | 'telefono' | 'turno_trabajo'
  >,
): ProfileDraft {
  return {
    nombres: source.nombres ?? '',
    apellidos: source.apellidos ?? '',
    identificacion: source.identificacion ?? '',
    correo_electronico: source.correo_electronico ?? '',
    telefono: source.telefono ?? '',
    turno_trabajo: source.turno_trabajo ?? '',
  };
}

export function staffUserToEmployee(user: StaffUser): Employee {
  return {
    id: user.id,
    identificacion: user.identificacion,
    nombres: user.nombres,
    apellidos: user.apellidos,
    correo_electronico: user.correo_electronico,
    telefono: user.telefono ?? null,
    cargo: user.cargo ?? null,
    turno_trabajo: user.turno_trabajo ?? null,
    restaurante_id: user.restaurante_id ?? null,
    sucursal_id: user.sucursal_id ?? null,
  };
}

export function validateProfileDraft(
  draft: ProfileDraft,
  canEditShift: boolean,
): ProfileFieldErrors {
  const errors: ProfileFieldErrors = {};
  const nombres = draft.nombres.trim();
  const apellidos = draft.apellidos.trim();
  const identificacion = draft.identificacion.trim();
  const correo = draft.correo_electronico.trim();
  const telefono = draft.telefono.trim();
  const turno = draft.turno_trabajo.trim();

  if (!nombres) errors.nombres = 'Ingresa tus nombres.';
  else if (nombres.length > 100) errors.nombres = 'Máximo 100 caracteres.';

  if (!apellidos) errors.apellidos = 'Ingresa tus apellidos.';
  else if (apellidos.length > 100) errors.apellidos = 'Máximo 100 caracteres.';

  if (!identificacion) errors.identificacion = 'Ingresa tu identificación.';
  else if (identificacion.length > 20) errors.identificacion = 'Máximo 20 caracteres.';

  if (!correo) errors.correo_electronico = 'Ingresa tu correo electrónico.';
  else if (correo.length > 150) errors.correo_electronico = 'Máximo 150 caracteres.';
  else if (!EMAIL_PATTERN.test(correo)) errors.correo_electronico = 'Ingresa un correo válido.';

  if (telefono.length > 20) errors.telefono = 'Máximo 20 caracteres.';
  if (canEditShift && turno.length > 50) errors.turno_trabajo = 'Máximo 50 caracteres.';

  return errors;
}

/**
 * Construye el cuerpo de `PUT /empleados/{id}` para el propio perfil.
 * Nunca envía `cargo`; solo envía `turno_trabajo` si el usuario tiene permiso `profile.editRole`.
 */
export function toProfileUpdateInput(
  draft: ProfileDraft,
  canEditShift: boolean,
): ProfileUpdateInput {
  const base: ProfileUpdateInput = {
    identificacion: draft.identificacion.trim(),
    nombres: draft.nombres.trim(),
    apellidos: draft.apellidos.trim(),
    correo_electronico: draft.correo_electronico.trim().toLowerCase(),
    telefono: draft.telefono.trim() || null,
  };
  if (canEditShift) {
    base.turno_trabajo = draft.turno_trabajo.trim() || null;
  }
  return base;
}

export function validatePasswordChangeDraft(draft: PasswordChangeDraft): PasswordFieldErrors {
  const errors: PasswordFieldErrors = {};
  const otp = draft.otp.trim();

  if (!otp) errors.otp = 'Ingresa el código de 6 dígitos enviado a tu correo.';
  else if (!OTP_PATTERN.test(otp)) errors.otp = 'El código debe tener exactamente 6 dígitos.';

  if (!draft.contrasenia) {
    errors.contrasenia = 'Ingresa la nueva contraseña.';
  } else {
    const policy = passwordPolicyError(draft.contrasenia);
    if (policy) errors.contrasenia = policy;
  }

  if (!draft.confirmar) {
    errors.confirmar = 'Confirma la nueva contraseña.';
  } else if (draft.confirmar !== draft.contrasenia) {
    errors.confirmar = 'Las contraseñas no coinciden.';
  }

  return errors;
}

export interface MappedProfileServerError {
  readonly banner: string;
  readonly fieldErrors: ProfileFieldErrors;
}

export function mapProfileServerError(error: unknown): MappedProfileServerError {
  const banner = errorMessage(error);
  const fieldErrors: ProfileFieldErrors = {};

  if (!(error instanceof HttpErrorResponse)) {
    return { banner, fieldErrors };
  }

  if (error.status === 409 || error.status === 400) {
    const normalized = banner
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (normalized.includes('identificacion')) fieldErrors.identificacion = banner;
    if (normalized.includes('correo') || normalized.includes('email')) {
      fieldErrors.correo_electronico = banner;
    }
  }

  return { banner, fieldErrors };
}

export function formatProfileRoleSummary(cargo: string | null | undefined): {
  readonly cargo: string;
  readonly rol: string;
  readonly scope: string;
} {
  return {
    cargo: cargoLabel(cargo),
    rol: ROLE_LABELS[roleOfCargo(cargo)],
    scope: SCOPE_LABELS[scopeOfCargo(cargo)],
  };
}
