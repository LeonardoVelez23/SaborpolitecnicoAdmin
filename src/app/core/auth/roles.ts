/** Roles del personal con acceso al panel web (el backend los deriva del cargo). */
export type StaffRole = 'admin' | 'empleado' | 'cajero' | 'cocinero' | 'mesero';

/** Rol de reparto: trabaja desde la app móvil, sin acceso al panel web (M14). */
export type CourierRole = 'repartidor';

/** Todos los roles derivables del cargo de un empleado (incluye reparto). */
export type EmployeeRole = StaffRole | CourierRole;

/** Niveles de alcance del personal (espejo de `nivelDeCargo` en el backend, RN-21). */
export type AccessScope = 'platform' | 'restaurant' | 'branch' | 'none';

/** Datos mínimos del usuario para evaluar alcance y permisos. */
export interface RoleSubject {
  readonly rol: StaffRole;
  readonly cargo?: string | null;
}

/** Cargos especiales conocidos en el backend (`backend/src/utils/roles.js`). */
export const CARGO_SUPERADMIN = 'superadmin';
export const CARGO_ADMIN_RESTAURANTE = 'admin_restaurante';
export const CARGO_REPARTIDOR = 'repartidor';

/** Jerarquía numérica de alcances (espejo de `ORDEN_NIVEL` en el backend, RN-24). */
export const SCOPE_RANK: Readonly<Record<AccessScope, number>> = {
  none: 0,
  branch: 1,
  restaurant: 2,
  platform: 3,
};

/** Alcance derivado de un cargo (espejo de `nivelDeCargo` en el backend, RN-21). */
export function scopeOfCargo(cargo: string | null | undefined): Exclude<AccessScope, 'none'> {
  const normalized = cargo?.trim().toLowerCase() ?? '';
  if (normalized === CARGO_SUPERADMIN) return 'platform';
  if (normalized === CARGO_ADMIN_RESTAURANTE) return 'restaurant';
  return 'branch';
}

/** Rol derivado de un cargo (espejo de `rolDeCargo` en el backend, RF-03, M14). */
export function roleOfCargo(cargo: string | null | undefined): EmployeeRole {
  const normalized = cargo?.trim().toLowerCase() ?? '';
  if (
    normalized === 'admin' ||
    normalized === 'administrador' ||
    normalized === CARGO_SUPERADMIN ||
    normalized === CARGO_ADMIN_RESTAURANTE
  ) {
    return 'admin';
  }
  if (normalized === CARGO_REPARTIDOR) {
    return 'repartidor';
  }
  if (normalized === 'mesero' || normalized === 'cajero' || normalized === 'cocinero') {
    return normalized;
  }
  return 'empleado';
}

export const STAFF_ROLES: readonly StaffRole[] = [
  'admin',
  'empleado',
  'cajero',
  'cocinero',
  'mesero',
];

export function isStaffRole(rol: unknown): rol is StaffRole {
  return typeof rol === 'string' && (STAFF_ROLES as readonly string[]).includes(rol);
}

/** Indica si el rol corresponde a un repartidor (sin acceso al panel web). */
export function isCourierRole(rol: unknown): rol is CourierRole {
  return typeof rol === 'string' && rol.trim().toLowerCase() === CARGO_REPARTIDOR;
}

export const ROLE_LABELS: Record<StaffRole, string> = {
  admin: 'Administrador',
  empleado: 'Empleado',
  cajero: 'Cajero',
  cocinero: 'Cocinero',
  mesero: 'Mesero',
};

/** Etiquetas de todos los roles derivables de cargo, incluido `repartidor`. */
export const EMPLOYEE_ROLE_LABELS: Record<EmployeeRole, string> = {
  ...ROLE_LABELS,
  repartidor: 'Repartidor',
};

/** Etiquetas de los cargos con alcance mayor al de sucursal. */
export const ELEVATED_CARGO_LABELS: Readonly<Record<string, string>> = {
  [CARGO_ADMIN_RESTAURANTE]: 'Administrador de restaurante',
  [CARGO_SUPERADMIN]: 'Superadministrador',
};

/** Etiqueta del cargo si es superadmin o admin de restaurante; si no, `undefined`. */
export function elevatedCargoLabel(cargo: string | null | undefined): string | undefined {
  return ELEVATED_CARGO_LABELS[cargo?.trim().toLowerCase() ?? ''];
}

// ------------------------------------------------------------ Grupos de roles

/** Solo administradores (sucursales, empleados, borrados y bloqueos). */
export const ADMIN_ROLES: readonly StaffRole[] = ['admin'];

/** Roles de caja y gestión: reportes, historial, catálogo, mesas, cobro y cancelación (CAJA en OpenAPI). */
export const GESTION: readonly StaffRole[] = ['admin', 'empleado', 'cajero'];

/** Roles con atención al cliente: consulta de clientes afiliados y pedidos asistidos (RF-15, RF-44). */
export const CLIENTES_ROLES: readonly StaffRole[] = ['admin', 'empleado', 'cajero', 'mesero'];

/** Roles que avanzan estados y asignan responsables en el tablero de pedidos. */
export const OPERACION_PEDIDOS_ROLES: readonly StaffRole[] = [
  'admin',
  'empleado',
  'cajero',
  'cocinero',
];

/** Roles de operación local: agotar productos y pausar pedidos en su sucursal (RF-99, RF-100). */
export const OPERACION_LOCAL_ROLES: readonly StaffRole[] = [
  'admin',
  'empleado',
  'cajero',
  'cocinero',
];

/** Roles que pueden marcar como entregado un pedido listo (RN-40). */
export const ENTREGA_PEDIDOS_ROLES: readonly StaffRole[] = [...OPERACION_PEDIDOS_ROLES, 'mesero'];

/** Roles de cocina: se asignan automáticamente como preparadores al pasar a preparación. */
export const COCINA_ROLES: readonly StaffRole[] = ['cocinero'];

// ---------------------------------------------------------- Grupos de alcance

/** Alcance de plataforma completa (`superadmin`). */
export const PLATFORM_SCOPES: readonly AccessScope[] = ['platform'];

/** Alcance de restaurante (`admin_restaurante`). */
export const RESTAURANT_SCOPES: readonly AccessScope[] = ['restaurant'];

/** Alcances por encima de una sola sucursal (`superadmin` y `admin_restaurante`). */
export const MULTI_BRANCH_SCOPES: readonly AccessScope[] = ['platform', 'restaurant'];

// --------------------------------------------------------- Alcance y permisos

/**
 * Alcance del usuario calculado SOLO a partir del cargo (RN-21, espejo de `nivelDeCargo`):
 * `superadmin` → `platform`, `admin_restaurante` → `restaurant`, cualquier otro cargo → `branch`.
 * Un usuario sin restaurante o sucursal asignada NO asciende a `platform` ni a `restaurant`.
 */
export function scopeOf(user: RoleSubject | null | undefined): AccessScope {
  if (!user || !isStaffRole(user.rol)) return 'none';
  return scopeOfCargo(user.cargo);
}

/** Indica si el alcance del usuario abarca varias sucursales (`superadmin` o `admin_restaurante`, RN-21). */
export function isMultiBranch(user: RoleSubject | null | undefined): boolean {
  return MULTI_BRANCH_SCOPES.includes(scopeOf(user));
}

export interface PermissionRule {
  readonly roles: readonly StaffRole[];
  /** Alcances admitidos; si se omite, cualquier alcance de personal válido basta. */
  readonly scopes?: readonly AccessScope[];
}

/**
 * Tabla declarativa de permisos por acción (OCP: agregar una acción = una fila).
 * Alineada con `x-roles` y las reglas de alcance (RN-21, RN-24, RN-28) en `openapi.js`.
 */
export const PERMISSIONS = {
  // Pedidos y pagos (RF-15 a RF-21, RF-23, RF-24, RN-40)
  'orders.create': { roles: CLIENTES_ROLES },
  'orders.update': { roles: OPERACION_PEDIDOS_ROLES },
  'orders.deliver': { roles: ENTREGA_PEDIDOS_ROLES },
  'orders.deliverWithoutCode': { roles: ADMIN_ROLES },
  'orders.cancel': { roles: GESTION },
  'orders.cancelInTransit': { roles: ADMIN_ROLES },
  'orders.assignCourier': { roles: ADMIN_ROLES },
  'orders.charge': { roles: GESTION },
  'orders.prepare': { roles: COCINA_ROLES },
  'orders.delete': { roles: ADMIN_ROLES },
  'payments.view': { roles: GESTION },

  // Catálogo: categorías y productos (RF-09 a RF-12, RF-99)
  'catalog.manage': { roles: GESTION },
  'catalog.image': { roles: GESTION },
  'catalog.toggleStatus': { roles: OPERACION_LOCAL_ROLES },
  'catalog.delete': { roles: ADMIN_ROLES },

  // Mesas (RF-55, RF-56)
  'tables.manage': { roles: GESTION },
  'tables.delete': { roles: ADMIN_ROLES },

  // Clientes (RF-44, RN-26 a RN-28)
  'clients.view': { roles: CLIENTES_ROLES },
  'clients.block': { roles: ADMIN_ROLES },
  'clients.delete': { roles: ADMIN_ROLES, scopes: PLATFORM_SCOPES },

  // Sucursales y restaurantes (RF-35, RF-36, RF-100, RN-24)
  'branches.view': { roles: ADMIN_ROLES },
  'branches.manage': { roles: ADMIN_ROLES, scopes: MULTI_BRANCH_SCOPES },
  'branches.pause': { roles: OPERACION_LOCAL_ROLES },
  'restaurants.manage': { roles: ADMIN_ROLES, scopes: PLATFORM_SCOPES },
  'restaurants.editOwn': { roles: ADMIN_ROLES, scopes: RESTAURANT_SCOPES },
  'restaurants.cuisineTags': { roles: ADMIN_ROLES, scopes: MULTI_BRANCH_SCOPES },

  // Empleados y perfil (RF-06, RF-07, RF-40, RN-24)
  'employees.manage': { roles: ADMIN_ROLES },
  'employees.assignBranch': { roles: ADMIN_ROLES, scopes: MULTI_BRANCH_SCOPES },
  'employees.assignRestaurant': { roles: ADMIN_ROLES, scopes: PLATFORM_SCOPES },
  'profile.readRemote': { roles: CLIENTES_ROLES },
  'profile.edit': { roles: STAFF_ROLES },
  'profile.editRole': { roles: ADMIN_ROLES },

  // Reportes e historial (RF-29 a RF-34, RF-41)
  'reports.view': { roles: GESTION },
  'history.view': { roles: GESTION },
} as const satisfies Record<string, PermissionRule>;

export type Action = keyof typeof PERMISSIONS;

/** Indica si `user` tiene permiso (rol y, cuando aplica, alcance) para ejecutar `action`. */
export function can(user: RoleSubject | null | undefined, action: Action): boolean {
  if (!user || !isStaffRole(user.rol)) return false;
  const rule: PermissionRule = PERMISSIONS[action];
  if (!rule.roles.includes(user.rol)) return false;
  if (rule.scopes && !rule.scopes.includes(scopeOf(user))) return false;
  return true;
}

export interface MenuItem {
  readonly path: string;
  readonly label: string;
  readonly roles: readonly StaffRole[];
  /** Permiso adicional (incluye alcance) evaluado con `can`; si se omite basta `roles`. */
  readonly permission?: Action;
}

/** Menú del panel. Debe coincidir con los permisos de la API (RNF-14). */
export const MENU: readonly MenuItem[] = [
  { path: '/dashboard', label: 'Dashboard', roles: GESTION },
  { path: '/pedidos', label: 'Pedidos', roles: STAFF_ROLES },
  { path: '/mesas', label: 'Mesas', roles: GESTION },
  { path: '/historial', label: 'Historial', roles: GESTION },
  { path: '/productos', label: 'Productos', roles: OPERACION_PEDIDOS_ROLES },
  { path: '/clientes', label: 'Clientes', roles: CLIENTES_ROLES },
  {
    path: '/restaurantes',
    label: 'Restaurantes',
    roles: ADMIN_ROLES,
    permission: 'restaurants.manage',
  },
  {
    path: '/mi-restaurante',
    label: 'Mi restaurante',
    roles: ADMIN_ROLES,
    permission: 'restaurants.editOwn',
  },
  { path: '/sucursales', label: 'Sucursales', roles: ADMIN_ROLES },
  { path: '/usuarios', label: 'Usuarios', roles: ADMIN_ROLES },
];

export const PROFILE_ITEM: MenuItem = { path: '/perfil', label: 'Mi perfil', roles: STAFF_ROLES };

/** Entradas del menú visibles para un rol o usuario con alcance (RNF-14, RN-21). */
export function menuFor(subject: StaffRole | RoleSubject | null | undefined): MenuItem[] {
  if (!subject) return [];
  const user: RoleSubject = typeof subject === 'string' ? { rol: subject } : subject;
  if (!isStaffRole(user.rol)) return [];
  return MENU.filter((item) =>
    item.permission ? can(user, item.permission) : item.roles.includes(user.rol),
  );
}

/** Pantalla de inicio de cada rol. */
export function homeFor(rol: StaffRole): string {
  return GESTION.includes(rol) ? '/dashboard' : '/pedidos';
}
