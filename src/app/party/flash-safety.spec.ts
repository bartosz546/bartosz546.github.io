import { FIRST_BEAT_OFFSET_S, MAX_FLASH_HZ, PARTY_BPM, PARTY_START_S } from '../config/party.config';
import { AudioFeatures } from './audio-features';
import { BeatDriver } from './beat-driver';
import { DanceInput, createInput, featureInput } from './choreography';
import { DanceEngine } from './dance-engine';
import { FLASH_COINCIDE_MS, createFlashGuard } from './dance-envelope';

/**
 * WCAG 2.3.1 end to end: BeatDriver (per-bar hue switch) and DanceEngine (flare / wash /
 * ring rises) share one FlashGuard. Over a dense chorus from the cue point, every 1 s window
 * holds at most MAX_FLASH_HZ large-area changes.
 */
describe('Party Mode flash safety (hue switches + light rises)', () => {
  const BEAT = 60 / PARTY_BPM;
  const OFFSET = FIRST_BEAT_OFFSET_S;

  /** A loud chorus with a kick on every 8th note (4.2/s, worse than the real track). */
  function denseChorus(): AudioFeatures {
    const fps = 50;
    const duration = 240;
    const frames = duration * fps;
    const kicks: number[] = [];
    const hats: number[] = [];
    for (let t = OFFSET - 0.01; t < duration; t += BEAT / 2) kicks.push(Math.round(t * 1000));
    for (let t = OFFSET + BEAT / 4; t < duration; t += BEAT / 2) hats.push(Math.round(t * 1000));
    const bass = new Uint8Array(frames);
    for (const k of kicks) for (let i = 0; i < 6; i++) bass[Math.round((k / 1000) * fps) + i] = 255 - i * 40;
    return {
      version: 1,
      duration,
      fps,
      bpm: PARTY_BPM,
      beatOffset: OFFSET,
      bass,
      mid: new Uint8Array(frames).fill(180),
      high: new Uint8Array(frames).fill(230),
      rms: new Uint8Array(frames).fill(240),
      kicks,
      hats,
      sections: [{ start: 0, kind: 'chorus' }],
    };
  }

  function stageWithLayers(): HTMLElement {
    const stage = document.createElement('section');
    stage.innerHTML = `
      <div class="neon-backdrop"><div class="aurora"></div><div class="grid-plane"></div></div>
      <div class="party-fx"><div class="pfx-flare"></div><div class="pfx-wash"></div><div class="pfx-ring"></div>
      <div class="pfx-sun"></div><div class="robot-halo"></div></div>`;
    document.body.append(stage);
    return stage;
  }

  it('keeps hue switches plus light rises at ≤ 3 per second', () => {
    const stage = stageWithLayers();
    const f = denseChorus();
    const frames = new Map<number, FrameRequestCallback>();
    let id = 0;
    const win = {
      document,
      requestAnimationFrame: (cb: FrameRequestCallback) => (frames.set(++id, cb), id),
      cancelAnimationFrame: (n: number) => frames.delete(n),
    } as unknown as Window;
    let wall = 0;
    let songT = PARTY_START_S;
    const guard = createFlashGuard();
    const input: DanceInput = createInput();
    const engine = new DanceEngine({ stage, win, flashGuard: guard, attachArms: () => null });
    engine.init();
    const driver = new BeatDriver({
      stage,
      win,
      bpm: PARTY_BPM,
      offset: () => f.beatOffset,
      time: () => songT,
      now: () => wall,
      flashGuard: guard,
      onFrame: (t, now, info) => engine.frame(t, now, info, t === null ? null : featureInput(f, t, [], input)),
    });
    driver.init();

    const flare = stage.querySelector<HTMLElement>('.pfx-flare')!;
    const wash = stage.querySelector<HTMLElement>('.pfx-wash')!;
    const ring = stage.querySelector<HTMLElement>('.pfx-ring')!;
    const level = (el: HTMLElement) => Number(el.style.opacity || 0);
    const changes: number[] = [];
    let hueSwitches = 0;
    let prev = { flare: 0, wash: 0, ring: 0, hue: '' };
    const WARMUP_MS = 3000;
    for (let ms = 0; ms < 33000; ms += 1000 / 60) {
      wall = ms;
      songT = PARTY_START_S + ms / 1000;
      driver.tick();
      const now = { flare: level(flare), wash: level(wash), ring: level(ring), hue: stage.style.getPropertyValue('--bar-hue') };
      const rose = now.flare > prev.flare + 0.02 || now.wash > prev.wash + 0.02 || now.ring > prev.ring + 0.02;
      const hueSwitched = prev.hue !== '' && now.hue !== prev.hue;
      if (ms >= WARMUP_MS && (rose || hueSwitched)) changes.push(ms);
      if (ms >= WARMUP_MS && hueSwitched) hueSwitches++;
      prev = now;
    }
    driver.destroy();
    engine.destroy();
    stage.remove();

    // Changes within FLASH_COINCIDE_MS of a flash's start are that same flash.
    const flashes: number[] = [];
    for (const c of changes) if (!flashes.length || c - flashes[flashes.length - 1] > FLASH_COINCIDE_MS) flashes.push(c);
    expect(flashes.length).toBeGreaterThan(30);
    for (const start of flashes) {
      expect(flashes.filter((x) => x >= start && x < start + 1000).length).toBeLessThanOrEqual(MAX_FLASH_HZ);
    }
    // Every bar still switches its hue (delayed a few frames at most): 30 s ≈ 15.6 bars.
    expect(hueSwitches).toBeGreaterThanOrEqual(15);
    expect(hueSwitches).toBeLessThanOrEqual(16);
  });
});
