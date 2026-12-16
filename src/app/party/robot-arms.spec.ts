import { SectionKind } from './audio-features';
import {
  ARM_ATTACK_S,
  ARM_CAPS,
  ARM_SLEW_RAD_S,
  ArmsInput,
  ArmsState,
  armAmp,
  armsAtRest,
  armsPose,
  createArmsState,
  stepArms,
} from './robot-arms';

const DT = 1 / 60;

function input(over: Partial<ArmsInput> = {}): ArmsInput {
  return {
    dt: DT,
    playing: true,
    presence: 1,
    beatIndex: 0,
    beatInBar: 1,
    phase: 0,
    kick: false,
    kickStrength: 1,
    mid: 0,
    bass: 1,
    energy: 1,
    section: 'verse',
    progress: 0,
    ...over,
  };
}

/** Kick on frame 0, then n quiet frames; returns the peak raise per arm. */
function hit(state: ArmsState, over: Partial<ArmsInput>, frames = 30): { left: number; right: number } {
  let left = 0;
  let right = 0;
  for (let i = 0; i < frames; i++) {
    stepArms(state, input({ ...over, kick: i === 0 }));
    left = Math.max(left, armsPose(state).left.armZ);
    right = Math.max(right, armsPose(state).right.armZ);
  }
  return { left, right };
}

describe('robot-arms', () => {
  it('never exceeds the caps, even with extreme inputs', () => {
    const s = createArmsState();
    for (let i = 0; i < 600; i++) {
      stepArms(
        s,
        input({ kick: true, kickStrength: 50, mid: 40, presence: 9, beatIndex: i, phase: (i % 10) / 10, section: 'chorus', beatInBar: 0 }),
      );
      const p = armsPose(s);
      for (const arm of [p.left, p.right]) {
        expect(Math.abs(arm.armZ)).toBeLessThanOrEqual(ARM_CAPS.armZ);
        expect(Math.abs(arm.shoulderX)).toBeLessThanOrEqual(ARM_CAPS.shoulderX);
      }
    }
  });

  it('returns the zero pose on non-finite input', () => {
    const s = createArmsState();
    hit(s, { section: 'chorus' }, 5);
    expect(armsAtRest(s)).toBe(false);
    for (const bad of [{ dt: NaN }, { mid: Infinity }, { kickStrength: NaN }, { presence: NaN }, { progress: NaN }]) {
      hit(s, { section: 'chorus' }, 5);
      stepArms(s, input(bad));
      expect(armsAtRest(s, 0)).toBe(true);
    }
  });

  it('limits joint speed to the slew rate', () => {
    const s = createArmsState();
    let prev = 0;
    for (let i = 0; i < 20; i++) {
      stepArms(s, input({ kick: i === 0, section: 'chorus', kickStrength: 1, dt: 0.05 }));
      const z = armsPose(s).left.armZ;
      expect(Math.abs(z - prev)).toBeLessThanOrEqual(ARM_SLEW_RAD_S * 0.05 + 1e-9);
      prev = z;
    }
  });

  it('alternates arms on kicks by beat index', () => {
    const even = hit(createArmsState(), { beatIndex: 4 });
    const odd = hit(createArmsState(), { beatIndex: 5 });
    expect(even.left).toBeGreaterThan(0.1);
    expect(even.right).toBe(0);
    expect(odd.right).toBeGreaterThan(0.1);
    expect(odd.left).toBe(0);
  });

  it('raises both arms on a chorus downbeat', () => {
    const both = hit(createArmsState(), { section: 'chorus', beatInBar: 0, beatIndex: 8 });
    expect(both.left).toBeGreaterThan(0.3);
    expect(both.right).toBeCloseTo(both.left, 6);
  });

  it('dances harder in the chorus than the verse, and barely in the intro', () => {
    const peak = (section: SectionKind) => hit(createArmsState(), { section, beatIndex: 2 }).left;
    expect(peak('chorus')).toBeGreaterThan(peak('verse') * 1.5);
    expect(peak('intro')).toBeLessThan(0.1);
    expect(armAmp('build', 0)).toBeCloseTo(0.35, 10);
    expect(armAmp('build', 1)).toBeCloseTo(0.6, 10);
  });

  it('attacks fast and releases slower', () => {
    const s = createArmsState();
    const z: number[] = [];
    for (let i = 0; i < 60; i++) {
      stepArms(s, input({ kick: i === 0, section: 'chorus', beatIndex: 2 }));
      z.push(armsPose(s).left.armZ);
    }
    const peak = Math.max(...z);
    const peakAt = z.indexOf(peak);
    // Rises within ~attack + hold, then takes longer to come down than to go up.
    expect(peakAt * DT).toBeLessThan(ARM_ATTACK_S * 3 + 0.1);
    const halfDown = z.findIndex((v, i) => i > peakAt && v < peak / 2);
    expect(halfDown - peakAt).toBeGreaterThan(peakAt);
  });

  it('sways the shoulders with the mids, in antiphase', () => {
    const s = createArmsState();
    for (let i = 0; i < 60; i++) stepArms(s, input({ mid: 1, beatIndex: 0, phase: 0.5, section: 'chorus' }));
    const p = armsPose(s);
    expect(p.left.shoulderX).toBeGreaterThan(0.2);
    expect(p.right.shoulderX).toBeCloseTo(-p.left.shoulderX, 6);
  });

  it('holds still with presence 0 or reduced motion', () => {
    const s = createArmsState();
    hit(s, { presence: 0, mid: 1, section: 'chorus', beatInBar: 0 });
    expect(armsAtRest(s, 0)).toBe(true);
    const r = createArmsState();
    hit(r, { reducedMotion: true, mid: 1, section: 'chorus', beatInBar: 0 });
    expect(armsAtRest(r, 0)).toBe(true);
  });

  it('settles back to zero after the music stops', () => {
    const s = createArmsState();
    hit(s, { section: 'chorus', mid: 1, phase: 0.5 }, 10);
    expect(armsAtRest(s)).toBe(false);
    let presence = 1;
    for (let i = 0; i < 200; i++) {
      presence *= 0.95;
      stepArms(s, input({ playing: false, presence, mid: 1 }));
    }
    expect(armsAtRest(s)).toBe(true);
  });
});
