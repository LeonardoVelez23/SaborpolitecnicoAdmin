import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { can } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { BranchContext } from '../../core/branches/branch-context';
import { ToastService } from '../../core/ui/toast.service';
import { BranchesApi, ManagedBranch } from '../branches/branches-api';
import { formatOrdersPausedNotice } from '../branches/branch-rules';
import { AssistedOrderDialog } from './assisted-order-dialog';
import { AssignField, OrderCard } from './order-card';
import { OrderDetailDialog } from './order-detail-dialog';
import {
  ACTIVE_STATUSES,
  advanceChanges,
  compareByPickup,
  findNewRequestedOrders,
  formatNewOrdersNotice,
  mergeSeenOrderIds,
  requiresPickupCode,
  STATUS_LABELS,
  StatusAction,
  todayIn,
} from './order-rules';
import { Order, OrdersApi, OrderUpdate, Payment } from './orders-api';
import { OrderSoundService } from './order-sound.service';
import { PauseOrdersDialog } from './pause-orders-dialog';
import { PaymentDialog } from './payment-dialog';
import { PickupCodeDialog } from './pickup-code-dialog';

const REFRESH_MS = 15_000;
const TICK_MS = 5_000;
const NEW_ORDERS_ALERT_MS = 8_000;

type BranchPauseSnapshot = Pick<ManagedBranch, 'id' | 'nombre' | 'pausada_hasta' | 'motivo_pausa'>;

/** Tablero de pedidos de la sucursal (RF-15 a RF-21, RF-23, RF-98, RF-100, RF-101). */
@Component({
  selector: 'sh-orders-board',
  imports: [
    OrderCard,
    OrderDetailDialog,
    PaymentDialog,
    AssistedOrderDialog,
    PickupCodeDialog,
    PauseOrdersDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './orders-board.html',
  styleUrl: './orders-board.css',
})
export class OrdersBoard {
  private readonly api = inject(OrdersApi);
  private readonly branchesApi = inject(BranchesApi);
  protected readonly branchContext = inject(BranchContext);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);
  protected readonly sound = inject(OrderSoundService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  private seenOrderIds: Set<number> | null = null;
  private newOrderAlertTimer: ReturnType<typeof setTimeout> | undefined;
  private detailOpener: { trigger: HTMLElement | null; orderId: number } | undefined;

  protected readonly user = computed(() => this.session.user()!);

  protected readonly orders = signal<Order[]>([]);
  protected readonly payments = signal<ReadonlyMap<number, Payment>>(new Map());
  protected readonly branchState = signal<BranchPauseSnapshot | undefined>(undefined);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly pauseError = signal<string | undefined>(undefined);
  protected readonly onlyToday = signal(true);
  protected readonly now = signal(Date.now());
  protected readonly lastUpdate = signal<number | undefined>(undefined);
  protected readonly busyId = signal<number | undefined>(undefined);
  protected readonly charging = signal<Order | undefined>(undefined);
  protected readonly delivering = signal<Order | undefined>(undefined);
  protected readonly viewing = signal<Order | undefined>(undefined);
  protected readonly creating = signal(false);
  protected readonly pausing = signal(false);
  protected readonly resumingPause = signal(false);
  protected readonly showFinished = signal(false);
  protected readonly newOrdersAlert = signal<string | undefined>(undefined);

  protected readonly canCreate = computed(() => can(this.user(), 'orders.create'));
  protected readonly canViewPayments = computed(() => can(this.user(), 'payments.view'));
  protected readonly canPause = computed(() => can(this.user(), 'branches.pause'));
  protected readonly activeBranchId = computed(() => this.branchContext.branchId());
  protected readonly canOpenPause = computed(
    () => this.canPause() && (!!this.activeBranchId() || this.branchContext.canSelect()),
  );
  protected readonly pausedNotice = computed(() =>
    formatOrdersPausedNotice(this.branchState()?.pausada_hasta, this.now()),
  );

  private readonly visible = computed(() => {
    const today = todayIn();
    const all = this.orders();
    return this.onlyToday() ? all.filter((o) => o.fecha === today) : all;
  });

  protected readonly columns = computed(() => {
    const visible = this.visible();
    return ACTIVE_STATUSES.map((status) => ({
      status,
      label: STATUS_LABELS[status],
      orders: visible.filter((o) => o.estado === status).sort(compareByPickup),
    }));
  });

  protected readonly finished = computed(() =>
    this.visible()
      .filter((o) => !ACTIVE_STATUSES.includes(o.estado))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
  );

  protected readonly updatedAgo = computed(() => {
    const last = this.lastUpdate();
    if (!last) return '';
    const seconds = Math.max(0, Math.round((this.now() - last) / 1000));
    return seconds < 60 ? `hace ${seconds} s` : `hace ${Math.floor(seconds / 60)} min`;
  });

  constructor() {
    if (this.canPause() && this.branchContext.canSelect() && !this.branchContext.loaded()) {
      void this.initMultiBranch();
    }
    void this.load();
    const timer = setInterval(() => {
      this.now.set(Date.now());
      const last = this.lastUpdate();
      if (
        document.visibilityState === 'visible' &&
        last &&
        Date.now() - last >= REFRESH_MS &&
        !this.busyId()
      ) {
        void this.load(true);
      }
    }, TICK_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      clearTimeout(this.newOrderAlertTimer);
    });
  }

  protected paymentFor(order: Order): Payment | undefined {
    return this.payments().get(order.id);
  }

  protected async load(silent = false): Promise<void> {
    if (!silent) this.loading.set(true);
    try {
      // Solo caja consulta pagos: GET /pagos es de admin, empleado y cajero, y un
      // 403 para el mesero o el cocinero no debe dejar el tablero vacío.
      const payments$ = can(this.user(), 'orders.charge')
        ? this.api.payments()
        : Promise.resolve([] as Payment[]);
      const branchId = this.activeBranchId();
      const branch$ = branchId
        ? this.branchesApi.get(branchId).catch(() => undefined)
        : Promise.resolve(undefined);

      const [orders, payments, branch] = await Promise.all([this.api.orders(), payments$, branch$]);

      const newlyRequested = findNewRequestedOrders(orders, this.seenOrderIds);
      this.seenOrderIds = mergeSeenOrderIds(this.seenOrderIds, orders);

      this.orders.set(orders);
      this.payments.set(new Map(payments.map((p) => [p.pedido_id, p])));
      if (branch) this.branchState.set(branch);
      this.error.set(undefined);
      this.lastUpdate.set(Date.now());
      this.now.set(Date.now());

      if (newlyRequested.length > 0) {
        this.notifyNewOrders(newlyRequested);
      }
    } catch (e) {
      if (!silent) this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected advance(order: Order, action: StatusAction): Promise<void> {
    if (requiresPickupCode(order, action.to)) {
      this.delivering.set(order);
      return Promise.resolve();
    }
    return this.update(
      order,
      advanceChanges(order, action.to, this.user()),
      `Pedido #${order.id}: ${action.label.toLowerCase()}.`,
    );
  }

  protected cancel(order: Order): Promise<void> {
    return this.update(order, { estado: 'cancelado' }, `Pedido #${order.id} cancelado.`);
  }

  protected assignMe(order: Order, field: AssignField): Promise<void> {
    return this.update(
      order,
      { [field]: this.user().id },
      `Quedaste asignado al pedido #${order.id}.`,
    );
  }

  protected onDelivered(order: Order): void {
    this.delivering.set(undefined);
    this.toast.success(`Pedido #${order.id} entregado.`);
    void this.load(true);
  }

  protected onPaid(payment: Payment): void {
    this.payments.update((map) => new Map(map).set(payment.pedido_id, payment));
    this.toast.success(`Pago del pedido #${payment.pedido_id} registrado.`);
  }

  protected onCreated(order: Order): void {
    this.toast.success(`Pedido #${order.id} creado.`);
    void this.load(true);
  }

  protected openDetail(order: Order): void {
    const trigger =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    this.detailOpener = { trigger, orderId: order.id };
    this.viewing.set(order);
  }

  protected onDetailClosed(): void {
    const opener = this.detailOpener;
    this.detailOpener = undefined;
    this.viewing.set(undefined);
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
    if (this.viewing()?.id === updated.id) {
      this.viewing.set(updated);
    }
    this.toast.success(
      updated.repartidor_id
        ? `Repartidor asignado al pedido #${updated.id}.`
        : `Repartidor liberado del pedido #${updated.id}.`,
    );
  }

  protected openPauseDialog(): void {
    this.pauseError.set(undefined);
    if (this.branchContext.canSelect() && !this.branchContext.loaded()) {
      void this.branchContext.loadBranches();
    }
    this.pausing.set(true);
  }

  protected onPaused(branch: ManagedBranch): void {
    if (this.branchContext.canSelect()) {
      this.branchContext.choose(String(branch.id));
    }
    this.branchState.set(branch);
    this.pauseError.set(undefined);
    this.pausing.set(false);
    const notice = formatOrdersPausedNotice(branch.pausada_hasta, this.now());
    this.toast.success(notice ? `${notice}.` : 'Pedidos pausados.');
  }

  protected async resumeOrders(): Promise<void> {
    const branchId = this.branchState()?.id ?? this.activeBranchId();
    if (!branchId || !this.canPause()) return;
    this.resumingPause.set(true);
    this.pauseError.set(undefined);
    try {
      const updated = await this.branchesApi.resume(branchId);
      this.branchState.set(
        updated ?? {
          id: branchId,
          nombre: this.branchState()?.nombre ?? '',
          pausada_hasta: null,
          motivo_pausa: null,
        },
      );
      this.toast.success('Pedidos reanudados.');
    } catch (e) {
      const message = errorMessage(e);
      this.pauseError.set(message);
      this.toast.error(message);
    } finally {
      this.resumingPause.set(false);
    }
  }

  protected async activateSound(): Promise<void> {
    const unlocked = await this.sound.unlock();
    if (unlocked) {
      this.toast.success('Sonido activado.');
    }
  }

  protected dismissNewOrdersAlert(): void {
    clearTimeout(this.newOrderAlertTimer);
    this.newOrdersAlert.set(undefined);
  }

  private notifyNewOrders(orders: readonly Order[]): void {
    const message = formatNewOrdersNotice(orders);
    if (!message) return;
    this.newOrdersAlert.set(message);
    clearTimeout(this.newOrderAlertTimer);
    this.newOrderAlertTimer = setTimeout(
      () => this.newOrdersAlert.set(undefined),
      NEW_ORDERS_ALERT_MS,
    );
    if (this.sound.enabled()) {
      void this.sound.playNewOrder();
    }
  }

  private async initMultiBranch(): Promise<void> {
    const id = await this.branchContext.loadBranches();
    if (!id) return;
    const matched = this.branchContext.branches().find((b) => b.id === id);
    if (matched) {
      this.branchState.set({
        id: matched.id,
        nombre: matched.nombre,
        pausada_hasta: matched.pausada_hasta ?? null,
        motivo_pausa: matched.motivo_pausa ?? null,
      });
    }
  }

  private async update(order: Order, changes: OrderUpdate, message: string): Promise<void> {
    this.busyId.set(order.id);
    try {
      await this.api.updateOrder(order.id, changes);
      this.toast.success(message);
      await this.load(true);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busyId.set(undefined);
    }
  }
}
