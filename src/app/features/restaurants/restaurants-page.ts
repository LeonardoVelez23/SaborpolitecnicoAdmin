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
import { can, CARGO_ADMIN_RESTAURANTE } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { formatSuspensionDate } from '../../core/restaurant-status/restaurant-status-rules';
import { ToastService } from '../../core/ui/toast.service';
import { Icon } from '../../shared/icon/icon';
import { BranchDialog } from '../branches/branch-dialog';
import { BranchesApi, ManagedBranch } from '../branches/branches-api';
import { EmployeeDialog } from '../users/employee-dialog';
import { Employee } from '../users/users-api';
import { formatEmployeeName } from '../users/users-rules';
import { RestaurantDialog } from './restaurant-dialog';
import { RestaurantExpiryDialog } from './restaurant-expiry-dialog';
import { RestaurantRenewDialog } from './restaurant-renew-dialog';
import { RestaurantStatusDialog } from './restaurant-status-dialog';
import { Restaurant, RestaurantsApi } from './restaurants-api';
import {
  formatMembershipDate,
  MEMBERSHIP_FILTERS,
  MembershipFilter,
  isAutomaticSuspension,
  membershipChip,
  renewalOutcome,
  summarizeMembership,
} from './membership-rules';
import {
  BranchCountSummary,
  countBranchesByRestaurant,
  filterRestaurants,
  formatBranchCount,
  RESTAURANT_STATUS_FILTERS,
  RESTAURANT_STATUS_LABELS,
  RestaurantStatusFilter,
  sortRestaurants,
} from './restaurants-rules';

/** Gestión de restaurantes de la plataforma, exclusiva del superadmin (RF-35, RN-22, RN-24). */
@Component({
  selector: 'sh-restaurants-page',
  imports: [
    Icon,
    RestaurantDialog,
    RestaurantStatusDialog,
    RestaurantRenewDialog,
    RestaurantExpiryDialog,
    BranchDialog,
    EmployeeDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './restaurants-page.html',
  styleUrl: './restaurants-page.css',
})
export class RestaurantsPage {
  private readonly api = inject(RestaurantsApi);
  private readonly branchesApi = inject(BranchesApi);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  private dialogOpener: { trigger: HTMLElement | null; actionKey: string } | undefined;

  protected readonly user = computed(() => this.session.user());
  protected readonly canManage = computed(() => can(this.user(), 'restaurants.manage'));

  protected readonly restaurants = signal<Restaurant[]>([]);
  protected readonly branches = signal<ManagedBranch[]>([]);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | undefined>(undefined);

  protected readonly searchText = signal('');
  protected readonly statusFilter = signal<RestaurantStatusFilter>('todos');
  protected readonly statusFilters = RESTAURANT_STATUS_FILTERS;
  protected readonly membershipFilter = signal<MembershipFilter>('todas');
  protected readonly membershipFilters = MEMBERSHIP_FILTERS;
  protected readonly membershipSummary = computed(() => summarizeMembership(this.restaurants()));
  protected readonly renewing = signal<Restaurant | undefined>(undefined);
  protected readonly editingExpiry = signal<Restaurant | undefined>(undefined);
  protected readonly chip = membershipChip;
  protected readonly isAutomatic = isAutomaticSuspension;
  protected readonly renewalNotice = signal<{ restaurant: Restaurant; reason: string } | undefined>(
    undefined,
  );
  protected readonly formatMembershipDate = formatMembershipDate;
  protected readonly statusLabels = RESTAURANT_STATUS_LABELS;
  protected readonly adminRestauranteCargo = CARGO_ADMIN_RESTAURANTE;

  protected readonly creating = signal(false);
  protected readonly editing = signal<Restaurant | undefined>(undefined);
  protected readonly togglingStatus = signal<Restaurant | undefined>(undefined);
  protected readonly editingReason = signal<Restaurant | undefined>(undefined);
  protected readonly addingBranchFor = signal<Restaurant | undefined>(undefined);
  protected readonly creatingAdminFor = signal<Restaurant | undefined>(undefined);

  protected readonly branchCounts = computed(() => countBranchesByRestaurant(this.branches()));

  protected readonly filtered = computed(() =>
    filterRestaurants(this.restaurants(), {
      text: this.searchText(),
      status: this.statusFilter(),
      membership: this.membershipFilter(),
    }),
  );

  protected readonly activeCount = computed(
    () => this.restaurants().filter((r) => r.estado === 'activo').length,
  );
  protected readonly suspendedCount = computed(
    () => this.restaurants().filter((r) => r.estado === 'suspendido').length,
  );
  protected readonly hasActiveFilters = computed(
    () =>
      this.searchText().trim().length > 0 ||
      this.statusFilter() !== 'todos' ||
      this.membershipFilter() !== 'todas',
  );

  protected readonly formatBranchCount = formatBranchCount;
  protected readonly formatDate = formatSuspensionDate;

  constructor() {
    if (!this.canManage()) return;
    void this.load();
  }

  protected async load(): Promise<void> {
    if (!this.canManage()) return;
    this.loading.set(true);
    try {
      const [restaurants, branches] = await Promise.all([this.api.list(), this.branchesApi.list()]);
      this.restaurants.set(sortRestaurants(restaurants));
      this.branches.set(branches);
      this.error.set(undefined);
      this.loaded.set(true);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected clearFilters(): void {
    this.searchText.set('');
    this.statusFilter.set('todos');
    this.membershipFilter.set('todas');
  }

  protected toggleMembershipFilter(filter: MembershipFilter): void {
    this.membershipFilter.update((current) => (current === filter ? 'todas' : filter));
  }

  protected branchSummaryFor(restaurantId: number): BranchCountSummary {
    return this.branchCounts().get(restaurantId) ?? { total: 0, active: 0 };
  }

  protected openCreate(trigger?: EventTarget | null): void {
    if (!this.canManage()) return;
    this.rememberOpener('create', trigger);
    this.creating.set(true);
  }

  protected openEdit(restaurant: Restaurant, trigger?: EventTarget | null): void {
    if (!this.canManage()) return;
    this.rememberOpener(`edit-${restaurant.id}`, trigger);
    this.editing.set(restaurant);
  }

  protected openStatusDialog(restaurant: Restaurant, trigger?: EventTarget | null): void {
    if (!this.canManage()) return;
    this.rememberOpener(`status-${restaurant.id}`, trigger);
    this.togglingStatus.set(restaurant);
  }

  protected openEditReason(restaurant: Restaurant, trigger?: EventTarget | null): void {
    if (!this.canManage()) return;
    this.rememberOpener(`reason-${restaurant.id}`, trigger);
    this.editingReason.set(restaurant);
  }

  protected openRenew(restaurant: Restaurant, trigger?: EventTarget | null): void {
    if (!this.canManage()) return;
    this.rememberOpener(`renew-${restaurant.id}`, trigger);
    this.renewing.set(restaurant);
  }

  protected openExpiry(restaurant: Restaurant, trigger?: EventTarget | null): void {
    if (!this.canManage()) return;
    this.rememberOpener(`expiry-${restaurant.id}`, trigger);
    this.editingExpiry.set(restaurant);
  }

  protected onMembershipUpdated(updated: Restaurant): void {
    const before = this.restaurants().find((r) => r.id === updated.id);
    this.restaurants.update((list) =>
      sortRestaurants(list.map((r) => (r.id === updated.id ? updated : r))),
    );
    const outcome = renewalOutcome(before, updated);
    if (outcome.kind === 'reactivated') {
      this.renewalNotice.set(undefined);
      this.toast.success('Membresía renovada y restaurante reactivado');
      return;
    }
    if (outcome.kind === 'still_suspended') {
      this.renewalNotice.set({ restaurant: updated, reason: outcome.reason });
      return;
    }
    const when = formatMembershipDate(updated.membresia_vence_en);
    this.toast.success(
      when
        ? `Membresía de "${updated.nombre}" vigente hasta el ${when}.`
        : `Se quitó el vencimiento de "${updated.nombre}".`,
    );
  }

  protected dismissRenewalNotice(): void {
    this.renewalNotice.set(undefined);
  }

  protected openAddBranch(restaurant: Restaurant, trigger?: EventTarget | null): void {
    if (!this.canManage()) return;
    this.rememberOpener(`branch-${restaurant.id}`, trigger);
    this.addingBranchFor.set(restaurant);
  }

  protected openCreateAdmin(restaurant: Restaurant, trigger?: EventTarget | null): void {
    if (!this.canManage()) return;
    this.rememberOpener(`admin-${restaurant.id}`, trigger);
    this.creatingAdminFor.set(restaurant);
  }

  protected onRestaurantSaved(saved: Restaurant): void {
    const existed = this.restaurants().some((r) => r.id === saved.id);
    if (existed) {
      this.restaurants.update((list) =>
        sortRestaurants(list.map((r) => (r.id === saved.id ? saved : r))),
      );
      this.toast.success(`Restaurante "${saved.nombre}" actualizado.`);
    } else {
      this.restaurants.update((list) => sortRestaurants([...list, saved]));
      this.toast.success(`Restaurante "${saved.nombre}" creado.`);
    }
  }

  protected onStatusUpdated(updated: Restaurant): void {
    this.renewalNotice.set(undefined);
    this.restaurants.update((list) =>
      sortRestaurants(list.map((r) => (r.id === updated.id ? updated : r))),
    );
    this.toast.success(
      updated.estado === 'suspendido'
        ? `Restaurante "${updated.nombre}" suspendido.`
        : `Restaurante "${updated.nombre}" reactivado.`,
    );
  }

  protected onReasonUpdated(updated: Restaurant): void {
    this.restaurants.update((list) =>
      sortRestaurants(list.map((r) => (r.id === updated.id ? updated : r))),
    );
    this.toast.success(`Motivo de suspensión de "${updated.nombre}" actualizado.`);
  }

  protected onBranchCreated(restaurant: Restaurant, created: ManagedBranch): void {
    this.branches.update((list) => [...list, created]);
    this.toast.success(`Sucursal "${created.nombre}" agregada a "${restaurant.nombre}".`);
  }

  protected onAdminCreated(restaurant: Restaurant, created: Employee): void {
    this.toast.success(
      `Administrador "${formatEmployeeName(created)}" creado para "${restaurant.nombre}".`,
    );
  }

  protected onDialogClosed(): void {
    const opener = this.dialogOpener;
    this.dialogOpener = undefined;
    this.creating.set(false);
    this.editing.set(undefined);
    this.togglingStatus.set(undefined);
    this.editingReason.set(undefined);
    this.renewing.set(undefined);
    this.editingExpiry.set(undefined);
    this.addingBranchFor.set(undefined);
    this.creatingAdminFor.set(undefined);
    afterNextRender(
      () => {
        if (opener?.trigger?.isConnected) {
          opener.trigger.focus();
          return;
        }
        const replacement = opener
          ? this.host.nativeElement.querySelector<HTMLElement>(
              `[data-restaurant-action="${opener.actionKey}"]`,
            )
          : null;
        if (replacement) {
          replacement.focus();
          return;
        }
        this.host.nativeElement.querySelector<HTMLElement>('#restaurantes-titulo')?.focus();
      },
      { injector: this.injector },
    );
  }

  private rememberOpener(actionKey: string, trigger?: EventTarget | null): void {
    const element =
      trigger instanceof HTMLElement
        ? trigger
        : typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    this.dialogOpener = { trigger: element, actionKey };
  }
}
