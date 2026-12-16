import { TestBed } from '@angular/core/testing';
import type { Mock } from 'vitest';
import { FIRST_BEAT_OFFSET_S, PARTY_AUDIO_SRC, PARTY_BPM, PARTY_START_S } from '../config/party.config';
import { AudioFeatures } from './audio-features';
import { DanceEvent } from './choreography';
import { PARTY_AUDIO_FACTORY, PartyAudio } from './party-audio';
import { PARTY_FEATURES_LOADER, PartyFeaturesLoader } from './party-features';
import { PARTY_WINDOW, PartyModeService } from './party-mode.service';

/** Stands in for an <audio> element; play() returns a promise the spec settles. */
class FakeAudio extends EventTarget {
  src = '';
  preload = '';
  currentTime = 0;
  paused = true;
  ended = false;
  readyState = 0;
  playbackRate = 1;
  error: MediaError | null = null;
  resolvePlay?: () => void;
  rejectPlay?: (e: unknown) => void;
  play = vi.fn(() => {
    this.paused = false;
    return new Promise<void>((res, rej) => {
      this.resolvePlay = res;
      this.rejectPlay = rej;
    });
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
  load = vi.fn();
  removeAttribute = vi.fn();

  emit(type: string): void {
    this.dispatchEvent(new Event(type));
  }

  /** Rejects the pending play() with a DOMException of the given name. */
  refuse(name: string): void {
    this.paused = true;
    this.rejectPlay?.(new DOMException('refused', name));
  }
}

function mockMatchMedia(reduce: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('reduced-motion') ? reduce : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

function fakeWindow() {
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  const clock = { now: 0 };
  const idle: (() => void)[] = [];
  const win = {
    requestIdleCallback: vi.fn((cb: () => void) => idle.push(cb)),
    cancelIdleCallback: vi.fn(),
    document,
    location: { origin: 'http://localhost:4300' },
    performance: { now: () => clock.now },
    requestAnimationFrame: vi.fn((cb: FrameRequestCallback) => {
      frames.set(++id, cb);
      return id;
    }),
    cancelAnimationFrame: vi.fn((n: number) => frames.delete(n)),
  } as unknown as Window;
  /** Advances the clock to ms and runs one frame. */
  const frameAt = (ms: number) => {
    clock.now = ms;
    const cbs = [...frames.values()];
    frames.clear();
    cbs.forEach((cb) => cb(ms));
  };
  /** Runs pending idle callbacks. */
  const runIdle = () => idle.splice(0).forEach((cb) => cb());
  return { win, frames, clock, frameAt, idle, runIdle };
}

/** Beat index at song time t on the fallback grid. */
function beatOf(t: number, offset = FIRST_BEAT_OFFSET_S): number {
  return Math.floor((t - offset) / (60 / PARTY_BPM) + 1e-9);
}

function features(beatOffset: number): AudioFeatures {
  const frames = 240 * 50;
  return {
    version: 1,
    duration: 240,
    fps: 50,
    bpm: PARTY_BPM,
    beatOffset,
    bass: new Uint8Array(frames),
    mid: new Uint8Array(frames),
    high: new Uint8Array(frames),
    rms: new Uint8Array(frames).fill(200),
    kicks: [],
    hats: [],
    sections: [{ start: 0, kind: 'chorus' }],
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe('PartyModeService', () => {
  let originalMatchMedia: PropertyDescriptor | undefined;
  let fw: ReturnType<typeof fakeWindow>;
  let fake: FakeAudio;
  let factory: Mock<() => PartyAudio | null>;
  let stage: HTMLElement;

  function setup(opts: { defaultFactory?: boolean; loader?: PartyFeaturesLoader } = {}) {
    TestBed.configureTestingModule({
      providers: [
        ...(opts.defaultFactory ? [] : [{ provide: PARTY_AUDIO_FACTORY, useValue: factory }]),
        ...(opts.loader ? [{ provide: PARTY_FEATURES_LOADER, useValue: opts.loader }] : []),
        { provide: PARTY_WINDOW, useValue: fw.win },
      ],
    });
    return TestBed.inject(PartyModeService);
  }

  beforeEach(() => {
    originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    mockMatchMedia(false);
    fw = fakeWindow();
    fake = new FakeAudio();
    vi.spyOn(fake, 'addEventListener');
    vi.spyOn(fake, 'removeEventListener');
    factory = vi.fn(() => fake as unknown as PartyAudio);
    stage = document.createElement('section');
    document.body.append(stage);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    stage.remove();
    if (originalMatchMedia) Object.defineProperty(window, 'matchMedia', originalMatchMedia);
    else delete (window as { matchMedia?: unknown }).matchMedia;
  });

  /** Attaches the stage, starts, and reports the track as playing. */
  function startPlaying(party: PartyModeService) {
    party.attachStage(stage);
    party.start();
    fake.emit('playing');
    return fake;
  }

  it('creates no media with the default factory; start() falls back to "error"', () => {
    const party = setup({ defaultFactory: true });
    party.preload();
    party.start();
    expect(party.active()).toBe(true);
    expect(party.status()).toBe('error');
  });

  it('preload() creates the element once, preloading the track', () => {
    const party = setup();
    expect(factory).not.toHaveBeenCalled();
    party.preload();
    party.preload();
    expect(factory).toHaveBeenCalledTimes(1);
    expect(fake.preload).toBe('auto');
    expect(fake.src.endsWith('audio/shooting-stars.mp3')).toBe(true);
    expect(PARTY_AUDIO_SRC).toBe('audio/shooting-stars.mp3');
    expect(fake.play).not.toHaveBeenCalled();
    expect(party.active()).toBe(false);
    expect(party.status()).toBe('idle');
  });

  it('preloads only metadata when the visitor asked to save data', () => {
    (fw.win as unknown as { navigator: unknown }).navigator = { connection: { saveData: true } };
    const party = setup();
    party.preload();
    expect(fake.preload).toBe('metadata');
  });

  it('seeks to the cue point once metadata has loaded', () => {
    const party = setup();
    party.preload();
    fake.emit('loadedmetadata');
    expect(fake.currentTime).toBe(PARTY_START_S);
  });

  it('start() preloads lazily and calls play() synchronously from the cue point', () => {
    const party = setup();
    party.start();
    expect(factory).toHaveBeenCalledTimes(1);
    expect(fake.play).toHaveBeenCalledTimes(1);
    expect(fake.currentTime).toBe(PARTY_START_S);
    expect(party.status()).toBe('loading');
  });

  it('does not seek when already at the cue point', () => {
    const party = setup();
    party.preload();
    fake.currentTime = PARTY_START_S + 0.03;
    party.start();
    expect(fake.currentTime).toBe(PARTY_START_S + 0.03);
  });

  it('seeks when just short of a fractional cue point', () => {
    const party = setup();
    party.preload();
    fake.currentTime = Math.floor(PARTY_START_S);
    party.start();
    expect(fake.currentTime).toBe(PARTY_START_S);
  });

  it('reports "blocked" on NotAllowedError; resume() plays again', async () => {
    const party = setup();
    party.start();
    fake.refuse('NotAllowedError');
    await settle();
    expect(party.status()).toBe('blocked');
    party.resume();
    expect(fake.play).toHaveBeenCalledTimes(2);
    fake.emit('playing');
    expect(party.status()).toBe('playing');
  });

  it('resume() does nothing unless blocked or paused', () => {
    const party = setup();
    party.resume();
    party.start();
    party.resume();
    expect(fake.play).toHaveBeenCalledTimes(1);
  });

  it('falls back to a free-running clock from the cue point when play() is rejected', async () => {
    const party = setup();
    party.attachStage(stage);
    party.start();
    const beats: number[] = [];
    party.addBeatListener((e) => beats.push(e.beatIndex));
    fw.clock.now = 1000;
    fake.refuse('NotSupportedError');
    await settle();
    expect(party.status()).toBe('error');
    expect(party.active()).toBe(true);
    fw.frameAt(1001);
    fw.frameAt(1500);
    fw.frameAt(2000);
    const b0 = beatOf(PARTY_START_S + 0.001);
    expect(beats).toEqual([b0, beatOf(PARTY_START_S + 0.5), beatOf(PARTY_START_S + 1)]);
    expect(new Set(beats).size).toBe(3);
  });

  it('falls back to the free-running clock on a media error event', () => {
    const party = setup();
    startPlaying(party);
    const beats: number[] = [];
    party.addBeatListener((e) => beats.push(e.beatIndex));
    fake.emit('error');
    expect(party.status()).toBe('error');
    fw.frameAt(fw.clock.now + 1);
    fw.frameAt(fw.clock.now + 480);
    expect(beats).toEqual([beatOf(PARTY_START_S + 0.001), beatOf(PARTY_START_S + 0.481)]);
    expect(beats[1]).toBe(beats[0] + 1);
  });

  it('treats a synchronous play() throw as a failure', () => {
    const party = setup();
    fake.play.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    party.start();
    expect(party.status()).toBe('error');
  });

  it('tracks playing, waiting and pause; ignores the pause that precedes "ended"', () => {
    const party = setup();
    party.start();
    fake.emit('playing');
    expect(party.status()).toBe('playing');
    fake.emit('waiting');
    expect(party.status()).toBe('loading');
    fake.emit('playing');
    fake.paused = true;
    fake.emit('pause');
    expect(party.status()).toBe('paused');
    fake.emit('playing');
    fake.ended = true;
    fake.emit('pause');
    expect(party.status()).toBe('playing');
  });

  it('loops from the cue point when the track ends', () => {
    const party = setup();
    startPlaying(party);
    fake.currentTime = 215;
    fake.ended = true;
    fake.paused = true;
    fake.emit('ended');
    expect(fake.currentTime).toBe(PARTY_START_S);
    expect(fake.play).toHaveBeenCalledTimes(2);
    expect(party.status()).toBe('loading');
    fake.ended = false;
    fake.emit('playing');
    expect(party.status()).toBe('playing');
  });

  it('stop() pauses, rewinds to the cue point, clears the stage and ignores later events', () => {
    const party = setup();
    startPlaying(party);
    fw.frameAt(16);
    expect(stage.style.getPropertyValue('--beat-s')).toBe('0.48s');
    fake.currentTime = 80;
    party.stop();
    expect(fake.pause).toHaveBeenCalled();
    expect(fake.currentTime).toBe(PARTY_START_S);
    expect(party.active()).toBe(false);
    expect(party.status()).toBe('idle');
    expect(fw.frames.size).toBe(0);
    for (const a of ['data-beat', 'data-bar-beat', 'data-beat-idle']) expect(stage.hasAttribute(a)).toBe(false);
    expect(stage.style.getPropertyValue('--beat-s')).toBe('');
    fake.emit('pause');
    fake.emit('playing');
    expect(party.status()).toBe('idle');
  });

  it('ignores an AbortError from a play() interrupted by stop()', async () => {
    const party = setup();
    party.start();
    party.stop();
    fake.refuse('AbortError');
    await settle();
    expect(party.status()).toBe('idle');
  });

  it('ignores a stale refusal from an earlier session', async () => {
    const party = setup();
    party.start();
    const stale = fake.rejectPlay!;
    party.stop();
    party.start();
    stale(new DOMException('refused', 'NotAllowedError'));
    await settle();
    expect(party.status()).toBe('loading');
  });

  it('phase-locks beats to the media time while playing and idles while paused', () => {
    const party = setup();
    party.attachStage(stage);
    party.start();
    const beats: number[] = [];
    party.addBeatListener((e) => beats.push(e.beatIndex));
    fw.frameAt(0);
    expect(stage.hasAttribute('data-beat-idle')).toBe(true);
    fake.emit('playing');
    fw.frameAt(16);
    expect(stage.hasAttribute('data-beat-idle')).toBe(false);
    const b0 = beatOf(PARTY_START_S);
    const parity = (b: number) => (b % 2 ? 'b' : 'a');
    expect(beats).toEqual([b0]);
    expect(stage.getAttribute('data-beat')).toBe(parity(b0));
    fake.currentTime = PARTY_START_S + 0.5;
    fw.frameAt(516);
    expect(beats).toEqual([b0, b0 + 1]);
    expect(stage.getAttribute('data-beat')).toBe(parity(b0 + 1));
    fake.paused = true;
    fake.emit('pause');
    fw.frameAt(1500);
    expect(stage.hasAttribute('data-beat-idle')).toBe(true);
    expect(beats).toEqual([b0, b0 + 1]);
  });

  it('extrapolates between identical currentTime readings', () => {
    const party = setup();
    startPlaying(party);
    const beats: number[] = [];
    party.addBeatListener((e) => beats.push(e.beatIndex));
    fw.frameAt(16);
    // Still reports the cue point, but 500ms of wall time have passed.
    fw.frameAt(516);
    expect(beats).toEqual([beatOf(PARTY_START_S), beatOf(PARTY_START_S) + 1]);
  });

  it('under reduced motion plays the music but never starts the beat driver', () => {
    mockMatchMedia(true);
    const party = setup();
    expect(party.reducedMotion).toBe(true);
    startPlaying(party);
    expect(fake.play).toHaveBeenCalledTimes(1);
    expect(party.status()).toBe('playing');
    expect(fw.win.requestAnimationFrame).not.toHaveBeenCalled();
    expect(stage.hasAttribute('data-beat')).toBe(false);
  });

  it('addBeatListener returns an unsubscribe function', () => {
    const party = setup();
    startPlaying(party);
    const fn = vi.fn();
    const off = party.addBeatListener(fn);
    fw.frameAt(16);
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    fw.frameAt(516);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('pauses, removes every listener and releases the media when its injector is destroyed', () => {
    const party = setup();
    startPlaying(party);
    const added = vi.mocked(fake.addEventListener).mock.calls.map(([type, fn]) => [type, fn] as const);
    expect(added.length).toBeGreaterThan(0);
    TestBed.resetTestingModule();
    expect(fake.pause).toHaveBeenCalled();
    for (const [type, fn] of added) expect(fake.removeEventListener).toHaveBeenCalledWith(type, fn);
    expect(fake.removeAttribute).toHaveBeenCalledWith('src');
    expect(fake.load).toHaveBeenCalled();
    expect(fw.frames.size).toBe(0);
  });

  describe('dance', () => {
    it('loads the features once: on idle after preload, not again on start()', async () => {
      const loader = vi.fn(() => Promise.resolve(features(0.1)));
      const party = setup({ loader });
      party.preload();
      expect(loader).not.toHaveBeenCalled();
      expect(fw.idle.length).toBe(1);
      fw.runIdle();
      expect(loader).toHaveBeenCalledTimes(1);
      party.start();
      await settle();
      expect(loader).toHaveBeenCalledTimes(1);
      expect(party.features()?.beatOffset).toBe(0.1);
    });

    it('start() before the idle callback loads at once (after play) and cancels the idle load', () => {
      const order: string[] = [];
      fake.play.mockImplementation(() => {
        order.push('play');
        return new Promise<void>(() => {});
      });
      const loader = vi.fn(() => {
        order.push('load');
        return Promise.resolve(null);
      });
      const party = setup({ loader });
      party.start();
      expect(order).toEqual(['play', 'load']);
      expect(fw.win.cancelIdleCallback as unknown as ReturnType<typeof vi.fn>).toHaveBeenCalled();
      fw.runIdle();
      expect(loader).toHaveBeenCalledTimes(1);
    });

    it('dances on the synthetic beat grid when there are no features', async () => {
      const party = setup({ loader: () => Promise.resolve(null) });
      const events: DanceEvent[] = [];
      party.addDanceListener((e) => events.push({ ...e }));
      startPlaying(party);
      await settle();
      expect(party.features()).toBeNull();
      expect(stage.hasAttribute('data-dance')).toBe(true);
      for (let ms = 16; ms < 2000; ms += 16) fw.frameAt(ms);
      expect(events.length).toBeGreaterThan(50);
      expect(events.filter((e) => e.kick).length).toBeGreaterThanOrEqual(3);
      expect(events.every((e) => e.beatS === 0.48)).toBe(true);
    });

    it('keys the beat grid to the features beatOffset once loaded', async () => {
      const party = setup({ loader: () => Promise.resolve(features(0.1)) });
      party.attachStage(stage);
      party.start();
      await settle();
      const beats: number[] = [];
      party.addBeatListener((e) => beats.push(e.beatIndex));
      // 23.7 s: beat 49 with the features offset (0.1), 48 with the fallback (0.33).
      fake.currentTime = 23.7;
      fake.emit('playing');
      fw.frameAt(16);
      expect(beats).toEqual([beatOf(23.7, 0.1)]);
      expect(beatOf(23.7, 0.1)).not.toBe(beatOf(23.7));
    });

    it('swallows a loader rejection (and a synchronous throw)', async () => {
      const party = setup({ loader: () => Promise.reject(new Error('404')) });
      startPlaying(party);
      await settle();
      expect(party.features()).toBeNull();
      expect(party.status()).toBe('playing');
      TestBed.resetTestingModule();
      fake = new FakeAudio();
      factory = vi.fn(() => fake as unknown as PartyAudio);
      const p2 = setup({
        loader: () => {
          throw new Error('boom');
        },
      });
      expect(() => p2.start()).not.toThrow();
    });

    it('stop() and destroy tear the dance engine down', () => {
      const party = setup();
      startPlaying(party);
      fw.frameAt(16);
      expect(stage.hasAttribute('data-dance')).toBe(true);
      party.stop();
      expect(stage.hasAttribute('data-dance')).toBe(false);
      party.start();
      expect(stage.hasAttribute('data-dance')).toBe(true);
      party.detachStage(stage);
      expect(stage.hasAttribute('data-dance')).toBe(false);
      party.attachStage(stage);
      expect(stage.hasAttribute('data-dance')).toBe(true);
      TestBed.resetTestingModule();
      expect(stage.hasAttribute('data-dance')).toBe(false);
    });

    it('starts no dance engine under reduced motion', () => {
      mockMatchMedia(true);
      const party = setup();
      startPlaying(party);
      expect(stage.hasAttribute('data-dance')).toBe(false);
    });

    it('never fetches with the default loader', async () => {
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);
      const party = setup();
      party.preload();
      fw.runIdle();
      party.start();
      await settle();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(party.features()).toBeNull();
      vi.unstubAllGlobals();
    });

    it('addDanceListener returns an unsubscribe function', () => {
      const party = setup();
      const fn = vi.fn();
      const off = party.addDanceListener(fn);
      startPlaying(party);
      fw.frameAt(16);
      expect(fn).toHaveBeenCalled();
      off();
      fn.mockClear();
      fw.frameAt(32);
      expect(fn).not.toHaveBeenCalled();
    });
  });

  it('reloads a media element that errored at boot before playing, inside the gesture', () => {
    const party = setup();
    party.preload();
    // Boot-time failure while Party Mode was off: ignored then, but it sticks to the element.
    fake.error = { code: 2 } as MediaError;
    fake.emit('error');
    expect(party.status()).toBe('idle');
    const order: string[] = [];
    fake.load.mockImplementation(() => {
      order.push('load');
      fake.error = null;
      fake.currentTime = 0;
    });
    fake.play.mockImplementation(() => {
      order.push('play');
      return new Promise<void>(() => {});
    });
    party.start();
    expect(order).toEqual(['load', 'play']);
    expect(fake.currentTime).toBe(PARTY_START_S);
    fake.emit('playing');
    expect(party.status()).toBe('playing');
  });

  it('does not reload a healthy element on start()', () => {
    const party = setup();
    party.preload();
    party.start();
    expect(fake.load).not.toHaveBeenCalled();
  });

  it('stops the beat driver and the dance for good when reduced motion turns on mid-party', () => {
    let onChange: ((e: { matches: boolean }) => void) | null = null;
    (fw.win as unknown as { matchMedia: unknown }).matchMedia = () => ({
      matches: false,
      addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => (onChange = fn),
      removeEventListener: () => {},
    });
    const party = setup();
    startPlaying(party);
    fw.frameAt(16);
    expect(stage.hasAttribute('data-dance')).toBe(true);
    expect(fw.frames.size).toBe(1);
    onChange!({ matches: true });
    expect(stage.hasAttribute('data-dance')).toBe(false);
    expect(stage.hasAttribute('data-beat')).toBe(false);
    expect(stage.style.getPropertyValue('--beat-s')).toBe('');
    expect(fw.frames.size).toBe(0);
    // Music keeps playing; toggling off and on starts no motion again.
    expect(party.status()).toBe('playing');
    party.stop();
    party.start();
    expect(stage.hasAttribute('data-dance')).toBe(false);
    expect(fw.frames.size).toBe(0);
  });
});
