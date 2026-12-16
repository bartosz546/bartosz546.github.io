import { DOCUMENT, DestroyRef, Injectable, InjectionToken, NgZone, inject, signal } from '@angular/core';
import {
  BEATS_PER_BAR,
  FIRST_BEAT_OFFSET_S,
  MAX_FLASH_HZ,
  PARTY_AUDIO_SRC,
  PARTY_BPM,
  PARTY_SECTION_MAP,
  PARTY_START_S,
} from '../config/party.config';
import { AudioFeatures } from './audio-features';
import { prefersReducedMotion } from '../utils/motion';
import { BeatInfo, TimeAnchor, extrapolateTime, reanchor } from './beat-clock';
import { BeatDriver, BeatListener } from './beat-driver';
import { DanceEvent, DanceInput, DanceListener, createInput, fallbackInput, featureInput } from './choreography';
import { DanceEngine } from './dance-engine';
import { createFlashGuard } from './dance-envelope';
import { PARTY_AUDIO_FACTORY, PartyAudio } from './party-audio';
import { PARTY_FEATURES_LOADER } from './party-features';

export type PartyStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'blocked' | 'error';

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/** Window Party Mode animates against (overridable in tests). */
export const PARTY_WINDOW = new InjectionToken<Window | null>('PARTY_WINDOW', {
  providedIn: 'root',
  factory: () => inject(DOCUMENT).defaultView,
});

/** Within this of the cue point counts as "already there" (no seek before playing). */
const START_TOLERANCE_S = 0.05;
/** Fallback delay before fetching the features where requestIdleCallback is missing. */
const FEATURES_IDLE_DELAY_MS = 1500;
/** Phones get smaller dance moves below this width (px). */
const MOBILE_MAX_WIDTH = 767;

/**
 * Party Mode state: the track (a local MP3, preloaded on page load), its pre-extracted
 * audio features (fetched once the page is idle) and the beat clock + dance engine that
 * drive the hero. Playback always starts, and loops back to, PARTY_START_S.
 */
@Injectable({ providedIn: 'root' })
export class PartyModeService {
  readonly active = signal(false);
  readonly status = signal<PartyStatus>('idle');
  /** Read once: music still plays, but no beat-synced motion. */
  readonly reducedMotion = prefersReducedMotion();
  /** Audio features for the dance; null until loaded (or if unavailable: synthetic fallback). */
  readonly features = signal<AudioFeatures | null>(null);

  private readonly audioFactory = inject(PARTY_AUDIO_FACTORY);
  private readonly win = inject(PARTY_WINDOW);
  private readonly zone = inject(NgZone);
  private readonly featuresLoader = inject(PARTY_FEATURES_LOADER);
  private readonly listeners = new Set<BeatListener>();
  private readonly danceListeners = new Set<DanceListener>();
  private featuresRequested = false;
  private featuresTimer: (() => void) | null = null;
  private disposed = false;
  private engine?: DanceEngine;
  /** Set when the visitor turns on reduced motion while the page is open. */
  private motionOff = false;
  /** Reused per frame (no allocation on the rAF path). */
  private readonly input: DanceInput = createInput();
  private danceEvent: DanceEvent | null = null;

  private session = 0;
  private preloaded = false;
  private audio: PartyAudio | null = null;
  private audioCleanups: (() => void)[] = [];
  private stage?: HTMLElement;
  private driver?: BeatDriver;
  private anchor: TimeAnchor | null = null;
  private lastReported = NaN;
  private freeStart = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.disposed = true;
      this.featuresTimer?.();
      this.featuresTimer = null;
      this.stop();
      this.detachStage();
      this.listeners.clear();
      this.danceListeners.clear();
      this.releaseAudio();
    });
  }

  /** Creates the media element and starts buffering the track. Idempotent. */
  preload(): void {
    if (this.preloaded) return;
    this.preloaded = true;
    this.scheduleFeatures();
    const audio = this.audioFactory();
    if (!audio) return;
    this.audio = audio;
    audio.preload = this.saveData() ? 'metadata' : 'auto';
    this.on(audio, 'loadedmetadata', () => {
      if (audio.currentTime < PARTY_START_S) this.seekToStart(audio);
    });
    this.on(audio, 'playing', () => {
      if (!this.active()) return;
      this.anchor = null;
      this.lastReported = NaN;
      this.status.set('playing');
    });
    this.on(audio, 'waiting', () => {
      if (!this.active() || this.status() === 'error') return;
      this.status.set('loading');
    });
    this.on(audio, 'pause', () => {
      // A pause also fires just before "ended"; a stale one may land after play() resumed.
      if (!this.active() || this.status() === 'error' || audio.ended || !audio.paused) return;
      this.status.set('paused');
    });
    this.on(audio, 'ended', () => {
      if (!this.active()) return;
      // Loop from the cue point; "playing" follows once the seek lands.
      this.status.set('loading');
      this.anchor = null;
      this.lastReported = NaN;
      this.seekToStart(audio);
      this.playGuarded(this.session);
    });
    this.on(audio, 'error', () => {
      if (!this.active()) return;
      this.fail();
    });
    audio.src = PARTY_AUDIO_SRC;
  }

  toggle(): void {
    if (this.active()) this.stop();
    else this.start();
  }

  /** Runs from the toggle's click: synchronous up to play(), so the gesture still counts. */
  start(): void {
    if (this.active()) return;
    const session = ++this.session;
    this.active.set(true);
    this.status.set('loading');
    this.ensureDriver();
    this.preload();
    const audio = this.audio;
    if (!audio) {
      this.fail();
      return;
    }
    // A media error (e.g. a network blip while preloading) sticks until the element reloads:
    // reload synchronously so play() below still runs inside the click's gesture.
    if (audio.error) this.reload(audio);
    if (audio.ended || audio.currentTime < PARTY_START_S - START_TOLERANCE_S) this.seekToStart(audio);
    this.playGuarded(session);
    // After play(): the click's user activation is spent on the media first.
    this.loadFeatures();
  }

  /** Retries playback after autoplay was refused or the music was paused. */
  resume(): void {
    const s = this.status();
    if (!this.active() || (s !== 'blocked' && s !== 'paused')) return;
    this.playGuarded(this.session);
  }

  stop(): void {
    this.session++;
    const audio = this.audio;
    if (audio) {
      try {
        audio.pause();
      } catch {
        // Nothing to pause.
      }
      this.seekToStart(audio);
    }
    this.teardownMotion();
    this.anchor = null;
    if (this.active()) this.active.set(false);
    if (this.status() !== 'idle') this.status.set('idle');
  }

  /** The hero registers the element that receives the beat markers. */
  attachStage(el: HTMLElement): void {
    if (this.stage === el) return;
    this.detachStage();
    this.stage = el;
    this.ensureDriver();
  }

  /** Stops the beat markers; with an element, only if it is the attached stage. */
  detachStage(el?: HTMLElement): void {
    if (el && el !== this.stage) return;
    this.teardownMotion();
    this.stage = undefined;
  }

  /** Subscribes to beats; returns the unsubscribe function. */
  addBeatListener(fn: BeatListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Subscribes to per-frame dance events (outside the Angular zone); returns the unsubscribe. */
  addDanceListener(fn: DanceListener): () => void {
    this.danceListeners.add(fn);
    return () => this.danceListeners.delete(fn);
  }

  /** Fetches the features once the page is idle (also kicked off by start()). */
  private scheduleFeatures(): void {
    if (this.featuresRequested || this.featuresTimer) return;
    const win = this.win as IdleWindow | null;
    const run = () => {
      this.featuresTimer = null;
      this.loadFeatures();
    };
    if (win && typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(run, { timeout: 4000 });
      this.featuresTimer = () => win.cancelIdleCallback?.(id);
    } else if (win && typeof win.setTimeout === 'function') {
      const id = win.setTimeout(run, FEATURES_IDLE_DELAY_MS);
      this.featuresTimer = () => win.clearTimeout(id);
    }
  }

  /** Runs the loader once; failures leave the synthetic fallback dance in place. */
  private loadFeatures(): void {
    if (this.featuresRequested || this.disposed) return;
    this.featuresRequested = true;
    this.featuresTimer?.();
    this.featuresTimer = null;
    let pending: Promise<AudioFeatures | null>;
    try {
      pending = this.featuresLoader();
    } catch {
      return;
    }
    Promise.resolve(pending).then(
      (f) => {
        if (f && !this.disposed) this.features.set(f);
      },
      () => {
        // Missing features: the fallback dance keeps going.
      },
    );
  }

  private teardownMotion(): void {
    this.engine?.destroy();
    this.engine = undefined;
    this.driver?.destroy();
    this.driver = undefined;
  }

  /** Dance input at song time t: sampled features, or the synthetic beat-grid fallback. */
  private danceInput(t: number): DanceInput {
    const f = this.features();
    return f
      ? featureInput(f, t, PARTY_SECTION_MAP, this.input)
      : fallbackInput(t, PARTY_BPM, FIRST_BEAT_OFFSET_S, PARTY_SECTION_MAP, undefined, this.input);
  }

  private readonly callDanceListener = (fn: DanceListener): void => fn(this.danceEvent!);

  private readonly emitDance = (e: DanceEvent): void => {
    this.danceEvent = e;
    this.danceListeners.forEach(this.callDanceListener);
  };

  /** The visitor turned on reduced motion mid-party: stop all beat-synced motion for good. */
  private readonly onReducedMotion = (): void => {
    this.motionOff = true;
    this.teardownMotion();
  };

  private readonly beatOffset = (): number => this.features()?.beatOffset ?? FIRST_BEAT_OFFSET_S;

  private readonly onFrame = (t: number | null, nowMs: number, info: BeatInfo | null): void => {
    const engine = this.engine;
    if (!engine || engine.isDestroyed) return;
    engine.frame(t, nowMs, info, t === null ? null : this.danceInput(t));
  };

  private playGuarded(session: number): void {
    const audio = this.audio;
    if (!audio) return;
    let result: Promise<void> | undefined;
    try {
      result = audio.play();
    } catch {
      if (session === this.session) this.fail();
      return;
    }
    // The "playing" event sets the status; only refusals are handled here.
    result?.then(undefined, (e: unknown) => {
      if (session !== this.session || !this.active()) return;
      const name = (e as { name?: string } | null)?.name;
      if (name === 'NotAllowedError') this.status.set('blocked');
      else if (name !== 'AbortError') this.fail();
    });
  }

  /** The track can't play: keep the show going on a free-running clock. */
  private fail(): void {
    this.freeStart = this.now();
    this.status.set('error');
    this.ensureDriver();
  }

  private reload(audio: PartyAudio): void {
    try {
      audio.load();
    } catch {
      // play() below reports the failure.
    }
  }

  private seekToStart(audio: PartyAudio): void {
    try {
      audio.currentTime = PARTY_START_S;
    } catch {
      // Some browsers refuse to seek before metadata; loadedmetadata seeks again.
    }
  }

  private on(audio: PartyAudio, type: string, fn: () => void): void {
    audio.addEventListener(type, fn);
    this.audioCleanups.push(() => audio.removeEventListener(type, fn));
  }

  /** Drops the listeners and aborts any download in progress. */
  private releaseAudio(): void {
    this.audioCleanups.forEach((fn) => fn());
    this.audioCleanups = [];
    const audio = this.audio;
    this.audio = null;
    if (!audio) return;
    try {
      audio.removeAttribute('src');
      audio.load();
    } catch {
      // Already released.
    }
  }

  private saveData(): boolean {
    const nav = this.win?.navigator as (Navigator & { connection?: { saveData?: boolean } }) | undefined;
    return nav?.connection?.saveData === true;
  }

  private ensureDriver(): void {
    const win = this.win;
    if (this.reducedMotion || this.motionOff || this.driver || !this.stage || !this.active() || !win) return;
    if (typeof win.requestAnimationFrame !== 'function') return;
    const stage = this.stage;
    // One WCAG 2.3.1 guard for every large-area light change: flare/wash/ring rises and
    // the per-bar hue switch together stay ≤ MAX_FLASH_HZ.
    const flashGuard = createFlashGuard();
    this.zone.runOutsideAngular(() => {
      this.engine = new DanceEngine({
        stage,
        win,
        mobile: () => (win.innerWidth ?? Infinity) <= MOBILE_MAX_WIDTH,
        onEvent: this.emitDance,
        flashGuard,
        onReducedMotion: this.onReducedMotion,
      });
      this.engine.init();
      this.driver = new BeatDriver({
        stage,
        win,
        bpm: PARTY_BPM,
        offset: this.beatOffset,
        perBar: BEATS_PER_BAR,
        maxFlashHz: MAX_FLASH_HZ,
        time: this.time,
        onBeat: (e) => this.listeners.forEach((fn) => fn(e)),
        onFrame: this.onFrame,
        flashGuard,
      });
      this.driver.init();
    });
  }

  /** Media clock for the driver: song time while playing, free-running after an error. */
  private readonly time = (): number | null => {
    const status = this.status();
    const now = this.now();
    // The fallback clock runs as if the song had started at the cue point.
    if (status === 'error') return PARTY_START_S + (now - this.freeStart) / 1000;
    const audio = this.audio;
    if (status !== 'playing' || !audio) return null;
    let reported: number;
    let rate = 1;
    try {
      reported = audio.currentTime;
      rate = audio.playbackRate || 1;
    } catch {
      return null;
    }
    if (!Number.isFinite(reported)) return null;
    if (reported !== this.lastReported || !this.anchor) {
      this.lastReported = reported;
      this.anchor = reanchor(this.anchor, reported, now, rate);
    }
    return extrapolateTime(this.anchor, now, rate);
  };

  private now(): number {
    const perf = this.win?.performance ?? (typeof performance !== 'undefined' ? performance : undefined);
    return perf ? perf.now() : Date.now();
  }
}
