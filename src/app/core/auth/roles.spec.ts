import {
  Action,
  can,
  homeFor,
  isMultiBranch,
  isStaffRole,
  menuFor,
  PERMISSIONS,
  RoleSubject,
  scopeOf,
  STAFF_ROLES,
  StaffRole,
} from './roles';
import { staffUser } from './testing';

const paths = (rol: Parameters<typeof menuFor>[0]) => menuFor(rol).map((item) => item.path);

describe('roles y menú (RNF-14)', () => {
  it('el admin ve todo el menú', () => {
    expect(paths('admin')).toEqual([
      '/dashboard',
      '/pedidos',
      '/mesas',
      '/historial',
      '/productos',
      '/clientes',
      '/sucursales',
      '/usuarios',
    ]);
  });

  it('cajero y empleado ven gestión, mesas y clientes, pero no sucursales ni usuarios', () => {
    for (const rol of ['cajero', 'empleado'] as const) {
      expect(paths(rol)).toEqual([
        '/dashboard',
        '/pedidos',
        '/mesas',
        '/historial',
        '/productos',
        '/clientes',
      ]);
    }
  });

  it('cocinero solo ve pedidos y mesero ve pedidos y clientes', () => {
    expect(paths('cocinero')).toEqual(['/pedidos']);
    expect(paths('mesero')).toEqual(['/pedidos', '/clientes']);
  });

  it('el inicio depende del rol', () => {
    expect(homeFor('admin')).toBe('/dashboard');
    expect(homeFor('cajero')).toBe('/dashboard');
    expect(homeFor('cocinero')).toBe('/pedidos');
    expect(homeFor('mesero')).toBe('/pedidos');
  });

  it('cliente no es un rol del personal', () => {
    expect(isStaffRole('cliente')).toBe(false);
    expect(isStaffRole('cajero')).toBe(true);
    expect(isStaffRole(undefined)).toBe(false);
  });
});

describe('scopeOf (RN-21, espejo de nivelDeCargo)', () => {
  it('superadmin tiene alcance de plataforma (sin distinguir mayúsculas ni espacios)', () => {
    expect(
      scopeOf(
        staffUser({ rol: 'admin', cargo: 'superadmin', restaurante_id: null, sucursal_id: null }),
      ),
    ).toBe('platform');
    expect(scopeOf(staffUser({ rol: 'admin', cargo: '  SUPERADMIN  ' }))).toBe('platform');
  });

  it('admin_restaurante tiene alcance de restaurante', () => {
    expect(
      scopeOf(
        staffUser({
          rol: 'admin',
          cargo: 'admin_restaurante',
          restaurante_id: 1,
          sucursal_id: null,
        }),
      ),
    ).toBe('restaurant');
    expect(scopeOf(staffUser({ rol: 'admin', cargo: 'Admin_Restaurante' }))).toBe('restaurant');
  });

  it('un admin sin restaurante ni sucursal asignados NO pasa a plataforma ni a restaurante', () => {
    for (const cargo of ['admin', 'administrador', '', null, undefined]) {
      expect(
        scopeOf(
          staffUser({
            rol: 'admin',
            cargo,
            restaurante_id: null,
            sucursal_id: null,
          }),
        ),
      ).toBe('branch');
    }

    expect(
      scopeOf(
        staffUser({
          rol: 'admin',
          cargo: 'admin',
          restaurante_id: 1,
          sucursal_id: null,
        }),
      ),
    ).toBe('branch');
  });

  it('el resto del personal tiene alcance de sucursal, incluso sin restaurante ni sucursal', () => {
    for (const rol of ['cajero', 'empleado', 'mesero', 'cocinero'] as const) {
      expect(scopeOf(staffUser({ rol, cargo: rol, restaurante_id: null, sucursal_id: null }))).toBe(
        'branch',
      );
    }
  });

  it('devuelve none sin usuario o con un rol ajeno al personal', () => {
    expect(scopeOf(undefined)).toBe('none');
    expect(scopeOf(null)).toBe('none');
    expect(scopeOf({ rol: 'cliente' as StaffRole, cargo: 'superadmin' })).toBe('none');
  });

  it('isMultiBranch es true solo para superadmin y admin_restaurante', () => {
    expect(isMultiBranch(staffUser({ rol: 'admin', cargo: 'superadmin' }))).toBe(true);
    expect(isMultiBranch(staffUser({ rol: 'admin', cargo: 'admin_restaurante' }))).toBe(true);
    expect(isMultiBranch(staffUser({ rol: 'admin', cargo: 'admin', sucursal_id: null }))).toBe(
      false,
    );
    expect(isMultiBranch(staffUser({ rol: 'cajero', cargo: 'cajero', sucursal_id: null }))).toBe(
      false,
    );
    expect(isMultiBranch(undefined)).toBe(false);
  });
});

describe('can (tabla declarativa de permisos)', () => {
  const superadmin = staffUser({
    rol: 'admin',
    cargo: 'superadmin',
    restaurante_id: null,
    sucursal_id: null,
  });
  const restaurantAdmin = staffUser({
    rol: 'admin',
    cargo: 'admin_restaurante',
    restaurante_id: 1,
    sucursal_id: null,
  });
  const branchAdmin = staffUser({
    rol: 'admin',
    cargo: 'admin',
    restaurante_id: 1,
    sucursal_id: 2,
  });
  const unassignedAdmin = staffUser({
    rol: 'admin',
    cargo: 'admin',
    restaurante_id: null,
    sucursal_id: null,
  });

  const byRole = (rol: StaffRole): RoleSubject => staffUser({ rol, cargo: rol });

  it('niega todas las acciones sin usuario o con rol no válido', () => {
    const actions = Object.keys(PERMISSIONS) as Action[];
    for (const action of actions) {
      expect(can(undefined, action)).toBe(false);
      expect(can(null, action)).toBe(false);
      expect(can({ rol: 'cliente' as StaffRole, cargo: 'superadmin' }, action)).toBe(false);
    }
  });

  it('exige alcance de plataforma o restaurante para gestionar sucursales', () => {
    expect(can(superadmin, 'branches.manage')).toBe(true);
    expect(can(restaurantAdmin, 'branches.manage')).toBe(true);
    expect(can(branchAdmin, 'branches.manage')).toBe(false);
    expect(can(unassignedAdmin, 'branches.manage')).toBe(false);
    expect(can(byRole('cajero'), 'branches.manage')).toBe(false);
  });

  it('restringe acciones de plataforma exclusivamente al superadmin', () => {
    for (const action of ['restaurants.manage', 'clients.delete'] as const) {
      expect(can(superadmin, action)).toBe(true);
      expect(can(restaurantAdmin, action)).toBe(false);
      expect(can(branchAdmin, action)).toBe(false);
      expect(can(unassignedAdmin, action)).toBe(false);
      expect(can(byRole('cajero'), action)).toBe(false);
    }
  });

  it('evalua correctamente la tabla completa de acciones por rol', () => {
    const expectedByAction: Record<Action, readonly StaffRole[]> = {
      'orders.create': ['admin', 'empleado', 'cajero', 'mesero'],
      'orders.update': ['admin', 'empleado', 'cajero', 'cocinero'],
      'orders.deliver': ['admin', 'empleado', 'cajero', 'cocinero', 'mesero'],
      'orders.cancel': ['admin', 'empleado', 'cajero'],
      'orders.charge': ['admin', 'empleado', 'cajero'],
      'orders.prepare': ['cocinero'],
      'orders.delete': ['admin'],
      'catalog.manage': ['admin', 'empleado', 'cajero'],
      'catalog.image': ['admin', 'empleado', 'cajero'],
      'catalog.delete': ['admin'],
      'tables.manage': ['admin', 'empleado', 'cajero'],
      'tables.delete': ['admin'],
      'clients.view': ['admin', 'empleado', 'cajero', 'mesero'],
      'clients.block': ['admin'],
      'clients.delete': ['admin'],
      'branches.view': ['admin'],
      'branches.manage': ['admin'],
      'restaurants.manage': ['admin'],
      'employees.manage': ['admin'],
      'reports.view': ['admin', 'empleado', 'cajero'],
    };

    expect(Object.keys(expectedByAction).sort()).toEqual(Object.keys(PERMISSIONS).sort());

    for (const [action, allowedRoles] of Object.entries(expectedByAction) as [
      Action,
      readonly StaffRole[],
    ][]) {
      for (const rol of STAFF_ROLES) {
        const subject = rol === 'admin' ? superadmin : byRole(rol);
        expect(can(subject, action), `${rol} → ${action}`).toBe(allowedRoles.includes(rol));
      }
    }
  });
});
