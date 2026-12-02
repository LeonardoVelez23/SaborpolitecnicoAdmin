import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { bytesToBase64, CatalogApi, CatalogProduct, fileToBase64 } from './catalog-api';

const API = 'https://api.test/api/v1';

const PRODUCT: CatalogProduct = {
  id: 10,
  codigo: 'P010',
  nombre: 'Café Espresso',
  descripcion: null,
  precio: 1.75,
  cantidad_disponible: 5,
  estado: 'disponible',
  categoria_id: 1,
  sucursal_id: 1,
  imagen_codigo: 'cafe_espresso',
  imagen_url: 'https://cdn.test/productos/p10.png',
};

describe('CatalogApi (imágenes de producto)', () => {
  let api: CatalogApi;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    api = TestBed.inject(CatalogApi);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    backend.verify();
  });

  it('convierte un File a base64 sin prefijo data:', async () => {
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'foto.png', {
      type: 'image/png',
    });
    const encoded = await fileToBase64(file);
    expect(encoded).toBe('iVBORw==');
    expect(encoded).not.toContain('data:');
  });

  it('codifica archivos mayores a un bloque de 32 KB sin desbordar la pila', () => {
    const bytes = new Uint8Array(40_000).fill(65);
    const encoded = bytesToBase64(bytes);
    expect(atob(encoded).length).toBe(40_000);
  });

  it('uploadImage envía PUT /productos/:id/imagen con base64 y tipo', async () => {
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'cafe.jpg', {
      type: 'image/jpeg',
    });
    const promise = api.uploadImage(10, file);

    await vi.waitFor(() => {
      const req = backend.expectOne(`${API}/productos/10/imagen`);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ imagen: '/9j/', tipo: 'image/jpeg' });
      req.flush({ success: true, data: PRODUCT });
    });

    await expect(promise).resolves.toEqual(PRODUCT);
  });

  it('removeImage envía DELETE /productos/:id/imagen y devuelve el producto actualizado', async () => {
    const withoutPhoto: CatalogProduct = { ...PRODUCT, imagen_url: null };
    const promise = api.removeImage(10);

    const req = backend.expectOne(`${API}/productos/10/imagen`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ success: true, data: withoutPhoto });

    await expect(promise).resolves.toEqual(withoutPhoto);
  });
});
