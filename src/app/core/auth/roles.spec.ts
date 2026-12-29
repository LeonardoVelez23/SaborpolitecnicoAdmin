import {
  Action,
  can,
  homeFor,
  isCourierRole,
  isMultiBranch,
  isStaffRole,
  menuFor,
  PERMISSIONS,
  roleOfCargo,
  RoleSubject,
  SCOPE_RANK,
  scopeOf,
  scopeOfCargo,
  STAFF_ROLES,
  StaffRole,
} from './roles';
import { staffUser } from './testing';

const paths = (rol: Parameters<typeof menuFor>[0]) => menuFor(rol).map((item) => item.path);

describe('roles y menú (RNF-14)', () => {
  it('el admin de sucursal o restaurante ve su menú, sin Restaurantes', () => {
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
    expect(
      paths(
        staffUser({
          rol: 'admin',
          cargo: 'admin_restaurante',
          restaurante_id: 1,
          sucursal_id: null,
        }),
      ),
    ).not.toContain('/restaurantes');
    expect(
      paths(staffUser({ rol: 'admin', cargo: 'admin', restaurante_id: 1, sucursal_id: 1 })),
    ).not.toContain('/restaurantes');
  });

  it('solo el superadmin ve Restaurantes en el menú', () => {
    const superadmin = staffUser({
      rol: 'admin',
      cargo: 'superadmin',
      restaurante_id: null,
      sucursal_id: null,
    });
    expect(paths(superadmin)).toEqual([
      '/dashboard',
      '/pedidos',
      '/mesas',
      '/historial',
      '/productos',
      '/clientes',
      '/restaurantes',
      '/sucursales',
      '/usuarios',
    ]);
    expect(paths(null)).toEqual([]);
    expect(paths(undefined)).toEqual([]);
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

  it('cocinero ve pedidos y productos, y mesero ve pedidos y clientes', () => {
    expect(paths('cocinero')).toEqual(['/pedidos', '/productos']);
    expect(paths('mesero')).toEqual(['/pedidos', '/clientes']);
  });

  it('el inicio depende del rol', () => {
    expect(homeFor('admin')).toBe('/dashboard');
    expect(homeFor('cajero')).toBe('/dashboard');
    expect(homeFor('cocinero')).toBe('/pedidos');
    expect(homeFor('mesero')).toBe('/pedidos');
  });

  it('cliente y repartidor no son roles del personal del panel', () => {
    expect(isStaffRole('cliente')).toBe(false);
    expect(isStaffRole('repartidor')).toBe(false);
    expect(STAFF_ROLES).not.toContain('repartidor');
    expect(isCourierRole('repartidor')).toBe(true);
    expect(isCourierRole('cajero')).toBe(false);
    expect(isStaffRole('cajero')).toBe(true);
    expect(isStaffRole(undefined)).toBe(false);
    expect(menuFor({ rol: 'repartidor' as unknown as StaffRole, cargo: 'repartidor' })).toEqual([]);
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

  it('scopeOfCargo, roleOfCargo y SCOPE_RANK replican las reglas del backend', () => {
    expect(scopeOfCargo('superadmin')).toBe('platform');
    expect(scopeOfCargo('admin_restaurante')).toBe('restaurant');
    expect(scopeOfCargo('admin')).toBe('branch');
    expect(scopeOfCargo('cajero')).toBe('branch');
    expect(scopeOfCargo('repartidor')).toBe('branch');
    expect(scopeOfCargo(null)).toBe('branch');

    expect(roleOfCargo('superadmin')).toBe('admin');
    expect(roleOfCargo('admin_restaurante')).toBe('admin');
    expect(roleOfCargo('administrador')).toBe('admin');
    expect(roleOfCargo('cajero')).toBe('cajero');
    expect(roleOfCargo('mesero')).toBe('mesero');
    expect(roleOfCargo('cocinero')).toBe('cocinero');
    expect(roleOfCargo('repartidor')).toBe('repartidor');
    expect(roleOfCargo('  Repartidor  ')).toBe('repartidor');
    expect(roleOfCargo('chef')).toBe('empleado');
    expect(roleOfCargo(undefined)).toBe('empleado');

    expect(SCOPE_RANK.none).toBeLessThan(SCOPE_RANK.branch);
    expect(SCOPE_RANK.branch).toBeLessThan(SCOPE_RANK.restaurant);
    expect(SCOPE_RANK.restaurant).toBeLessThan(SCOPE_RANK.platform);
  });

  it('restringe acciones de plataforma exclusivamente al superadmin', () => {
    for (const action of [
      'restaurants.manage',
      'clients.delete',
      'employees.assignRestaurant',
    ] as const) {
      expect(can(superadmin, action)).toBe(true);
      expect(can(restaurantAdmin, action)).toBe(false);
      expect(can(branchAdmin, action)).toBe(false);
      expect(can(unassignedAdmin, action)).toBe(false);
      expect(can(byRole('cajero'), action)).toBe(false);
    }
  });

  it('exige alcance multi-sucursal para asignar sucursal a empleados (RN-24)', () => {
    expect(can(superadmin, 'employees.assignBranch')).toBe(true);
    expect(can(restaurantAdmin, 'employees.assignBranch')).toBe(true);
    expect(can(branchAdmin, 'employees.assignBranch')).toBe(false);
    expect(can(byRole('cajero'), 'employees.assignBranch')).toBe(false);
  });

  it('evalua correctamente la tabla completa de acciones por rol', () => {
    const expectedByAction: Record<Action, readonly StaffRole[]> = {
      'orders.create': ['admin', 'empleado', 'cajero', 'mesero'],
      'orders.update': ['admin', 'empleado', 'cajero', 'cocinero'],
      'orders.deliver': ['admin', 'empleado', 'cajero', 'cocinero', 'mesero'],
      'orders.deliverWithoutCode': ['admin'],
      'orders.cancel': ['admin', 'empleado', 'cajero'],
      'orders.cancelInTransit': ['admin'],
      'orders.assignCourier': ['admin'],
      'orders.charge': ['admin', 'empleado', 'cajero'],
      'orders.prepare': ['cocinero'],
      'orders.delete': ['admin'],
      'payments.view': ['admin', 'empleado', 'cajero'],
      'catalog.manage': ['admin', 'empleado', 'cajero'],
      'catalog.image': ['admin', 'empleado', 'cajero'],
      'catalog.toggleStatus': ['admin', 'empleado', 'cajero', 'cocinero'],
      'catalog.delete': ['admin'],
      'tables.manage': ['admin', 'empleado', 'cajero'],
      'tables.delete': ['admin'],
      'clients.view': ['admin', 'empleado', 'cajero', 'mesero'],
      'clients.block': ['admin'],
      'clients.delete': ['admin'],
      'branches.view': ['admin'],
      'branches.manage': ['admin'],
      'branches.pause': ['admin', 'empleado', 'cajero', 'cocinero'],
      'restaurants.manage': ['admin'],
      'restaurants.cuisineTags': ['admin'],
      'restaurants.editOwn': [], // solo admin_restaurante (alcance restaurant); se prueba abajo
      'employees.manage': ['admin'],
      'employees.assignBranch': ['admin'],
      'employees.assignRestaurant': ['admin'],
      'profile.readRemote': ['admin', 'empleado', 'cajero', 'mesero'],
      'profile.edit': ['admin', 'empleado', 'cajero', 'cocinero', 'mesero'],
      'profile.editRole': ['admin'],
      'reports.view': ['admin', 'empleado', 'cajero'],
      'history.view': ['admin', 'empleado', 'cajero'],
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

describe('restaurants.editOwn', () => {
  it('solo el admin_restaurante edita su restaurante desde «Mi restaurante»', () => {
    expect(can({ rol: 'admin', cargo: 'admin_restaurante' }, 'restaurants.editOwn')).toBe(true);
    expect(can({ rol: 'admin', cargo: 'superadmin' }, 'restaurants.editOwn')).toBe(false);
    expect(can({ rol: 'admin', cargo: 'admin' }, 'restaurants.editOwn')).toBe(false);
    expect(can({ rol: 'cajero', cargo: 'cajero' }, 'restaurants.editOwn')).toBe(false);
  });
});

describe('restaurants.cuisineTags', () => {
  it('solo superadmin y admin_restaurante', () => {
    expect(can({ rol: 'admin', cargo: 'superadmin' }, 'restaurants.cuisineTags')).toBe(true);
    expect(can({ rol: 'admin', cargo: 'admin_restaurante' }, 'restaurants.cuisineTags')).toBe(true);
    expect(can({ rol: 'admin', cargo: 'admin' }, 'restaurants.cuisineTags')).toBe(false);
    expect(can({ rol: 'cajero', cargo: 'cajero' }, 'restaurants.cuisineTags')).toBe(false);
  });
});

describe('catalog.toggleStatus y branches.pause (RF-99, RF-100)', () => {
  it('permiten admin de sucursal y superiores, empleado, cajero y cocinero; niega mesero', () => {
    for (const action of ['catalog.toggleStatus', 'branches.pause'] as const) {
      expect(can({ rol: 'admin', cargo: 'superadmin' }, action)).toBe(true);
      expect(can({ rol: 'admin', cargo: 'admin_restaurante' }, action)).toBe(true);
      expect(can({ rol: 'admin', cargo: 'admin' }, action)).toBe(true);
      expect(can({ rol: 'cajero', cargo: 'cajero' }, action)).toBe(true);
      expect(can({ rol: 'cocinero', cargo: 'cocinero' }, action)).toBe(true);
      expect(can({ rol: 'mesero', cargo: 'mesero' }, action)).toBe(false);
      expect(can({ rol: 'empleado', cargo: 'empleado' }, action)).toBe(true);
    }
  });
});
