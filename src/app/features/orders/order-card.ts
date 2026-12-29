import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { can, RoleSubject } from '../../core/auth/roles';
import {
  actionsForOrder,
  canCancelOrder,
  courierDisplayName,
  elapsedMinutes,
  estaDemorado,
  formatElapsed,
  formatMoney,
  formatPickup,
  isDeliveryOrder,
  isFinal,
  isOrderChargeable,
  lineNote,
  MODALITY_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_LABELS,
  personName,
  StatusAction,
  urgency,
} from './order-rules';
import { Order, Payment } from './orders-api';

export type AssignField = 'empleado_id' | 'empleado_preparacion_id';

/** Tarjeta de un pedido del tablero con sus acciones según el rol. */
@Component({
  selector: 'sh-order-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-card.html',
  styleUrl: './order-card.css',
})
export class OrderCard {
  readonly order = input.required<Order>();
  readonly payment = input<Payment | undefined>(undefined);
  readonly user = input.required<RoleSubject>();
  readonly now = input.required<number>();
  readonly busy = input(false);

  readonly advance = output<StatusAction>();
  readonly cancel = output<void>();
  readonly charge = output<void>();
  readonly assignMe = output<AssignField>();
  readonly viewDetail = output<void>();

  protected readonly confirmingCancel = signal(false);

  protected readonly minutes = computed(() => elapsedMinutes(this.order(), this.now()));
  protected readonly elapsed = computed(() => formatElapsed(this.minutes()));
  protected readonly urgency = computed(() =>
    isFinal(this.order().estado) ? 'normal' : urgency(this.minutes()),
  );
  protected readonly isDelivery = computed(() => isDeliveryOrder(this.order()));
  protected readonly inTransit = computed(() => this.order().estado === 'en camino');
  protected readonly modalityLabel = computed(() => MODALITY_LABELS[this.order().modalidad]);
  protected readonly modalityClass = computed(() => {
    const m = this.order().modalidad;
    return m === 'domicilio' ? 'domicilio' : m === 'en línea' ? 'en-linea' : 'presencial';
  });
  protected readonly statusLabel = computed(() => ORDER_STATUS_LABELS[this.order().estado]);
  protected readonly courierName = computed(() => courierDisplayName(this.order()));
  protected readonly deliveryReadyNotice = computed(() => {
    const o = this.order();
    if (!isDeliveryOrder(o) || o.estado !== 'listo') return undefined;
    const name = this.courierName();
    return name ? `Repartidor: ${name}` : 'Esperando repartidor';
  });
  protected readonly pickup = computed(() =>
    formatPickup(this.order().hora_retiro, new Date(this.now())),
  );
  protected readonly delayed = computed(() => estaDemorado(this.order()));
  protected readonly asap = computed(() => !this.order().hora_retiro);
  protected readonly note = lineNote;
  protected readonly clientName = computed(
    () => personName(this.order().cliente) || `Cliente #${this.order().cliente_id}`,
  );
  protected readonly responsible = computed(() => personName(this.order().empleadoResponsable));
  protected readonly preparer = computed(() => personName(this.order().empleadoPreparacion));
  protected readonly total = computed(() => formatMoney(this.order().valor_total));
  protected readonly paymentState = computed(() => this.payment()?.estado ?? 'none');
  protected readonly paymentLabel = computed(() => PAYMENT_LABELS[this.paymentState()]);

  protected readonly canUpdate = computed(
    () => can(this.user(), 'orders.update') && !isFinal(this.order().estado),
  );
  protected readonly actions = computed(() =>
    actionsForOrder(this.order(), this.user(), this.payment()),
  );
  protected readonly canCancel = computed(() => canCancelOrder(this.order(), this.user()));
  protected readonly canCharge = computed(
    () => can(this.user(), 'orders.charge') && isOrderChargeable(this.order(), this.payment()),
  );

  protected requestCancel(): void {
    this.confirmingCancel.set(true);
  }

  protected confirmCancel(): void {
    this.confirmingCancel.set(false);
    this.cancel.emit();
  }
}
