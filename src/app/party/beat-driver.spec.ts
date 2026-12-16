import { BeatDriver, BeatEvent } from './beat-driver';
import { allowRise, createFlashGuard } from './dance-envelope';

function fakeWindow() {
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  const raf = vi.fn((cb: FrameRequestCallback) => {
    frames.set(++id, cb);
    return id;
  });
  const caf = vi.fn((n: number) => frames.delete(n));
  const win = { document, requestAnimationFrame: raf, cancelAnimationFrame: caf } as unknown as Window;
  const flush = () => {
    const cbs = [...frames.values()];
    frames.clear();
    cbs.forEach((cb) => cb(0));
  };
  return { win, frames, raf, caf, flush };
}

describe('BeatDriver', () => {
  let stage: HTMLElement;
  let t: number | null;
  let fw: ReturnType<typeof fakeWindow>;
  let events: BeatEvent[];
  let visibility: DocumentVisibilityState;
  /** Wall clock (ms) handed to the driver. */
  let clockMs: number;

  beforeEach(() => {
    stage = document.createElement('section');
    t = 0;
    fw = fakeWindow();
    events = [];
    visibility = 'visible';
    clockMs = 0;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (document as { visibilityState?: unknown }).visibilityState;
  });

  function make() {
    const d = new BeatDriver({ stage, win: fw.win, bpm: 125, time: () => t, now: () => clockMs, onBeat: (e) => events.push(e) });
    d.init();
    return d;
  }

  /** Sets the clock and runs one animation frame. */
  function at(time: number | null, wallMs?: number) {
    t = time;
    // By default wall time follows media time.
    clockMs = wallMs ?? (time === null ? clockMs : time * 1000);
    fw.flush();
  }

  it('sets --beat-s and --bpm once on init and starts a frame loop', () => {
    make();
    expect(stage.style.getPropertyValue('--beat-s')).toBe('0.48s');
    expect(stage.style.getPropertyValue('--bpm')).toBe('125');
    expect(fw.frames.size).toBe(1);
  });

  it('emits once per beat, never on frames within the same beat', () => {
    make();
    at(0);
    at(0.1);
    at(0.3);
    expect(events.length).toBe(1);
    at(0.5);
    at(0.6);
    expect(events.length).toBe(2);
    expect(events[1]).toEqual({ beatIndex: 1, beatInBar: 1, bar: 0 });
  });

  it('alternates data-beat a/b and counts data-bar-beat 0-3', () => {
    make();
    const seen: [string | null, string | null][] = [];
    for (let i = 0; i < 6; i++) {
      at(i * 0.48 + 0.01);
      seen.push([stage.getAttribute('data-beat'), stage.getAttribute('data-bar-beat')]);
    }
    expect(seen).toEqual([
      ['a', '0'],
      ['b', '1'],
      ['a', '2'],
      ['b', '3'],
      ['a', '0'],
      ['b', '1'],
    ]);
  });

  it('sets --bar-hue only when the bar changes', () => {
    make();
    const setProperty = vi.spyOn(stage.style, 'setProperty');
    for (let i = 0; i < 9; i++) at(i * 0.48 + 0.01);
    const hueCalls = setProperty.mock.calls.filter(([name]) => name === '--bar-hue');
    expect(hueCalls.map(([, v]) => v)).toEqual(['0deg', '-30deg', '-60deg']);
  });

  it('emits only the latest beat when several pass in one frame', () => {
    make();
    at(0.01);
    at(2.0);
    expect(events.map((e) => e.beatIndex)).toEqual([0, 4]);
  });

  it('marks the stage idle and emits nothing while the clock is null', () => {
    make();
    at(null);
    at(null);
    expect(events.length).toBe(0);
    expect(stage.hasAttribute('data-beat-idle')).toBe(true);
    expect(stage.hasAttribute('data-beat')).toBe(false);
    at(0.01);
    expect(stage.hasAttribute('data-beat-idle')).toBe(false);
    expect(events.length).toBe(1);
  });

  it('pauses while the tab is hidden and resumes when visible', () => {
    make();
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fw.caf).toHaveBeenCalledWith(1);
    expect(fw.frames.size).toBe(0);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fw.frames.size).toBe(1);
  });

  it('destroy cancels the loop, removes the listener and stage markers, and is idempotent', () => {
    const removeSpy = vi.spyOn(document, 'removeEventListener');
    const d = make();
    at(0.01);
    at(0.5);
    d.destroy();
    d.destroy();
    expect(fw.caf).toHaveBeenCalledTimes(1);
    expect(fw.frames.size).toBe(0);
    expect(removeSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    for (const a of ['data-beat', 'data-bar-beat', 'data-beat-idle']) expect(stage.hasAttribute(a)).toBe(false);
    for (const v of ['--beat-s', '--bpm', '--bar-hue']) expect(stage.style.getPropertyValue(v)).toBe('');
    d.init();
    expect(fw.frames.size).toBe(0);
  });

  it('flips data-beat only every Nth beat at tempos that would exceed 3 Hz', () => {
    const d = new BeatDriver({ stage, win: fw.win, bpm: 240, time: () => t, now: () => clockMs });
    d.init();
    const seen: (string | null)[] = [];
    for (let i = 0; i < 4; i++) {
      at(i * 0.25 + 0.01);
      seen.push(stage.getAttribute('data-beat'));
    }
    expect(seen).toEqual(['a', 'a', 'b', 'b']);
  });

  it('does not re-emit a beat after a small backward clock correction', () => {
    make();
    at(0.01);
    at(0.5);
    at(0.47, 600);
    at(0.55, 700);
    expect(events.map((e) => e.beatIndex)).toEqual([0, 1]);
    expect(stage.getAttribute('data-beat')).toBe('b');
  });

  it('never flips data-beat less than 333ms apart, seeks included', () => {
    make();
    const flips: number[] = [];
    const setAttr = stage.setAttribute.bind(stage);
    vi.spyOn(stage, 'setAttribute').mockImplementation((name: string, value: string) => {
      if (name === 'data-beat') flips.push(clockMs);
      setAttr(name, value);
    });
    at(0.01, 0);
    // Jittery clock: beat 1 arrives only 100ms of wall time later.
    at(0.49, 100);
    at(0.97, 480);
    at(1.45, 960);
    // Scrubbing: two seeks under 333ms apart produce exactly one flip.
    at(30, 1400);
    at(60, 1500);
    expect(events.map((e) => e.beatIndex)).toEqual([0, 2, 3, 62]);
    expect(flips).toEqual([0, 480, 960, 1400]);
    flips.slice(1).forEach((f, i) => expect(f - flips[i]).toBeGreaterThanOrEqual(1000 / 3));
  });

  it('calls onFrame on every tick with the song time (or null) and the beat position', () => {
    const frames: [number | null, number, number | null][] = [];
    const d = new BeatDriver({
      stage,
      win: fw.win,
      bpm: 125,
      time: () => t,
      now: () => clockMs,
      onFrame: (time, now, info) => frames.push([time, now, info ? info.index : null]),
    });
    d.init();
    at(0.1);
    at(0.2);
    at(null);
    at(0.5);
    expect(frames).toEqual([
      [0.1, 100, 0],
      [0.2, 200, 0],
      [null, 200, null],
      [0.5, 500, 1],
    ]);
    d.destroy();
    d.tick();
    expect(frames.length).toBe(4);
  });

  it('re-reads a function offset every tick', () => {
    let offset = 0;
    const infos: number[] = [];
    const d = new BeatDriver({
      stage,
      win: fw.win,
      bpm: 125,
      offset: () => offset,
      time: () => t,
      now: () => clockMs,
      onFrame: (_t, _n, info) => infos.push(info!.phase),
    });
    d.init();
    at(0.24);
    offset = 0.12;
    at(0.24, 300);
    expect(infos[0]).toBeCloseTo(0.5, 6);
    expect(infos[1]).toBeCloseTo(0.25, 6);
  });

  it('routes the bar-hue switch through a shared flash guard, waiting while a rise holds it', () => {
    const guard = createFlashGuard();
    const d = new BeatDriver({ stage, win: fw.win, bpm: 125, time: () => t, now: () => clockMs, flashGuard: guard });
    d.init();
    at(0.01);
    expect(stage.style.getPropertyValue('--bar-hue')).toBe('0deg');
    // A light rise takes the slot 100 ms before the next bar.
    clockMs = 1820;
    expect(allowRise(guard, 1820)).toBe(true);
    at(1.93, 1930);
    expect(stage.style.getPropertyValue('--bar-hue')).toBe('0deg');
    at(2.1, 2100);
    expect(stage.style.getPropertyValue('--bar-hue')).toBe('0deg');
    // 333 ms after the rise the hue may switch.
    at(2.16, 2160);
    expect(stage.style.getPropertyValue('--bar-hue')).toBe('-30deg');
    d.destroy();
  });

  it('lets a change coinciding with the hue switch join it (same flash)', () => {
    const guard = createFlashGuard();
    const d = new BeatDriver({ stage, win: fw.win, bpm: 125, time: () => t, now: () => clockMs, flashGuard: guard });
    d.init();
    at(1.93, 1930);
    expect(stage.style.getPropertyValue('--bar-hue')).toBe('-30deg');
    expect(allowRise(guard, 1946)).toBe(true);
    expect(allowRise(guard, 2100)).toBe(false);
    d.destroy();
  });
});
