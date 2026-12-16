import { DriftEngine } from './drift-engine';

interface FakeWin {
  win: Window;
  frames: Map<number, FrameRequestCallback>;
  flush: (ts: number) => void;
}

function fakeWindow(): FakeWin {
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  const win = {
    document,
    matchMedia: undefined,
    requestAnimationFrame: (cb: FrameRequestCallback) => {
      frames.set(++id, cb);
      return id;
    },
    cancelAnimationFrame: (n: number) => frames.delete(n),
  } as unknown as Window;
  return {
    win,
    frames,
    flush: (ts) => {
      const cbs = [...frames.values()];
      frames.clear();
      cbs.forEach((cb) => cb(ts));
    },
  };
}

function setup(reducedMotion = false) {
  const field = document.createElement('div');
  Object.defineProperty(field, 'clientWidth', { value: 1280 });
  Object.defineProperty(field, 'clientHeight', { value: 740 });
  const items = [0, 1, 2].map(() => {
    const el = document.createElement('div');
    const btn = document.createElement('button');
    btn.className = 'bubble';
    el.appendChild(btn);
    Object.defineProperty(el, 'offsetWidth', { value: 160 });
    field.appendChild(el);
    return el;
  });
  document.body.appendChild(field);
  const fw = fakeWindow();
  const engine = new DriftEngine({ field, items: () => items, reducedMotion, win: fw.win, random: () => 0.5 });
  return { field, items, engine, ...fw };
}

describe('DriftEngine', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('does not start under reduced motion', () => {
    const { engine, field, frames, items } = setup(true);
    engine.init();
    expect(engine.isRunning).toBe(false);
    expect(field.hasAttribute('data-drift')).toBe(false);
    expect(frames.size).toBe(0);
    expect(items[0].style.transform).toBe('');
  });

  it('writes transforms and advances on animation frames', () => {
    const { engine, field, items, flush } = setup();
    engine.init();
    expect(engine.isRunning).toBe(true);
    expect(field.hasAttribute('data-drift')).toBe(true);
    const before = items[0].style.transform;
    expect(before).toMatch(/^translate3d\(/);
    flush(1000);
    flush(1040);
    flush(1080);
    expect(items[0].style.transform).not.toBe(before);
    engine.destroy();
    expect(field.hasAttribute('data-drift')).toBe(false);
  });

  it('pauses while a bubble is hovered and resumes on leave', () => {
    const { engine, field, items, frames } = setup();
    engine.init();
    const btn = items[1].querySelector('.bubble')!;
    btn.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(engine.isPaused).toBe(true);
    expect(frames.size).toBe(0);
    const out = new Event('pointerout', { bubbles: true });
    Object.defineProperty(out, 'relatedTarget', { value: field });
    btn.dispatchEvent(out);
    expect(engine.isPaused).toBe(false);
    expect(frames.size).toBe(1);
    engine.destroy();
  });

  it('pauses while keyboard focus is inside the field', () => {
    const { engine, items } = setup();
    engine.init();
    const btn = items[0].querySelector<HTMLElement>('.bubble')!;
    vi.spyOn(btn, 'matches').mockReturnValue(true);
    btn.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(engine.isPaused).toBe(true);
    btn.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    expect(engine.isPaused).toBe(false);
    engine.destroy();
  });

  it('pauses while the tab is hidden', () => {
    const { engine } = setup();
    engine.init();
    const spy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(engine.isPaused).toBe(true);
    spy.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(engine.isPaused).toBe(false);
    spy.mockRestore();
    engine.destroy();
  });

  it('resumes with a fresh timestamp after a pause (no jump)', () => {
    const { engine, items, flush } = setup();
    engine.init();
    flush(1000);
    flush(1016);
    engine.setPaused('dialog', true);
    const paused = items[0].style.transform;
    engine.setPaused('dialog', false);
    flush(99_000);
    expect(items[0].style.transform).toBe(paused);
    engine.destroy();
  });

  it('pinned bodies stay put; relocate moves them', () => {
    const { engine, items } = setup();
    engine.init();
    engine.pin(0, true);
    const pinned = items[0].style.transform;
    engine.step(0.05);
    expect(items[0].style.transform).toBe(pinned);
    engine.relocate(0);
    expect(items[0].style.transform).not.toBe(pinned);
    engine.destroy();
  });
});
