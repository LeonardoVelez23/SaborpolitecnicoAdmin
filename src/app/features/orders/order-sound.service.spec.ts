import { TestBed } from '@angular/core/testing';
import {
  AUDIO_CONTEXT_FACTORY,
  AudioContextLike,
  ORDERS_SOUND_STORAGE_KEY,
  OrderSoundService,
} from './order-sound.service';

type FakeAudioContext = Omit<AudioContextLike, 'state' | 'resume'> & {
  state: AudioContextState;
  resume: ReturnType<typeof vi.fn<() => Promise<void>>>;
};

function fakeAudioContext(
  initialState: AudioContextState,
  resumeTo: AudioContextState,
): FakeAudioContext {
  const ctx: FakeAudioContext = {
    state: initialState,
    currentTime: 0,
    destination: {},
    resume: vi.fn(async () => {
      ctx.state = resumeTo;
    }),
    close: vi.fn(async () => {
      ctx.state = 'closed';
    }),
    createOscillator: vi.fn(() => ({
      type: 'sine' as OscillatorType,
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    })),
    createGain: vi.fn(() => ({
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    })),
  };
  return ctx;
}

describe('OrderSoundService (RF-101)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  function setup(ctx: FakeAudioContext | null) {
    TestBed.configureTestingModule({
      providers: [{ provide: AUDIO_CONTEXT_FACTORY, useValue: () => ctx }],
    });
    return TestBed.inject(OrderSoundService);
  }

  it('inicia activado por defecto y persiste el interruptor en localStorage', () => {
    const service = setup(fakeAudioContext('running', 'running'));
    expect(service.enabled()).toBe(true);

    service.toggle();
    expect(service.enabled()).toBe(false);
    expect(localStorage.getItem(ORDERS_SOUND_STORAGE_KEY)).toBe('false');

    service.toggle();
    expect(service.enabled()).toBe(true);
    expect(localStorage.getItem(ORDERS_SOUND_STORAGE_KEY)).toBe('true');
  });

  it('restaura el estado desactivado guardado en localStorage y no reproduce sonido', async () => {
    localStorage.setItem(ORDERS_SOUND_STORAGE_KEY, 'false');
    const ctx = fakeAudioContext('running', 'running');
    const service = setup(ctx);

    expect(service.enabled()).toBe(false);
    expect(await service.playNewOrder()).toBe(false);
    expect(ctx.createOscillator).not.toHaveBeenCalled();
  });

  it('reproduce un aviso corto de dos tonos con Web Audio API cuando está listo', async () => {
    const ctx = fakeAudioContext('running', 'running');
    const service = setup(ctx);

    expect(await service.playNewOrder()).toBe(true);
    expect(service.needsActivation()).toBe(false);
    expect(ctx.createOscillator).toHaveBeenCalledTimes(2);
    expect(ctx.createGain).toHaveBeenCalledTimes(2);
  });

  it('marca needsActivation si el navegador bloquea el audio y lo limpia al desbloquear', async () => {
    const ctx = fakeAudioContext('suspended', 'suspended');
    const service = setup(ctx);

    expect(await service.playNewOrder()).toBe(false);
    expect(service.needsActivation()).toBe(true);
    expect(ctx.createOscillator).not.toHaveBeenCalled();

    ctx.resume.mockImplementationOnce(async () => {
      ctx.state = 'running';
    });
    expect(await service.unlock()).toBe(true);
    expect(service.needsActivation()).toBe(false);
  });
});
