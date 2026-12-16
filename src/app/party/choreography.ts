/**
 * Party Mode choreography: pure functions from (smoothed audio, song time, section) to a
 * pose. Bass drives the big moves (hops, head-bang, camera punch), mids the sway, highs only
 * small detail (never large-area light), energy the overall intensity; sections pick the moves.
 */
import { PARTY_TRACK_DURATION_S, PartySectionKind } from '../config/party.config';
import {
  AudioFeatures,
  FeatureSample,
  LOUDNESS_EXP,
  Section,
  SectionKind,
  lastOnsetAtOrBefore,
  sampleFeatures,
  sampleSeries,
} from './audio-features';
import { pulseEnvelope } from './beat-clock';
import { ENV_TIMES, FlashGuard, allowRise, createFlashGuard, decay, follow, hop, spring } from './dance-envelope';

export interface Moves {
  robotBobPx: number;
  robotSwayPx: number;
  robotTiltDeg: number;
  /** Beats per full sway cycle. */
  swayBeats: number;
  bubbleHopPx: number;
  bubbleWavePx: number;
  squash: number;
  /** Camera punch (scale above 1) on kicks. */
  punch: number;
  /** Chorus: alternate bubbles hop on alternate kicks. */
  alternateGroups: boolean;
  gridBoost: number;
  /** Shooting stars per downbeat. */
  burstOnDownbeat: number;
}

export const MOVES: Readonly<Record<SectionKind, Readonly<Moves>>> = {
  intro: {
    robotBobPx: 2,
    robotSwayPx: 0,
    robotTiltDeg: 0,
    swayBeats: 4,
    bubbleHopPx: 0,
    bubbleWavePx: 14,
    squash: 0,
    punch: 0,
    alternateGroups: false,
    gridBoost: 0.6,
    burstOnDownbeat: 0,
  },
  verse: {
    robotBobPx: 3,
    robotSwayPx: 0,
    robotTiltDeg: 0,
    swayBeats: 2,
    bubbleHopPx: 12,
    bubbleWavePx: 22,
    squash: 0.06,
    punch: 0,
    alternateGroups: false,
    gridBoost: 0.9,
    burstOnDownbeat: 0,
  },
  build: {
    robotBobPx: 3,
    robotSwayPx: 0,
    robotTiltDeg: 0,
    swayBeats: 1,
    bubbleHopPx: 8,
    bubbleWavePx: 26,
    squash: 0.08,
    punch: 0,
    alternateGroups: false,
    gridBoost: 1,
    burstOnDownbeat: 1,
  },
  chorus: {
    robotBobPx: 4,
    robotSwayPx: 0,
    robotTiltDeg: 0,
    swayBeats: 2,
    bubbleHopPx: 32,
    bubbleWavePx: 36,
    squash: 0.12,
    punch: 0.035,
    alternateGroups: true,
    gridBoost: 1.4,
    burstOnDownbeat: 2,
  },
};

/** Build sections ramp these from → to over the section. */
export const BUILD_RAMP = { bubbleHopPx: [8, 24], gridBoost: [1, 1.5] } as const;

/**
 * The robot stands almost still: no sway or tilt (kept as zero amplitudes so the hook can
 * grow later), only a subtle kick bob of at most 4 px, and no camera punch.
 */
export const MOVE_CAPS = {
  robotBobPx: 4,
  robotSwayPx: 0,
  robotTiltDeg: 0,
  bubbleHopPx: 34,
  bubbleWavePx: 40,
  squash: 0.14,
  punch: 0.04,
  gridBoost: [0.5, 1.6],
  bubbleScale: [0.86, 1.14],
} as const;

/** Phones get 60% of every pixel amplitude. */
export const MOBILE_SCALE = 0.6;
/** Per-bubble delay after a kick (cycled over 4 bubbles). */
export const BUBBLE_STAGGER_S = 0.035;
/** Air time of one bubble hop. */
export const HOP_S = 0.38;
/** Grid cell size (px), matching --cell in neon-backdrop.scss. */
export const GRID_CELL_PX = 64;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

// ---------------------------------------------------------------- sections

export interface SectionSpan {
  index: number;
  kind: SectionKind;
  start: number;
  /** Next section's start, or the track end. */
  end: number;
}

const CONSTANT_VERSE: readonly Section[] = [{ start: 0, kind: 'verse' }];

/** Section playing at song time t (sections sorted by start; empty → constant verse). */
export function sectionAt(
  sections: readonly Section[],
  t: number,
  duration = PARTY_TRACK_DURATION_S,
  out?: SectionSpan,
): SectionSpan {
  const list = sections.length ? sections : CONSTANT_VERSE;
  let index = 0;
  for (let i = 1; i < list.length; i++) {
    if (list[i].start <= t) index = i;
    else break;
  }
  const o = out ?? { index: 0, kind: 'verse', start: 0, end: 0 };
  o.index = index;
  o.kind = list[index].kind;
  o.start = list[index].start;
  o.end = index + 1 < list.length ? list[index + 1].start : Math.max(duration, list[index].start);
  return o;
}

function copyMoves(src: Readonly<Moves>, out: Moves): Moves {
  out.robotBobPx = src.robotBobPx;
  out.robotSwayPx = src.robotSwayPx;
  out.robotTiltDeg = src.robotTiltDeg;
  out.swayBeats = src.swayBeats;
  out.bubbleHopPx = src.bubbleHopPx;
  out.bubbleWavePx = src.bubbleWavePx;
  out.squash = src.squash;
  out.punch = src.punch;
  out.alternateGroups = src.alternateGroups;
  out.gridBoost = src.gridBoost;
  out.burstOnDownbeat = src.burstOnDownbeat;
  return out;
}

/** A section's moves, with build ramps applied at progress 0-1 (into out when given). */
export function movesFor(kind: SectionKind, progress = 0, out?: Moves): Moves {
  const m = copyMoves(MOVES[kind], out ?? ({} as Moves));
  if (kind === 'build') {
    const p = clamp(progress, 0, 1);
    m.bubbleHopPx = lerp(BUILD_RAMP.bubbleHopPx[0], BUILD_RAMP.bubbleHopPx[1], p);
    m.gridBoost = lerp(BUILD_RAMP.gridBoost[0], BUILD_RAMP.gridBoost[1], p);
  }
  return m;
}

/**
 * Crossfade from a to b. Amplitudes interpolate; discrete choices (sway period, groups,
 * bursts) switch to b as soon as u > 0, i.e. on the section boundary, where every sway
 * period starts a new cycle. out may be a or b.
 */
export function blendMoves(a: Moves, b: Moves, u: number, out?: Moves): Moves {
  const k = clamp(u, 0, 1);
  const pick = k > 0 ? b : a;
  const o = out ?? ({} as Moves);
  o.robotBobPx = lerp(a.robotBobPx, b.robotBobPx, k);
  o.robotSwayPx = lerp(a.robotSwayPx, b.robotSwayPx, k);
  o.robotTiltDeg = lerp(a.robotTiltDeg, b.robotTiltDeg, k);
  o.swayBeats = pick.swayBeats;
  o.bubbleHopPx = lerp(a.bubbleHopPx, b.bubbleHopPx, k);
  o.bubbleWavePx = lerp(a.bubbleWavePx, b.bubbleWavePx, k);
  o.squash = lerp(a.squash, b.squash, k);
  o.punch = lerp(a.punch, b.punch, k);
  o.alternateGroups = pick.alternateGroups;
  o.gridBoost = lerp(a.gridBoost, b.gridBoost, k);
  o.burstOnDownbeat = pick.burstOnDownbeat;
  return o;
}

const SPAN_SCRATCH: SectionSpan = { index: 0, kind: 'verse', start: 0, end: 0 };
const PREV_SCRATCH = {} as Moves;

/** Moves at song time t, crossfaded over one beat after each section boundary. */
export function movesAt(
  sections: readonly Section[],
  t: number,
  beatS: number,
  duration = PARTY_TRACK_DURATION_S,
  out?: Moves,
): Moves {
  const span = sectionAt(sections, t, duration, SPAN_SCRATCH);
  const len = span.end - span.start;
  const cur = movesFor(span.kind, len > 0 ? (t - span.start) / len : 0, out);
  const since = t - span.start;
  if (span.index > 0 && since >= 0 && since < beatS) {
    const list = sections.length ? sections : CONSTANT_VERSE;
    return blendMoves(movesFor(list[span.index - 1].kind, 1, PREV_SCRATCH), cur, since / beatS, cur);
  }
  return cur;
}

/** Pixel amplitudes × k (phones), into out when given. */
export function scaleMoves(m: Moves, k: number, out?: Moves): Moves {
  const o = copyMoves(m, out ?? ({} as Moves));
  o.robotBobPx = m.robotBobPx * k;
  o.robotSwayPx = m.robotSwayPx * k;
  o.bubbleHopPx = m.bubbleHopPx * k;
  o.bubbleWavePx = m.bubbleWavePx * k;
  return o;
}

// ---------------------------------------------------------------- inputs

/** Everything the dance needs at one song time; targets are 0-1, before smoothing. */
export interface DanceInput {
  t: number;
  beatS: number;
  offset: number;
  bass: number;
  mid: number;
  high: number;
  energy: number;
  /** Index of the last kick at or before t (-1: none yet) and its song time. */
  kickIndex: number;
  kickS: number | null;
  /** Bass level of that kick (0-1), latched for the whole hop. */
  kickStrength: number;
  hatIndex: number;
  hatS: number | null;
  section: SectionKind;
  /** Progress through the current section, 0-1. */
  progress: number;
  move: Moves;
}

/** A blank input to reuse as the out-param of featureInput / fallbackInput. */
export function createInput(): DanceInput {
  return {
    t: 0,
    beatS: 0.48,
    offset: 0,
    bass: 0,
    mid: 0,
    high: 0,
    energy: 0,
    kickIndex: -1,
    kickS: null,
    kickStrength: 0,
    hatIndex: -1,
    hatS: null,
    section: 'verse',
    progress: 0,
    move: movesFor('verse'),
  };
}

function fillSection(o: DanceInput, sections: readonly Section[], t: number, beatS: number, duration: number): void {
  const span = sectionAt(sections, t, duration, SPAN_SCRATCH);
  const len = span.end - span.start;
  o.section = span.kind;
  o.progress = len > 0 ? clamp((t - span.start) / len, 0, 1) : 0;
  movesAt(sections, t, beatS, duration, o.move);
}

const SAMPLE_SCRATCH: FeatureSample = { bass: 0, mid: 0, high: 0, rms: 0 };

/**
 * Input sampled from the pre-extracted features: one interpolated sample per call, written
 * into out when given (the kick strength is re-read only when the kick changes).
 */
export function featureInput(
  f: AudioFeatures,
  t: number,
  sectionMap: readonly Section[] = [],
  out?: DanceInput,
): DanceInput {
  const o = out ?? createInput();
  const beatS = 60 / f.bpm;
  const s = sampleFeatures(f, t, SAMPLE_SCRATCH);
  const tMs = t * 1000;
  const kickIndex = lastOnsetAtOrBefore(f.kicks, tMs);
  const hatIndex = lastOnsetAtOrBefore(f.hats, tMs);
  const kickS = kickIndex >= 0 ? f.kicks[kickIndex] / 1000 : null;
  // The envelope peaks just after the onset.
  if (kickIndex !== o.kickIndex || kickS !== o.kickS || !out) {
    o.kickStrength = kickS === null ? 0 : sampleSeries(f, f.bass, kickS + 0.02);
  }
  o.t = t;
  o.beatS = beatS;
  o.offset = f.beatOffset;
  o.bass = s.bass;
  o.mid = s.mid;
  o.high = s.high;
  o.energy = Math.pow(s.rms, LOUDNESS_EXP);
  o.kickIndex = kickIndex;
  o.kickS = kickS;
  o.hatIndex = hatIndex;
  o.hatS = hatIndex >= 0 ? f.hats[hatIndex] / 1000 : null;
  fillSection(o, f.sections.length ? f.sections : sectionMap, t, beatS, f.duration);
  return o;
}

/**
 * Synthetic input when the features JSON is unavailable: kicks on the beat grid, bass as a
 * per-beat pulse, hats on the off-beat 8ths, steady mids and energy; sections from the
 * hand-written map (empty → constant verse).
 */
export function fallbackInput(
  t: number,
  bpm: number,
  offset: number,
  sectionMap: readonly { start: number; kind: PartySectionKind }[] = [],
  duration = PARTY_TRACK_DURATION_S,
  out?: DanceInput,
): DanceInput {
  const o = out ?? createInput();
  const beatS = 60 / bpm;
  const rel = (t - offset) / beatS;
  const kickIndex = rel >= 0 ? Math.floor(rel + 1e-9) : -1;
  const phase = kickIndex >= 0 ? Math.max(0, rel - kickIndex) : 0;
  const hatPos = rel - 0.5;
  const hatIndex = hatPos >= 0 ? Math.floor(hatPos) : -1;
  o.t = t;
  o.beatS = beatS;
  o.offset = offset;
  o.bass = kickIndex >= 0 ? pulseEnvelope(phase) : 0;
  o.mid = 0.6;
  o.high = hatIndex >= 0 ? 0.4 * pulseEnvelope(hatPos - hatIndex) : 0;
  o.energy = 0.7;
  o.kickIndex = kickIndex;
  o.kickS = kickIndex >= 0 ? offset + kickIndex * beatS : null;
  o.kickStrength = 1;
  o.hatIndex = hatIndex;
  o.hatS = hatIndex >= 0 ? offset + (hatIndex + 0.5) * beatS : null;
  fillSection(o, sectionMap, t, beatS, duration);
  return o;
}

// ---------------------------------------------------------------- envelopes

export interface DanceEnv {
  bass: number;
  mid: number;
  high: number;
  energy: number;
}

export function restEnv(): DanceEnv {
  return { bass: 0, mid: 0, high: 0, energy: 0 };
}

/**
 * Advances the attack/release envelopes towards the input (or towards rest with none),
 * into out when given (out may be env itself).
 */
export function followEnv(env: DanceEnv, input: DanceInput | null, dtS: number, out?: DanceEnv): DanceEnv {
  const o = out ?? restEnv();
  const T = ENV_TIMES;
  o.bass = follow(env.bass, input ? input.bass : 0, dtS, T.bass.attack, T.bass.release);
  o.mid = follow(env.mid, input ? input.mid : 0, dtS, T.mid.attack, T.mid.release);
  o.high = follow(env.high, input ? input.high : 0, dtS, T.high.attack, T.high.release);
  o.energy = follow(env.energy, input ? input.energy : 0, dtS, T.energy.attack, T.energy.release);
  return o;
}

// ---------------------------------------------------------------- pose

export interface BubblePose {
  x: number;
  y: number;
  sx: number;
  sy: number;
}

export interface Pose {
  /** Robot viewer offset (px) and tilt (deg); sway/tilt are 0 in every section today. */
  robot: { x: number; y: number; rot: number };
  /** Camera punch: scale of the backdrop layers. */
  camera: number;
  bubbles: BubblePose[];
  aurora: number;
  /** Grid scroll speed, px/s. */
  gridSpeed: number;
  sun: number;
  halo: number;
}

export function createPose(): Pose {
  return { robot: { x: 0, y: 0, rot: 0 }, camera: 1, bubbles: [], aurora: 1, gridSpeed: 0, sun: 1, halo: 0.35 };
}

/** Kicks within this fraction of a beat of a bar's first beat count as downbeat kicks. */
const DOWNBEAT_TOLERANCE = 0.2;

export function isDownbeatAt(t: number, beatS: number, offset: number, perBar = 4): boolean {
  const pos = (t - offset) / beatS;
  const nearest = Math.round(pos);
  return nearest >= 0 && Math.abs(pos - nearest) < DOWNBEAT_TOLERANCE && nearest % perBar === 0;
}

const MOBILE_SCRATCH = {} as Moves;

/** The pose at one frame, every value clamped to MOVE_CAPS; written into out when given. */
export function danceFrame(env: DanceEnv, input: DanceInput, move: Moves, n: number, mobile: boolean, out?: Pose): Pose {
  const pose = out ?? createPose();
  const k = mobile ? MOBILE_SCALE : 1;
  const m = mobile ? scaleMoves(move, k, MOBILE_SCRATCH) : move;
  const beatPos = (input.t - input.offset) / input.beatS;
  const dtK = input.kickS === null ? Infinity : input.t - input.kickS;
  const phi = (2 * Math.PI * beatPos) / Math.max(1, m.swayBeats);
  const sway = 0.5 + 0.5 * env.mid;

  const camera = clamp(1 + m.punch * (0.4 + 0.6 * env.bass) * decay(dtK, 0.12), 1, 1 + MOVE_CAPS.punch);
  const bobCap = MOVE_CAPS.robotBobPx * k;
  const robot = pose.robot;
  robot.x = clamp(m.robotSwayPx * sway * Math.sin(phi), -MOVE_CAPS.robotSwayPx * k, MOVE_CAPS.robotSwayPx * k);
  robot.rot = clamp(m.robotTiltDeg * sway * Math.sin(phi - 0.6), -MOVE_CAPS.robotTiltDeg, MOVE_CAPS.robotTiltDeg);
  // Kick-only groove: no continuous bob between hits.
  robot.y = clamp(m.robotBobPx * (0.4 + 0.6 * env.bass) * spring(dtK), -bobCap, bobCap);

  const hopCap = MOVE_CAPS.bubbleHopPx * k;
  const waveCap = MOVE_CAPS.bubbleWavePx * k;
  const sMin = MOVE_CAPS.bubbleScale[0];
  const sMax = MOVE_CAPS.bubbleScale[1];
  const gain = 0.4 + 0.6 * clamp(input.kickStrength, 0, 1);
  const squash = clamp(m.squash, 0, MOVE_CAPS.squash);
  const bubbles = pose.bubbles;
  while (bubbles.length < n) bubbles.push({ x: 0, y: 0, sx: 1, sy: 1 });
  bubbles.length = n;
  for (let i = 0; i < n; i++) {
    const dtKi = dtK - (i % 4) * BUBBLE_STAGGER_S;
    const active = !m.alternateGroups || (((input.kickIndex + i) % 2) + 2) % 2 === 0;
    const u = dtKi / HOP_S;
    const inHop = active && u >= 0 && u <= 1;
    const y = active ? -m.bubbleHopPx * gain * hop(u) : 0;
    const x = m.bubbleWavePx * (0.4 + 0.6 * env.mid) * Math.sin((2 * Math.PI * beatPos) / 8 + i * 0.9);
    const c = active && Number.isFinite(dtKi) ? decay(dtKi, 0.06) + Math.exp(-Math.abs(dtKi - HOP_S) / 0.05) : 0;
    const sy = clamp(1 - squash * c + (inHop ? 0.5 * squash * Math.sin(Math.PI * u) : 0), sMin, sMax);
    const b = bubbles[i];
    b.x = clamp(x, -waveCap, waveCap);
    b.y = clamp(y, -hopCap, hopCap);
    b.sx = clamp(2 - sy, sMin, sMax);
    b.sy = sy;
  }

  const boost = clamp(m.gridBoost, MOVE_CAPS.gridBoost[0], MOVE_CAPS.gridBoost[1]);
  pose.camera = camera;
  pose.aurora = clamp(0.9 + 0.35 * env.energy, 0.9, 1.25);
  pose.gridSpeed = (GRID_CELL_PX / (2 * input.beatS)) * boost * (0.6 + 0.9 * clamp(env.energy, 0, 1));
  pose.sun = clamp(1 + 0.05 * env.bass * decay(dtK, 0.2), 1, 1.05);
  pose.halo = clamp(0.25 + 0.2 * env.energy, 0.25, 0.45);
  return pose;
}

// ---------------------------------------------------------------- large-area light

/**
 * Large-area light layers (flare, wash, ring) follow only slow energy and guarded kick
 * rises, never the highs. Every rise passes the FlashGuard, which Party Mode shares with
 * the per-bar hue switch, so all large-area changes together stay ≤ 3/s.
 */
export interface LightState {
  guard: FlashGuard;
  flareAt: number;
  washAt: number;
  ringAt: number;
}

export interface Lights {
  flare: number;
  wash: number;
  ring: number;
  ringScale: number;
}

export const LIGHT_CAPS = { flare: 0.15, wash: 0.2, ring: 0.22 } as const;

export function createLightState(guard: FlashGuard = createFlashGuard()): LightState {
  return { guard, flareAt: -Infinity, washAt: -Infinity, ringAt: -Infinity };
}

export function createLights(): Lights {
  return { flare: 0, wash: 0, ring: 0, ringScale: 0.55 };
}

/** Advances the light layers; kick = a new kick this frame. nowMs is wall-clock time. */
export function stepLights(
  state: LightState,
  env: DanceEnv,
  input: DanceInput,
  kick: boolean,
  nowMs: number,
  out?: Lights,
): Lights {
  const t = input.t;
  if (kick && allowRise(state.guard, nowMs)) {
    state.flareAt = t;
    const kickT = input.kickS ?? t;
    if (input.section === 'chorus' && isDownbeatAt(kickT, input.beatS, input.offset)) {
      state.washAt = t;
      state.ringAt = t;
    }
  }
  const ringU = (t - state.ringAt) / input.beatS;
  const ringOn = ringU >= 0 && ringU < 1;
  const o = out ?? createLights();
  o.flare = clamp(LIGHT_CAPS.flare * env.energy * decay(t - state.flareAt, 0.15), 0, LIGHT_CAPS.flare);
  o.wash = clamp(LIGHT_CAPS.wash * decay(t - state.washAt, 0.2), 0, LIGHT_CAPS.wash);
  o.ring = ringOn ? LIGHT_CAPS.ring * (1 - ringU) : 0;
  o.ringScale = ringOn ? 0.55 + 0.6 * ringU : 0.55;
  return o;
}

// ---------------------------------------------------------------- events

/** Per-frame summary for listeners (the particle backdrop). Reused between frames. */
export interface DanceEvent {
  /** A new kick / hat onset this frame. */
  kick: boolean;
  hat: boolean;
  /** The beat grid crossed a bar's first beat this frame. */
  downbeat: boolean;
  section: SectionKind;
  bass: number;
  mid: number;
  high: number;
  energy: number;
  /** Shooting stars to fire on a downbeat in this section. */
  burst: number;
  t: number;
  beatS: number;
}

export type DanceListener = (e: DanceEvent) => void;
