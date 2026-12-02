import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { errorMessage } from '../../core/api/api';
import { ToastService } from '../../core/ui/toast.service';
import { CatalogApi, CatalogProduct } from './catalog-api';
import {
  PRODUCT_IMAGE_ACCEPT,
  productImageErrorMessage,
  validateProductImage,
} from './catalog-rules';

/** Subir, cambiar y quitar la foto de un producto existente. */
@Component({
  selector: 'sh-product-photo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-photo.html',
  styleUrl: './product-photo.css',
})
export class ProductPhoto {
  private readonly api = inject(CatalogApi);
  private readonly toast = inject(ToastService);

  readonly productId = input.required<number>();
  readonly productName = input.required<string>();
  readonly imageUrl = input<string | null | undefined>(null);
  readonly canManage = input(false);

  readonly changed = output<CatalogProduct>();

  protected readonly imageAccept = PRODUCT_IMAGE_ACCEPT;
  protected readonly busy = signal<'upload' | 'remove' | undefined>(undefined);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly confirmingRemove = signal(false);

  protected async onFileSelected(event: Event): Promise<void> {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file) return;

    this.confirmingRemove.set(false);
    this.error.set(undefined);

    const validationError = validateProductImage(file);
    if (validationError) {
      this.error.set(validationError);
      return;
    }

    this.busy.set('upload');
    try {
      const updated = await this.api.uploadImage(this.productId(), file);
      this.changed.emit(updated);
      this.toast.success('Foto actualizada.');
    } catch (e) {
      this.error.set(productImageErrorMessage(e, errorMessage));
    } finally {
      this.busy.set(undefined);
    }
  }

  protected startRemove(): void {
    this.error.set(undefined);
    this.confirmingRemove.set(true);
  }

  protected async removeImage(): Promise<void> {
    this.confirmingRemove.set(false);
    this.error.set(undefined);
    this.busy.set('remove');
    try {
      const updated = await this.api.removeImage(this.productId());
      this.changed.emit(updated);
      this.toast.success('Foto quitada.');
    } catch (e) {
      this.error.set(productImageErrorMessage(e, errorMessage));
    } finally {
      this.busy.set(undefined);
    }
  }
}
