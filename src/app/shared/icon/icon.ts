import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Trazos de 24 × 24 (línea de 2 px, sin relleno). Un ícono nuevo es una
 * entrada más en este mapa; el componente no cambia.
 */
export const ICON_PATHS = {
  renew: ['M21 12a9 9 0 1 1-2.6-6.4', 'M21 4v5h-5'],
  calendar: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4', 'M16 3v4'],
  'store-plus': ['M3 9l2-5h14l2 5', 'M3 9h18', 'M5 9v11h14V9', 'M12 12v6', 'M9 15h6'],
  'user-plus': [
    'M15 20a6 6 0 0 0-12 0',
    'M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    'M19 8v6',
    'M16 11h6',
  ],
  edit: ['M4 20h4L19 9l-4-4L4 16v4z', 'M13.5 6.5l4 4'],
  note: ['M4 4h16v12H9l-5 4V4z', 'M8 8.5h8', 'M8 11.5h5'],
  ban: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M5.6 5.6l12.8 12.8'],
  play: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M10 8.5l5.5 3.5-5.5 3.5z'],
} as const satisfies Record<string, readonly string[]>;

export type IconName = keyof typeof ICON_PATHS;

/** Ícono decorativo: el nombre accesible lo pone el botón que lo contiene. */
@Component({
  selector: 'sh-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'sh-icon', 'aria-hidden': 'true' },
  styles: `
    :host {
      display: inline-flex;
      line-height: 0;
    }
  `,
  template: `
    <svg
      viewBox="0 0 24 24"
      [attr.width]="size()"
      [attr.height]="size()"
      focusable="false"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      @for (d of paths(); track $index) {
        <path [attr.d]="d" />
      }
    </svg>
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(20);

  protected readonly paths = computed(() => ICON_PATHS[this.name()]);
}
