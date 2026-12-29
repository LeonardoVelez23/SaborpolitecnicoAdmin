import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/api/api';
import { SessionStore } from '../../core/auth/session-store';
import { fakeJwt, staffUser } from '../../core/auth/testing';
import { CourierCashRow } from './courier-cash-api';
import { CourierCashPanel } from './courier-cash-panel';
import { rowsOfBranch, todayInEcuador, totalCash, validateCashRange } from './courier-cash-rules';

const API = 'https://api.test/api/v1';

const ROWS: CourierCashRow[] = [
  {
    repartidor: { id: 7, nombres: 'Rosa', apellidos: 'Vera' },
    sucursal_id: 1,
    cobros: 2,
    total: 17.1,
  },
  {
    repartidor: { id: 8, nombres: 'Iván', apellidos: 'Zambrano' },
    sucursal_id: 2,
    cobros: 1,
    total: 8.2,
  },
];

describe('reglas de cobros de repartidores', () => {
  it('hoy es el día de Ecuador, no el de UTC', () => {
    expect(todayInEcuador(new Date('2026-12-30T04:30:00Z'))).toBe('2026-12-29');
  });

  it('valida el rango', () => {
    expect(validateCashRange('', '2026-12-29')).toBeDefined();
    expect(validateCashRange('2026-12-30', '2026-12-29')).toBeDefined();
    expect(validateCashRange('2026-12-29', '2026-12-29')).toBeUndefined();
  });

  it('filtra por sucursal y suma exacto', () => {
    expect(rowsOfBranch(ROWS, 2)).toEqual([ROWS[1]]);
    expect(rowsOfBranch(ROWS, undefined)).toHaveLength(2);
    expect(totalCash(ROWS)).toBe(25.3);
  });
});

describe('CourierCashPanel', () => {
  let backend: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [CourierCashPanel],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    TestBed.inject(SessionStore).start(
      fakeJwt(3600),
      staffUser({ rol: 'cajero', cargo: 'cajero' }),
    );
  });

  afterEach(() => backend.verify());

  async function render() {
    const fixture = TestBed.createComponent(CourierCashPanel);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const consult = () => el.querySelector<HTMLButtonElement>('button')!.click();
    const setDate = async (id: string, value: string) => {
      const field = el.querySelector<HTMLInputElement>(`#${id}`)!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    return { fixture, el, consult, setDate };
  }

  const request = () => backend.expectOne((r) => r.url === `${API}/entregas/cobros`);
  const answer = (rows: CourierCashRow[]) => ({
    success: true,
    data: { desde: '', hasta: '', total: 0, repartidores: rows },
  });

  it('consulta hoy solo al pedirlo y muestra cada repartidor y el total', async () => {
    const { fixture, el, consult } = await render();
    backend.expectNone((r) => r.url.includes('/entregas'));
    consult();
    const req = request();
    expect(req.request.params.get('desde')).toBe(todayInEcuador());
    expect(req.request.params.get('hasta')).toBe(todayInEcuador());
    req.flush(answer(ROWS));
    await fixture.whenStable();

    expect(el.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(el.querySelector('tbody')!.textContent).toContain('Rosa Vera');
    expect(el.querySelector('tfoot')!.textContent).toMatch(/25[.,]30/);

    fixture.componentRef.setInput('branchId', 2);
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(el.querySelector('tfoot')!.textContent).toMatch(/8[.,]20/);
  });

  it('cambiar la fecha quita el resultado anterior y un rango inválido no se consulta', async () => {
    const { fixture, el, consult, setDate } = await render();
    consult();
    request().flush(answer(ROWS));
    await fixture.whenStable();

    await setDate('cobros-hasta', '2020-01-01');
    expect(el.querySelector('table')).toBeNull();
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    expect(el.querySelector('button')!.disabled).toBe(true);
  });

  it('avisa si no hay cobros y si falla la consulta', async () => {
    const { fixture, el, consult } = await render();
    consult();
    request().flush(answer([]));
    await fixture.whenStable();
    expect(el.textContent).toContain('Ningún repartidor cobró en efectivo');

    consult();
    request().flush(
      { success: false, message: 'Sin permiso' },
      { status: 403, statusText: 'Forbidden' },
    );
    await fixture.whenStable();
    expect(el.querySelector('.banner--error')).not.toBeNull();
    expect(el.textContent).not.toContain('Ningún repartidor cobró');
  });
});
