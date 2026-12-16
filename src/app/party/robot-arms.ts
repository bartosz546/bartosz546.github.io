/**
 * Robot arm choreography (pure, no DOM): kicks raise one arm at a time (alternating by beat),
 * chorus downbeats raise both, mids sway the shoulders in antiphase. Offsets are radians
 * added to the scene's base pose on the two free joint axes the Spline rig leaves alone.
 */
import { SectionKind } from './audio-features';
import { MAX_DT_S, follow } from './dance-envelope';

export interface ArmsInput {
  dt: number;
  /** The music is advancing. */
  playing: boolean;
  /** Fade (0-1) shared with the rest of the dance. */
  presence: number;
  beatIndex: number;
  beatInBar: number;
  phase: number;
  /** A new kick this frame. */
  kick: boolean;
  kickStrength: number;
  mid: number;
  bass: number;
  energy: number;
  section: SectionKind;
  /** Progress through the section, 0-1 (build ramps). */
  progress?: number;
  reducedMotion?: boolean;
}

export interface ArmPose {
  /** `Hand LEFT.rotation.x` offset: forward/down swing. */
  shoulderX: number;
  /** `arm.rotation.z` offset: raise outward. */
  armZ: number;
}

export interface ArmsPose {
  /** The robot's left arm (the `Hand` component, screen-right). */
  left: ArmPose;
  /** The robot's right arm (the mirrored `Hand Instance`, screen-left). */
  right: ArmPose;
}

export interface ArmsState {
  /** Raise envelopes and their kick targets, held briefly after each hit. */
  raiseL: number;
  raiseR: number;
  targetL: number;
  targetR: number;
  holdL: number;
  holdR: number;
  pose: ArmsPose;
}

/** Kick raise amplitude (rad) per section; builds ramp 0.35 → 0.6 with progress. */
export const ARM_AMP: Readonly<Record<SectionKind, number>> = { intro: 0.1, verse: 0.35, build: 0.35, chorus: 0.8 };
export const ARM_BUILD_RAMP = [0.35, 0.6] as const;
/** Shoulder sway amplitude (rad) per section at full mids. */
export const ARM_SWAY: Readonly<Record<SectionKind, number>> = { intro: 0.1, verse: 0.2, build: 0.25, chorus: 0.3 };
export const ARM_CAPS = { armZ: 0.9, shoulderX: 0.5 } as const;
/** Fastest a joint may turn (rad/s): keeps hits punchy without snapping. */
export const ARM_SLEW_RAD_S = 8;
export const ARM_ATTACK_S = 0.06;
export const ARM_RELEASE_S = 0.25;
/** How long a kick holds its raise target before releasing. */
export const ARM_HOLD_S = 0.08;

export function createArmsState(): ArmsState {
  return {
    raiseL: 0,
    raiseR: 0,
    targetL: 0,
    targetR: 0,
    holdL: 0,
    holdR: 0,
    pose: { left: { shoulderX: 0, armZ: 0 }, right: { shoulderX: 0, armZ: 0 } },
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function zero(state: ArmsState): ArmsState {
  state.raiseL = state.raiseR = state.targetL = state.targetR = state.holdL = state.holdR = 0;
  const p = state.pose;
  p.left.shoulderX = p.left.armZ = p.right.shoulderX = p.right.armZ = 0;
  return state;
}

function finiteInput(i: ArmsInput): boolean {
  return (
    Number.isFinite(i.dt) &&
    Number.isFinite(i.presence) &&
    Number.isFinite(i.beatIndex) &&
    Number.isFinite(i.phase) &&
    Number.isFinite(i.kickStrength) &&
    Number.isFinite(i.mid) &&
    Number.isFinite(i.bass) &&
    Number.isFinite(i.energy) &&
    (i.progress === undefined || Number.isFinite(i.progress))
  );
}

export function armAmp(section: SectionKind, progress = 0): number {
  if (section !== 'build') return ARM_AMP[section];
  return ARM_BUILD_RAMP[0] + (ARM_BUILD_RAMP[1] - ARM_BUILD_RAMP[0]) * clamp(progress, 0, 1);
}

/** Moves value towards target by at most maxStep. */
function slew(value: number, target: number, maxStep: number): number {
  return value + clamp(target - value, -maxStep, maxStep);
}

/** Advances the arms one frame (mutates and returns state). */
export function stepArms(state: ArmsState, input: ArmsInput): ArmsState {
  if (input.reducedMotion || !finiteInput(input)) return zero(state);
  const dt = clamp(input.dt, 0, MAX_DT_S);
  const presence = clamp(input.presence, 0, 1);
  if (!input.playing && presence <= 0) return zero(state);

  if (input.playing && input.kick) {
    const raise = clamp(input.kickStrength, 0, 1) * armAmp(input.section, input.progress);
    const both = input.section === 'chorus' && input.beatInBar === 0;
    const left = both || ((input.beatIndex % 2) + 2) % 2 === 0;
    const right = both || !left;
    if (left) {
      state.targetL = Math.max(state.targetL, raise);
      state.holdL = ARM_HOLD_S;
    }
    if (right) {
      state.targetR = Math.max(state.targetR, raise);
      state.holdR = ARM_HOLD_S;
    }
  }
  state.holdL -= dt;
  state.holdR -= dt;
  if (state.holdL <= 0 || !input.playing) state.targetL = 0;
  if (state.holdR <= 0 || !input.playing) state.targetR = 0;
  state.raiseL = follow(state.raiseL, state.targetL, dt, ARM_ATTACK_S, ARM_RELEASE_S);
  state.raiseR = follow(state.raiseR, state.targetR, dt, ARM_ATTACK_S, ARM_RELEASE_S);

  const sway = input.playing
    ? Math.sin((2 * Math.PI * (input.beatIndex + input.phase)) / 2) * clamp(input.mid, 0, 1) * ARM_SWAY[input.section]
    : 0;
  const step = ARM_SLEW_RAD_S * dt;
  const p = state.pose;
  const cz = ARM_CAPS.armZ;
  const cx = ARM_CAPS.shoulderX;
  p.left.armZ = clamp(slew(p.left.armZ, clamp(state.raiseL * presence, -cz, cz), step), -cz, cz);
  p.right.armZ = clamp(slew(p.right.armZ, clamp(state.raiseR * presence, -cz, cz), step), -cz, cz);
  p.left.shoulderX = clamp(slew(p.left.shoulderX, clamp(sway * presence, -cx, cx), step), -cx, cx);
  p.right.shoulderX = clamp(slew(p.right.shoulderX, clamp(-sway * presence, -cx, cx), step), -cx, cx);
  return state;
}

export function armsPose(state: ArmsState): ArmsPose {
  return state.pose;
}

/** True once every joint offset is back at (within eps of) zero. */
export function armsAtRest(state: ArmsState, eps = 1e-3): boolean {
  const p = state.pose;
  return (
    Math.abs(p.left.armZ) <= eps &&
    Math.abs(p.right.armZ) <= eps &&
    Math.abs(p.left.shoulderX) <= eps &&
    Math.abs(p.right.shoulderX) <= eps
  );
}
