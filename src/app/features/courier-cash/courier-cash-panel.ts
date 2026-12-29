import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { BranchContext } from '../../core/branches/branch-context';
import { formatMoney } from '../orders/order-rules';
import { CourierCashApi, CourierCashRow, CourierCashSummary } from './courier-cash-api';
import { rowsOfBranch, todayInEcuador, totalCash, validateCashRange } from './courier-cash-rules';

/** Efectivo que debe entregar cada repartidor al cerrar la caja (RF-108). */
@Component({
  selector: 'sh-courier-cash-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './courier-cash-panel.html',
  styleUrl: './courier-cash-panel.css',
})
export class CourierCashPanel {
  private readonly api = inject(CourierCashApi);
  private readonly branch = inject(BranchContext);

  /** Sucursal elegida por quien ve varias; sin valor, todas las de su alcance. */
  readonly branchId = input<number | undefined>(undefined);

  protected readonly from = signal(todayInEcuador());
  protected readonly to = signal(todayInEcuador());
  protected readonly summary = signal<CourierCashSummary | undefined>(undefined);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | undefined>(undefined);

  protected readonly rangeError = computed(() => validateCashRange(this.from(), this.to()));
  protected readonly rows = computed(() =>
    rowsOfBranch(this.summary()?.repartidores ?? [], this.branchId()),
  );
  protected readonly total = computed(() => totalCash(this.rows()));
  protected readonly showBranch = computed(
    () => this.branch.canSelect() && this.branchId() === undefined,
  );
  protected readonly formatMoney = formatMoney;

  protected branchName(row: CourierCashRow): string {
    return (
      this.branch.branches().find((b) => b.id === row.sucursal_id)?.nombre ??
      `Sucursal ${row.sucursal_id}`
    );
  }

  /** Cambiar las fechas quita el resultado: nunca se ven totales de otro rango. */
  protected setFrom(value: string): void {
    this.from.set(value);
    this.summary.set(undefined);
  }

  protected setTo(value: string): void {
    this.to.set(value);
    this.summary.set(undefined);
  }

  protected async load(): Promise<void> {
    if (this.rangeError() || this.loading()) return;
    const [from, to] = [this.from(), this.to()];
    this.loading.set(true);
    this.error.set(undefined);
    try {
      const summary = await this.api.summary(from, to);
      if (from === this.from() && to === this.to()) this.summary.set(summary);
    } catch (e) {
      this.summary.set(undefined);
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }
}
