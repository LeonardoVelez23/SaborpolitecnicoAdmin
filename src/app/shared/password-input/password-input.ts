import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  signal,
  ViewEncapsulation,
} from '@angular/core';

/**
 * Envoltorio de un `<input>` de contraseña con el botón de ojo dentro del campo.
 * El input se proyecta tal cual (conserva id, validación, autocomplete y errores);
 * este componente solo alterna su `type` entre `password` y `text`.
 */
@Component({
  selector: 'sh-password-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'password-field' },
  template: `
    <ng-content />
    <button
      type="button"
      class="password-field__toggle"
      [attr.aria-label]="visible() ? 'Ocultar contraseña' : 'Mostrar contraseña'"
      [attr.aria-pressed]="visible()"
      (mousedown)="$event.preventDefault()"
      (click)="visible.set(!visible())"
    >
      @if (visible()) {
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
          <path
            d="M3 3l18 18M10.6 5.1A10.9 10.9 0 0 1 12 5c5.5 0 9.3 4.3 10.5 7a12.6 12.6 0 0 1-3.2 4.2M6.6 6.7A12.5 12.5 0 0 0 1.5 12c1.2 2.7 5 7 10.5 7 1.7 0 3.2-.4 4.5-1M9.9 9.9a3 3 0 0 0 4.2 4.2"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      } @else {
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
          <path
            d="M1.5 12C2.7 9.3 6.5 5 12 5s9.3 4.3 10.5 7c-1.2 2.7-5 7-10.5 7S2.7 14.7 1.5 12z"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linejoin="round"
          />
          <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2" />
        </svg>
      }
    </button>
  `,
})
export class PasswordInput {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly visible = signal(false);

  constructor() {
    effect(() => {
      const input = this.host.nativeElement.querySelector('input');
      if (input) input.type = this.visible() ? 'text' : 'password';
    });
  }
}
