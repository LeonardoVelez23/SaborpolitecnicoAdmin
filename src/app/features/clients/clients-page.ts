import { HttpErrorResponse } from '@angular/common/http';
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
import { can, scopeOf } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { ToastService } from '../../core/ui/toast.service';
import { ClientBlockDialog, ClientBlockTarget } from './client-block-dialog';
import {
  AffiliatedClient,
  ClientAffiliation,
  ClientsApi,
  ClientSearchMatch,
  RestaurantOption,
} from './clients-api';
import {
  AFFILIATION_LABELS,
  CLIENT_STATUS_FILTERS,
  ClientStatusFilter,
  filterClientsByStatus,
  formatAffiliationDate,
  formatClientName,
  maskIdentification,
  sortClients,
} from './clients-rules';

/** Clientes afiliados al restaurante, búsqueda exacta y bloqueo (RF-44, RN-26 a RN-28). */
@Component({
  selector: 'sh-clients-page',
  imports: [ClientBlockDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './clients-page.html',
  styleUrl: './clients-page.css',
})
export class ClientsPage {
  private readonly api = inject(ClientsApi);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  private readonly user = computed(() => this.session.user());
  protected readonly superadmin = computed(() => scopeOf(this.user()) === 'platform');
  protected readonly canBlock = computed(() => can(this.user(), 'clients.block'));

  private dialogOpener: { trigger: HTMLElement | null; actionKey: string } | undefined;

  protected readonly clients = signal<AffiliatedClient[]>([]);
  protected readonly restaurants = signal<RestaurantOption[]>([]);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | undefined>(undefined);

  protected readonly statusFilter = signal<ClientStatusFilter>('todos');
  protected readonly statusFilters = CLIENT_STATUS_FILTERS;
  protected readonly affiliationLabels = AFFILIATION_LABELS;

  protected readonly searchQuery = signal('');
  protected readonly searching = signal(false);
  protected readonly searchError = signal<string | undefined>(undefined);
  protected readonly searchNotFound = signal(false);
  protected readonly searchResult = signal<ClientSearchMatch | undefined>(undefined);

  protected readonly dialogTarget = signal<ClientBlockTarget | undefined>(undefined);

  protected readonly filtered = computed(() =>
    this.superadmin() ? this.clients() : filterClientsByStatus(this.clients(), this.statusFilter()),
  );
  protected readonly activeCount = computed(
    () => this.clients().filter((c) => c.afiliacion?.estado === 'activo').length,
  );
  protected readonly blockedCount = computed(
    () => this.clients().filter((c) => c.afiliacion?.estado === 'bloqueado').length,
  );
  protected readonly hasSearchState = computed(
    () =>
      this.searchQuery().trim().length > 0 ||
      this.searchResult() !== undefined ||
      this.searchNotFound() ||
      this.searchError() !== undefined,
  );

  protected readonly formatClientName = formatClientName;
  protected readonly maskIdentification = maskIdentification;
  protected readonly formatAffiliationDate = formatAffiliationDate;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [clients, restaurants] = await Promise.all([
        this.api.list(),
        this.superadmin() ? this.api.restaurants() : Promise.resolve([]),
      ]);
      this.clients.set(sortClients(clients));
      this.restaurants.set(restaurants);
      this.error.set(undefined);
      this.loaded.set(true);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected async searchExact(event: Event): Promise<void> {
    event.preventDefault();
    const q = this.searchQuery().trim();
    if (!q) {
      this.searchError.set('Escribe la identificación o el correo exactos del cliente.');
      this.searchNotFound.set(false);
      this.searchResult.set(undefined);
      return;
    }

    this.searching.set(true);
    this.searchError.set(undefined);
    this.searchNotFound.set(false);
    this.searchResult.set(undefined);

    try {
      this.searchResult.set(await this.api.searchExact(q));
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 404) {
        this.searchNotFound.set(true);
      } else {
        this.searchError.set(errorMessage(e));
      }
    } finally {
      this.searching.set(false);
    }
  }

  protected clearSearch(): void {
    this.searchQuery.set('');
    this.searchError.set(undefined);
    this.searchNotFound.set(false);
    this.searchResult.set(undefined);
  }

  protected openBlockDialog(
    client: AffiliatedClient,
    bloqueado: boolean,
    trigger?: EventTarget | null,
  ): void {
    if (!this.canBlock()) return;
    this.rememberDialogOpener(`table-${client.id}`, trigger);
    this.dialogTarget.set({
      id: client.id,
      nombre: formatClientName(client),
      bloqueado,
      motivoActual: client.afiliacion?.motivo_bloqueo ?? null,
    });
  }

  protected openBlockDialogForMatch(
    match: ClientSearchMatch,
    bloqueado: boolean,
    trigger?: EventTarget | null,
  ): void {
    if (!this.canBlock()) return;
    this.rememberDialogOpener(`search-${match.id}`, trigger);
    const fromList = this.clients().find((c) => c.id === match.id);
    this.dialogTarget.set({
      id: match.id,
      nombre: formatClientName(match),
      bloqueado,
      motivoActual: fromList?.afiliacion?.motivo_bloqueo ?? null,
    });
  }

  protected onDialogClosed(): void {
    const opener = this.dialogOpener;
    this.dialogOpener = undefined;
    this.dialogTarget.set(undefined);
    afterNextRender(
      () => {
        if (opener?.trigger?.isConnected) {
          opener.trigger.focus();
          return;
        }
        const replacement = opener
          ? this.host.nativeElement.querySelector<HTMLElement>(
              `[data-client-action="${opener.actionKey}"]`,
            )
          : null;
        if (replacement) {
          replacement.focus();
          return;
        }
        this.host.nativeElement.querySelector<HTMLElement>('#clientes-titulo')?.focus();
      },
      { injector: this.injector },
    );
  }

  private rememberDialogOpener(actionKey: string, trigger?: EventTarget | null): void {
    const element =
      trigger instanceof HTMLElement
        ? trigger
        : typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    this.dialogOpener = { trigger: element, actionKey };
  }

  protected onBlockUpdated(target: ClientBlockTarget, affiliation: ClientAffiliation): void {
    if (!this.superadmin()) {
      this.clients.update((list) =>
        list.map((c) => (c.id === target.id ? { ...c, afiliacion: affiliation } : c)),
      );
      this.searchResult.update((match) =>
        match && match.id === target.id ? { ...match, afiliacion: affiliation.estado } : match,
      );
      this.toast.success(
        affiliation.estado === 'bloqueado'
          ? `Cliente "${target.nombre}" bloqueado en el restaurante.`
          : `Cliente "${target.nombre}" desbloqueado en el restaurante.`,
      );
      return;
    }

    const restaurantName = this.restaurants().find(
      (r) => r.id === affiliation.restaurante_id,
    )?.nombre;
    const scopeText = restaurantName ? ` en ${restaurantName}` : '';
    this.toast.success(
      affiliation.estado === 'bloqueado'
        ? `Cliente "${target.nombre}" bloqueado${scopeText}.`
        : `Cliente "${target.nombre}" desbloqueado${scopeText}.`,
    );
  }
}
