import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { can } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { BranchContext } from '../../core/branches/branch-context';
import { CourierCashPanel } from '../courier-cash/courier-cash-panel';
import { OrderDetailDialog } from '../orders/order-detail-dialog';
import {
  formatMoney,
  METHOD_LABELS,
  MODALITY_LABELS,
  ORDER_STATUS_LABELS,
  orderStatusTone,
  PAYMENT_LABELS,
} from '../orders/order-rules';
import { Order, Payment } from '../orders/orders-api';
import { HistoryApi } from './history-api';
import {
  DEFAULT_HISTORY_PAGE_SIZE,
  filterHistory,
  formatHistoryClient,
  hasActiveHistoryFilters,
  HISTORY_PAYMENT_METHOD_OPTIONS,
  HISTORY_STATUS_OPTIONS,
  HistoryEntry,
  HistoryFilters,
  HistoryPaymentMethodFilter,
  HistoryStatusFilter,
  joinOrdersWithPayments,
  paginateHistory,
  summarizeHistory,
  validateHistoryDateRange,
} from './history-rules';

/**
 * Historial de pedidos y pagos anteriores (RF-16, RF-24, RF-34).
 * Filtra por rango de fechas, estado, método de pago y texto (#pedido o cliente),
 * pagina los resultados, muestra totales del filtro y abre el detalle de cada pedido.
 */
@Component({
  selector: 'sh-history-page',
  imports: [CourierCashPanel, OrderDetailDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './history-page.html',
  styleUrl: './history-page.css',
})
export class HistoryPage {
  private readonly api = inject(HistoryApi);
  private readonly session = inject(SessionStore);
  protected readonly branch = inject(BranchContext);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly user = computed(() => this.session.user());
  private detailOpener: { trigger: HTMLElement | null; orderId: number } | undefined;

  protected readonly canViewPayments = computed(() => can(this.user(), 'payments.view'));

  protected readonly orders = signal<Order[]>([]);
  protected readonly payments = signal<Payment[]>([]);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly displayError = computed(() => this.branch.error() ?? this.error());

  protected readonly fromDate = signal('');
  protected readonly toDate = signal('');
  protected readonly statusFilter = signal<HistoryStatusFilter>('todos');
  protected readonly methodFilter = signal<HistoryPaymentMethodFilter>('todos');
  protected readonly searchText = signal('');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(DEFAULT_HISTORY_PAGE_SIZE);

  protected readonly selectedEntry = signal<HistoryEntry | undefined>(undefined);

  protected readonly statusOptions = HISTORY_STATUS_OPTIONS;
  protected readonly methodOptions = HISTORY_PAYMENT_METHOD_OPTIONS;
  protected readonly statusLabels = ORDER_STATUS_LABELS;
  protected readonly modalityLabels = MODALITY_LABELS;
  protected readonly statusTone = orderStatusTone;
  protected readonly paymentLabels = PAYMENT_LABELS;
  protected readonly methodLabels = METHOD_LABELS;
  protected readonly formatMoney = formatMoney;
  protected readonly formatHistoryClient = formatHistoryClient;

  protected readonly dateError = computed(() =>
    validateHistoryDateRange(this.fromDate(), this.toDate()),
  );

  protected readonly selectedBranchId = computed(() =>
    this.branch.canSelect() ? this.branch.chosenBranch() : undefined,
  );

  protected readonly entries = computed(() =>
    joinOrdersWithPayments(this.orders(), this.payments()),
  );

  protected readonly filters = computed<HistoryFilters>(() => ({
    from: this.fromDate(),
    to: this.toDate(),
    status: this.statusFilter(),
    paymentMethod: this.canViewPayments() ? this.methodFilter() : 'todos',
    text: this.searchText(),
    branchId: this.selectedBranchId(),
  }));

  protected readonly activeFilters = computed(() => hasActiveHistoryFilters(this.filters()));

  protected readonly filtered = computed(() => {
    if (this.dateError()) return [];
    return filterHistory(this.entries(), this.filters());
  });

  protected readonly summary = computed(() => summarizeHistory(this.filtered()));

  protected readonly pageSlice = computed(() =>
    paginateHistory(this.filtered(), this.page(), this.pageSize()),
  );

  constructor() {
    if (this.branch.unassigned()) return;
    if (this.branch.canSelect() && !this.branch.loaded()) {
      void this.branch.loadBranches();
    }
    void this.load();
  }

  protected async load(): Promise<void> {
    if (this.branch.unassigned()) return;
    this.loading.set(true);
    try {
      // Quien no tiene permiso `payments.view` no consulta `GET /pagos` (evita 403).
      const payments$ = this.canViewPayments()
        ? this.api.payments()
        : Promise.resolve([] as Payment[]);
      const [orders, payments] = await Promise.all([this.api.orders(), payments$]);
      this.orders.set(orders);
      this.payments.set(payments);
      this.error.set(undefined);
      this.loaded.set(true);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected retry(): void {
    if (this.branch.canSelect() && !this.branch.loaded()) {
      void this.branch.loadBranches();
    }
    void this.load();
  }

  protected chooseBranch(value: string): void {
    this.branch.choose(value);
    this.page.set(1);
  }

  protected setFromDate(value: string): void {
    this.fromDate.set(value);
    this.page.set(1);
  }

  protected setToDate(value: string): void {
    this.toDate.set(value);
    this.page.set(1);
  }

  protected setStatus(value: string): void {
    this.statusFilter.set(value as HistoryStatusFilter);
    this.page.set(1);
  }

  protected setMethod(value: string): void {
    this.methodFilter.set(value as HistoryPaymentMethodFilter);
    this.page.set(1);
  }

  protected setSearchText(value: string): void {
    this.searchText.set(value);
    this.page.set(1);
  }

  protected clearFilters(): void {
    this.fromDate.set('');
    this.toDate.set('');
    this.statusFilter.set('todos');
    this.methodFilter.set('todos');
    this.searchText.set('');
    this.page.set(1);
  }

  protected previousPage(): void {
    this.page.update((p) => Math.max(1, p - 1));
  }

  protected nextPage(): void {
    const total = this.pageSlice().totalPages;
    this.page.update((p) => Math.min(total, p + 1));
  }

  protected openDetail(entry: HistoryEntry, trigger?: EventTarget | null): void {
    const el =
      trigger instanceof HTMLElement
        ? trigger
        : typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    this.detailOpener = { trigger: el, orderId: entry.order.id };
    this.selectedEntry.set(entry);
  }

  protected onDetailClosed(): void {
    const opener = this.detailOpener;
    this.detailOpener = undefined;
    this.selectedEntry.set(undefined);
    afterNextRender(
      () => {
        if (opener?.trigger?.isConnected) {
          opener.trigger.focus();
          return;
        }
        if (opener) {
          this.host.nativeElement
            .querySelector<HTMLElement>(`[data-order-detail="${opener.orderId}"]`)
            ?.focus();
        }
      },
      { injector: this.injector },
    );
  }

  protected onOrderUpdated(updated: Order): void {
    this.orders.update((list) => list.map((o) => (o.id === updated.id ? updated : o)));
    const current = this.selectedEntry();
    if (current?.order.id === updated.id) {
      this.selectedEntry.set({ ...current, order: updated });
    }
  }
}
