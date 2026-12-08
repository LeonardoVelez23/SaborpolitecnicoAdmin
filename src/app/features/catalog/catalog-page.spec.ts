import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { StaffRole } from '../../core/auth/roles';
import { SessionStore } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { CatalogPage } from './catalog-page';
import {
  IMAGE_STORAGE_UNCONFIGURED_MESSAGE,
  PRODUCT_IMAGE_ACCEPT,
  PRODUCT_IMAGE_MAX_BYTES,
} from './catalog-rules';
import { ProductDialog } from './product-dialog';

const API = 'https://api.test/api/v1';

const CATEGORIES = [
  { id: 1, nombre: 'Bebidas', sucursal_id: 1 },
  { id: 2, nombre: 'Postres', sucursal_id: 1 },
];
const PRODUCTS = [
  {
    id: 10,
    codigo: 'P010',
    nombre: 'Café Espresso',
    descripcion: null,
    precio: 1.75,
    cantidad_disponible: 3,
    estado: 'disponible',
    categoria_id: 1,
    sucursal_id: 1,
    imagen_codigo: 'cafe_espresso',
    imagen_url: 'https://cdn.test/productos/cafe.webp',
  },
  {
    id: 11,
    codigo: 'P011',
    nombre: 'Flan',
    descripcion: null,
    precio: 3.5,
    cantidad_disponible: 0,
    estado: 'no disponible',
    categoria_id: 2,
    sucursal_id: 1,
    imagen_codigo: null,
  },
];

describe('CatalogPage', () => {
  let backend: HttpTestingController;

  function setup() {
    sessionStorage.clear();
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
    TestBed.configureTestingModule({
      imports: [CatalogPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  }

  beforeEach(setup);

  async function render(rol: StaffRole, sucursal_id: number | null = 1, cargo?: string | null) {
    TestBed.inject(SessionStore).start(
      fakeJwt(3600),
      staffUser({ rol, sucursal_id, cargo: cargo !== undefined ? cargo : rol }),
    );
    const fixture = TestBed.createComponent(CatalogPage);
    if (sucursal_id) {
      backend
        .expectOne(`${API}/categorias?sucursal_id=${sucursal_id}`)
        .flush({ success: true, data: CATEGORIES });
      backend
        .expectOne(`${API}/productos?sucursal_id=${sucursal_id}`)
        .flush({ success: true, data: PRODUCTS });
    }
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const button = (el: HTMLElement, label: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(label));

  it('lista los productos de la sucursal con sus categorías', async () => {
    const { el } = await render('cajero');
    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Café Espresso');
    expect(rows[0].textContent).toContain('Bebidas');
    expect(el.querySelector('.stock--low')?.textContent?.trim()).toBe('3');
    expect(el.querySelector('.stock--out')?.textContent?.trim()).toBe('0');
  });

  it('filtra por categoría al elegirla', async () => {
    const { fixture, el } = await render('cajero');
    button(el, 'Postres')!.click();
    await fixture.whenStable();
    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('Flan');
  });

  it('el cajero no ve Eliminar', async () => {
    const { el } = await render('cajero');
    expect(el.querySelector('[aria-label="Eliminar Flan"]')).toBeNull();
    expect(el.querySelector('[aria-label="Eliminar Postres"]')).toBeNull();
  });

  it('el admin elimina un producto tras confirmar', async () => {
    const { fixture, el } = await render('admin');
    (el.querySelector('[aria-label="Eliminar Flan"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    button(el, 'Sí')!.click();
    const req = backend.expectOne(`${API}/productos/11`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ success: true, data: null });
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
  });

  it('cambia disponibilidad con interruptor optimista usando PATCH /productos/:id/estado (RF-99)', async () => {
    const { fixture, el } = await render('cajero');
    const toggle = el.querySelector<HTMLButtonElement>('[aria-label="Disponible: Flan"]')!;
    expect(toggle.getAttribute('role')).toBe('switch');
    expect(toggle.getAttribute('aria-checked')).toBe('false');

    toggle.click();
    await fixture.whenStable();
    // Actualización optimista inmediata antes de recibir respuesta del servidor
    expect(toggle.getAttribute('aria-checked')).toBe('true');

    const req = backend.expectOne(`${API}/productos/11/estado`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ estado: 'disponible' });
    req.flush({ success: true, data: { ...PRODUCTS[1], estado: 'disponible' } });
    await fixture.whenStable();

    expect(toggle.getAttribute('aria-checked')).toBe('true');
  });

  it('revierte el interruptor optimista y muestra error cuando falla PATCH /productos/:id/estado', async () => {
    const { fixture, el } = await render('cajero');
    const toggle = el.querySelector<HTMLButtonElement>('[aria-label="Disponible: Café Espresso"]')!;
    expect(toggle.getAttribute('aria-checked')).toBe('true');

    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-checked')).toBe('false');

    const req = backend.expectOne(`${API}/productos/10/estado`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ estado: 'no disponible' });
    req.flush(
      { success: false, message: 'No se pudo actualizar la disponibilidad' },
      { status: 500, statusText: 'Error' },
    );
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'No se pudo actualizar la disponibilidad',
    );
  });

  it('el cocinero ve el interruptor rápido pero no controles de gestión del catálogo', async () => {
    const { el } = await render('cocinero');
    expect(el.querySelector('[aria-label="Disponible: Café Espresso"]')).not.toBeNull();
    expect(button(el, '+ Nuevo producto')).toBeUndefined();
    expect(el.querySelector('[aria-label="Editar Café Espresso"]')).toBeNull();
    expect(el.querySelector('[aria-label="Eliminar Café Espresso"]')).toBeNull();
    expect(el.querySelector('#nueva-categoria')).toBeNull();
  });

  it('el mesero no ve el interruptor rápido de disponibilidad', async () => {
    for (const rol of ['mesero'] as const) {
      TestBed.resetTestingModule();
      setup();
      const { el } = await render(rol);
      expect(el.querySelector('button[role="switch"]')).toBeNull();
    }
  });

  it('crea una categoría en la sucursal propia sin enviar sucursal_id', async () => {
    const { fixture, el } = await render('cajero');
    const input = el.querySelector<HTMLInputElement>('#nueva-categoria')!;
    input.value = 'Entradas';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    el.querySelector<HTMLFormElement>('.new-category')!.dispatchEvent(new Event('submit'));
    const req = backend.expectOne(`${API}/categorias`);
    expect(req.request.body).toEqual({ nombre: 'Entradas' });
    req.flush({ success: true, data: { id: 3, nombre: 'Entradas', sucursal_id: 1 } });
    await fixture.whenStable();
    expect(el.querySelector('.categories')?.textContent).toContain('Entradas');
  });

  it('admin_restaurante elige una sucursal y la usa', async () => {
    const { fixture, el } = await render('admin', null, 'admin_restaurante');
    backend.expectOne(`${API}/sucursales`).flush({
      success: true,
      data: [
        { id: 1, nombre: 'Principal', restaurante_id: 1 },
        { id: 2, nombre: 'Norte', restaurante_id: 1 },
      ],
    });
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(el.textContent).toContain('Elige una sucursal');
    expect(el.querySelectorAll('#sucursal option').length).toBe(3);
    const select = el.querySelector<HTMLSelectElement>('#sucursal')!;
    select.value = '2';
    select.dispatchEvent(new Event('change'));
    backend.expectOne(`${API}/categorias?sucursal_id=2`).flush({ success: true, data: [] });
    backend.expectOne(`${API}/productos?sucursal_id=2`).flush({ success: true, data: [] });
    await fixture.whenStable();
    expect(el.textContent).toContain('Crea una categoría antes de agregar productos.');
  });

  it('personal sin alcance multi-sucursal y sin sucursal asignada ve aviso y no consulta datos', async () => {
    const { el } = await render('cajero', null, 'cajero');
    const status = el.querySelector('[role="status"]');
    expect(status?.textContent?.trim()).toBe(
      'No tienes una sucursal asignada. Pide a un administrador que te asigne una.',
    );
    expect(el.querySelector('#sucursal')).toBeNull();
    expect(el.textContent).not.toContain('Elige una sucursal');
    backend.verify();
  });

  it('admin de sucursal sin sucursal asignada ve aviso y no ve selector', async () => {
    const { el } = await render('admin', null, 'admin');
    const status = el.querySelector('[role="status"]');
    expect(status?.textContent?.trim()).toBe(
      'No tienes una sucursal asignada. Pide a un administrador que te asigne una.',
    );
    expect(el.querySelector('#sucursal')).toBeNull();
    backend.verify();
  });

  function pickFile(input: HTMLInputElement, file: File) {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
  }

  async function settle(fixture: { whenStable(): Promise<void> }) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  it('muestra miniatura para productos con foto y marcador sin foto cuando falta imagen_url', async () => {
    const { el } = await render('cajero');
    const rows = el.querySelectorAll('tbody tr');
    const img = rows[0].querySelector<HTMLImageElement>('img.thumb');
    expect(img?.src).toBe('https://cdn.test/productos/cafe.webp');
    expect(img?.alt).toBe('Foto de Café Espresso');
    expect(rows[1].querySelector('img.thumb')).toBeNull();
    expect(rows[1].querySelector('.thumb--empty')?.textContent?.trim()).toBe('Sin foto');
  });

  it('sube una foto desde el diálogo, muestra estado cargando y actualiza miniatura', async () => {
    const { fixture, el } = await render('cajero');
    (el.querySelector('[aria-label="Editar Flan"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    const fileInput = el.querySelector<HTMLInputElement>('sh-product-photo input[type="file"]')!;
    expect(fileInput.accept).toBe(PRODUCT_IMAGE_ACCEPT);
    expect(button(el, 'Subir foto')).not.toBeUndefined();
    expect(button(el, 'Quitar foto')).toBeUndefined();

    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'flan.png', {
      type: 'image/png',
    });
    pickFile(fileInput, file);

    let req!: ReturnType<HttpTestingController['expectOne']>;
    await vi.waitFor(() => {
      req = backend.expectOne(`${API}/productos/11/imagen`);
    });
    await settle(fixture);
    expect(el.querySelector('sh-product-photo [role="status"]')?.textContent?.trim()).toBe(
      'Subiendo foto…',
    );
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ imagen: 'iVBORw==', tipo: 'image/png' });

    const newUrl = 'https://cdn.test/productos/flan.png';
    req.flush({ success: true, data: { ...PRODUCTS[1], imagen_url: newUrl } });
    await settle(fixture);

    expect(el.querySelector('sh-product-photo [role="status"]')).toBeNull();
    expect(el.querySelector<HTMLImageElement>('sh-product-photo img.photo__thumb')?.src).toBe(
      newUrl,
    );
    expect(button(el, 'Cambiar foto')).not.toBeUndefined();
    expect(button(el, 'Quitar foto')).not.toBeUndefined();
    const flanRow = el.querySelectorAll('tbody tr')[1];
    expect(flanRow.querySelector<HTMLImageElement>('img.thumb')?.src).toBe(newUrl);
  });

  it('quita la foto de un producto solo tras confirmar', async () => {
    const { fixture, el } = await render('empleado');
    (el.querySelector('[aria-label="Editar Café Espresso"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(button(el, 'Cambiar foto')).not.toBeUndefined();
    button(el, 'Quitar foto')!.click();
    await fixture.whenStable();

    expect(el.querySelector('sh-product-photo .photo__confirm')?.textContent?.trim()).toBe(
      '¿Quitar la foto?',
    );
    backend.expectNone(`${API}/productos/10/imagen`);

    button(el, 'Sí, quitar')!.click();
    await fixture.whenStable();

    const req = backend.expectOne(`${API}/productos/10/imagen`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ success: true, data: { ...PRODUCTS[0], imagen_url: null } });
    await settle(fixture);

    expect(el.querySelector('sh-product-photo img.photo__thumb')).toBeNull();
    expect(button(el, 'Subir foto')).not.toBeUndefined();
    expect(button(el, 'Quitar foto')).toBeUndefined();
    const cafeRow = el.querySelectorAll('tbody tr')[0];
    expect(cafeRow.querySelector('.thumb--empty')?.textContent?.trim()).toBe('Sin foto');
  });

  it('muestra aviso claro en role=alert cuando el servidor responde 503', async () => {
    const { fixture, el } = await render('admin');
    (el.querySelector('[aria-label="Editar Flan"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    const fileInput = el.querySelector<HTMLInputElement>('sh-product-photo input[type="file"]')!;
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'flan.jpg', {
      type: 'image/jpeg',
    });
    pickFile(fileInput, file);

    await vi.waitFor(() => {
      const req = backend.expectOne(`${API}/productos/11/imagen`);
      req.flush(
        { success: false, message: 'El almacenamiento de imágenes no está configurado' },
        { status: 503, statusText: 'Service Unavailable' },
      );
    });
    await settle(fixture);

    expect(el.querySelector('sh-product-photo [role="alert"]')?.textContent?.trim()).toBe(
      IMAGE_STORAGE_UNCONFIGURED_MESSAGE,
    );
  });

  it('valida tipo y tamaño antes de enviar y muestra error accesible sin llamar a la API', async () => {
    const { fixture, el } = await render('cajero');
    (el.querySelector('[aria-label="Editar Flan"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    const fileInput = el.querySelector<HTMLInputElement>('sh-product-photo input[type="file"]')!;
    pickFile(fileInput, new File(['gif'], 'anim.gif', { type: 'image/gif' }));
    await fixture.whenStable();
    expect(el.querySelector('sh-product-photo [role="alert"]')?.textContent?.trim()).toBe(
      'Formato no admitido. Usa una imagen JPEG, PNG o WebP.',
    );

    const tooBig = new File([new Uint8Array(PRODUCT_IMAGE_MAX_BYTES + 1)], 'grande.png', {
      type: 'image/png',
    });
    pickFile(fileInput, tooBig);
    await fixture.whenStable();
    expect(el.querySelector('sh-product-photo [role="alert"]')?.textContent?.trim()).toBe(
      'La imagen supera el tamaño máximo de 1 MB.',
    );
    backend.verify();
  });

  it('quien no tiene permiso catalog.image no ve botones de subir ni quitar foto', async () => {
    TestBed.inject(SessionStore).start(
      fakeJwt(3600),
      staffUser({ rol: 'mesero', sucursal_id: 1, cargo: 'mesero' }),
    );
    const fixture = TestBed.createComponent(ProductDialog);
    fixture.componentRef.setInput('product', PRODUCTS[0]);
    fixture.componentRef.setInput('categories', CATEGORIES);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('sh-product-photo img.photo__thumb')).not.toBeNull();
    expect(el.querySelector('sh-product-photo input[type="file"]')).toBeNull();
    expect(button(el, 'Subir foto')).toBeUndefined();
    expect(button(el, 'Cambiar foto')).toBeUndefined();
    expect(button(el, 'Quitar foto')).toBeUndefined();
  });
});
