import {
  Body,
  Ellipse,
  FieldRect,
  CRUISE_SPEED,
  WANDER_ACCEL,
  applyBounds,
  findFreeSpot,
  homeSlots,
  repelEllipse,
  repelPair,
  stepBody,
  torsoEllipse,
  wander,
} from './bubble-physics';

export type PauseReason = 'hover' | 'focus' | 'dialog' | 'offscreen' | 'hidden';

export interface DriftEngineOptions {
  /** The field box; bubble coordinates are relative to it. */
  field: HTMLElement;
  /** Bubble host elements, in home-slot order. */
  items: () => readonly HTMLElement[];
  /** When true the engine never starts. */
  reducedMotion: boolean;
  /** Drift only runs while this media query matches. */
  query?: string;
  win?: Window;
  random?: () => number;
}

/** Selector of the interactive bubble inside each host. */
const BUBBLE_SELECTOR = '.bubble';
const MAX_DT = 0.05;

interface Slot {
  el: HTMLElement;
  body: Body | null;
}

/**
 * Drives the bubbles with requestAnimationFrame outside Angular change detection,
 * writing transforms straight to the host elements.
 */
export class DriftEngine {
  private readonly field: HTMLElement;
  private readonly win: Window;
  private readonly random: () => number;
  private readonly paused = new Set<PauseReason>();
  private slots: Slot[] = [];
  private rect: FieldRect = { w: 0, h: 0 };
  private ellipse: Ellipse = { cx: 0, cy: 0, rx: 0, ry: 0 };
  private rafId: number | null = null;
  private lastTs: number | null = null;
  private time = 0;
  private running = false;
  private destroyed = false;
  private cleanups: (() => void)[] = [];

  constructor(private readonly opts: DriftEngineOptions) {
    this.field = opts.field;
    this.win = opts.win ?? window;
    this.random = opts.random ?? Math.random;
  }

  get isRunning(): boolean {
    return this.running;
  }

  get isPaused(): boolean {
    return this.paused.size > 0;
  }

  get bodies(): readonly (Body | null)[] {
    return this.slots.map((s) => s.body);
  }

  /** Attaches listeners and starts drifting (no-op under reduced motion). */
  init(): void {
    if (this.opts.reducedMotion || this.destroyed || this.cleanups.length) return;
    const win = this.win;
    if (typeof win.requestAnimationFrame !== 'function') return;
    const doc = win.document;
    const mq = this.opts.query && typeof win.matchMedia === 'function' ? win.matchMedia(this.opts.query) : null;
    const sync = () => (!mq || mq.matches ? this.start() : this.stop());
    if (mq) this.listen(mq, 'change', sync);

    this.listen(this.field, 'pointerover', (e) => {
      if (this.isBubbleTarget(e.target)) this.setPaused('hover', true);
    });
    this.listen(this.field, 'pointerout', (e) => {
      if (!this.isBubbleTarget((e as PointerEvent).relatedTarget)) this.setPaused('hover', false);
    });
    this.listen(this.field, 'focusin', (e) => {
      this.setPaused('focus', isFocusVisible(e.target));
    });
    this.listen(this.field, 'focusout', (e) => {
      const next = (e as FocusEvent).relatedTarget as Node | null;
      if (!next || !this.field.contains(next)) this.setPaused('focus', false);
    });
    this.listen(doc, 'visibilitychange', () => this.setPaused('hidden', doc.visibilityState === 'hidden'));
    this.setPaused('hidden', doc.visibilityState === 'hidden');

    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (entry) this.setPaused('offscreen', !entry.isIntersecting);
      });
      io.observe(this.field);
      this.cleanups.push(() => io.disconnect());
    }
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => this.running && this.measure());
      ro.observe(this.field);
      this.cleanups.push(() => ro.disconnect());
    }
    sync();
  }

  setPaused(reason: PauseReason, on: boolean): void {
    if (on) this.paused.add(reason);
    else this.paused.delete(reason);
    this.schedule();
  }

  /** Pins/unpins the body of item i (pinned bodies stay put). */
  pin(i: number, on: boolean): void {
    const b = this.slots[i]?.body;
    if (b) b.pinned = on;
  }

  /** Moves item i to the freest spot in the field and gives it a fresh heading. */
  relocate(i: number): void {
    const slot = this.slots[i];
    const b = slot?.body;
    if (!b) return;
    const others = this.slots.filter((s, j) => j !== i && s.body).map((s) => s.body!);
    const spot = findFreeSpot(others, this.rect, this.ellipse, b.r, this.random);
    b.x = spot.x;
    b.y = spot.y;
    const a = this.random() * Math.PI * 2;
    b.vx = Math.cos(a) * CRUISE_SPEED;
    b.vy = Math.sin(a) * CRUISE_SPEED;
    this.write(slot);
  }

  /** Advances the simulation by dt seconds (exposed for tests). */
  step(dt: number): void {
    this.time += dt;
    const active = this.slots.filter((s) => s.body).map((s) => s.body!);
    const acc = active.map((b) => {
      const w = wander(this.time, b.phase);
      const bounds = applyBounds(b, this.rect);
      const ell = repelEllipse(b, this.ellipse);
      return { x: w.x * WANDER_ACCEL + bounds.x + ell.x, y: w.y * WANDER_ACCEL + bounds.y + ell.y };
    });
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const [fa, fb] = repelPair(active[i], active[j]);
        acc[i].x += fa.x;
        acc[i].y += fa.y;
        acc[j].x += fb.x;
        acc[j].y += fb.y;
      }
    }
    active.forEach((b, i) => stepBody(b, acc[i], dt));
    for (const s of this.slots) this.write(s);
  }

  destroy(): void {
    this.destroyed = true;
    this.stop();
    this.cleanups.forEach((fn) => fn());
    this.cleanups = [];
  }

  private start(): void {
    if (this.running || this.destroyed) return;
    this.running = true;
    this.slots = this.opts.items().map((el) => ({ el, body: null }));
    this.measure();
    this.field.setAttribute('data-drift', '');
    this.schedule();
  }

  /** Stops drifting and hands positioning back to CSS. */
  private stop(): void {
    if (this.rafId !== null) this.win.cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.lastTs = null;
    if (!this.running) return;
    this.running = false;
    this.field.removeAttribute('data-drift');
    for (const s of this.slots) s.el.style.transform = '';
    this.slots = [];
  }

  /** Re-reads field and bubble sizes; rescales existing positions proportionally. */
  private measure(): void {
    const w = this.field.clientWidth;
    const h = this.field.clientHeight;
    const prev = this.rect;
    const homes = homeSlots(w, h);
    this.rect = { w, h };
    this.ellipse = torsoEllipse(w, h);
    this.slots.forEach((s, i) => {
      const d = s.el.offsetWidth;
      if (!d) {
        s.body = null;
        s.el.style.transform = '';
        return;
      }
      const r = d / 2;
      if (s.body && prev.w && prev.h) {
        s.body.x *= w / prev.w;
        s.body.y *= h / prev.h;
        s.body.r = r;
      } else if (!s.body) {
        const home = homes[i % homes.length];
        const a = this.random() * Math.PI * 2;
        s.body = {
          x: home.x,
          y: home.y,
          vx: Math.cos(a) * CRUISE_SPEED,
          vy: Math.sin(a) * CRUISE_SPEED,
          r,
          phase: i * 2.399 + this.random(),
          pinned: false,
        };
      } else {
        s.body.r = r;
      }
      applyBounds(s.body, this.rect);
      this.write(s);
    });
  }

  private write(s: Slot): void {
    const b = s.body;
    if (!b) return;
    s.el.style.transform = `translate3d(${(b.x - b.r).toFixed(2)}px, ${(b.y - b.r).toFixed(2)}px, 0)`;
  }

  private schedule(): void {
    if (!this.running || this.isPaused) {
      if (this.rafId !== null) this.win.cancelAnimationFrame(this.rafId);
      this.rafId = null;
      this.lastTs = null;
      return;
    }
    if (this.rafId !== null) return;
    this.rafId = this.win.requestAnimationFrame(this.frame);
  }

  private readonly frame = (ts: number): void => {
    this.rafId = null;
    if (!this.running || this.isPaused) return;
    const dt = this.lastTs === null ? 0 : Math.min(MAX_DT, Math.max(0, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    if (dt > 0) this.step(dt);
    this.rafId = this.win.requestAnimationFrame(this.frame);
  };

  private isBubbleTarget(t: EventTarget | null): boolean {
    return t instanceof Element && !!t.closest(BUBBLE_SELECTOR) && this.field.contains(t);
  }

  private listen(target: EventTarget, type: string, fn: (e: Event) => void): void {
    target.addEventListener(type, fn);
    this.cleanups.push(() => target.removeEventListener(type, fn));
  }
}

/** Keyboard focus pauses drift; a mouse click that focuses a bubble does not. */
function isFocusVisible(t: EventTarget | null): boolean {
  if (!(t instanceof Element)) return false;
  try {
    return t.matches(':focus-visible');
  } catch {
    return true;
  }
}
