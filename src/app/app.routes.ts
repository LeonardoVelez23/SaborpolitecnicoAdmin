import { Routes } from '@angular/router';
import { authGuard, guestGuard, homeRedirectGuard, roleGuard } from './core/auth/auth.guards';
import {
  ADMIN_ROLES,
  CLIENTES_ROLES,
  GESTION,
  OPERACION_PEDIDOS_ROLES,
  STAFF_ROLES,
} from './core/auth/roles';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Iniciar sesión · SaborHub',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login').then((m) => m.Login),
  },
  {
    path: 'recuperar-contrasenia',
    title: 'Recuperar contraseña · SaborHub',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/recover-password').then((m) => m.RecoverPassword),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./features/shell/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', canActivate: [homeRedirectGuard], children: [] },
      {
        path: 'dashboard',
        title: 'Dashboard · SaborHub',
        canActivate: [roleGuard],
        data: {
          roles: GESTION,
          title: 'Dashboard',
          stage: 'A5',
          description:
            'Pedidos, ingresos aprobados, distribución por estado y modalidad y productos más vendidos, con filtro de fechas (RF-29 a RF-33).',
        },
        loadComponent: () =>
          import('./features/dashboard/dashboard-page').then((m) => m.DashboardPage),
      },
      {
        path: 'pedidos',
        title: 'Pedidos · SaborHub',
        canActivate: [roleGuard],
        data: {
          roles: STAFF_ROLES,
          title: 'Pedidos',
          stage: 'A3',
          description:
            'Tablero de pedidos del día con tiempo transcurrido, responsables, cambio de estado, cancelación, pedido asistido y cobro en caja (RF-15 a RF-21, RF-23).',
        },
        loadComponent: () => import('./features/orders/orders-board').then((m) => m.OrdersBoard),
      },
      {
        path: 'mesas',
        title: 'Mesas · SaborHub',
        canActivate: [roleGuard],
        data: {
          roles: GESTION,
          title: 'Mesas',
          stage: 'M9',
          description: 'Mesas de la sucursal: crear, renombrar, activar y desactivar (RF-55).',
        },
        loadComponent: () => import('./features/tables/tables-page').then((m) => m.TablesPage),
      },
      {
        path: 'historial',
        title: 'Historial · SaborHub',
        canActivate: [roleGuard],
        data: {
          roles: GESTION,
          title: 'Historial de pedidos y pagos',
          stage: 'A5',
          description:
            'Pedidos y pagos anteriores con filtros por fecha, estado, método de pago y búsqueda (RF-24, RF-34).',
        },
        loadComponent: () => import('./features/history/history-page').then((m) => m.HistoryPage),
      },
      {
        path: 'productos',
        title: 'Productos · SaborHub',
        canActivate: [roleGuard],
        data: {
          roles: OPERACION_PEDIDOS_ROLES,
          title: 'Productos y categorías',
          stage: 'A4',
          description:
            'Catálogo de la sucursal: categorías y productos con precio, stock, estado e imagen_codigo (RF-09 a RF-11, RF-99).',
        },
        loadComponent: () => import('./features/catalog/catalog-page').then((m) => m.CatalogPage),
      },
      {
        path: 'clientes',
        title: 'Clientes · SaborHub',
        canActivate: [roleGuard],
        data: {
          roles: CLIENTES_ROLES,
          title: 'Clientes',
          stage: 'A6',
          description:
            'Clientes afiliados al restaurante, búsqueda exacta y bloqueo por restaurante (RF-44).',
        },
        loadComponent: () => import('./features/clients/clients-page').then((m) => m.ClientsPage),
      },
      {
        path: 'restaurantes',
        title: 'Restaurantes · SaborHub',
        canActivate: [roleGuard],
        data: {
          roles: ADMIN_ROLES,
          permission: 'restaurants.manage',
          title: 'Restaurantes',
          stage: 'A7',
          description:
            'Restaurantes de la plataforma: alta, edición, suspensión y accesos rápidos a sucursales y administradores (RF-35, RN-22, RN-24).',
        },
        loadComponent: () =>
          import('./features/restaurants/restaurants-page').then((m) => m.RestaurantsPage),
      },
      {
        path: 'mi-restaurante',
        title: 'Mi restaurante · SaborHub',
        canActivate: [roleGuard],
        data: {
          roles: ADMIN_ROLES,
          permission: 'restaurants.editOwn',
          title: 'Mi restaurante',
          stage: 'A7',
          description: 'Datos y etiquetas de cocina de tu restaurante.',
        },
        loadComponent: () =>
          import('./features/restaurants/my-restaurant-page').then((m) => m.MyRestaurantPage),
      },
      {
        path: 'sucursales',
        title: 'Sucursales · SaborHub',
        canActivate: [roleGuard],
        data: {
          roles: ADMIN_ROLES,
          title: 'Sucursales',
          stage: 'A7',
          description: 'Gestión de sucursales, ubicación (coordenadas) y horarios (RF-36).',
        },
        loadComponent: () =>
          import('./features/branches/branches-page').then((m) => m.BranchesPage),
      },
      {
        path: 'usuarios',
        title: 'Usuarios · SaborHub',
        canActivate: [roleGuard],
        data: {
          roles: ADMIN_ROLES,
          title: 'Usuarios',
          stage: 'A6',
          description:
            'Personal del alcance: crear, editar y eliminar empleados según cargo y sucursal (RF-07, RF-40).',
        },
        loadComponent: () => import('./features/users/users-page').then((m) => m.UsersPage),
      },
      {
        path: 'perfil',
        title: 'Mi perfil · SaborHub',
        canActivate: [roleGuard],
        data: {
          roles: STAFF_ROLES,
          title: 'Mi perfil',
          stage: 'A6',
          description: 'Editar tus datos y cambiar la contraseña con el código del correo (RF-06).',
        },
        loadComponent: () => import('./features/profile/profile-page').then((m) => m.ProfilePage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
