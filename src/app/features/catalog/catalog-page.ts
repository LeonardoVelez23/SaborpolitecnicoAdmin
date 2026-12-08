import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { can } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { BranchContext } from '../../core/branches/branch-context';
import { ToastService } from '../../core/ui/toast.service';
import { formatMoney } from '../orders/order-rules';
import { CatalogApi, CatalogProduct, Category } from './catalog-api';
import {
  countByCategory,
  filterProducts,
  nextProductStatus,
  STATUS_FILTERS,
  StatusFilter,
  stockLevel,
} from './catalog-rules';
import { CategoriesPanel } from './categories-panel';
import { ProductDialog } from './product-dialog';

/** Catálogo de la sucursal: categorías y productos (RF-09 a RF-12). */
@Component({
  selector: 'sh-catalog-page',
  imports: [CategoriesPanel, ProductDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalog-page.html',
  styleUrl: './catalog-page.css',
})
export class CatalogPage {
  private readonly api = inject(CatalogApi);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);
  protected readonly branch = inject(BranchContext);

  private readonly user = computed(() => this.session.user()!);

  protected readonly categories = signal<Category[]>([]);
  protected readonly products = signal<CatalogProduct[]>([]);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly displayError = computed(() => this.branch.error() ?? this.error());

  protected readonly text = signal('');
  protected readonly categoryId = signal<number | null>(null);
  protected readonly status = signal<StatusFilter>('todos');
  protected readonly statusFilters = STATUS_FILTERS;

  protected readonly confirmingProduct = signal<number | undefined>(undefined);
  protected readonly busyProduct = signal<number | undefined>(undefined);
  protected readonly togglingIds = signal<ReadonlySet<number>>(new Set());
  protected readonly statusError = signal<string | undefined>(undefined);

  protected readonly editing = signal<CatalogProduct | undefined>(undefined);
  protected readonly creating = signal(false);

  protected readonly canManage = computed(() => can(this.user(), 'catalog.manage'));
  protected readonly canToggleStatus = computed(() => can(this.user(), 'catalog.toggleStatus'));
  protected readonly canDelete = computed(() => can(this.user(), 'catalog.delete'));
  protected readonly counts = computed(() => countByCategory(this.products()));
  protected readonly filtered = computed(() =>
    filterProducts(this.products(), {
      text: this.text(),
      categoryId: this.categoryId(),
      status: this.status(),
    }),
  );
  protected readonly categoryNames = computed(
    () => new Map(this.categories().map((c) => [c.id, c.nombre])),
  );

  protected readonly formatMoney = formatMoney;
  protected readonly stockLevel = stockLevel;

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
      const [categories, products] = await Promise.all([
        this.api.categories(id),
        this.api.products(id),
      ]);
      this.categories.set(categories);
      this.products.set(products);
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
    this.categoryId.set(null);
    this.loaded.set(false);
    this.error.set(undefined);
    void this.load();
  }

  // ---------------------------------------------------------------- Categorías

  protected onCategoryCreated(category: Category): void {
    this.categories.update((list) => sortByName([...list, category]));
  }

  protected onCategoryRenamed(category: Category): void {
    this.categories.update((list) =>
      sortByName(list.map((c) => (c.id === category.id ? category : c))),
    );
  }

  protected onCategoryDeleted(category: Category): void {
    this.categories.update((list) => list.filter((c) => c.id !== category.id));
    if (this.categoryId() === category.id) this.categoryId.set(null);
  }

  // ----------------------------------------------------------------- Productos

  protected isToggling(productId: number): boolean {
    return this.togglingIds().has(productId);
  }

  protected async toggleStatus(product: CatalogProduct): Promise<void> {
    if (!this.canToggleStatus() || this.togglingIds().has(product.id)) return;
    const previous = product;
    const nextEstado = nextProductStatus(product.estado);

    this.statusError.set(undefined);
    this.replaceProduct({ ...product, estado: nextEstado });
    this.togglingIds.update((ids) => new Set(ids).add(product.id));

    try {
      const updated = await this.api.updateProductStatus(product.id, nextEstado);
      this.replaceProduct({
        ...product,
        ...updated,
        categoria: updated.categoria ?? product.categoria,
      });
      this.toast.success(`"${product.nombre}" quedó ${nextEstado}.`);
    } catch (e) {
      this.replaceProduct(previous);
      const message = errorMessage(e);
      this.statusError.set(message);
      this.toast.error(message);
    } finally {
      this.togglingIds.update((ids) => {
        const next = new Set(ids);
        next.delete(product.id);
        return next;
      });
    }
  }

  protected async deleteProduct(product: CatalogProduct): Promise<void> {
    this.confirmingProduct.set(undefined);
    this.busyProduct.set(product.id);
    try {
      await this.api.deleteProduct(product.id);
      this.products.update((list) => list.filter((p) => p.id !== product.id));
      this.toast.success(`"${product.nombre}" eliminado.`);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busyProduct.set(undefined);
    }
  }

  protected onSaved(product: CatalogProduct): void {
    const existing = this.products().find((p) => p.id === product.id);
    if (existing) {
      this.replaceProduct({
        ...existing,
        ...product,
        categoria: product.categoria ?? existing.categoria,
      });
    } else {
      this.products.update((list) => sortByName([...list, product]));
    }
    this.toast.success(existing ? 'Producto actualizado.' : `Producto "${product.nombre}" creado.`);
  }

  protected onImageChanged(product: CatalogProduct): void {
    const existing = this.products().find((p) => p.id === product.id);
    const merged = existing
      ? { ...existing, ...product, categoria: product.categoria ?? existing.categoria }
      : product;
    this.replaceProduct(merged);
    if (this.editing()?.id === merged.id) {
      this.editing.set(merged);
    }
  }

  private replaceProduct(product: CatalogProduct): void {
    this.products.update((list) => list.map((p) => (p.id === product.id ? product : p)));
  }

  private async initMultiBranch(): Promise<void> {
    const id = this.branch.loaded() ? this.branch.branchId() : await this.branch.loadBranches();
    if (id) await this.load();
  }
}

function sortByName<T extends { nombre: string }>(list: T[]): T[] {
  return list.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}
