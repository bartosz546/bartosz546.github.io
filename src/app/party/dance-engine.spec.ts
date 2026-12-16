import { BeatInfo, beatAt } from './beat-clock';
import { DanceEvent, DanceInput, fallbackInput } from './choreography';
import { DanceEngine, DanceEngineOptions } from './dance-engine';

const BPM = 125;
const OFFSET = 0.33;
const CHORUS = [{ start: 0, kind: 'chorus' as const }];

function buildStage(withRobot = true): HTMLElement {
  const stage = document.createElement('section');
  stage.className = 'hero party';
  stage.innerHTML = `
    <div class="neon-backdrop hero-backdrop">
      <div class="aurora a-cyan"></div><div class="aurora a-violet"></div>
      <div class="grid"><div class="grid-plane"></div></div>
    </div>
    <div class="party-fx">
      <div class="pfx-flare"></div><div class="pfx-sun"></div><div class="robot-halo"></div>
      <div class="pfx-ring"></div><div class="pfx-wash"></div>
    </div>
    ${withRobot ? '<spline-viewer class="hero-scene"></spline-viewer>' : ''}
    <div class="work">
      ${[0, 1, 2, 3].map((i) => `<app-project-bubble style="transform: translate3d(${i}px, 0px, 0)"><button class="bubble"></button></app-project-bubble>`).join('')}
    </div>`;
  document.body.append(stage);
  return stage;
}

function fakeWin(): { win: Window; fire: (matches: boolean) => void; removed: () => boolean } {
  let listener: ((e: MediaQueryListEvent) => void) | null = null;
  let removed = false;
  const win = {
    matchMedia: () => ({
      matches: false,
      addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => (listener = fn),
      removeEventListener: () => (removed = true),
    }),
  } as unknown as Window;
  return { win, fire: (matches) => listener?.({ matches } as MediaQueryListEvent), removed: () => removed };
}

describe('DanceEngine', () => {
  let stage: HTMLElement;
  let fw: ReturnType<typeof fakeWin>;
  let events: DanceEvent[];

  beforeEach(() => {
    stage = buildStage();
    fw = fakeWin();
    events = [];
  });

  afterEach(() => stage.remove());

  function make(mobile = false, extra: Partial<DanceEngineOptions> = {}) {
    // The engine reuses its event object: keep copies.
    const e = new DanceEngine({
      stage,
      win: fw.win,
      mobile: () => mobile,
      onEvent: (ev) => events.push({ ...ev }),
      ...extra,
    });
    e.init();
    return e;
  }

  /** A fake arm rig recording what the engine does with it. */
  function fakeRig() {
    const rig = { alive: true, apply: vi.fn(), restore: vi.fn(() => (rig.alive = false)) };
    const attach = vi.fn(() => rig);
    return { rig, attach };
  }

  const info = (t: number): BeatInfo => beatAt(t, BPM, OFFSET);
  const inputAt = (t: number): DanceInput => fallbackInput(t, BPM, OFFSET, CHORUS);

  /** Plays song time from t0 for ms at 60 fps; returns the last wall clock. */
  function play(engine: DanceEngine, t0: number, ms: number, wall0 = 0): number {
    let wall = wall0;
    for (let d = 0; d <= ms; d += 1000 / 60) {
      wall = wall0 + d;
      const t = t0 + d / 1000;
      engine.frame(t, wall, info(t), inputAt(t));
    }
    return wall;
  }

  const bubbles = () => Array.from(stage.querySelectorAll<HTMLElement>('.bubble'));
  const hosts = () => Array.from(stage.querySelectorAll<HTMLElement>('app-project-bubble'));
  const robot = () => stage.querySelector<HTMLElement>('spline-viewer')!;
  const grid = () => stage.querySelector<HTMLElement>('.grid-plane')!;

  it('marks the stage with data-dance on init', () => {
    make();
    expect(stage.hasAttribute('data-dance')).toBe(true);
  });

  it('writes a transform on each .bubble and leaves the drifting host alone', () => {
    const e = make();
    play(e, 30, 500);
    for (const b of bubbles()) expect(b.style.transform).toMatch(/^translate3d\(.+\) scale\(.+\)$/);
    hosts().forEach((h, i) => expect(h.style.transform).toBe(`translate3d(${i}px, 0px, 0)`));
  });

  it('moves the bubbles more right after a kick than mid-beat', () => {
    const e = make();
    const kickT = OFFSET + 62 * 0.48;
    play(e, kickT - 0.3, 300);
    const y = (el: HTMLElement) => Number(/translate3d\([^,]+, (-?[\d.]+)px/.exec(el.style.transform)?.[1] ?? 0);
    e.frame(kickT + 0.19, 1000, info(kickT + 0.19), inputAt(kickT + 0.19));
    const peak = Math.abs(y(bubbles()[0]));
    e.frame(kickT + 0.45, 1260, info(kickT + 0.45), inputAt(kickT + 0.45));
    const late = Math.abs(y(bubbles()[0]));
    expect(peak).toBeGreaterThan(10);
    expect(peak).toBeGreaterThan(late * 3);
  });

  it('freezes popping/reforming bubbles at their last transform and clears hidden ones', () => {
    const e = make();
    play(e, 30, 200);
    const before = bubbles().map((b) => b.style.transform);
    hosts()[1].classList.add('is-popping');
    hosts()[2].classList.add('is-hidden');
    hosts()[3].classList.add('is-reforming');
    play(e, 30.2, 400, 300);
    expect(bubbles()[0].style.transform).not.toBe(before[0]);
    expect(bubbles()[1].style.transform).toBe(before[1]);
    expect(bubbles()[1].style.transform).not.toBe('');
    expect(bubbles()[2].style.transform).toBe('');
    expect(bubbles()[3].style.transform).toBe(before[3]);
    // Once the pop/reform is over the bubble dances again.
    hosts()[1].classList.remove('is-popping');
    play(e, 30.6, 200, 800);
    expect(bubbles()[1].style.transform).not.toBe(before[1]);
  });

  it('bobs the robot with a translate-only transform: no sway, tilt, punch or filter', () => {
    const e = make();
    const kickT = OFFSET + 64 * 0.48;
    play(e, kickT - 0.1, 110);
    const tf = robot().style.transform;
    expect(tf).toMatch(/^translate3d\(0px, [\d.]+px, 0\) rotate\(0deg\)$/);
    expect(tf).not.toContain('scale');
    const y = Number(/, ([\d.]+)px/.exec(tf)![1]);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThanOrEqual(4);
    expect(robot().style.filter).toBe('');
    expect(robot().style.scale).toBe('');
  });

  it('punches the camera on chorus kicks and drives the light layers', () => {
    const e = make();
    play(e, OFFSET + 64 * 0.48 - 0.1, 140);
    expect(Number(stage.querySelector<HTMLElement>('.neon-backdrop')!.style.scale)).toBeGreaterThan(1);
    expect(Number(stage.querySelector<HTMLElement>('.pfx-flare')!.style.opacity)).toBeGreaterThan(0);
    expect(Number(stage.querySelector<HTMLElement>('.pfx-wash')!.style.opacity)).toBeLessThanOrEqual(0.2);
    expect(Number(stage.querySelector<HTMLElement>('.aurora')!.style.scale)).toBeGreaterThanOrEqual(1);
  });

  it('advances the grid', () => {
    const e = make();
    play(e, 30, 100);
    const a = grid().style.transform;
    play(e, 30.1, 300, 120);
    expect(grid().style.transform).toMatch(/^rotateX\(70deg\) translate3d\(0, .+px, 0\)$/);
    expect(grid().style.transform).not.toBe(a);
  });

  it('eases back to rest while idle, then stops writing', () => {
    const e = make();
    const wall = play(e, 30, 500);
    const spy = vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty');
    const gridAtStop = () => grid().style.transform;
    e.frame(null, wall + 16, null, null);
    for (let i = 2; i < 300; i++) e.frame(null, wall + i * 16, null, null);
    expect(robot().style.transform).toBe('');
    for (const b of bubbles()) expect(b.style.transform).toBe('');
    // The grid keeps its scroll position (clearing it would jump it back to 0).
    expect(gridAtStop()).toMatch(/^rotateX\(70deg\) translate3d/);
    spy.mockClear();
    for (let i = 300; i < 330; i++) e.frame(null, wall + i * 16, null, null);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(stage.hasAttribute('data-dance')).toBe(true);
  });

  it('picks up a spline-viewer that loads late (on the next bar)', () => {
    stage.remove();
    stage = buildStage(false);
    const e = make();
    play(e, 30, 200);
    const viewer = document.createElement('spline-viewer');
    viewer.className = 'hero-scene';
    stage.append(viewer);
    play(e, 30.2, 2000, 300);
    expect(viewer.style.transform).not.toBe('');
  });

  it('reports kicks, hats, downbeats and levels to listeners', () => {
    const e = make();
    play(e, 30, 2000);
    expect(events.length).toBeGreaterThan(100);
    expect(events.filter((ev) => ev.kick).length).toBeGreaterThanOrEqual(4);
    expect(events.some((ev) => ev.hat)).toBe(true);
    expect(events.filter((ev) => ev.downbeat).length).toBeGreaterThanOrEqual(1);
    expect(events.every((ev) => ev.section === 'chorus' && ev.burst === 2)).toBe(true);
    expect(events.at(-1)!.energy).toBeGreaterThan(0.3);
  });

  it('destroys itself when the visitor turns on reduced motion, and reports it', () => {
    const onReducedMotion = vi.fn();
    const e = make(false, { onReducedMotion });
    play(e, 30, 200);
    fw.fire(false);
    expect(e.isDestroyed).toBe(false);
    expect(onReducedMotion).not.toHaveBeenCalled();
    fw.fire(true);
    expect(e.isDestroyed).toBe(true);
    expect(onReducedMotion).toHaveBeenCalledTimes(1);
    expect(stage.hasAttribute('data-dance')).toBe(false);
    expect(robot().style.transform).toBe('');
  });

  it('destroy removes every inline property and data-dance; idempotent', () => {
    const e = make();
    play(e, OFFSET + 64 * 0.48 - 0.05, 600);
    e.destroy();
    e.destroy();
    expect(stage.hasAttribute('data-dance')).toBe(false);
    for (const el of Array.from(stage.querySelectorAll<HTMLElement>('*'))) {
      if (el.tagName === 'APP-PROJECT-BUBBLE') continue;
      expect(el.getAttribute('style') ?? '').toBe('');
    }
    expect(fw.removed()).toBe(true);
    const n = events.length;
    e.frame(40, 9999, info(40), inputAt(40));
    expect(events.length).toBe(n);
    expect(robot().style.transform).toBe('');
  });

  describe('robot arms', () => {
    it('attaches to the viewer and applies the arm pose while playing', () => {
      const { rig, attach } = fakeRig();
      const e = make(false, { attachArms: attach });
      play(e, 30, 1000);
      expect(attach).toHaveBeenCalledWith(robot());
      expect(attach).toHaveBeenCalledTimes(1);
      expect(rig.apply).toHaveBeenCalled();
      const poses = rig.apply.mock.calls.map(([p]) => Math.max(p.left.armZ, p.right.armZ));
      expect(Math.max(...poses)).toBeGreaterThan(0.1);
    });

    it('restores the arms when the dance settles, and re-attaches when the music resumes', () => {
      const { rig, attach } = fakeRig();
      const e = make(false, { attachArms: attach });
      const wall = play(e, 30, 500);
      for (let i = 1; i < 400; i++) e.frame(null, wall + i * 16, null, null);
      expect(rig.restore).toHaveBeenCalledTimes(1);
      rig.alive = true;
      play(e, 40, 100, wall + 10000);
      expect(attach).toHaveBeenCalledTimes(2);
    });

    it('restores the arms on destroy', () => {
      const { rig, attach } = fakeRig();
      const e = make(false, { attachArms: attach });
      play(e, 30, 300);
      e.destroy();
      expect(rig.restore).toHaveBeenCalledTimes(1);
    });

    it('retries at most once a second while the scene loads, and never throws without a rig', () => {
      const attach = vi.fn(() => null);
      const e = make(false, { attachArms: attach });
      expect(() => play(e, 30, 2500)).not.toThrow();
      expect(attach.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(attach.mock.calls.length).toBeLessThanOrEqual(3);
      const plain = make();
      expect(() => play(plain, 30, 300)).not.toThrow();
    });
  });
});
