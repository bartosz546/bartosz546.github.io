import {
  NeonParticles,
  Particle,
  STREAK_LIFE,
  burstCap,
  capDpr,
  decayBoost,
  maxStreaks,
  particleCount,
  step,
  stepStreaks,
} from './neon-particles';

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

function fakeWindow() {
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  const win = {
    document,
    devicePixelRatio: 1,
    requestAnimationFrame: vi.fn((cb: FrameRequestCallback) => {
      frames.set(++id, cb);
      return id;
    }),
    cancelAnimationFrame: vi.fn((n: number) => frames.delete(n)),
  } as unknown as Window;
  return { win, frames };
}

function particle(over: Partial<Particle> = {}): Particle {
  return { x: 100, y: 50, r: 1, vy: 10, phase: 0, sway: 0.5, twinkle: 1, color: 0, ...over };
}

describe('neon particle helpers', () => {
  it('particleCount clamps to 24–90 and halves below 768px', () => {
    expect(particleCount(800, 100)).toBe(24);
    expect(particleCount(1280, 960)).toBe(77);
    expect(particleCount(4000, 3000)).toBe(90);
    expect(particleCount(375, 812)).toBe(12);
    expect(particleCount(767, 10000)).toBe(45);
  });

  it('capDpr caps at 2 on desktop and 1.5 on mobile', () => {
    expect(capDpr(3, 1280)).toBe(2);
    expect(capDpr(1, 1280)).toBe(1);
    expect(capDpr(3, 375)).toBe(1.5);
    expect(capDpr(0, 375)).toBe(1);
  });

  it('step moves particles up and wraps them to the bottom', () => {
    const ps = [particle({ y: 50, vy: 10 }), particle({ y: 0.5, vy: 10, r: 1 })];
    step(ps, 1, 800, 600);
    expect(ps[0].y).toBe(40);
    expect(ps[1].y).toBeGreaterThan(590);
    expect(ps[1].y).toBeLessThanOrEqual(602);
  });

  it('stepStreaks moves streaks and drops them after their life', () => {
    const s = [{ x: 0, y: 0, vx: 800, vy: 300, len: 150, age: 0, life: STREAK_LIFE, color: 0 }];
    let next = stepStreaks(s, 0.5);
    expect(next).toBe(s);
    expect(next.length).toBe(1);
    expect(next[0].x).toBe(400);
    next = stepStreaks(next, 0.5);
    expect(next.length).toBe(0);
  });

  it('decayBoost falls linearly to 0 over ~250ms and never below', () => {
    expect(decayBoost(1, 0.125)).toBeCloseTo(0.5);
    expect(decayBoost(1, 0.25)).toBe(0);
    expect(decayBoost(0.2, 1)).toBe(0);
    expect(decayBoost(0, 0.016)).toBe(0);
  });

  it('burstCap is 6 on desktop and 3 on mobile', () => {
    expect(burstCap(1280)).toBe(6);
    expect(burstCap(375)).toBe(3);
  });

  it('maxStreaks is 2 on desktop and 1 on mobile', () => {
    expect(maxStreaks(1280)).toBe(2);
    expect(maxStreaks(375)).toBe(1);
  });
});

describe('NeonParticles', () => {
  let canvas: HTMLCanvasElement;

  beforeEach(() => {
    canvas = document.createElement('canvas');
    document.body.appendChild(canvas);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      (() => fakeCtx()) as unknown as HTMLCanvasElement['getContext'],
    );
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ width: 800, height: 600 } as DOMRect);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('caps concurrent streaks and expires them', () => {
    const { win } = fakeWindow();
    const engine = new NeonParticles({ canvas, win, reducedMotion: false, random: () => 0.5 });
    engine.init();
    expect(engine.particles.length).toBe(30);
    expect(engine.spawnStreak()).toBe(true);
    expect(engine.spawnStreak()).toBe(true);
    expect(engine.spawnStreak()).toBe(false);
    expect(engine.streaks.length).toBe(2);
    engine.update(0.5);
    engine.update(0.5);
    expect(engine.streaks.length).toBe(0);
    engine.destroy();
  });

  it('spawns a streak on its own within a few seconds', () => {
    const { win } = fakeWindow();
    const engine = new NeonParticles({ canvas, win, reducedMotion: false, random: () => 0.5 });
    engine.init();
    for (let i = 0; i < 81; i++) engine.update(0.05);
    expect(engine.streaks.length).toBe(1);
    engine.destroy();
  });

  it('pulse raises the boost, which decays back to 0', () => {
    const { win } = fakeWindow();
    const engine = new NeonParticles({ canvas, win, reducedMotion: false, random: () => 0.5 });
    engine.init();
    engine.pulse(0.5);
    expect(engine.boost).toBe(0.5);
    engine.pulse(1);
    engine.pulse(0.3);
    expect(engine.boost).toBe(1);
    const y = engine.particles[0].y;
    engine.update(0.1);
    expect(engine.boost).toBeGreaterThan(0);
    expect(engine.boost).toBeLessThan(1);
    // Boosted motes rise faster than their base speed.
    expect(y - engine.particles[0].y).toBeGreaterThan(engine.particles[0].vy * 0.1);
    engine.update(0.2);
    expect(engine.boost).toBe(0);
    engine.destroy();
  });

  it('burst launches shooting stars up to the burst cap', () => {
    const { win } = fakeWindow();
    const engine = new NeonParticles({ canvas, win, reducedMotion: false, random: () => 0.5 });
    engine.init();
    expect(engine.burst(2)).toBe(2);
    expect(engine.burst(10)).toBe(4);
    expect(engine.streaks.length).toBe(6);
    expect(engine.burst(1)).toBe(0);
    engine.destroy();
  });

  it('setIntensity clamps to 0.5–2', () => {
    const { win } = fakeWindow();
    const engine = new NeonParticles({ canvas, win, reducedMotion: false });
    engine.init();
    engine.setIntensity(5);
    expect(engine.intensity).toBe(2);
    engine.setIntensity(0.1);
    expect(engine.intensity).toBe(0.5);
    engine.setIntensity(1.4);
    expect(engine.intensity).toBe(1.4);
    engine.destroy();
  });

  it('pulse, burst and setIntensity are no-ops under reduced motion', () => {
    const { win } = fakeWindow();
    const engine = new NeonParticles({ canvas, win, reducedMotion: true });
    engine.init();
    engine.pulse(1);
    engine.setIntensity(2);
    expect(engine.burst(3)).toBe(0);
    expect(engine.boost).toBe(0);
    expect(engine.intensity).toBe(1);
    expect(engine.streaks.length).toBe(0);
    engine.destroy();
  });

  it('destroy is idempotent and init after destroy is a no-op', () => {
    const { win, frames } = fakeWindow();
    const engine = new NeonParticles({ canvas, win, reducedMotion: false });
    engine.init();
    expect(frames.size).toBe(1);
    engine.destroy();
    engine.destroy();
    expect(win.cancelAnimationFrame).toHaveBeenCalledTimes(1);
    expect(frames.size).toBe(0);
    engine.init();
    expect(frames.size).toBe(0);
    expect(engine.isRunning).toBe(false);
  });

  it('bails silently without requestAnimationFrame', () => {
    const win = { document } as unknown as Window;
    const engine = new NeonParticles({ canvas, win, reducedMotion: false });
    expect(() => engine.init()).not.toThrow();
    expect(engine.particles.length).toBe(0);
  });
});

describe('NeonParticles observers', () => {
  let canvas: HTMLCanvasElement;
  let rect: { width: number; height: number };
  const ros: ResizeObserverCallback[] = [];

  beforeEach(() => {
    ros.length = 0;
    canvas = document.createElement('canvas');
    document.body.appendChild(canvas);
    rect = { width: 800, height: 600 };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      (() => fakeCtx()) as unknown as HTMLCanvasElement['getContext'],
    );
    vi.spyOn(canvas, 'getBoundingClientRect').mockImplementation(() => ({ ...rect }) as DOMRect);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: ResizeObserverCallback) {
          ros.push(cb);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('resizes the canvas and rescales particle positions on ResizeObserver callbacks', () => {
    const { win } = fakeWindow();
    const engine = new NeonParticles({ canvas, win, reducedMotion: false, random: () => 0.5 });
    engine.init();
    expect(canvas.width).toBe(800);
    const before = engine.particles.map((p) => ({ x: p.x, y: p.y }));
    rect = { width: 1600, height: 300 };
    ros[0]([], {} as ResizeObserver);
    expect(canvas.width).toBe(1600);
    expect(canvas.height).toBe(300);
    engine.particles.slice(0, before.length).forEach((p, i) => {
      expect(p.x).toBeCloseTo(before[i].x * 2);
      expect(p.y).toBeCloseTo(before[i].y * 0.5);
    });
    engine.destroy();
  });

  it('ignores a collapsed (0×0) size instead of squashing particles', () => {
    const { win } = fakeWindow();
    const engine = new NeonParticles({ canvas, win, reducedMotion: false, random: () => 0.5 });
    engine.init();
    const before = engine.particles.map((p) => ({ x: p.x, y: p.y }));
    rect = { width: 0, height: 0 };
    ros[0]([], {} as ResizeObserver);
    expect(canvas.width).toBe(800);
    expect(engine.particles.map((p) => ({ x: p.x, y: p.y }))).toEqual(before);
    engine.destroy();
  });

  it('redraws on resize while paused for reduced motion', () => {
    const ctx = fakeCtx();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(
      (() => ctx) as unknown as HTMLCanvasElement['getContext'],
    );
    const { win, frames } = fakeWindow();
    const mq = { matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    (win as unknown as { matchMedia: () => typeof mq }).matchMedia = () => mq;
    const engine = new NeonParticles({ canvas, win, reducedMotion: false });
    engine.init();
    expect(engine.isPaused).toBe(true);
    expect(frames.size).toBe(0);
    vi.mocked(ctx.drawImage).mockClear();
    rect = { width: 1000, height: 500 };
    ros[0]([], {} as ResizeObserver);
    expect(canvas.width).toBe(1000);
    expect(ctx.drawImage).toHaveBeenCalled();
    expect(frames.size).toBe(0);
    engine.destroy();
  });

  it('pauses when reduced motion is switched on and resumes when it is switched off', () => {
    const { win, frames } = fakeWindow();
    let listener: ((e: MediaQueryListEvent) => void) | undefined;
    const mq = {
      matches: false,
      addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => (listener = fn),
      removeEventListener: vi.fn(),
    };
    (win as unknown as { matchMedia: () => typeof mq }).matchMedia = () => mq;
    const engine = new NeonParticles({ canvas, win, reducedMotion: false });
    engine.init();
    expect(frames.size).toBe(1);
    listener!({ matches: true } as MediaQueryListEvent);
    expect(frames.size).toBe(0);
    expect(engine.isPaused).toBe(true);
    listener!({ matches: false } as MediaQueryListEvent);
    expect(frames.size).toBe(1);
    engine.destroy();
    expect(mq.removeEventListener).toHaveBeenCalledWith('change', listener);
  });
});
