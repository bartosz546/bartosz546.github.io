import { PARTY_SECTION_MAP } from '../config/party.config';
import { AudioFeatures, Section, SectionKind } from './audio-features';
import {
  DanceEnv,
  DanceInput,
  LIGHT_CAPS,
  MOBILE_SCALE,
  MOVES,
  MOVE_CAPS,
  blendMoves,
  createInput,
  createLightState,
  createLights,
  createPose,
  followEnv,
  danceFrame,
  fallbackInput,
  featureInput,
  movesAt,
  movesFor,
  sectionAt,
  stepLights,
} from './choreography';

const BEAT = 0.48;

function input(overrides: Partial<DanceInput> = {}): DanceInput {
  const section: SectionKind = overrides.section ?? 'chorus';
  return {
    t: 10.1,
    beatS: BEAT,
    offset: 0,
    bass: 1,
    mid: 1,
    high: 1,
    energy: 1,
    kickIndex: 21,
    kickS: 10.08,
    kickStrength: 1,
    hatIndex: -1,
    hatS: null,
    section,
    progress: 0,
    move: movesFor(section),
    ...overrides,
  };
}

const full: DanceEnv = { bass: 1, mid: 1, high: 1, energy: 1 };
const zero: DanceEnv = { bass: 0, mid: 0, high: 0, energy: 0 };

describe('choreography', () => {
  it('keeps every pose within the caps with all inputs at 1 in the chorus', () => {
    for (let t = 10; t < 12; t += 0.007) {
      for (const kickS of [t, t - 0.05, t - 0.2, null]) {
        const i = input({ t, kickS });
        const p = danceFrame(full, i, i.move, 8, false);
        expect(Math.abs(p.robot.x)).toBeLessThanOrEqual(MOVE_CAPS.robotSwayPx);
        expect(Math.abs(p.robot.y)).toBeLessThanOrEqual(MOVE_CAPS.robotBobPx);
        expect(Math.abs(p.robot.rot)).toBeLessThanOrEqual(MOVE_CAPS.robotTiltDeg);
        expect(p.camera).toBeLessThanOrEqual(1 + MOVE_CAPS.punch);
        expect(p.camera).toBeGreaterThanOrEqual(1);
        expect(p.aurora).toBeLessThanOrEqual(1.25);
        expect(p.sun).toBeLessThanOrEqual(1.05);
        for (const b of p.bubbles) {
          expect(Math.abs(b.y)).toBeLessThanOrEqual(MOVE_CAPS.bubbleHopPx);
          expect(Math.abs(b.x)).toBeLessThanOrEqual(MOVE_CAPS.bubbleWavePx);
          for (const s of [b.sx, b.sy]) {
            expect(s).toBeGreaterThanOrEqual(MOVE_CAPS.bubbleScale[0]);
            expect(s).toBeLessThanOrEqual(MOVE_CAPS.bubbleScale[1]);
          }
        }
      }
    }
  });

  it('in the intro with silent inputs: no hops or punch, but never static (bubble wave)', () => {
    const i = input({ section: 'intro', bass: 0, mid: 0, high: 0, energy: 0, kickS: 10.08, t: 10.3 });
    const p = danceFrame(zero, i, i.move, 4, false);
    expect(p.camera).toBe(1);
    for (const b of p.bubbles) expect(b.y).toBeCloseTo(0, 10);
    expect(p.bubbles.some((b) => Math.abs(b.x) > 0.5)).toBe(true);
  });

  it('keeps the robot standing still: no sway or tilt, a bob of at most 4 px only on kicks', () => {
    for (const kind of ['intro', 'verse', 'build', 'chorus'] as const) {
      expect(MOVES[kind].robotSwayPx).toBe(0);
      expect(MOVES[kind].robotTiltDeg).toBe(0);
      expect(MOVES[kind].robotBobPx).toBeLessThanOrEqual(4);
    }
    const onKick = input({ t: 10.08, kickS: 10.08 });
    const hit = danceFrame(full, onKick, onKick.move, 4, false).robot;
    expect(hit.y).toBeGreaterThan(2);
    expect(hit.y).toBeLessThanOrEqual(4);
    expect(Math.abs(hit.x)).toBe(0);
    expect(Math.abs(hit.rot)).toBe(0);
    // Between hits (kick long settled) the robot is at rest, whatever the energy.
    const between = input({ t: 11.3, kickS: 10.08 });
    expect(Math.abs(danceFrame(full, between, between.move, 4, false).robot.y)).toBeLessThan(0.1);
    expect(Object.keys(hit)).not.toContain('scale');
  });

  it('scales pixel amplitudes by 0.6 on phones', () => {
    const i = input({ t: 10.2, kickS: 10.0 });
    const desk = danceFrame({ ...full, energy: 0 }, i, movesFor('verse'), 4, false);
    const phone = danceFrame({ ...full, energy: 0 }, i, movesFor('verse'), 4, true);
    expect(phone.robot.x).toBeCloseTo(desk.robot.x * MOBILE_SCALE, 6);
    expect(phone.robot.y).toBeCloseTo(desk.robot.y * MOBILE_SCALE, 6);
    phone.bubbles.forEach((b, n) => {
      expect(b.y).toBeCloseTo(desk.bubbles[n].y * MOBILE_SCALE, 6);
      expect(b.x).toBeCloseTo(desk.bubbles[n].x * MOBILE_SCALE, 6);
    });
    expect(phone.robot.rot).toBeCloseTo(desk.robot.rot, 6);
  });

  describe('sections', () => {
    const sections: Section[] = [
      { start: 0, kind: 'intro' },
      { start: 10, kind: 'build' },
      { start: 20, kind: 'chorus' },
    ];

    it('sectionAt finds the section playing', () => {
      expect(sectionAt(sections, -1).kind).toBe('intro');
      expect(sectionAt(sections, 9.99).kind).toBe('intro');
      expect(sectionAt(sections, 10)).toEqual({ index: 1, kind: 'build', start: 10, end: 20 });
      expect(sectionAt(sections, 50, 60)).toEqual({ index: 2, kind: 'chorus', start: 20, end: 60 });
      expect(sectionAt([], 5).kind).toBe('verse');
    });

    it('blendMoves interpolates amplitudes; discrete moves switch on the boundary', () => {
      const a = movesFor('verse');
      const b = movesFor('chorus');
      expect(blendMoves(a, b, 0)).toEqual(a);
      expect(blendMoves(a, b, 1)).toEqual(b);
      const mid = blendMoves(a, b, 0.5);
      expect(mid.robotBobPx).toBeCloseTo((a.robotBobPx + b.robotBobPx) / 2, 10);
      expect(mid.punch).toBeCloseTo(b.punch / 2, 10);
      expect(mid.alternateGroups).toBe(true);
      expect(mid.swayBeats).toBe(b.swayBeats);
    });

    it('crossfades over one beat after a boundary', () => {
      const build = movesFor('build', 1);
      const chorus = movesFor('chorus');
      expect(movesAt(sections, 20, BEAT).robotBobPx).toBeCloseTo(build.robotBobPx, 6);
      expect(movesAt(sections, 20 + BEAT / 2, BEAT).robotBobPx).toBeCloseTo((build.robotBobPx + chorus.robotBobPx) / 2, 6);
      expect(movesAt(sections, 20 + BEAT, BEAT)).toEqual(chorus);
    });

    it('ramps bubble hops and grid speed through a build', () => {
      const early = movesAt(sections, 10 + BEAT, BEAT);
      const late = movesAt(sections, 19.9, BEAT);
      expect(early.bubbleHopPx).toBeLessThan(10);
      expect(late.bubbleHopPx).toBeGreaterThan(23);
      expect(late.gridBoost).toBeGreaterThan(1.45);
      expect(late.gridBoost).toBeLessThanOrEqual(1.5);
    });
  });

  it('alternates bubble groups on successive kicks in the chorus', () => {
    const hopping = (kickIndex: number) => {
      const i = input({ kickIndex, kickS: 10, t: 10 + 0.19 + 3 * 0.035 });
      return danceFrame(full, i, i.move, 4, false).bubbles.map((b) => b.y < -1);
    };
    expect(hopping(10)).toEqual([true, false, true, false]);
    expect(hopping(11)).toEqual([false, true, false, true]);
    const v = input({ section: 'verse', kickIndex: 11, kickS: 10, t: 10.3 });
    expect(danceFrame(full, v, v.move, 4, false).bubbles.every((b) => b.y < -1)).toBe(true);
  });

  describe('large-area light', () => {
    it('washes only on chorus downbeat kicks, never twice within 333 ms', () => {
      const state = createLightState();
      const washes: number[] = [];
      let prev = 0;
      // Chorus kick on every beat for 4 bars, 60 fps.
      for (let ms = 0; ms < 7680; ms += 1000 / 60) {
        const t = 40 + ms / 1000;
        const k = Math.floor((t - 0.0001) / BEAT);
        const kick = k !== Math.floor((40 + (ms - 1000 / 60) / 1000 - 0.0001) / BEAT) || ms === 0;
        const l = stepLights(state, full, input({ t, kickS: k * BEAT, kickIndex: k }), kick, ms);
        if (l.wash > prev + 0.05) washes.push(t);
        prev = l.wash;
      }
      expect(washes.length).toBe(4);
      for (const w of washes) expect(Math.round(w / BEAT) % 4).toBe(0);
      washes.slice(1).forEach((w, i) => expect(w - washes[i]).toBeGreaterThan(0.333));
    });

    it('never washes outside the chorus, and caps flare and wash', () => {
      const state = createLightState();
      for (let n = 0; n < 40; n++) {
        const t = n * BEAT;
        const l = stepLights(state, full, input({ section: 'build', t, kickS: t, kickIndex: n }), true, t * 1000);
        expect(l.wash).toBe(0);
        expect(l.ring).toBe(0);
        expect(l.flare).toBeLessThanOrEqual(LIGHT_CAPS.flare);
      }
    });

    it('ignores the highs entirely', () => {
      const run = (high: number) => {
        const state = createLightState();
        const out: number[] = [];
        for (let n = 0; n < 20; n++) {
          const t = 40 + n * 0.12;
          const l = stepLights(state, { ...full, high }, input({ t, high, kickS: t, kickIndex: n }), n % 4 === 0, t * 1000);
          out.push(l.flare, l.wash, l.ring);
        }
        return out;
      };
      expect(run(0)).toEqual(run(1));
    });
  });

  describe('inputs', () => {
    it('fallbackInput puts kicks on the 0.48 s grid, hats on the off-beats', () => {
      const a = fallbackInput(10.0, 125, 0.33, []);
      expect(a.kickS).toBeCloseTo(0.33 + a.kickIndex * BEAT, 10);
      expect(a.t - (a.kickS as number)).toBeLessThan(BEAT);
      expect(Math.abs(a.hatS! - a.kickS!)).toBeCloseTo(BEAT / 2, 10);
      expect(a.mid).toBe(0.6);
      expect(a.energy).toBe(0.7);
      const onBeat = fallbackInput(0.33 + 20 * BEAT, 125, 0.33, []);
      expect(onBeat.kickIndex).toBe(20);
      expect(onBeat.bass).toBeCloseTo(1, 5);
      expect(onBeat.high).toBeLessThan(0.1);
      expect(fallbackInput(0.1, 125, 0.33, []).kickS).toBeNull();
    });

    it('fallbackInput takes sections from the map, or a constant verse', () => {
      expect(fallbackInput(100, 125, 0.33, []).section).toBe('verse');
      expect(fallbackInput(100, 125, 0.33, PARTY_SECTION_MAP).section).toBe('chorus');
      expect(fallbackInput(5, 125, 0.33, PARTY_SECTION_MAP).section).toBe('intro');
      expect(fallbackInput(5, 125, 0.33, PARTY_SECTION_MAP).move).toEqual(MOVES.intro);
    });

    it('featureInput samples the features, latching the kick strength', () => {
      const frames = 200;
      const bass = new Uint8Array(frames);
      bass[51] = 255;
      const f: AudioFeatures = {
        version: 1,
        duration: 4,
        fps: 50,
        bpm: 125,
        beatOffset: 0.2,
        bass,
        mid: new Uint8Array(frames).fill(128),
        high: new Uint8Array(frames),
        rms: new Uint8Array(frames).fill(255),
        kicks: [1000, 1480],
        hats: [1240],
        sections: [{ start: 0, kind: 'chorus' }],
      };
      const i = featureInput(f, 1.3);
      expect(i.kickIndex).toBe(0);
      expect(i.kickS).toBe(1);
      expect(i.kickStrength).toBeCloseTo(1, 5);
      expect(i.hatS).toBeCloseTo(1.24, 10);
      expect(i.mid).toBeCloseTo(128 / 255, 5);
      expect(i.energy).toBe(1);
      expect(i.offset).toBe(0.2);
      expect(i.section).toBe('chorus');
    });
  });

  describe('allocation-free per-frame path', () => {
    it('reuses the out objects it is given', () => {
      const out = createPose();
      const i = input();
      const p1 = danceFrame(full, i, i.move, 4, false, out);
      const b0 = p1.bubbles[0];
      const p2 = danceFrame(full, input({ t: 10.2 }), i.move, 4, true, out);
      expect(p1).toBe(out);
      expect(p2).toBe(out);
      expect(p2.bubbles[0]).toBe(b0);
      expect(danceFrame(full, i, i.move, 2, false, out).bubbles.length).toBe(2);

      const env = { bass: 0, mid: 0, high: 0, energy: 0 };
      expect(followEnv(env, i, 0.016, env)).toBe(env);
      expect(env.bass).toBeGreaterThan(0);

      const lights = createLights();
      expect(stepLights(createLightState(), full, i, true, 0, lights)).toBe(lights);

      const fin = createInput();
      const move = fin.move;
      expect(fallbackInput(30, 125, 0.33, PARTY_SECTION_MAP, undefined, fin)).toBe(fin);
      expect(fin.move).toBe(move);
      expect(fin.section).toBe('chorus');
    });

    it('gives the same pose with and without out-params', () => {
      const i = input({ t: 10.21 });
      const fresh = danceFrame(full, i, i.move, 4, true);
      const reused = danceFrame(full, i, i.move, 4, true, createPose());
      expect(reused).toEqual(fresh);
    });

    it('fills section progress', () => {
      const a = fallbackInput(15.69 + (23.37 - 15.69) / 2, 125, 0.33, PARTY_SECTION_MAP);
      expect(a.section).toBe('build');
      expect(a.progress).toBeCloseTo(0.5, 5);
    });
  });
});
