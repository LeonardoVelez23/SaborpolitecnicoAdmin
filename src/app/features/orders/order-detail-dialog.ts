import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { RoleSubject } from '../../core/auth/roles';
import { Employee, UsersApi } from '../users/users-api';
import {
  canAssignCourier,
  canReleaseCourier,
  courierDisplayName,
  couriersForBranch,
  DELIVERY_ADDRESS_PRIVACY_NOTE,
  deliveryCost,
  estaDemorado,
  formatDistanceKm,
  formatMoney,
  formatPickup,
  isDeliveryOrder,
  lineNote,
  METHOD_LABELS,
  MODALITY_LABELS,
  ORDER_STATUS_LABELS,
  orderProductsSubtotal,
  orderStatusTone,
  PAYMENT_LABELS,
  personName,
} from './order-rules';
import { Order, OrdersApi, Payment } from './orders-api';

/**
 * Diálogo de detalle de un pedido con sus productos, responsables, pago y
 * datos de envío a domicilio / asignación de repartidor (RF-24, RF-34, M14).
 */
@Component({
  selector: 'sh-order-detail-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-detail-dialog.html',
  styleUrls: ['../../core/ui/dialog.css', './order-detail-dialog.css'],
})
export class OrderDetailDialog {
  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly order = input.required<Order>();
  readonly payment = input<Payment | undefined>(undefined);
  /** Solo muestra el bloque de pago si el rol del usuario puede consultar pagos (`payments.view`). */
  readonly canViewPayments = input(true);
  /** Usuario actual (necesario para habilitar la asignación de repartidor a administradores). */
  readonly user = input<RoleSubject | undefined>(undefined);
  readonly orderUpdated = output<Order>();
  readonly closed = output<void>();

  private readonly updatedOrder = signal<Order | undefined>(undefined);
  protected readonly currentOrder = computed(() => this.updatedOrder() ?? this.order());

  protected readonly couriers = signal<Employee[]>([]);
  protected readonly loadingCouriers = signal(false);
  protected readonly couriersError = signal<string | undefined>(undefined);
  protected readonly selectedCourierId = signal('');
  protected readonly assignBusy = signal(false);
  protected readonly assignError = signal<string | undefined>(undefined);
  protected readonly assignNotice = signal<string | undefined>(undefined);

  protected readonly isDelivery = computed(() => isDeliveryOrder(this.currentOrder()));
  protected readonly statusLabel = computed(() => ORDER_STATUS_LABELS[this.currentOrder().estado]);
  protected readonly statusTone = computed(() => orderStatusTone(this.currentOrder().estado));
  protected readonly pickup = computed(() => formatPickup(this.currentOrder().hora_retiro));
  protected readonly delayed = computed(() => estaDemorado(this.currentOrder()));
  protected readonly note = lineNote;
  protected readonly privacyNote = DELIVERY_ADDRESS_PRIVACY_NOTE;
  protected readonly modalityLabel = computed(() => MODALITY_LABELS[this.currentOrder().modalidad]);
  protected readonly modalityClass = computed(() => {
    const m = this.currentOrder().modalidad;
    return m === 'domicilio' ? 'domicilio' : m === 'en línea' ? 'en-linea' : 'presencial';
  });
  protected readonly clientName = computed(() => {
    const client = this.currentOrder().cliente;
    if (client?.es_consumidor_final) return 'Consumidor final';
    return personName(client) || `Cliente #${this.currentOrder().cliente_id}`;
  });
  protected readonly responsibleName = computed(
    () => personName(this.currentOrder().empleadoResponsable) || 'Sin asignar',
  );
  protected readonly preparerName = computed(
    () => personName(this.currentOrder().empleadoPreparacion) || 'Sin asignar',
  );
  protected readonly productsSubtotal = computed(() => orderProductsSubtotal(this.currentOrder()));
  protected readonly shippingCost = computed(() => deliveryCost(this.currentOrder()));
  protected readonly distanceLabel = computed(() =>
    formatDistanceKm(this.currentOrder().distancia_km),
  );
  protected readonly courierName = computed(() =>
    courierDisplayName(this.currentOrder(), this.couriers()),
  );
  protected readonly courierDisplay = computed(() => {
    const name = this.courierName();
    if (name) return name;
    return this.currentOrder().estado === 'listo' ? 'Esperando repartidor' : 'Sin asignar';
  });

  protected readonly canAssign = computed(() => canAssignCourier(this.currentOrder(), this.user()));
  protected readonly canRelease = computed(() =>
    canReleaseCourier(this.currentOrder(), this.user()),
  );
  protected readonly canSubmitAssign = computed(() => {
    if (this.assignBusy() || this.loadingCouriers()) return false;
    const raw = this.selectedCourierId();
    if (!raw) return false;
    const id = Number(raw);
    return Number.isSafeInteger(id) && id > 0 && id !== this.currentOrder().repartidor_id;
  });

  protected readonly paymentState = computed(() => this.payment()?.estado ?? 'none');
  protected readonly paymentLabel = computed(() => PAYMENT_LABELS[this.paymentState()]);
  protected readonly paymentMethodLabel = computed(() => {
    const p = this.payment();
    return p ? METHOD_LABELS[p.metodo_pago] : '';
  });

  protected readonly formatMoney = formatMoney;
  protected readonly personName = personName;

  constructor() {
    afterNextRender(() => {
      const el = this.dialog().nativeElement;
      el.showModal?.();
      el.querySelector<HTMLElement>('.detail-close')?.focus();

      if (this.canAssign()) {
        const currentId = this.currentOrder().repartidor_id;
        this.selectedCourierId.set(currentId != null ? String(currentId) : '');
        void this.loadCouriers();
      }
    });
  }

  protected async loadCouriers(): Promise<void> {
    this.loadingCouriers.set(true);
    this.couriersError.set(undefined);
    try {
      const employees = await this.injector.get(UsersApi).list();
      this.couriers.set(couriersForBranch(employees, this.currentOrder().sucursal_id));
    } catch (e) {
      this.couriersError.set(errorMessage(e));
    } finally {
      this.loadingCouriers.set(false);
    }
  }

  protected async assignCourier(): Promise<void> {
    const courierId = Number(this.selectedCourierId());
    if (!Number.isSafeInteger(courierId) || courierId <= 0) return;

    this.assignBusy.set(true);
    this.assignError.set(undefined);
    this.assignNotice.set(undefined);
    try {
      const ordersApi = this.injector.get(OrdersApi);
      const updated = await ordersApi.assignCourier(this.currentOrder().id, courierId);
      const chosen = this.couriers().find((c) => c.id === courierId);
      const merged: Order = {
        ...this.currentOrder(),
        ...updated,
        repartidor_id: updated.repartidor_id ?? courierId,
        repartidor:
          updated.repartidor ??
          (chosen
            ? { id: chosen.id, nombres: chosen.nombres, apellidos: chosen.apellidos }
            : this.currentOrder().repartidor),
      };
      this.updatedOrder.set(merged);
      this.selectedCourierId.set(String(merged.repartidor_id));
      this.assignNotice.set('Repartidor asignado.');
      this.orderUpdated.emit(merged);
    } catch (e) {
      this.assignError.set(errorMessage(e));
    } finally {
      this.assignBusy.set(false);
    }
  }

  protected async releaseCourier(): Promise<void> {
    if (!this.canRelease()) return;

    this.assignBusy.set(true);
    this.assignError.set(undefined);
    this.assignNotice.set(undefined);
    try {
      const ordersApi = this.injector.get(OrdersApi);
      const updated = await ordersApi.assignCourier(this.currentOrder().id, null);
      const merged: Order = {
        ...this.currentOrder(),
        ...updated,
        repartidor_id: null,
        repartidor: null,
      };
      this.updatedOrder.set(merged);
      this.selectedCourierId.set('');
      this.assignNotice.set('Repartidor liberado.');
      this.orderUpdated.emit(merged);
    } catch (e) {
      this.assignError.set(errorMessage(e));
    } finally {
      this.assignBusy.set(false);
    }
  }

  protected close(): void {
    const el = this.dialog().nativeElement;
    if (typeof el.close === 'function') {
      el.close();
    } else {
      this.closed.emit();
    }
  }
}
