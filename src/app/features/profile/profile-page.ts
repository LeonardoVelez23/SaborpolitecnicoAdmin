import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { passwordRequirements } from '../../core/auth/password-policy';
import { can, isStaffRole, roleOfCargo } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { ToastService } from '../../core/ui/toast.service';
import { PasswordInput } from '../../shared/password-input/password-input';
import { Employee } from '../users/users-api';
import { SHIFT_SUGGESTIONS } from '../users/users-rules';
import { ProfileApi } from './profile-api';
import {
  employeeToProfileDraft,
  formatProfileRoleSummary,
  mapProfileServerError,
  PasswordChangeDraft,
  PasswordField,
  LOCKED_FIELD_HINT,
  PasswordFieldErrors,
  ProfileDraft,
  ProfileField,
  ProfileFieldErrors,
  staffUserToEmployee,
  toProfileUpdateInput,
  validatePasswordChangeDraft,
  validateProfileDraft,
} from './profile-rules';

const EMPTY_PROFILE: ProfileDraft = {
  nombres: '',
  apellidos: '',
  identificacion: '',
  correo_electronico: '',
  telefono: '',
  turno_trabajo: '',
};

const EMPTY_PASSWORD: PasswordChangeDraft = {
  otp: '',
  contrasenia: '',
  confirmar: '',
};

/** Perfil del personal: consultar y editar datos permitidos y cambiar contraseña con OTP (RF-06). */
@Component({
  selector: 'sh-profile-page',
  imports: [PasswordInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile-page.html',
  styleUrl: './profile-page.css',
})
export class ProfilePage {
  private readonly api = inject(ProfileApi);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);

  protected readonly sessionUser = computed(() => this.session.user());
  protected readonly canReadRemote = computed(() => can(this.sessionUser(), 'profile.readRemote'));
  protected readonly canEditShift = computed(() => can(this.sessionUser(), 'profile.editRole'));

  protected readonly profile = signal<Employee | undefined>(undefined);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly loadError = signal<string | undefined>(undefined);

  protected readonly draft = signal<ProfileDraft>(EMPTY_PROFILE);
  protected readonly fieldErrors = signal<ProfileFieldErrors>({});
  protected readonly saveError = signal<string | undefined>(undefined);
  protected readonly saving = signal(false);

  protected readonly passwordStep = signal<'request' | 'confirm'>('request');
  protected readonly passwordDraft = signal<PasswordChangeDraft>(EMPTY_PASSWORD);
  protected readonly passwordErrors = signal<PasswordFieldErrors>({});
  protected readonly passwordError = signal<string | undefined>(undefined);
  protected readonly passwordInfo = signal<string | undefined>(undefined);
  protected readonly passwordBusy = signal(false);

  protected readonly shiftSuggestions = SHIFT_SUGGESTIONS;
  protected readonly lockedFieldHint = LOCKED_FIELD_HINT;

  protected readonly roleSummary = computed(() =>
    formatProfileRoleSummary(this.profile()?.cargo ?? this.sessionUser()?.cargo),
  );
  protected readonly activeEmail = computed(
    () => this.profile()?.correo_electronico ?? this.sessionUser()?.correo_electronico ?? '',
  );
  protected readonly requirements = computed(() =>
    passwordRequirements(this.passwordDraft().contrasenia),
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    const user = this.sessionUser();
    if (!user) return;

    // `GET /empleados/{id}` solo admite GRUPO.ATENCION en OpenAPI (excluye cocinero);
    // `PUT /empleados/{id}` sí admite todo el personal.
    if (!this.canReadRemote()) {
      const fromSession = staffUserToEmployee(user);
      this.profile.set(fromSession);
      this.draft.set(employeeToProfileDraft(fromSession));
      this.loadError.set(undefined);
      this.loaded.set(true);
      return;
    }

    this.loading.set(true);
    this.loadError.set(undefined);
    try {
      const employee = await this.api.get(user.id);
      this.profile.set(employee);
      this.draft.set(employeeToProfileDraft(employee));
      this.loaded.set(true);
    } catch (e) {
      this.loadError.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected setProfileField<K extends ProfileField>(field: K, value: string): void {
    this.draft.update((d) => ({ ...d, [field]: value }));
    if (this.fieldErrors()[field]) {
      this.fieldErrors.update((errs) => {
        const next = { ...errs };
        delete next[field];
        return next;
      });
    }
  }

  protected resetProfile(): void {
    const current = this.profile();
    if (!current) return;
    this.draft.set(employeeToProfileDraft(current));
    this.fieldErrors.set({});
    this.saveError.set(undefined);
  }

  protected async saveProfile(event: Event): Promise<void> {
    event.preventDefault();
    const user = this.sessionUser();
    if (!user) return;

    const errors = validateProfileDraft(this.draft(), this.canEditShift());
    this.fieldErrors.set(errors);
    this.saveError.set(undefined);
    if (Object.keys(errors).length > 0) return;

    this.saving.set(true);
    try {
      const updated = await this.api.update(
        user.id,
        toProfileUpdateInput(this.draft(), this.canEditShift()),
      );
      this.profile.set(updated);
      this.draft.set(employeeToProfileDraft(updated));
      const nextRole = roleOfCargo(updated.cargo);
      this.session.updateUser({
        identificacion: updated.identificacion,
        nombres: updated.nombres,
        apellidos: updated.apellidos,
        correo_electronico: updated.correo_electronico,
        telefono: updated.telefono,
        cargo: updated.cargo,
        turno_trabajo: updated.turno_trabajo,
        ...(isStaffRole(nextRole) ? { rol: nextRole } : {}),
      });
      this.toast.success('Perfil actualizado.');
    } catch (e) {
      const mapped = mapProfileServerError(e);
      this.saveError.set(mapped.banner);
      this.fieldErrors.set(mapped.fieldErrors);
    } finally {
      this.saving.set(false);
    }
  }

  protected setPasswordField<K extends PasswordField>(field: K, value: string): void {
    this.passwordDraft.update((d) => ({ ...d, [field]: value }));
    if (this.passwordErrors()[field]) {
      this.passwordErrors.update((errs) => {
        const next = { ...errs };
        delete next[field];
        return next;
      });
    }
  }

  protected async requestOtp(): Promise<void> {
    const email = this.activeEmail().trim();
    if (!email) {
      this.passwordError.set('No se encontró un correo registrado para enviar el código.');
      return;
    }
    this.passwordBusy.set(true);
    this.passwordError.set(undefined);
    try {
      const message = await this.api.requestPasswordCode(email);
      this.passwordInfo.set(
        message || 'Te enviamos un código de 6 dígitos a tu correo. Vence en 15 minutos.',
      );
      this.passwordStep.set('confirm');
    } catch (e) {
      this.passwordError.set(errorMessage(e));
    } finally {
      this.passwordBusy.set(false);
    }
  }

  protected async submitPasswordChange(event: Event): Promise<void> {
    event.preventDefault();
    const user = this.sessionUser();
    if (!user) return;

    const errors = validatePasswordChangeDraft(this.passwordDraft());
    this.passwordErrors.set(errors);
    this.passwordError.set(undefined);
    if (Object.keys(errors).length > 0) return;

    this.passwordBusy.set(true);
    try {
      const { otp, contrasenia } = this.passwordDraft();
      await this.api.changePassword(user.id, otp, contrasenia);
      this.passwordDraft.set(EMPTY_PASSWORD);
      this.passwordErrors.set({});
      this.passwordInfo.set(undefined);
      this.passwordStep.set('request');
      this.toast.success('Contraseña actualizada.');
    } catch (e) {
      this.passwordError.set(errorMessage(e));
    } finally {
      this.passwordBusy.set(false);
    }
  }

  protected cancelPasswordFlow(): void {
    this.passwordStep.set('request');
    this.passwordDraft.set(EMPTY_PASSWORD);
    this.passwordErrors.set({});
    this.passwordError.set(undefined);
    this.passwordInfo.set(undefined);
  }
}
