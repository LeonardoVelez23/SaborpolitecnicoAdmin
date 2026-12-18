import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { ToastService } from '../../core/ui/toast.service';
import { CatalogApi, Category } from './catalog-api';

/** Panel lateral de categorías del catálogo: filtro, alta, renombrado y borrado (RF-09). */
@Component({
  selector: 'sh-categories-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './categories-panel.html',
  styleUrl: './categories-panel.css',
})
export class CategoriesPanel {
  private readonly api = inject(CatalogApi);
  private readonly toast = inject(ToastService);

  readonly categories = input.required<readonly Category[]>();
  readonly selectedId = input<number | null>(null);
  readonly counts = input.required<ReadonlyMap<number, number>>();
  readonly totalProducts = input.required<number>();
  readonly canManage = input(true);
  readonly canDelete = input(false);
  /** Solo para quien no tiene sucursal propia (admin de restaurante, superadmin). */
  readonly sucursalId = input<number | undefined>(undefined);

  readonly selected = output<number | null>();
  readonly created = output<Category>();
  readonly renamed = output<Category>();
  readonly deleted = output<Category>();

  protected readonly newCategory = signal('');
  protected readonly editingId = signal<number | undefined>(undefined);
  protected readonly draft = signal('');
  protected readonly confirmingId = signal<number | undefined>(undefined);
  protected readonly busy = signal<number | 'new' | undefined>(undefined);

  protected async addCategory(event: Event): Promise<void> {
    event.preventDefault();
    const nombre = this.newCategory().trim();
    if (!nombre) return;
    this.busy.set('new');
    try {
      const created = await this.api.createCategory(nombre, this.sucursalId());
      this.newCategory.set('');
      this.created.emit(created);
      this.toast.success(`Categoría "${created.nombre}" creada.`);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(undefined);
    }
  }

  protected startRename(category: Category): void {
    this.editingId.set(category.id);
    this.draft.set(category.nombre);
  }

  protected async saveRename(category: Category): Promise<void> {
    if (this.editingId() !== category.id) return;
    const nombre = this.draft().trim();
    if (!nombre || nombre === category.nombre) {
      this.editingId.set(undefined);
      return;
    }
    this.busy.set(category.id);
    try {
      const updated = await this.api.renameCategory(category.id, nombre);
      this.editingId.set(undefined);
      this.renamed.emit({ ...category, nombre: updated.nombre });
      this.toast.success('Categoría renombrada.');
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(undefined);
    }
  }

  protected onRenameKey(event: KeyboardEvent, category: Category): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      void this.saveRename(category);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.editingId.set(undefined);
    }
  }

  protected async deleteCategory(category: Category): Promise<void> {
    this.confirmingId.set(undefined);
    this.busy.set(category.id);
    try {
      await this.api.deleteCategory(category.id);
      this.deleted.emit(category);
      this.toast.success(`Categoría "${category.nombre}" eliminada.`);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(undefined);
    }
  }
}
