import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { BranchesApi, ManagedBranch } from '../branches/branches-api';
import { PauseOrdersDialog } from './pause-orders-dialog';

const PAUSED_BRANCH: ManagedBranch = {
  id: 1,
  restaurante_id: 1,
  nombre: 'Principal',
  direccion: 'Av. Central',
  telefono: null,
  horario: null,
  activa: true,
  payphone_store_id: null,
  latitud: null,
  longitud: null,
  pausada_hasta: '2026-12-08T18:30:00Z',
  motivo_pausa: 'Cocina saturada',
};

describe('PauseOrdersDialog (RF-100)', () => {
  let pause: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function () {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function () {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      };
    }

    pause = vi.fn();
    TestBed.configureTestingModule({
      imports: [PauseOrdersDialog],
      providers: [{ provide: BranchesApi, useValue: { pause } }],
    });
  });

  it('envía la duración elegida y el motivo opcional al pausar pedidos', async () => {
    pause.mockResolvedValue(PAUSED_BRANCH);
    const fixture = TestBed.createComponent(PauseOrdersDialog);
    fixture.componentRef.setInput('branchId', 1);
    const onPaused = vi.fn();
    const onClosed = vi.fn();
    fixture.componentInstance.paused.subscribe(onPaused);
    fixture.componentInstance.closed.subscribe(onClosed);
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const radio30 = el.querySelector<HTMLInputElement>('input[type="radio"][value="30"]')!;
    radio30.click();
    radio30.dispatchEvent(new Event('input'));
    radio30.dispatchEvent(new Event('change'));

    const reasonInput = el.querySelector<HTMLInputElement>('#pausa-motivo')!;
    reasonInput.value = 'Cocina saturada';
    reasonInput.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(pause).toHaveBeenCalledWith(1, { minutos: 30, motivo: 'Cocina saturada' });
    expect(onPaused).toHaveBeenCalledWith(PAUSED_BRANCH);
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it('muestra el error del servidor sin cerrar el diálogo', async () => {
    pause.mockRejectedValue(
      new HttpErrorResponse({
        status: 403,
        error: { success: false, message: 'No tienes permiso para pausar esta sucursal' },
      }),
    );
    const fixture = TestBed.createComponent(PauseOrdersDialog);
    fixture.componentRef.setInput('branchId', 1);
    const onClosed = vi.fn();
    fixture.componentInstance.closed.subscribe(onClosed);
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'No tienes permiso para pausar esta sucursal',
    );
    expect(onClosed).not.toHaveBeenCalled();
  });
});
