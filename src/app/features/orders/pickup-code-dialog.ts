import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { form, FormField, maxLength, pattern, submit, validate } from '@angular/forms/signals';
import { HttpErrorResponse } from '@angular/common/http';
import { errorMessage } from '../../core/api/api';
import { can, RoleSubject } from '../../core/auth/roles';
import {
  advanceChanges,
  canDeliverWithoutCode,
  deliverWithoutCodeChanges,
  isPickupCodeLocked,
  sanitizePickupCode,
  validatePickupCode,
} from './order-rules';
import { Order, OrdersApi, Payment } from './orders-api';

/** Diálogo para solicitar el código de retiro de 4 dígitos al entregar un pedido en línea (RF-98). */
@Component({
  selector: 'sh-pickup-code-dialog',
  imports: [FormField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pickup-code-dialog.html',
  styleUrls: ['../../core/ui/dialog.css', './pickup-code-dialog.css'],
})
export class PickupCodeDialog {
  private readonly api = inject(OrdersApi);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly codeInput = viewChild<ElementRef<HTMLInputElement>>('codeInput');

  readonly order = input.required<Order>();
  readonly user = input.required<{ id: number } & RoleSubject>();
  readonly payment = input<Payment | undefined>(undefined);

  readonly delivered = output<Order>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | undefined>(undefined);

  /** Código bloqueado (por el pedido o por un 429): ya no se pide, solo un admin entrega. */
  private readonly lockedByResponse = signal(false);
  protected readonly locked = computed(
    () => this.lockedByResponse() || isPickupCodeLocked(this.order()),
  );
  protected readonly canBypass = computed(() => {
    const target = this.order();
    if (target.modalidad === 'domicilio') {
      return canDeliverWithoutCode(target, this.payment(), this.user());
    }
    return can(this.user(), 'orders.deliverWithoutCode');
  });
  protected readonly confirmingBypass = signal(false);

  protected readonly model = signal({ code: '' });
  protected readonly codeForm = form(this.model, (path) => {
    maxLength(path.code, 4);
    pattern(path.code, /^\d{4}$/, { message: 'El código tiene 4 dígitos.' });
    validate(path.code, ({ value }) => {
      const message = validatePickupCode(value());
      return message ? { kind: 'pickupCode', message } : undefined;
    });
  });

  constructor() {
    afterNextRender(() => {
      const el = this.dialog().nativeElement;
      el.showModal?.();
      const input = this.codeInput()?.nativeElement;
      if (input) {
        input.focus();
      } else {
        el.querySelector<HTMLElement>('button.btn--primary, button.btn--ghost')?.focus();
      }
    });
  }

  protected onCodeInput(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const clean = sanitizePickupCode(inputEl.value);
    if (clean !== inputEl.value) {
      inputEl.value = clean;
      this.model.set({ code: clean });
    }
    if (this.error()) {
      this.error.set(undefined);
    }
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    void submit(this.codeForm, async () => {
      this.busy.set(true);
      this.error.set(undefined);
      try {
        const code = this.model().code.trim();
        const changes = advanceChanges(this.order(), 'entregado', this.user(), code);
        const updated = await this.api.updateOrder(this.order().id, changes);
        this.delivered.emit(updated);
        this.close();
      } catch (e) {
        if (e instanceof HttpErrorResponse && e.status === 429) {
          this.lockedByResponse.set(true);
        }
        this.error.set(errorMessage(e));
        if (this.locked()) return;
        const inputEl = this.codeInput()?.nativeElement;
        inputEl?.focus();
        inputEl?.select?.();
      } finally {
        this.busy.set(false);
      }
    });
  }

  protected async deliverWithoutCode(): Promise<void> {
    this.busy.set(true);
    this.error.set(undefined);
    try {
      const changes = deliverWithoutCodeChanges(this.order(), this.user());
      const updated = await this.api.updateOrder(this.order().id, changes);
      this.delivered.emit(updated);
      this.close();
    } catch (e) {
      this.confirmingBypass.set(false);
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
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
