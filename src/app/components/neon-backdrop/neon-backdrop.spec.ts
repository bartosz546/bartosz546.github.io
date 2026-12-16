import { TestBed } from '@angular/core/testing';
import { NEON_WINDOW, NeonBackdrop, particleIntensity } from './neon-backdrop';
import { NeonParticles } from './neon-particles';
import { PartyModeService } from '../../party/party-mode.service';
import { DanceEvent, DanceListener } from '../../party/choreography';

function mockMatchMedia(reduce: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('reduced-motion') ? reduce : false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

function fakeCtx(): CanvasRenderingContext2D {
  const gradient = { addColorStop: vi.fn() };
  return {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    createRadialGradient: vi.fn(() => gradient),
    createLinearGradient: vi.fn(() => gradient),
  } as unknown as CanvasRenderingContext2D;
}

/** Window stand-in handed to the engine through NEON_WINDOW; only it sees engine frames. */
function fakeWindow(dpr = 1) {
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  const raf = vi.fn((cb: FrameRequestCallback) => {
    frames.set(++id, cb);
    return id;
  });
  const caf = vi.fn((n: number) => frames.delete(n));
  const win = {
    document,
    devicePixelRatio: dpr,
    matchMedia: (q: string) => window.matchMedia(q),
    requestAnimationFrame: raf,
    cancelAnimationFrame: caf,
  } as unknown as Window;
  const flush = (ts: number) => {
    const cbs = [...frames.values()];
    frames.clear();
    cbs.forEach((cb) => cb(ts));
  };
  return { win, frames, raf, caf, flush };
}

/** Records every observer the engine creates so specs can drive them. */
class RecordingIO {
  static instances: RecordingIO[] = [];
  disconnect = vi.fn();
  observe = vi.fn();
  unobserve = vi.fn();
  takeRecords = () => [];
  constructor(public readonly callback: IntersectionObserverCallback) {
    RecordingIO.instances.push(this);
  }
}

class RecordingRO {
  static instances: RecordingRO[] = [];
  disconnect = vi.fn();
  observe = vi.fn();
  unobserve = vi.fn();
  constructor(public readonly callback: ResizeObserverCallback) {
    RecordingRO.instances.push(this);
  }
}

describe('NeonBackdrop', () => {
  let originalMatchMedia: PropertyDescriptor | undefined;
  let visibility: DocumentVisibilityState;
  let ctx: CanvasRenderingContext2D;
  let fw: ReturnType<typeof fakeWindow>;

  beforeEach(() => {
    originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    mockMatchMedia(false);
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    RecordingIO.instances = [];
    RecordingRO.instances = [];
    vi.stubGlobal('IntersectionObserver', RecordingIO);
    vi.stubGlobal('ResizeObserver', RecordingRO);
    ctx = fakeCtx();
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800,
      height: 600,
    } as DOMRect);
    fw = fakeWindow();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete (document as { visibilityState?: unknown }).visibilityState;
    if (originalMatchMedia) Object.defineProperty(window, 'matchMedia', originalMatchMedia);
    else delete (window as { matchMedia?: unknown }).matchMedia;
  });

  function withContext(): void {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      (() => ctx) as unknown as HTMLCanvasElement['getContext'],
    );
  }

  async function render() {
    await TestBed.configureTestingModule({
      imports: [NeonBackdrop],
      providers: [{ provide: NEON_WINDOW, useValue: fw.win }],
    }).compileComponents();
    const fixture = TestBed.createComponent(NeonBackdrop);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, canvas: el.querySelector('canvas.particles') as HTMLCanvasElement };
  }

  it('renders every decorative layer and is hidden from assistive tech', async () => {
    const { el, canvas } = await render();
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.classList.contains('neon-backdrop')).toBe(true);
    expect(el.hasAttribute('data-static')).toBe(false);
    expect(canvas).toBeTruthy();
    expect(el.querySelectorAll('.aurora').length).toBe(3);
    for (const sel of ['.grid-plane', '.horizon', '.scanlines', '.sheen', '.vignette']) {
      expect(el.querySelector(sel)).toBeTruthy();
    }
  });

  it('does not throw or animate when no 2D context is available', async () => {
    await expect(render()).resolves.toBeTruthy();
    expect(fw.raf).not.toHaveBeenCalled();
  });

  it('starts a requestAnimationFrame loop with a context and motion allowed', async () => {
    withContext();
    await render();
    expect(fw.frames.size).toBe(1);
    fw.flush(1000);
    fw.flush(1016);
    expect(fw.raf).toHaveBeenCalledTimes(3);
    expect(fw.frames.size).toBe(1);
    expect(ctx.drawImage).toHaveBeenCalled();
  });

  it('sizes the backing store with a capped device pixel ratio', async () => {
    fw = fakeWindow(3);
    withContext();
    const { canvas } = await render();
    expect(canvas.width).toBe(1600);
    expect(canvas.height).toBe(1200);
    expect(ctx.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
  });

  it('pauses while the tab is hidden and resumes when visible', async () => {
    withContext();
    await render();
    expect(fw.frames.size).toBe(1);
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fw.caf).toHaveBeenCalledWith(1);
    expect(fw.frames.size).toBe(0);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fw.frames.size).toBe(1);
  });

  it('pauses while offscreen and resumes when intersecting', async () => {
    withContext();
    const { canvas } = await render();
    const io = RecordingIO.instances[0];
    expect(io.observe).toHaveBeenCalledWith(canvas);
    const fire = (isIntersecting: boolean) =>
      io.callback(
        [{ target: canvas, isIntersecting } as unknown as IntersectionObserverEntry],
        io as unknown as IntersectionObserver,
      );
    fire(false);
    expect(fw.caf).toHaveBeenCalledWith(1);
    expect(fw.frames.size).toBe(0);
    fire(true);
    expect(fw.frames.size).toBe(1);
  });

  it('does not schedule a second loop when resumed while already running', async () => {
    withContext();
    const { canvas } = await render();
    const io = RecordingIO.instances[0];
    io.callback(
      [{ target: canvas, isIntersecting: true } as unknown as IntersectionObserverEntry],
      io as unknown as IntersectionObserver,
    );
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fw.raf).toHaveBeenCalledTimes(1);
    expect(fw.frames.size).toBe(1);
  });

  it('draws one static frame under reduced motion and never animates', async () => {
    mockMatchMedia(true);
    withContext();
    const addSpy = vi.spyOn(document, 'addEventListener');
    const { el } = await render();
    expect(el.hasAttribute('data-static')).toBe(true);
    expect(ctx.drawImage).toHaveBeenCalled();
    expect(fw.raf).not.toHaveBeenCalled();
    expect(RecordingIO.instances.length).toBe(0);
    expect(addSpy).not.toHaveBeenCalledWith('visibilitychange', expect.anything());
  });

  it('cleans up the loop, observers and listeners on destroy', async () => {
    withContext();
    const removeSpy = vi.spyOn(document, 'removeEventListener');
    const { fixture } = await render();
    fixture.destroy();
    expect(fw.caf).toHaveBeenCalledWith(1);
    expect(fw.frames.size).toBe(0);
    expect(RecordingIO.instances[0].disconnect).toHaveBeenCalled();
    expect(RecordingRO.instances[0].disconnect).toHaveBeenCalled();
    expect(removeSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  });

  it('maps dance frames to intensity, pulses and bursts, unsubscribing on destroy', async () => {
    withContext();
    const listeners = new Set<DanceListener>();
    const party = {
      addDanceListener: vi.fn((fn: DanceListener) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      }),
    };
    TestBed.overrideProvider(PartyModeService, { useValue: party });
    const setIntensity = vi.spyOn(NeonParticles.prototype, 'setIntensity');
    const pulse = vi.spyOn(NeonParticles.prototype, 'pulse');
    const burst = vi.spyOn(NeonParticles.prototype, 'burst');
    const { fixture } = await render();
    expect(party.addDanceListener).toHaveBeenCalledTimes(1);
    const base: DanceEvent = {
      kick: false,
      hat: false,
      downbeat: false,
      section: 'verse',
      bass: 0.5,
      mid: 0.5,
      high: 0.5,
      energy: 0.4,
      burst: 0,
      t: 30,
      beatS: 0.48,
    };
    const emit = (e: Partial<DanceEvent>) => listeners.forEach((fn) => fn({ ...base, ...e }));

    emit({});
    expect(setIntensity).toHaveBeenLastCalledWith(particleIntensity(0.4));
    expect(particleIntensity(0.4)).toBeCloseTo(0.7 + 1.1 * 0.4, 10);
    expect(pulse).not.toHaveBeenCalled();

    emit({ kick: true, bass: 1 });
    expect(pulse).toHaveBeenLastCalledWith(1);
    emit({ hat: true, high: 0.5 });
    expect(pulse).toHaveBeenLastCalledWith(0.5);

    emit({ downbeat: true, burst: 2 });
    expect(burst).toHaveBeenLastCalledWith(2);
    burst.mockClear();
    emit({ downbeat: true, burst: 0 });
    expect(burst).not.toHaveBeenCalled();

    // Chorus: bright hats fire one star, at most once per two beats.
    emit({ section: 'chorus', hat: true, high: 0.9, t: 40 });
    emit({ section: 'chorus', hat: true, high: 0.9, t: 40.5 });
    expect(burst).toHaveBeenCalledTimes(1);
    expect(burst).toHaveBeenLastCalledWith(1);
    emit({ section: 'chorus', hat: true, high: 0.9, t: 40.97 });
    expect(burst).toHaveBeenCalledTimes(2);
    emit({ section: 'chorus', hat: true, high: 0.5, t: 50 });
    emit({ section: 'verse', hat: true, high: 0.9, t: 60 });
    expect(burst).toHaveBeenCalledTimes(2);

    fixture.destroy();
    expect(listeners.size).toBe(0);
  });
});
