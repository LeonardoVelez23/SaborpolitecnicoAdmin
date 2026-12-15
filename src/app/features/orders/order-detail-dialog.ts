import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import {
  estaDemorado,
  formatMoney,
  formatPickup,
  lineNote,
  METHOD_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_LABELS,
  personName,
} from './order-rules';
import { Order, Payment } from './orders-api';

/**
 * Diálogo de detalle de un pedido con sus productos, responsables y pago (RF-24, RF-34).
 * Reutiliza las reglas y tipos de `features/orders`.
 */
@Component({
  selector: 'sh-order-detail-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-detail-dialog.html',
  styleUrls: ['../../core/ui/dialog.css', './order-detail-dialog.css'],
})
export class OrderDetailDialog {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly order = input.required<Order>();
  readonly payment = input<Payment | undefined>(undefined);
  /** Solo muestra el bloque de pago si el rol del usuario puede consultar pagos (`payments.view`). */
  readonly canViewPayments = input(true);
  readonly closed = output<void>();

  protected readonly statusLabel = computed(() => ORDER_STATUS_LABELS[this.order().estado]);
  protected readonly pickup = computed(() => formatPickup(this.order().hora_retiro));
  protected readonly delayed = computed(() => estaDemorado(this.order()));
  protected readonly note = lineNote;
  protected readonly modalityLabel = computed(() =>
    this.order().modalidad === 'presencial' ? 'Presencial' : 'En línea',
  );
  protected readonly clientName = computed(() => {
    const client = this.order().cliente;
    if (client?.es_consumidor_final) return 'Consumidor final';
    return personName(client) || `Cliente #${this.order().cliente_id}`;
  });
  protected readonly responsibleName = computed(
    () => personName(this.order().empleadoResponsable) || 'Sin asignar',
  );
  protected readonly preparerName = computed(
    () => personName(this.order().empleadoPreparacion) || 'Sin asignar',
  );
  protected readonly paymentState = computed(() => this.payment()?.estado ?? 'none');
  protected readonly paymentLabel = computed(() => PAYMENT_LABELS[this.paymentState()]);
  protected readonly paymentMethodLabel = computed(() => {
    const p = this.payment();
    return p ? METHOD_LABELS[p.metodo_pago] : '';
  });

  protected readonly formatMoney = formatMoney;

  constructor() {
    afterNextRender(() => {
      const el = this.dialog().nativeElement;
      el.showModal?.();
      el.querySelector<HTMLElement>('.detail-close')?.focus();
    });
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
