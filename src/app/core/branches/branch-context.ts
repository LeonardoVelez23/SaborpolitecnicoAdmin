import { computed, inject, Injectable, signal } from '@angular/core';
import { errorMessage } from '../api/api';
import { isMultiBranch } from '../auth/roles';
import { SessionStore, StaffUser } from '../auth/session-store';
import {
  branchesInScope,
  isUnassignedBranchUser,
  resolveBranchId,
  resolveCreationBranch,
  UNASSIGNED_BRANCH_MESSAGE,
} from './branch-context-rules';
import { BranchDirectoryApi, BranchOption } from './branch-directory-api';

interface BranchSelectionState {
  readonly userKey: string | undefined;
  readonly branches: readonly BranchOption[];
  readonly chosen: number | undefined;
  readonly loaded: boolean;
  readonly error: string | undefined;
}

const EMPTY_STATE: BranchSelectionState = {
  userKey: undefined,
  branches: [],
  chosen: undefined,
  loaded: false,
  error: undefined,
};

/**
 * Contexto compartido de sucursal activa para vistas por sucursal (Productos, Mesas).
 * Encapsula alcance multi-sucursal (`platform`/`restaurant`), selección y aviso de
 * personal sin sucursal asignada (SOLID S/D).
 */
@Injectable({ providedIn: 'root' })
export class BranchContext {
  private readonly session = inject(SessionStore);
  private readonly api = inject(BranchDirectoryApi);

  private readonly state = signal<BranchSelectionState>(EMPTY_STATE);

  private readonly userKey = computed(() => keyFor(this.session.user()));
  private readonly current = computed(() =>
    this.state().userKey === this.userKey() ? this.state() : EMPTY_STATE,
  );

  readonly canSelect = computed(() => isMultiBranch(this.session.user()));
  readonly unassigned = computed(() => isUnassignedBranchUser(this.session.user()));
  readonly branches = computed(() => this.current().branches);
  readonly chosenBranch = computed(() => this.current().chosen);
  readonly loaded = computed(() => this.current().loaded);
  readonly error = computed(() => this.current().error);
  readonly branchId = computed(() => resolveBranchId(this.session.user(), this.chosenBranch()));
  readonly creationBranch = computed(() =>
    resolveCreationBranch(this.session.user(), this.chosenBranch()),
  );
  readonly unassignedMessage = UNASSIGNED_BRANCH_MESSAGE;

  /**
   * Carga las sucursales del alcance solo para usuarios multi-sucursal.
   * Si el alcance tiene una sola sucursal, la selecciona automáticamente.
   * Devuelve el `branchId` activo resultante (o `undefined` si falta elegir o falló).
   */
  async loadBranches(): Promise<number | undefined> {
    const user = this.session.user();
    const key = this.userKey();
    if (!user || !key || !isMultiBranch(user)) return this.branchId();

    try {
      const all = await this.api.list();
      if (this.userKey() !== key) return undefined;
      const scoped = branchesInScope(all, user);
      const prevChosen = this.current().chosen;
      const validPrev =
        prevChosen !== undefined && scoped.some((b) => b.id === prevChosen)
          ? prevChosen
          : undefined;
      const chosen = validPrev ?? (scoped.length === 1 ? scoped[0].id : undefined);
      this.state.set({
        userKey: key,
        branches: scoped,
        chosen,
        loaded: true,
        error: undefined,
      });
      return chosen;
    } catch (e) {
      if (this.userKey() === key) {
        this.state.set({
          ...this.current(),
          userKey: key,
          loaded: false,
          error: errorMessage(e),
        });
      }
      return undefined;
    }
  }

  /** Selecciona una sucursal desde el selector (`""` la limpia). */
  choose(value: string): void {
    const key = this.userKey();
    if (!key || !this.canSelect()) return;
    const chosen = value ? Number(value) : undefined;
    this.state.set({
      ...this.current(),
      userKey: key,
      chosen: Number.isFinite(chosen) ? chosen : undefined,
    });
  }
}

function keyFor(user: StaffUser | undefined): string | undefined {
  if (!user) return undefined;
  return `${user.id}:${user.rol}:${user.cargo ?? ''}:${user.restaurante_id ?? ''}:${user.sucursal_id ?? ''}`;
}
