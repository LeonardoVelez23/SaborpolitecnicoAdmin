import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { can, scopeOf } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { ToastService } from '../../core/ui/toast.service';
import { BranchDialog } from './branch-dialog';
import { BranchesApi, ManagedBranch, RestaurantRef } from './branches-api';
import {
  formatBranchPauseLabel,
  formatCoordinates,
  formatEstimatedTime,
  formatRating,
} from './branch-rules';

/** Listado y edición de sucursales del alcance del administrador (RF-36). */
@Component({
  selector: 'sh-branches-page',
  imports: [BranchDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './branches-page.html',
  styleUrl: './branches-page.css',
})
export class BranchesPage {
  private readonly api = inject(BranchesApi);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);

  private readonly user = computed(() => this.session.user());
  protected readonly canManage = computed(() => can(this.user(), 'branches.manage'));
  protected readonly superadmin = computed(() => scopeOf(this.user()) === 'platform');

  protected readonly branches = signal<ManagedBranch[]>([]);
  protected readonly restaurants = signal<RestaurantRef[]>([]);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly busyId = signal<number | undefined>(undefined);

  protected readonly creating = signal(false);
  protected readonly editing = signal<ManagedBranch | undefined>(undefined);

  protected readonly formatCoordinates = formatCoordinates;
  protected readonly formatRating = formatRating;
  protected readonly formatEstimatedTime = formatEstimatedTime;
  protected readonly formatBranchPauseLabel = formatBranchPauseLabel;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [branches, restaurants] = await Promise.all([
        this.api.list(),
        this.superadmin() ? this.api.restaurants() : Promise.resolve([]),
      ]);
      this.branches.set(sortBranches(branches));
      this.restaurants.set(restaurants);
      this.error.set(undefined);
      this.loaded.set(true);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected async toggleActive(branch: ManagedBranch): Promise<void> {
    if (!this.canManage()) return;
    const activa = !branch.activa;
    this.busyId.set(branch.id);
    try {
      const updated = await this.api.update(branch.id, { activa });
      this.replaceBranch({
        ...branch,
        ...updated,
        restaurante: updated.restaurante ?? branch.restaurante,
      });
      this.toast.success(
        activa
          ? `Sucursal "${branch.nombre}" activada.`
          : `Sucursal "${branch.nombre}" desactivada.`,
      );
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busyId.set(undefined);
    }
  }

  protected onSaved(saved: ManagedBranch): void {
    const existing = this.branches().find((b) => b.id === saved.id);
    if (existing) {
      this.replaceBranch({
        ...existing,
        ...saved,
        restaurante: saved.restaurante ?? existing.restaurante,
      });
      this.toast.success('Sucursal actualizada.');
    } else {
      const restaurant = this.restaurants().find((r) => r.id === saved.restaurante_id);
      const created = saved.restaurante ? saved : { ...saved, restaurante: restaurant ?? null };
      this.branches.update((list) => sortBranches([...list, created]));
      this.toast.success(`Sucursal "${saved.nombre}" creada.`);
    }
  }

  private replaceBranch(branch: ManagedBranch): void {
    this.branches.update((list) =>
      sortBranches(list.map((b) => (b.id === branch.id ? branch : b))),
    );
  }
}

function sortBranches(list: ManagedBranch[]): ManagedBranch[] {
  return [...list].sort((a, b) => {
    const restCmp = (a.restaurante?.nombre ?? '').localeCompare(b.restaurante?.nombre ?? '', 'es');
    return restCmp !== 0 ? restCmp : a.nombre.localeCompare(b.nombre, 'es');
  });
}
