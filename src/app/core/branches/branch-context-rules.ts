import { isMultiBranch, RoleSubject, scopeOf } from '../auth/roles';
import { BranchOption } from './branch-directory-api';

export interface BranchSubject extends RoleSubject {
  readonly restaurante_id?: number | null;
  readonly sucursal_id?: number | null;
}

export const UNASSIGNED_BRANCH_MESSAGE =
  'No tienes una sucursal asignada. Pide a un administrador que te asigne una.';

/** `true` si el personal no es multi-sucursal y carece de sucursal asignada. */
export function isUnassignedBranchUser(user: BranchSubject | null | undefined): boolean {
  return !!user && !isMultiBranch(user) && !user.sucursal_id;
}

/** Filtra las sucursales visibles para el usuario según su alcance (RN-21). */
export function branchesInScope(
  branches: readonly BranchOption[],
  user: BranchSubject | null | undefined,
): BranchOption[] {
  const scope = scopeOf(user);
  if (scope === 'platform') return [...branches];
  if (scope === 'restaurant' && user?.restaurante_id) {
    return branches.filter((b) => b.restaurante_id === user.restaurante_id);
  }
  return [];
}

/** Sucursal activa: la elegida en el selector para multi-sucursal, o la propia del empleado. */
export function resolveBranchId(
  user: BranchSubject | null | undefined,
  chosenBranch: number | undefined,
): number | undefined {
  if (!user) return undefined;
  return isMultiBranch(user) ? chosenBranch : (user.sucursal_id ?? undefined);
}

/** `sucursal_id` a enviar al crear recursos: obligatorio para multi-sucursal, omitido para el resto. */
export function resolveCreationBranch(
  user: BranchSubject | null | undefined,
  chosenBranch: number | undefined,
): number | undefined {
  if (!user || !isMultiBranch(user)) return undefined;
  return chosenBranch;
}
