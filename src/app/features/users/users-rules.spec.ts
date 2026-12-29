import { HttpErrorResponse } from '@angular/common/http';
import { passwordPolicyError, passwordRequirements } from '../../core/auth/password-policy';
import { staffUser } from '../../core/auth/testing';
import { Employee } from './users-api';
import {
  assignableCargosFor,
  canAssignCargo,
  canDeleteEmployee,
  canEditEmployee,
  canResetEmployeePassword,
  cargoLabel,
  EmployeeDraft,
  filterEmployees,
  mapEmployeeServerError,
  sortEmployees,
  targetLocationMode,
  toEmployeeCreateInput,
  toEmployeeUpdateInput,
  validateEmployeeDraft,
} from './users-rules';

const SUPERADMIN = staffUser({
  id: 1,
  rol: 'admin',
  cargo: 'superadmin',
  restaurante_id: null,
  sucursal_id: null,
});

const RESTAURANT_ADMIN = staffUser({
  id: 2,
  rol: 'admin',
  cargo: 'admin_restaurante',
  restaurante_id: 1,
  sucursal_id: null,
});

const BRANCH_ADMIN = staffUser({
  id: 3,
  rol: 'admin',
  cargo: 'admin',
  restaurante_id: 1,
  sucursal_id: 10,
});

const CASHIER = staffUser({
  id: 4,
  rol: 'cajero',
  cargo: 'cajero',
  restaurante_id: 1,
  sucursal_id: 10,
});

const VALID_DRAFT: EmployeeDraft = {
  nombres: 'Ana',
  apellidos: 'Mendoza',
  identificacion: '1722334455',
  correo_electronico: 'Ana@Example.com',
  telefono: '0991234567',
  cargo: 'cajero',
  turno_trabajo: 'Mañana',
  sucursal_id: '10',
  restaurante_id: '',
  contrasenia: 'ClaveSegura1!',
};

describe('users-rules — alcance y cargos asignables (RN-24)', () => {
  it('admin de sucursal solo asigna cargos de sucursal (incluye repartidor), nunca admin_restaurante ni superadmin', () => {
    const cargos = assignableCargosFor(BRANCH_ADMIN);
    expect(cargos.map((c) => c.value)).toEqual([
      'cajero',
      'mesero',
      'cocinero',
      'repartidor',
      'empleado',
      'admin',
    ]);
    const courierOpt = cargos.find((c) => c.value === 'repartidor');
    expect(courierOpt).toEqual({
      value: 'repartidor',
      label: 'Repartidor',
      role: 'repartidor',
      scope: 'branch',
      scopeLabel: 'Sucursal',
    });
    expect(cargoLabel('repartidor')).toBe('Repartidor');
    expect(targetLocationMode(BRANCH_ADMIN, 'repartidor')).toBe('branch_fixed');
    expect(targetLocationMode(RESTAURANT_ADMIN, 'repartidor')).toBe('branch_select');
    expect(canAssignCargo(BRANCH_ADMIN, 'admin_restaurante')).toBe(false);
    expect(canAssignCargo(BRANCH_ADMIN, 'superadmin')).toBe(false);
  });

  it('admin_restaurante asigna cargos de sucursal y admin_restaurante, nunca superadmin', () => {
    const values = assignableCargosFor(RESTAURANT_ADMIN).map((c) => c.value);
    expect(values).toContain('admin_restaurante');
    expect(values).not.toContain('superadmin');
    expect(canAssignCargo(RESTAURANT_ADMIN, 'superadmin')).toBe(false);
  });

  it('superadmin puede asignar cargos hasta admin_restaurante, pero NUNCA superadmin', () => {
    const values = assignableCargosFor(SUPERADMIN).map((c) => c.value);
    expect(values).toContain('admin_restaurante');
    expect(values).not.toContain('superadmin');
    expect(assignableCargosFor(SUPERADMIN, 'superadmin').map((c) => c.value)).not.toContain(
      'superadmin',
    );
    expect(canAssignCargo(SUPERADMIN, 'superadmin')).toBe(false);
    expect(canAssignCargo(SUPERADMIN, '  SUPERADMIN ')).toBe(false);
    expect(canAssignCargo(SUPERADMIN, 'admin_restaurante')).toBe(true);
  });

  it('un no-admin no puede asignar ningún cargo ni editar o eliminar empleados', () => {
    expect(assignableCargosFor(CASHIER)).toEqual([]);
    expect(canAssignCargo(CASHIER, 'mesero')).toBe(false);
    expect(canEditEmployee(CASHIER, { id: 9, cargo: 'mesero' })).toBe(false);
    expect(canDeleteEmployee(CASHIER, { id: 9, cargo: 'mesero' })).toBe(false);
  });

  it('conserva cargos personalizados dentro del alcance al editar (p. ej. chef)', () => {
    const values = assignableCargosFor(BRANCH_ADMIN, 'chef').map((c) => c.value);
    expect(values).toContain('chef');
  });

  it('determina la ubicación requerida según actor y cargo destino', () => {
    expect(targetLocationMode(BRANCH_ADMIN, 'cajero')).toBe('branch_fixed');
    expect(targetLocationMode(RESTAURANT_ADMIN, 'cajero')).toBe('branch_select');
    expect(targetLocationMode(RESTAURANT_ADMIN, 'admin_restaurante')).toBe('restaurant_fixed');
    expect(targetLocationMode(SUPERADMIN, 'cajero')).toBe('branch_select');
    expect(targetLocationMode(SUPERADMIN, 'admin_restaurante')).toBe('restaurant_select');
    expect(targetLocationMode(SUPERADMIN, 'superadmin')).toBe('none');
  });

  it('no permite auto-eliminarse ni cambiar la propia contraseña sin OTP', () => {
    expect(canDeleteEmployee(BRANCH_ADMIN, { id: 3, cargo: 'admin' })).toBe(false);
    expect(canDeleteEmployee(BRANCH_ADMIN, { id: 9, cargo: 'cajero' })).toBe(true);
    expect(canResetEmployeePassword(BRANCH_ADMIN, { id: 3, cargo: 'admin' })).toBe(false);
    expect(canResetEmployeePassword(BRANCH_ADMIN, { id: 9, cargo: 'cajero' })).toBe(true);
  });
});

describe('política de contraseñas en vivo (RNF-05, backend/src/utils/password.js)', () => {
  it('evalúa los 4 requisitos en vivo', () => {
    expect(passwordRequirements('').every((r) => !r.met)).toBe(true);

    const partial = passwordRequirements('abc12345');
    expect(partial.find((r) => r.id === 'length')?.met).toBe(true);
    expect(partial.find((r) => r.id === 'uppercase')?.met).toBe(false);
    expect(partial.find((r) => r.id === 'number')?.met).toBe(true);
    expect(partial.find((r) => r.id === 'special')?.met).toBe(false);

    const full = passwordRequirements('Secreta1!');
    expect(full.every((r) => r.met)).toBe(true);
  });

  it('exige mayúscula ASCII A-Z como el backend', () => {
    expect(passwordPolicyError('ábcdefg1!')).toContain('mayúscula');
    expect(passwordPolicyError('Abcdefg1!')).toBeUndefined();
  });
});

describe('validación, transformación, filtros y errores del servidor', () => {
  it('valida campos obligatorios, política de contraseña y ubicación según alcance', () => {
    const emptyErrors = validateEmployeeDraft(
      { ...VALID_DRAFT, nombres: '', correo_electronico: 'malo', contrasenia: 'corta' },
      { actor: BRANCH_ADMIN, mode: 'create', allowPasswordChange: true },
    );
    expect(emptyErrors.nombres).toBeTruthy();
    expect(emptyErrors.correo_electronico).toBeTruthy();
    expect(emptyErrors.contrasenia).toContain('8 caracteres');

    // admin_restaurante debe elegir sucursal para un cargo de sucursal
    const missingBranch = validateEmployeeDraft(
      { ...VALID_DRAFT, sucursal_id: '' },
      { actor: RESTAURANT_ADMIN, mode: 'create', allowPasswordChange: true },
    );
    expect(missingBranch.sucursal_id).toBeTruthy();

    // superadmin debe elegir restaurante para admin_restaurante
    const missingRest = validateEmployeeDraft(
      { ...VALID_DRAFT, cargo: 'admin_restaurante', restaurante_id: '' },
      { actor: SUPERADMIN, mode: 'create', allowPasswordChange: true },
    );
    expect(missingRest.restaurante_id).toBeTruthy();

    // admin de sucursal intentando asignar admin_restaurante falla RN-24
    const escalation = validateEmployeeDraft(
      { ...VALID_DRAFT, cargo: 'admin_restaurante' },
      { actor: BRANCH_ADMIN, mode: 'create', allowPasswordChange: true },
    );
    expect(escalation.cargo).toContain('más alcance');

    // nadie (ni siquiera superadmin) puede asignar superadmin desde el panel
    const reserved = validateEmployeeDraft(
      { ...VALID_DRAFT, cargo: 'superadmin' },
      { actor: SUPERADMIN, mode: 'create', allowPasswordChange: true },
    );
    expect(reserved.cargo).toContain('superadmin');
    expect(canDeleteEmployee(SUPERADMIN, { id: 99, cargo: 'superadmin' })).toBe(false);
  });

  it('en edición permite contraseña vacía, pero si se escribe exige la política', () => {
    expect(
      validateEmployeeDraft(
        { ...VALID_DRAFT, contrasenia: '' },
        { actor: BRANCH_ADMIN, mode: 'edit', allowPasswordChange: true },
      ),
    ).toEqual({});

    const weak = validateEmployeeDraft(
      { ...VALID_DRAFT, contrasenia: 'sinmayuscula1!' },
      { actor: BRANCH_ADMIN, mode: 'edit', allowPasswordChange: true },
    );
    expect(weak.contrasenia).toContain('mayúscula');
  });

  it('arma payloads respetando alcance y omitiendo sucursal_id para admin de sucursal', () => {
    const branchPayload = toEmployeeCreateInput(VALID_DRAFT, BRANCH_ADMIN);
    expect(branchPayload.sucursal_id).toBeUndefined();
    expect(branchPayload.correo_electronico).toBe('ana@example.com');

    const restaurantPayload = toEmployeeCreateInput(VALID_DRAFT, RESTAURANT_ADMIN);
    expect(restaurantPayload.sucursal_id).toBe(10);

    const editWithoutPassword = toEmployeeUpdateInput(
      { ...VALID_DRAFT, contrasenia: '' },
      BRANCH_ADMIN,
      true,
    );
    expect(editWithoutPassword.contrasenia).toBeUndefined();
  });

  it('filtra y ordena empleados por texto, cargo y sucursal', () => {
    const list: Employee[] = [
      {
        id: 1,
        identificacion: '1700000001',
        nombres: 'Sofía',
        apellidos: 'Ramírez',
        correo_electronico: 'sofia@example.com',
        telefono: null,
        cargo: 'mesero',
        turno_trabajo: 'Tarde',
        restaurante_id: 1,
        sucursal_id: 10,
      },
      {
        id: 2,
        identificacion: '1700000002',
        nombres: 'Jorge',
        apellidos: 'Alvarado',
        correo_electronico: 'jorge@example.com',
        telefono: '0991112222',
        cargo: 'cajero',
        turno_trabajo: 'Mañana',
        restaurante_id: 1,
        sucursal_id: 20,
      },
    ];

    expect(sortEmployees(list).map((e) => e.id)).toEqual([2, 1]);
    expect(
      filterEmployees(list, { text: 'sofia', cargo: 'todos', branchId: undefined }),
    ).toHaveLength(1);
    expect(filterEmployees(list, { text: '', cargo: 'cajero', branchId: undefined })).toHaveLength(
      1,
    );
    expect(
      filterEmployees(list, { text: '', cargo: 'todos', branchId: 10 }).map((e) => e.id),
    ).toEqual([1]);

    const withCourier: Employee[] = [
      ...list,
      {
        id: 3,
        identificacion: '1700000003',
        nombres: 'Pedro',
        apellidos: 'López',
        correo_electronico: 'pedro@example.com',
        telefono: null,
        cargo: 'repartidor',
        turno_trabajo: 'Tarde',
        restaurante_id: 1,
        sucursal_id: 10,
      },
    ];
    expect(
      filterEmployees(withCourier, { text: '', cargo: 'repartidor', branchId: undefined }).map(
        (e) => e.id,
      ),
    ).toEqual([3]);
    expect(
      filterEmployees(withCourier, { text: '', cargo: 'empleado', branchId: undefined }),
    ).toHaveLength(0);
  });

  it('clasifica errores 409 duplicado y 400 junto al campo correspondiente', () => {
    const dup = new HttpErrorResponse({
      status: 409,
      error: {
        success: false,
        message: 'Ya existe un empleado con esa identificación o correo electrónico',
      },
    });
    const mapped = mapEmployeeServerError(dup);
    expect(mapped.banner).toContain('Ya existe un empleado');
    expect(mapped.fieldErrors.identificacion).toBe(mapped.banner);
    expect(mapped.fieldErrors.correo_electronico).toBe(mapped.banner);

    const emailOnly = new HttpErrorResponse({
      status: 400,
      error: { success: false, message: 'El correo electrónico ya está registrado' },
    });
    const mappedEmail = mapEmployeeServerError(emailOnly);
    expect(mappedEmail.fieldErrors.correo_electronico).toBeTruthy();
    expect(mappedEmail.fieldErrors.identificacion).toBeUndefined();
  });
});
