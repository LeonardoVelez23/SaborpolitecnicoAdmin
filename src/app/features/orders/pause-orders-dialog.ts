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
import { form, FormField, maxLength, submit, validate } from '@angular/forms/signals';
import { errorMessage } from '../../core/api/api';
import { BranchOption } from '../../core/branches/branch-directory-api';
import { BranchesApi, ManagedBranch, PauseMinutes } from '../branches/branches-api';
import {
  isValidPauseMinutes,
  PAUSE_DURATIONS,
  PAUSE_REASON_MAX_LENGTH,
  validatePauseReason,
} from '../branches/branch-rules';

/** Diálogo para pausar la recepción de pedidos en línea de una sucursal (RF-100). */
@Component({
  selector: 'sh-pause-orders-dialog',
  imports: [FormField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pause-orders-dialog.html',
  styleUrls: ['../../core/ui/dialog.css', './pause-orders-dialog.css'],
})
export class PauseOrdersDialog {
  private readonly api = inject(BranchesApi);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  /** Sucursal fija del usuario; si se omite, el diálogo permite elegir entre `branches`. */
  readonly branchId = input<number | undefined>(undefined);
  readonly branches = input<readonly BranchOption[]>([]);

  readonly paused = output<ManagedBranch>();
  readonly closed = output<void>();

  protected readonly durations = PAUSE_DURATIONS;
  protected readonly maxReasonLength = PAUSE_REASON_MAX_LENGTH;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | undefined>(undefined);

  protected readonly needsBranchPicker = computed(() => !this.branchId());

  protected readonly model = signal({
    branchId: '',
    minutos: '10',
    motivo: '',
  });

  protected readonly pauseForm = form(this.model, (path) => {
    maxLength(path.motivo, PAUSE_REASON_MAX_LENGTH);
    validate(path.branchId, ({ value }) =>
      this.needsBranchPicker() && !value().trim()
        ? { kind: 'branch', message: 'Elige la sucursal a pausar.' }
        : undefined,
    );
    validate(path.minutos, ({ value }) =>
      isValidPauseMinutes(Number(value()))
        ? undefined
        : { kind: 'minutos', message: 'Elige una duración de 10, 20, 30 o 60 minutos.' },
    );
    validate(path.motivo, ({ value }) => {
      const msg = validatePauseReason(value());
      return msg ? { kind: 'motivo', message: msg } : undefined;
    });
  });

  protected readonly reasonLength = computed(() => this.model().motivo.length);

  constructor() {
    afterNextRender(() => {
      const fixedId = this.branchId();
      if (fixedId) {
        this.model.update((m) => ({ ...m, branchId: String(fixedId) }));
      } else if (this.branches().length === 1) {
        this.model.update((m) => ({ ...m, branchId: String(this.branches()[0].id) }));
      }
      this.dialog().nativeElement.showModal?.();
    });
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    void submit(this.pauseForm, async () => {
      const targetBranchId = this.branchId() ?? Number(this.model().branchId);
      const minutos = Number(this.model().minutos) as PauseMinutes;
      const motivo = this.model().motivo.trim();
      if (!Number.isFinite(targetBranchId) || targetBranchId <= 0) return;

      this.busy.set(true);
      this.error.set(undefined);
      try {
        const updated = await this.api.pause(targetBranchId, {
          minutos,
          motivo: motivo || null,
        });
        this.paused.emit(updated);
        this.close();
      } catch (e) {
        this.error.set(errorMessage(e));
      } finally {
        this.busy.set(false);
      }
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
