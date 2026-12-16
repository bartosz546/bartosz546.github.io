import { BeatInfo, barHue, beatAt, beatDuration, flashEveryNBeats } from './beat-clock';
import { FlashGuard, allowRise } from './dance-envelope';

/** Current media time in seconds, or null while the music is not advancing. */
export type BeatTimeSource = () => number | null;

export interface BeatEvent {
  beatIndex: number;
  beatInBar: number;
  bar: number;
}

export type BeatListener = (e: BeatEvent) => void;

/** Called on every tick: song time (null while idle), wall clock ms, beat position. */
export type FrameListener = (t: number | null, nowMs: number, info: BeatInfo | null) => void;

export interface BeatDriverOptions {
  /** Element that receives data-beat / data-bar-beat / --bar-hue. */
  stage: HTMLElement;
  time: BeatTimeSource;
  bpm: number;
  /** First-beat song time (s); a function is re-read every tick (it may change). */
  offset?: number | (() => number);
  perBar?: number;
  maxFlashHz?: number;
  onBeat?: BeatListener;
  onFrame?: FrameListener;
  /**
   * Shared WCAG 2.3.1 guard for large-area light changes. The per-bar hue switch goes
   * through it (waiting a few frames if a light rise just used the slot).
   */
  flashGuard?: FlashGuard;
  win?: Window;
  /** Wall clock in ms (defaults to win.performance.now()). */
  now?: () => number;
}

export const STAGE_ATTRS = ['data-beat', 'data-bar-beat', 'data-beat-idle'] as const;
export const STAGE_VARS = ['--beat-s', '--bpm', '--bar-hue'] as const;

/**
 * Turns a media clock into beat markers on a stage element, with requestAnimationFrame
 * outside Angular change detection. Writes to the DOM only when the beat changes; every
 * tick is also handed to onFrame (the dance engine).
 */
export class BeatDriver {
  private readonly win: Window;
  private readonly stage: HTMLElement;
  private readonly flashEvery: number;
  private readonly minFlipMs: number;
  private readonly perBar: number;
  private lastFlipAt = -Infinity;
  private rafId: number | null = null;
  private lastIndex = -1;
  private lastBar = -1;
  private pendingHueBar: number | null = null;
  private idle: boolean | null = null;
  private hidden = false;
  private started = false;
  private destroyed = false;
  private cleanups: (() => void)[] = [];

  constructor(private readonly opts: BeatDriverOptions) {
    this.win = opts.win ?? window;
    this.stage = opts.stage;
    this.flashEvery = flashEveryNBeats(opts.bpm, opts.maxFlashHz ?? 3);
    this.minFlipMs = 1000 / (opts.maxFlashHz ?? 3);
    this.perBar = opts.perBar ?? 4;
  }

  get isRunning(): boolean {
    return this.rafId !== null;
  }

  init(): void {
    if (this.started || this.destroyed) return;
    const win = this.win;
    if (typeof win.requestAnimationFrame !== 'function') return;
    this.started = true;
    const style = this.stage.style;
    style.setProperty('--beat-s', `${+beatDuration(this.opts.bpm).toFixed(3)}s`);
    style.setProperty('--bpm', String(this.opts.bpm));
    const doc = win.document;
    const onVisibility = () => {
      this.hidden = doc.visibilityState === 'hidden';
      this.schedule();
    };
    doc.addEventListener('visibilitychange', onVisibility);
    this.cleanups.push(() => doc.removeEventListener('visibilitychange', onVisibility));
    this.hidden = doc.visibilityState === 'hidden';
    this.schedule();
  }

  /** Reads the clock once and updates the stage (exposed for tests). */
  tick(): void {
    if (this.destroyed) return;
    const t = this.opts.time();
    this.setIdle(t === null);
    const info = t === null ? null : beatAt(t, this.opts.bpm, this.offset(), this.perBar);
    const now = this.now();
    if (info) this.markBeat(info);
    if (this.pendingHueBar !== null) this.flushHue(now);
    if (!this.destroyed) this.opts.onFrame?.(t, now, info);
  }

  private offset(): number {
    const o = this.opts.offset;
    const v = typeof o === 'function' ? o() : o;
    return Number.isFinite(v) ? (v as number) : 0;
  }

  private markBeat(info: BeatInfo): void {
    if (info.index < 0) {
      this.lastIndex = -1;
      return;
    }
    if (info.index === this.lastIndex) return;
    const jump = Math.abs(info.index - this.lastIndex);
    const seek = this.lastIndex < 0 || jump > this.perBar;
    // A small step back is clock correction, not a new beat: never re-emit it.
    if (info.index < this.lastIndex && !seek) return;
    // WCAG 2.3.1 hard limit: flips stay at least 1000/MAX_FLASH_HZ ms apart, seeks
    // (scrubbing) included. The beat is consumed so it is not emitted late.
    const now = this.now();
    this.lastIndex = info.index;
    if (now - this.lastFlipAt < this.minFlipMs) return;
    this.lastFlipAt = now;
    // Several beats may pass in one frame (tab throttling, seek): emit only the latest.
    const stage = this.stage;
    if (info.index % this.flashEvery === 0) {
      // Alternating values let CSS swap between two identical keyframes, restarting them.
      stage.setAttribute('data-beat', (info.index / this.flashEvery) % 2 ? 'b' : 'a');
    }
    stage.setAttribute('data-bar-beat', String(info.beatInBar));
    if (info.bar !== this.lastBar) {
      this.lastBar = info.bar;
      this.pendingHueBar = info.bar;
    }
    this.opts.onBeat?.({ beatIndex: info.index, beatInBar: info.beatInBar, bar: info.bar });
  }

  /** Writes a pending bar hue once the shared flash guard allows it. */
  private flushHue(now: number): void {
    const bar = this.pendingHueBar;
    if (bar === null) return;
    const guard = this.opts.flashGuard;
    if (guard && !allowRise(guard, now, this.minFlipMs)) return;
    this.pendingHueBar = null;
    this.stage.style.setProperty('--bar-hue', `${barHue(bar)}deg`);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.cancel();
    this.cleanups.forEach((fn) => fn());
    this.cleanups = [];
    for (const a of STAGE_ATTRS) this.stage.removeAttribute(a);
    for (const v of STAGE_VARS) this.stage.style.removeProperty(v);
  }

  private now(): number {
    if (this.opts.now) return this.opts.now();
    const perf = this.win.performance ?? (typeof performance !== 'undefined' ? performance : undefined);
    return perf ? perf.now() : Date.now();
  }

  private setIdle(idle: boolean): void {
    if (idle === this.idle) return;
    this.idle = idle;
    if (idle) this.stage.setAttribute('data-beat-idle', '');
    else this.stage.removeAttribute('data-beat-idle');
  }

  private schedule(): void {
    if (this.destroyed || this.hidden) {
      this.cancel();
      return;
    }
    if (this.rafId !== null) return;
    this.rafId = this.win.requestAnimationFrame(this.frame);
  }

  private cancel(): void {
    if (this.rafId !== null) this.win.cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  private readonly frame = (): void => {
    this.rafId = null;
    if (this.destroyed || this.hidden) return;
    this.tick();
    this.rafId = this.win.requestAnimationFrame(this.frame);
  };
}
