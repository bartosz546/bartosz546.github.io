export type ParticlePauseReason = 'hidden' | 'offscreen' | 'reduced';

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export interface NeonParticlesOptions {
  canvas: HTMLCanvasElement;
  /** When true a single static frame is drawn and no animation loop runs. */
  reducedMotion: boolean;
  win?: Window;
  random?: () => number;
}

export interface Particle {
  x: number;
  y: number;
  r: number;
  /** Upward speed in px/s. */
  vy: number;
  phase: number;
  /** Sway angular speed (rad/s). */
  sway: number;
  /** Twinkle angular speed (rad/s). */
  twinkle: number;
  color: number;
}

export interface Streak {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  age: number;
  life: number;
  color: number;
}

/** Cyan, violet, magenta: matches --neon-cyan / --neon-violet / --neon-magenta. */
export const NEON_COLORS = ['#3BE8FF', '#8B5CF6', '#FF4FD8'] as const;
export const MOBILE_BREAKPOINT = 768;
export const MAX_DPR = 2;
export const MAX_DPR_MOBILE = 1.5;
export const STREAK_LIFE = 0.9;
const SPRITE_SIZE = 64;
const SWAY_PX = 8;
/** Max frame delta, ms. */
const MAX_DT_MS = 50;

/** Beat boost decays from 1 to 0 in this many seconds. */
export const BOOST_DECAY_S = 0.25;
export const MIN_INTENSITY = 0.5;
export const MAX_INTENSITY = 2;

const isMobile = (w: number) => w < MOBILE_BREAKPOINT;

/** Particle count for a w×h box: one per 16000px², clamped to 24–90, halved on mobile. */
export function particleCount(w: number, h: number): number {
  const n = Math.min(90, Math.max(24, Math.round((w * h) / 16000)));
  return isMobile(w) ? Math.round(n / 2) : n;
}

/** Caps the device pixel ratio (2 on desktop, 1.5 below 768px) to bound fill cost. */
export function capDpr(dpr: number, width: number): number {
  return Math.min(dpr > 0 ? dpr : 1, isMobile(width) ? MAX_DPR_MOBILE : MAX_DPR);
}

/** Concurrent shooting-streak cap: 2 on desktop, 1 on mobile. */
export function maxStreaks(width: number): number {
  return isMobile(width) ? 1 : 2;
}

/** Concurrent streak cap while bursting on the beat: 6 on desktop, 3 on mobile. */
export function burstCap(width: number): number {
  return isMobile(width) ? 3 : 6;
}

/** Linear decay of a beat boost over BOOST_DECAY_S per unit, never below 0. */
export function decayBoost(boost: number, dt: number): number {
  return Math.max(0, boost - dt / BOOST_DECAY_S);
}

/** Moves particles upward by dt seconds and wraps them around the w×h box. */
export function step(particles: Particle[], dt: number, w: number, h: number): void {
  for (const p of particles) {
    p.y -= p.vy * dt;
    if (p.y < -p.r) p.y += h + 2 * p.r;
    if (p.x < 0) p.x += w;
    else if (p.x > w) p.x -= w;
  }
}

/** Advances streaks by dt seconds and drops the expired ones. */
export function stepStreaks(streaks: Streak[], dt: number): Streak[] {
  // Compacts in place: no per-frame allocation.
  let live = 0;
  for (const s of streaks) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.age += dt;
    if (s.age < s.life) streaks[live++] = s;
  }
  streaks.length = live;
  return streaks;
}

/**
 * Draws drifting neon motes and occasional shooting streaks on a canvas, outside
 * Angular change detection. Pauses while the tab is hidden or the canvas is offscreen.
 */
export class NeonParticles {
  private readonly canvas: HTMLCanvasElement;
  private readonly win: Window | undefined;
  private readonly random: () => number;
  private readonly paused = new Set<ParticlePauseReason>();
  private ctx: CanvasRenderingContext2D | null = null;
  private sprites: (HTMLCanvasElement | null)[] = [];
  private parts: Particle[] = [];
  private trails: Streak[] = [];
  private w = 0;
  private h = 0;
  private time = 0;
  private nextStreak = 0;
  private boostLevel = 0;
  private intensityLevel = 1;
  private rafId: number | null = null;
  private last: number | null = null;
  private started = false;
  private destroyed = false;
  private cleanups: (() => void)[] = [];

  constructor(private readonly opts: NeonParticlesOptions) {
    this.canvas = opts.canvas;
    this.win = opts.win ?? (typeof window !== 'undefined' ? window : undefined);
    this.random = opts.random ?? Math.random;
  }

  get particles(): readonly Particle[] {
    return this.parts;
  }

  get streaks(): readonly Streak[] {
    return this.trails;
  }

  get isRunning(): boolean {
    return this.rafId !== null;
  }

  get isPaused(): boolean {
    return this.paused.size > 0;
  }

  /** Current beat boost, 0–1. */
  get boost(): number {
    return this.boostLevel;
  }

  get intensity(): number {
    return this.intensityLevel;
  }

  /** Beat kick: briefly speeds up, brightens and enlarges the motes (decays in ~250ms). */
  pulse(strength: number): void {
    if (this.motionOff) return;
    const s = Math.min(1, Math.max(0, strength || 0));
    this.boostLevel = Math.max(this.boostLevel, s);
  }

  /** Fires up to n shooting stars at once (capped at burstCap). Returns how many launched. */
  burst(n: number): number {
    if (this.motionOff || !this.w || !this.h) return 0;
    let launched = 0;
    for (let i = 0; i < n; i++) {
      if (!this.spawnStreak(burstCap(this.w))) break;
      launched++;
    }
    return launched;
  }

  /** Overall motion multiplier, clamped to 0.5–2. */
  setIntensity(k: number): void {
    if (this.motionOff) return;
    this.intensityLevel = Math.min(MAX_INTENSITY, Math.max(MIN_INTENSITY, Number.isFinite(k) ? k : 1));
  }

  private get motionOff(): boolean {
    return this.destroyed || this.opts.reducedMotion || this.paused.has('reduced');
  }

  init(): void {
    if (this.destroyed || this.started) return;
    const win = this.win;
    if (!win || typeof win.requestAnimationFrame !== 'function') return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    this.started = true;
    this.ctx = ctx;
    this.sprites = NEON_COLORS.map((c) => this.makeSprite(c));
    this.resize();
    this.nextStreak = this.streakDelay();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        this.resize();
        if (this.opts.reducedMotion || this.paused.has('reduced')) this.draw();
      });
      ro.observe(this.canvas);
      this.cleanups.push(() => ro.disconnect());
    }

    if (this.opts.reducedMotion) {
      this.draw();
      return;
    }

    const doc = win.document;
    const onVisibility = () => this.setPaused('hidden', doc.visibilityState === 'hidden');
    doc.addEventListener('visibilitychange', onVisibility);
    this.cleanups.push(() => doc.removeEventListener('visibilitychange', onVisibility));
    if (doc.visibilityState === 'hidden') this.paused.add('hidden');

    // The OS setting can flip while the page is open: freeze on the current frame.
    const mq = typeof win.matchMedia === 'function' ? win.matchMedia(REDUCED_MOTION_QUERY) : null;
    if (mq && typeof mq.addEventListener === 'function') {
      const onReduce = (e: MediaQueryListEvent) => this.setPaused('reduced', e.matches);
      mq.addEventListener('change', onReduce);
      this.cleanups.push(() => mq.removeEventListener('change', onReduce));
      if (mq.matches) this.paused.add('reduced');
    }

    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (entry) this.setPaused('offscreen', !entry.isIntersecting);
      });
      io.observe(this.canvas);
      this.cleanups.push(() => io.disconnect());
    }
    this.schedule();
  }

  setPaused(reason: ParticlePauseReason, on: boolean): void {
    if (this.destroyed || this.opts.reducedMotion) return;
    if (on) this.paused.add(reason);
    else this.paused.delete(reason);
    this.schedule();
  }

  /** Advances the simulation by dt seconds (exposed for tests). */
  update(dt: number): void {
    if (!this.w || !this.h) return;
    this.time += dt;
    this.boostLevel = decayBoost(this.boostLevel, dt);
    step(this.parts, dt * this.intensityLevel * (1 + this.boostLevel * 3), this.w, this.h);
    this.trails = stepStreaks(this.trails, dt);
    this.nextStreak -= dt;
    if (this.nextStreak <= 0) {
      this.spawnStreak();
      this.nextStreak = this.streakDelay();
    }
  }

  /** Launches a diagonal streak unless the concurrent cap is reached. */
  spawnStreak(cap = maxStreaks(this.w)): boolean {
    if (this.trails.length >= cap) return false;
    const rnd = this.random;
    const speed = 700 + rnd() * 300;
    const dir = rnd() < 0.5 ? 1 : -1;
    const angle = (20 + rnd() * 15) * (Math.PI / 180);
    this.trails.push({
      x: dir > 0 ? rnd() * this.w * 0.6 : this.w * (0.4 + rnd() * 0.6),
      y: rnd() * this.h * 0.45,
      vx: Math.cos(angle) * speed * dir,
      vy: Math.sin(angle) * speed,
      len: 120 + rnd() * 100,
      age: 0,
      life: STREAK_LIFE,
      color: Math.floor(rnd() * NEON_COLORS.length) % NEON_COLORS.length,
    });
    return true;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.cancel();
    this.cleanups.forEach((fn) => fn());
    this.cleanups = [];
    this.paused.clear();
  }

  private streakDelay(): number {
    return 3 + this.random() * 2;
  }

  private makeSprite(color: string): HTMLCanvasElement | null {
    const doc = this.win?.document;
    if (!doc) return null;
    const c = doc.createElement('canvas');
    c.width = c.height = SPRITE_SIZE;
    const g = c.getContext('2d');
    if (!g) return null;
    const half = SPRITE_SIZE / 2;
    const grad = g.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.12, color);
    grad.addColorStop(0.4, color + '55');
    grad.addColorStop(1, color + '00');
    g.fillStyle = grad;
    g.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
    return c;
  }

  /** Re-measures the canvas, scales the backing store and rescales particle positions. */
  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(0, rect.width);
    const h = Math.max(0, rect.height);
    // A collapsed box (display:none, detached) would squash every particle to 0,0 for good.
    if (!w || !h) return;
    const dpr = capDpr(this.win?.devicePixelRatio || 1, w);
    const bw = Math.round(w * dpr);
    const bh = Math.round(h * dpr);
    // Reassigning the backing size clears the bitmap, so only do it on a real change.
    if (this.canvas.width !== bw) this.canvas.width = bw;
    if (this.canvas.height !== bh) this.canvas.height = bh;
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.w && this.h) {
      const sx = w / this.w;
      const sy = h / this.h;
      for (const p of this.parts) {
        p.x *= sx;
        p.y *= sy;
      }
    }
    this.w = w;
    this.h = h;
    const n = particleCount(w, h);
    if (this.parts.length > n) this.parts.length = n;
    while (this.parts.length < n) this.parts.push(this.makeParticle());
  }

  private makeParticle(): Particle {
    const rnd = this.random;
    return {
      x: rnd() * this.w,
      y: rnd() * this.h,
      r: 0.6 + rnd() * 1.6,
      vy: 6 + rnd() * 12,
      phase: rnd() * Math.PI * 2,
      sway: 0.3 + rnd() * 0.5,
      twinkle: 1 + rnd() * 2,
      color: Math.floor(rnd() * NEON_COLORS.length) % NEON_COLORS.length,
    };
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx || !this.w || !this.h) return;
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.globalCompositeOperation = 'lighter';
    const t = this.time;
    const boost = this.boostLevel;
    for (const p of this.parts) {
      const alpha = (0.35 + 0.45 * Math.sin(t * p.twinkle + p.phase)) * (1 + boost * 0.6);
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      const x = p.x + Math.sin(t * p.sway + p.phase) * SWAY_PX;
      const size = p.r * 8 * (1 + boost * 0.5);
      const sprite = this.sprites[p.color];
      if (sprite) {
        ctx.drawImage(sprite, x - size / 2, p.y - size / 2, size, size);
      } else {
        ctx.fillStyle = NEON_COLORS[p.color];
        ctx.beginPath();
        ctx.arc(x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const s of this.trails) {
      const speed = Math.hypot(s.vx, s.vy) || 1;
      const tx = s.x - (s.vx / speed) * s.len;
      const ty = s.y - (s.vy / speed) * s.len;
      const grad = ctx.createLinearGradient(tx, ty, s.x, s.y);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(1, NEON_COLORS[s.color]);
      ctx.globalAlpha = Math.max(0, 1 - s.age / s.life);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private schedule(): void {
    if (this.destroyed || this.isPaused) {
      this.cancel();
      return;
    }
    if (this.rafId !== null || !this.win) return;
    this.rafId = this.win.requestAnimationFrame(this.frame);
  }

  private cancel(): void {
    if (this.rafId !== null) this.win?.cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.last = null;
  }

  private readonly frame = (now: number): void => {
    this.rafId = null;
    if (this.destroyed || this.isPaused) return;
    const dtMs = this.last === null ? 0 : Math.min(MAX_DT_MS, Math.max(0, now - this.last));
    this.last = now;
    if (dtMs > 0) this.update(dtMs / 1000);
    this.draw();
    this.rafId = this.win!.requestAnimationFrame(this.frame);
  };
}
