import { BranchOption } from './branch-directory-api';
import { branchesInScope, BranchSubject } from './branch-context-rules';

const branches: BranchOption[] = [
  { id: 1, nombre: 'Norte', restaurante_id: 10 },
  { id: 2, nombre: 'Sur', restaurante_id: 10 },
  { id: 3, nombre: 'Centro', restaurante_id: 20 },
];

const staff = (cargo: string, extra: Partial<BranchSubject> = {}): BranchSubject => ({
  rol: 'admin',
  cargo,
  ...extra,
});

describe('branchesInScope (RN-21: nadie ve sucursales de otro restaurante)', () => {
  it('el admin de restaurante solo ve las sucursales de su restaurante', () => {
    const ids = branchesInScope(branches, staff('admin_restaurante', { restaurante_id: 10 })).map(
      (b) => b.id,
    );
    expect(ids).toEqual([1, 2]);
  });

  it('el admin de otro restaurante no ve las del primero', () => {
    const ids = branchesInScope(branches, staff('admin_restaurante', { restaurante_id: 20 })).map(
      (b) => b.id,
    );
    expect(ids).toEqual([3]);
  });

  it('el admin de sucursal no tiene selector: solo su propia sucursal', () => {
    expect(
      branchesInScope(branches, staff('admin', { restaurante_id: 10, sucursal_id: 1 })),
    ).toEqual([]);
  });

  it('el superadmin ve toda la plataforma', () => {
    expect(branchesInScope(branches, staff('superadmin'))).toHaveLength(3);
  });

  it('sin sesión o sin restaurante no ve ninguna', () => {
    expect(branchesInScope(branches, null)).toEqual([]);
    expect(branchesInScope(branches, staff('admin_restaurante'))).toEqual([]);
  });
});
