# SaborHub · Módulo de administración (panel del personal)

**Una plataforma de pedidos anticipados multi-restaurante para retiro y consumo en el local, que integra la operación del restaurante (mesas, cocina y caja).**

Este repo es el **panel web del personal** de los restaurantes.

Panel web del personal de los restaurantes de SaborHub: pedidos, cocina y caja, catálogo, usuarios y reportes (DERCAS 8.1). Los clientes usan solo la app móvil; un cliente que inicia sesión aquí recibe un aviso y no entra.

- **Angular 22** (componentes standalone, signals, Signal Forms, sin zone.js), SPA estática.
- Consume la misma API que la app (contrato en `GET /api/v1/openapi.json` del backend).
- **Sin backend local**: usa el backend de Railway, que trabaja con la base de Supabase.

## Comandos

```bash
npm install
npm start          # ng serve en http://localhost:4200 (con proxy a Railway)
npm test           # ng test (Vitest)
npm run build      # build de producción en dist/saborhub-admin/browser
```

## API y CORS

| Entorno | `apiBaseUrl` | Cómo llega a la API |
|---|---|---|
| Desarrollo (`ng serve`) | `/api/v1` (`src/environments/environment.development.ts`) | `proxy.conf.json` reenvía `/api` a Railway: el navegador no choca con el CORS de producción |
| Producción (`ng build`) | URL de Railway (`src/environments/environment.ts`) | Directo: el dominio donde se publique el panel debe estar en `CORS_ORIGIN` del backend |

## Estructura

```
src/app/
├── core/
│   ├── api/        # API_BASE_URL, forma {success, message, data}, mensajes de error
│   ├── auth/       # sesión (SessionStore), login/OTP (AuthApi), interceptor JWT, guards, roles y menú
│   └── ui/         # toasts
└── features/
    ├── auth/       # /login, /recuperar-contrasenia
    ├── shell/      # menú lateral por rol + cabecera
    └── coming-soon/# secciones de etapas siguientes
```

- **Sesión**: JWT del personal (8 h fijas) en `sessionStorage`; se cierra al vencer, ante un 401 o con "Salir".
- **Roles y menú** (`core/auth/roles.ts`): deben coincidir con los permisos de la API (RNF-14). Es solo un espejo de interfaz del control de acceso del backend (`PERMISSIONS`, `can` y `scopeOf` ocultan opciones según rol y alcance); la autoridad es la API, que decide en cada petición (DERCAS 7.4). Inicio: `/dashboard` para admin, empleado y cajero; `/pedidos` para cocinero y mesero.
- **Estilos**: tokens de marca en `src/styles.css` (`--sh-*`, paleta 60/30/10 de la app, claro y oscuro). No usar colores sueltos en los componentes. Diseño en `docs/design/`.
- **Formularios**: Signal Forms (`@angular/forms/signals`).

## Etapas

| Etapa | Contenido | Estado |
|---|---|---|
| A0–A2 | Proyecto, tokens, sesión del personal, login, recuperar contraseña, shell con menú por rol | Hecho (24-11-2026) |
| A3 | Pedidos: tablero, estados, responsables, cancelación, pedido asistido y cobro en caja (RN-14: referencia obligatoria con tarjeta o transferencia; estado `reembolsado`) | Hecho (24-11-2026); la búsqueda de clientes necesita el backend con la etapa 8 desplegada |
| A4 | Productos y categorías (`imagen_codigo`) | Hecho (24-11-2026) |
| A5 | Dashboard e historial de ventas | Hecho |
| A6 | Usuarios (empleados; clientes afiliados con búsqueda exacta, afiliación presencial y bloqueo) y Mi perfil | Hecho |
| A7 | Restaurantes y sucursales (superadmin y admin de restaurante), membresía y suspensión con motivo | Hecho (03-12-2026) |
| A8 | Publicación en Firebase Hosting y dominio en `CORS_ORIGIN` | Hecho (03-12-2026) |

## Publicación (Firebase Hosting)

Publicado en https://saborhub-74a63.web.app (proyecto Firebase `saborhub-74a63`). `firebase.json` publica `dist/saborhub-admin/browser`, redirige todas las rutas a `index.html` (SPA) y agrega cabeceras de seguridad y caché.

- A mano: `npm run build` y luego `firebase deploy --only hosting`.
- Automático: el job `hosting` de `release.yml` publica al pasar a `main`, si existe el secreto `FIREBASE_SERVICE_ACCOUNT` (se crea con `firebase init hosting:github`); sin él, se salta.
- El dominio debe estar en `CORS_ORIGIN` del backend en Railway.
