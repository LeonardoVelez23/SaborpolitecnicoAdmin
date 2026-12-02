import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../api/api';
import { SessionStore } from '../auth/session-store';
import { fakeJwt, staffUser } from '../auth/testing';
import { BranchContext } from './branch-context';
import { BranchOption } from './branch-directory-api';

const API = 'https://api.test/api/v1';

const BRANCHES: BranchOption[] = [
  { id: 1, nombre: 'Principal', restaurante_id: 1, restaurante: { id: 1, nombre: 'Sabor A' } },
  { id: 2, nombre: 'Norte', restaurante_id: 1, restaurante: { id: 1, nombre: 'Sabor A' } },
  { id: 3, nombre: 'Sur', restaurante_id: 2, restaurante: { id: 2, nombre: 'Sabor B' } },
];

describe('BranchContext', () => {
  let backend: HttpTestingController;
  let session: SessionStore;
  let context: BranchContext;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionStore);
    context = TestBed.inject(BranchContext);
  });

  afterEach(() => backend.verify());

  it('personal con sucursal fija usa su sucursal, no habilita selector ni consulta /sucursales', async () => {
    session.start(fakeJwt(3600), staffUser({ rol: 'cajero', cargo: 'cajero', sucursal_id: 4 }));

    expect(context.canSelect()).toBe(false);
    expect(context.unassigned()).toBe(false);
    expect(context.branchId()).toBe(4);
    expect(context.creationBranch()).toBeUndefined();
    expect(await context.loadBranches()).toBe(4);
  });

  it('personal de alcance de sucursal sin sucursal_id queda marcado sin asignar y no consulta /sucursales', async () => {
    for (const overrides of [
      { rol: 'cajero' as const, cargo: 'cajero', sucursal_id: null },
      { rol: 'admin' as const, cargo: 'admin', sucursal_id: null },
      { rol: 'admin' as const, cargo: null, sucursal_id: null },
    ]) {
      session.start(fakeJwt(3600), staffUser(overrides));
      expect(context.canSelect()).toBe(false);
      expect(context.unassigned()).toBe(true);
      expect(context.branchId()).toBeUndefined();
      expect(context.creationBranch()).toBeUndefined();
      expect(await context.loadBranches()).toBeUndefined();
    }
  });

  it('admin_restaurante filtra sucursales de su restaurante y conserva la elección', async () => {
    session.start(
      fakeJwt(3600),
      staffUser({ rol: 'admin', cargo: 'admin_restaurante', restaurante_id: 1, sucursal_id: null }),
    );

    expect(context.canSelect()).toBe(true);
    expect(context.unassigned()).toBe(false);

    const pending = context.loadBranches();
    backend.expectOne(`${API}/sucursales`).flush({ success: true, data: BRANCHES });
    expect(await pending).toBeUndefined();
    expect(context.branches().map((b) => b.id)).toEqual([1, 2]);
    expect(context.loaded()).toBe(true);

    context.choose('2');
    expect(context.branchId()).toBe(2);
    expect(context.creationBranch()).toBe(2);
  });

  it('admin_restaurante con una sola sucursal la selecciona automáticamente', async () => {
    session.start(
      fakeJwt(3600),
      staffUser({ rol: 'admin', cargo: 'admin_restaurante', restaurante_id: 2, sucursal_id: null }),
    );

    const pending = context.loadBranches();
    backend.expectOne(`${API}/sucursales`).flush({ success: true, data: BRANCHES });
    expect(await pending).toBe(3);
    expect(context.branchId()).toBe(3);
    expect(context.creationBranch()).toBe(3);
  });

  it('superadmin ve las sucursales de todos los restaurantes', async () => {
    session.start(
      fakeJwt(3600),
      staffUser({ rol: 'admin', cargo: 'superadmin', restaurante_id: null, sucursal_id: null }),
    );

    const pending = context.loadBranches();
    backend.expectOne(`${API}/sucursales`).flush({ success: true, data: BRANCHES });
    await pending;
    expect(context.branches().map((b) => b.id)).toEqual([1, 2, 3]);
  });

  it('reinicia la selección al cambiar de usuario en la sesión', async () => {
    session.start(
      fakeJwt(3600),
      staffUser({
        id: 1,
        rol: 'admin',
        cargo: 'admin_restaurante',
        restaurante_id: 1,
        sucursal_id: null,
      }),
    );
    const pending = context.loadBranches();
    backend.expectOne(`${API}/sucursales`).flush({ success: true, data: BRANCHES });
    await pending;
    context.choose('2');
    expect(context.branchId()).toBe(2);

    session.start(
      fakeJwt(3600),
      staffUser({
        id: 2,
        rol: 'admin',
        cargo: 'admin_restaurante',
        restaurante_id: 2,
        sucursal_id: null,
      }),
    );
    expect(context.branchId()).toBeUndefined();
    expect(context.branches()).toEqual([]);
    expect(context.loaded()).toBe(false);
  });
});
