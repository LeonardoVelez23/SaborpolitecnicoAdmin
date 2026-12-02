import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { can } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { BranchContext } from '../../core/branches/branch-context';
import { ToastService } from '../../core/ui/toast.service';
import { formatMoney } from '../orders/order-rules';
import { DiningTable, TablesApi } from './tables-api';
import {
  filterTables,
  MAX_TABLE_NAME,
  sortTables,
  TABLE_STATUS_FILTERS,
  TableStatusFilter,
  validateTableName,
} from './tables-rules';

/** Gestión de mesas de la sucursal (M9: RF-55, RF-56). */
@Component({
  selector: 'sh-tables-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tables-page.html',
  styleUrl: './tables-page.css',
})
export class TablesPage {
  private readonly api = inject(TablesApi);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);
  protected readonly branch = inject(BranchContext);

  private readonly user = computed(() => this.session.user()!);

  protected readonly tables = signal<DiningTable[]>([]);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly displayError = computed(() => this.branch.error() ?? this.error());

  protected readonly text = signal('');
  protected readonly status = signal<TableStatusFilter>('todas');
  protected readonly statusFilters = TABLE_STATUS_FILTERS;

  protected readonly newName = signal('');
  protected readonly createError = signal<string | undefined>(undefined);
  protected readonly editingId = signal<number | undefined>(undefined);
  protected readonly renameDraft = signal('');
  protected readonly renameError = signal<string | undefined>(undefined);
  protected readonly confirmingId = signal<number | undefined>(undefined);
  protected readonly busy = signal<number | 'create' | undefined>(undefined);

  protected readonly canDelete = computed(() => can(this.user(), 'tables.delete'));
  protected readonly filtered = computed(() =>
    filterTables(this.tables(), this.text(), this.status()),
  );
  protected readonly activeCount = computed(() => this.tables().filter((t) => t.activa).length);
  protected readonly occupiedCount = computed(() => this.tables().filter((t) => t.ocupada).length);

  protected readonly maxNameLength = MAX_TABLE_NAME;
  protected readonly formatMoney = formatMoney;

  constructor() {
    if (this.branch.canSelect()) {
      void this.initMultiBranch();
    } else if (this.branch.branchId()) {
      void this.load();
    }
  }

  protected async load(): Promise<void> {
    const id = this.branch.branchId();
    if (!id) return;
    this.loading.set(true);
    try {
      const list = await this.api.list(id, true);
      this.tables.set(sortTables(list));
      this.error.set(undefined);
      this.loaded.set(true);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected retry(): void {
    if (this.branch.canSelect() && !this.branch.loaded()) void this.initMultiBranch();
    else void this.load();
  }

  protected chooseBranch(value: string): void {
    this.branch.choose(value);
    this.editingId.set(undefined);
    this.confirmingId.set(undefined);
    this.loaded.set(false);
    this.error.set(undefined);
    void this.load();
  }

  protected async createTable(event: Event): Promise<void> {
    event.preventDefault();
    const validation = validateTableName(this.newName());
    this.createError.set(validation);
    if (validation) return;

    this.busy.set('create');
    try {
      const created = await this.api.create(this.newName().trim(), this.branch.creationBranch());
      this.tables.update((list) =>
        sortTables([
          ...list,
          { ocupada: false, pedidos_abiertos: 0, total_pendiente: 0, ...created },
        ]),
      );
      this.newName.set('');
      this.createError.set(undefined);
      this.toast.success(`Mesa "${created.nombre}" creada.`);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(undefined);
    }
  }

  protected startRename(table: DiningTable): void {
    this.confirmingId.set(undefined);
    this.editingId.set(table.id);
    this.renameDraft.set(table.nombre);
    this.renameError.set(undefined);
  }

  protected cancelRename(): void {
    this.editingId.set(undefined);
    this.renameError.set(undefined);
  }

  protected async saveRename(table: DiningTable): Promise<void> {
    if (this.editingId() !== table.id) return;
    const validation = validateTableName(this.renameDraft());
    this.renameError.set(validation);
    if (validation) return;

    const nombre = this.renameDraft().trim();
    if (nombre === table.nombre) {
      this.cancelRename();
      return;
    }

    this.busy.set(table.id);
    try {
      const updated = await this.api.update(table.id, { nombre });
      this.replaceTable({ ...table, ...updated });
      this.cancelRename();
      this.toast.success(`Mesa renombrada a "${updated.nombre}".`);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(undefined);
    }
  }

  protected onRenameKey(event: KeyboardEvent, table: DiningTable): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      void this.saveRename(table);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelRename();
    }
  }

  protected async toggleActive(table: DiningTable): Promise<void> {
    const activa = !table.activa;
    this.busy.set(table.id);
    try {
      const updated = await this.api.update(table.id, { activa });
      this.replaceTable({ ...table, ...updated });
      this.toast.success(
        activa ? `Mesa "${table.nombre}" activada.` : `Mesa "${table.nombre}" desactivada.`,
      );
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(undefined);
    }
  }

  protected async deleteTable(table: DiningTable): Promise<void> {
    this.confirmingId.set(undefined);
    this.busy.set(table.id);
    try {
      await this.api.remove(table.id);
      this.tables.update((list) => list.filter((t) => t.id !== table.id));
      this.toast.success(`Mesa "${table.nombre}" eliminada.`);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(undefined);
    }
  }

  private replaceTable(table: DiningTable): void {
    this.tables.update((list) => sortTables(list.map((t) => (t.id === table.id ? table : t))));
  }

  private async initMultiBranch(): Promise<void> {
    const id = this.branch.loaded() ? this.branch.branchId() : await this.branch.loadBranches();
    if (id) await this.load();
  }
}
