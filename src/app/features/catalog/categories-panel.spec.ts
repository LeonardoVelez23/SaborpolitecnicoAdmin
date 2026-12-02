import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { Category } from './catalog-api';
import { CategoriesPanel } from './categories-panel';

const API = 'https://api.test/api/v1';

const CATEGORIES: Category[] = [
  { id: 1, nombre: 'Bebidas', sucursal_id: 1 },
  { id: 2, nombre: 'Postres', sucursal_id: 1 },
];

describe('CategoriesPanel', () => {
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CategoriesPanel],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    backend.verify();
  });

  async function render(options?: {
    selectedId?: number | null;
    canDelete?: boolean;
    sucursalId?: number;
  }) {
    const fixture = TestBed.createComponent(CategoriesPanel);
    fixture.componentRef.setInput('categories', CATEGORIES);
    fixture.componentRef.setInput('selectedId', options?.selectedId ?? null);
    fixture.componentRef.setInput(
      'counts',
      new Map([
        [1, 3],
        [2, 1],
      ]),
    );
    fixture.componentRef.setInput('totalProducts', 4);
    fixture.componentRef.setInput('canDelete', options?.canDelete ?? false);
    if (options?.sucursalId !== undefined) {
      fixture.componentRef.setInput('sucursalId', options.sucursalId);
    }
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('emite la categoría seleccionada y permite volver a Todas', async () => {
    const { fixture, el } = await render();
    const selections: (number | null)[] = [];
    fixture.componentInstance.selected.subscribe((id) => selections.push(id));

    const buttons = [...el.querySelectorAll<HTMLButtonElement>('button.category')];
    buttons[1].click();
    buttons[0].click();

    expect(selections).toEqual([1, null]);
  });

  it('crea una categoría enviando sucursal_id cuando aplica y emite created', async () => {
    const { fixture, el } = await render({ sucursalId: 2 });
    const created: Category[] = [];
    fixture.componentInstance.created.subscribe((c) => created.push(c));

    const input = el.querySelector<HTMLInputElement>('#nueva-categoria')!;
    input.value = '  Entradas  ';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    el.querySelector<HTMLFormElement>('.new-category')!.dispatchEvent(new Event('submit'));
    const req = backend.expectOne(`${API}/categorias`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ nombre: 'Entradas', sucursal_id: 2 });
    req.flush({ success: true, data: { id: 3, nombre: 'Entradas', sucursal_id: 2 } });
    await fixture.whenStable();

    expect(created).toEqual([{ id: 3, nombre: 'Entradas', sucursal_id: 2 }]);
    expect(input.value).toBe('');
  });

  it('renombra una categoría con Enter y cancela con Escape', async () => {
    const { fixture, el } = await render();
    const renamed: Category[] = [];
    fixture.componentInstance.renamed.subscribe((c) => renamed.push(c));

    el.querySelector<HTMLButtonElement>('[aria-label="Renombrar Bebidas"]')!.click();
    await fixture.whenStable();

    const renameInput = el.querySelector<HTMLInputElement>('input.rename')!;
    renameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(el.querySelector('input.rename')).toBeNull();

    el.querySelector<HTMLButtonElement>('[aria-label="Renombrar Bebidas"]')!.click();
    await fixture.whenStable();

    const input = el.querySelector<HTMLInputElement>('input.rename')!;
    input.value = 'Bebidas frías';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    const req = backend.expectOne(`${API}/categorias/1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ nombre: 'Bebidas frías' });
    req.flush({ success: true, data: { id: 1, nombre: 'Bebidas frías', sucursal_id: 1 } });
    await fixture.whenStable();

    expect(renamed).toEqual([{ id: 1, nombre: 'Bebidas frías', sucursal_id: 1 }]);
  });

  it('solo permite eliminar cuando canDelete es true y pide confirmación', async () => {
    const denied = await render({ canDelete: false });
    expect(denied.el.querySelector('[aria-label="Eliminar Postres"]')).toBeNull();

    const { fixture, el } = await render({ canDelete: true });
    const deleted: Category[] = [];
    fixture.componentInstance.deleted.subscribe((c) => deleted.push(c));

    el.querySelector<HTMLButtonElement>('[aria-label="Eliminar Postres"]')!.click();
    await fixture.whenStable();
    expect(el.textContent).toContain('¿Eliminar "Postres"?');

    const confirmBtn = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Sí',
    )!;
    confirmBtn.click();

    const req = backend.expectOne(`${API}/categorias/2`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ success: true, data: null });
    await fixture.whenStable();

    expect(deleted).toEqual([CATEGORIES[1]]);
  });
});
