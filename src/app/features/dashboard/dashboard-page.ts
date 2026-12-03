import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { can, scopeOf } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { BranchContext } from '../../core/branches/branch-context';
import { formatMoney } from '../orders/order-rules';
import { Order, Payment } from '../orders/orders-api';
import { DashboardApi, DashboardStats, DateRange } from './dashboard-api';
import {
  buildDailyChart,
  buildDailySeries,
  buildModalityBreakdown,
  buildStatusBreakdown,
  ChartMetric,
  computeAverageTicket,
  computeStatsForScope,
  countApprovedPaymentsInScope,
  DashboardPeriod,
  formatPeriodDescription,
  PERIOD_OPTIONS,
  resolvePeriodRange,
  validateDateRange,
} from './dashboard-rules';

/**
 * Dashboard de estadísticas y KPIs (RF-29 a RF-33, RF-41, RN-13).
 * Muestra KPIs, distribución por estado y modalidad, productos más vendidos
 * y un gráfico diario accesible en SVG con tabla alternativa.
 */
@Component({
  selector: 'sh-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.css',
})
export class DashboardPage {
  private readonly api = inject(DashboardApi);
  private readonly session = inject(SessionStore);
  protected readonly branch = inject(BranchContext);

  private readonly user = computed(() => this.session.user());
  private loadSeq = 0;

  protected readonly canViewPayments = computed(() => can(this.user(), 'payments.view'));
  protected readonly userScope = computed(() => scopeOf(this.user()));

  protected readonly period = signal<DashboardPeriod>('7d');
  protected readonly customDesde = signal('');
  protected readonly customHasta = signal('');
  protected readonly rangeError = signal<string | undefined>(undefined);
  protected readonly chartMetric = signal<ChartMetric>('orders');
  protected readonly showChartTable = signal(false);

  protected readonly serverStats = signal<DashboardStats | undefined>(undefined);
  protected readonly orders = signal<Order[]>([]);
  protected readonly payments = signal<Payment[]>([]);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly displayError = computed(() => this.branch.error() ?? this.error());

  protected readonly periodOptions = PERIOD_OPTIONS;
  protected readonly formatMoney = formatMoney;

  protected readonly activeRange = computed<DateRange>(() =>
    resolvePeriodRange(this.period(), new Date(), {
      desde: this.customDesde(),
      hasta: this.customHasta(),
    }),
  );

  protected readonly periodDescription = computed(() =>
    formatPeriodDescription(this.period(), this.activeRange()),
  );

  /** Sucursal elegida solo cuando un usuario multi-sucursal filtra una sucursal concreta. */
  protected readonly selectedBranchId = computed(() =>
    this.branch.canSelect() ? this.branch.chosenBranch() : undefined,
  );

  protected readonly selectedBranchName = computed(() => {
    const id = this.selectedBranchId();
    if (id === undefined) return undefined;
    const found = this.branch.branches().find((b) => b.id === id);
    if (!found) return undefined;
    return found.restaurante?.nombre
      ? `${found.restaurante.nombre} · ${found.nombre}`
      : found.nombre;
  });

  /**
   * Estadísticas visibles: usa `GET /pedidos/stats` para la vista consolidada o de sucursal fija;
   * si un usuario multi-sucursal selecciona una sucursal específica, calcula el desglose con las
   * reglas puras a partir de `GET /pedidos` y `GET /pagos` (RF-41).
   */
  protected readonly stats = computed<DashboardStats | undefined>(() => {
    const branchId = this.selectedBranchId();
    if (branchId !== undefined) {
      return computeStatsForScope(this.orders(), this.payments(), this.activeRange(), branchId);
    }
    return this.serverStats();
  });

  protected readonly approvedPaymentsCount = computed(() =>
    this.canViewPayments()
      ? countApprovedPaymentsInScope(
          this.orders(),
          this.payments(),
          this.activeRange(),
          this.selectedBranchId(),
        )
      : undefined,
  );

  protected readonly avgTicket = computed(() => {
    const current = this.stats();
    if (!current) return { value: null, note: '' };
    return computeAverageTicket(current, this.approvedPaymentsCount());
  });

  protected readonly statusBreakdown = computed(() => {
    const current = this.stats();
    return buildStatusBreakdown(current?.orderStatusDistribution, current?.totalOrders ?? 0);
  });

  protected readonly modalityBreakdown = computed(() => {
    const current = this.stats();
    return buildModalityBreakdown(current?.modalityDistribution, current?.totalOrders ?? 0);
  });

  protected readonly deliveredCount = computed(
    () => this.stats()?.orderStatusDistribution.entregado ?? 0,
  );

  protected readonly cancelledCount = computed(
    () => this.stats()?.orderStatusDistribution.cancelado ?? 0,
  );

  protected readonly dailySeries = computed(() =>
    buildDailySeries(this.orders(), this.payments(), this.activeRange(), this.selectedBranchId()),
  );

  protected readonly dailyHasData = computed(() => this.dailySeries().some((p) => p.orders > 0));

  protected readonly dailyChart = computed(() =>
    buildDailyChart(this.dailySeries(), this.chartMetric()),
  );

  protected readonly chartSummary = computed(() => {
    const series = this.dailySeries();
    if (!series.length) return 'Sin datos diarios para este periodo.';
    const totalOrders = series.reduce((acc, p) => acc + p.orders, 0);
    const totalRevenue = series.reduce((acc, p) => acc + p.revenue, 0);
    return `Gráfico por día (${this.periodDescription()}): ${totalOrders} pedidos y ${formatMoney(totalRevenue)} en ingresos aprobados en ${series.length} ${series.length === 1 ? 'día' : 'días'}.`;
  });

  protected readonly clientsCaption = computed(() => {
    if (this.selectedBranchName()) return 'Clientes que pidieron en la sucursal';
    if (this.userScope() === 'platform') return 'Clientes registrados en la plataforma';
    if (this.userScope() === 'restaurant') return 'Clientes que pidieron en el restaurante';
    return 'Clientes que pidieron en la sucursal';
  });

  constructor() {
    if (this.branch.unassigned()) return;
    if (this.branch.canSelect() && !this.branch.loaded()) {
      void this.branch.loadBranches();
    }
    void this.load();
  }

  protected async load(): Promise<void> {
    if (this.branch.unassigned()) return;
    const range = this.activeRange();
    const validation = validateDateRange(range);
    this.rangeError.set(validation);
    if (validation) return;

    const seq = ++this.loadSeq;
    this.loading.set(true);
    try {
      const payments$ = this.canViewPayments()
        ? this.api.payments()
        : Promise.resolve([] as Payment[]);
      const [stats, orders, payments] = await Promise.all([
        this.api.stats(range),
        this.api.orders(),
        payments$,
      ]);
      if (seq !== this.loadSeq) return;
      this.serverStats.set(stats);
      this.orders.set(orders);
      this.payments.set(payments);
      this.error.set(undefined);
      this.loaded.set(true);
    } catch (e) {
      if (seq !== this.loadSeq) return;
      this.error.set(errorMessage(e));
    } finally {
      if (seq === this.loadSeq) {
        this.loading.set(false);
      }
    }
  }

  protected retry(): void {
    if (this.branch.canSelect() && !this.branch.loaded()) {
      void this.branch.loadBranches();
    }
    void this.load();
  }

  protected selectPeriod(next: Exclude<DashboardPeriod, 'custom'>): void {
    this.period.set(next);
    this.rangeError.set(undefined);
    const resolved = resolvePeriodRange(next);
    this.customDesde.set(resolved.desde ?? '');
    this.customHasta.set(resolved.hasta ?? '');
    void this.load();
  }

  protected applyCustomRange(event: Event): void {
    event.preventDefault();
    const range: DateRange = {
      ...(this.customDesde() ? { desde: this.customDesde() } : {}),
      ...(this.customHasta() ? { hasta: this.customHasta() } : {}),
    };
    const validation = validateDateRange(range);
    this.rangeError.set(validation);
    if (validation) return;
    this.period.set(range.desde || range.hasta ? 'custom' : 'all');
    void this.load();
  }

  protected chooseBranch(value: string): void {
    this.branch.choose(value);
  }

  protected toggleChartTable(): void {
    this.showChartTable.update((v) => !v);
  }
}
