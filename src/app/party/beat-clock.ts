/** Pure beat maths for Party Mode: no DOM, no timers. Times are in seconds. */

export interface BeatInfo {
  /** Beat number since the first beat; -1 before it. */
  index: number;
  /** Progress through the current beat, 0 (on the beat) to <1. */
  phase: number;
  /** Bar number since the first beat; -1 before it. */
  bar: number;
  /** Beat within the bar, 0 (downbeat) to perBar-1; -1 before the first beat. */
  beatInBar: number;
}

/** A media-time reading paired with the performance.now() (ms) it was taken at. */
export interface TimeAnchor {
  media: number;
  perf: number;
}

/** Backward corrections smaller than this are reporting jitter and ignored. */
export const JITTER_S = 0.15;
/** Larger differences are a seek/stall: snap to the reported time. */
export const RESYNC_S = 0.5;

/** Bar-by-bar hue rotation (degrees), cycled every four bars. */
// Small, mostly negative turns keep magenta away from red.
export const BAR_HUES = [0, -30, -60, 20] as const;

const EPS = 1e-9;

export function beatDuration(bpm: number): number {
  return 60 / bpm;
}

export function beatAt(t: number, bpm: number, offset = 0, perBar = 4): BeatInfo {
  const rel = t - offset;
  if (!(rel >= 0)) return { index: -1, phase: 0, bar: -1, beatInBar: -1 };
  const raw = rel / beatDuration(bpm);
  // Epsilon absorbs float error so t = n * beat lands on beat n, not n-1.
  const index = Math.floor(raw + EPS);
  const phase = Math.min(1 - EPS, Math.max(0, raw - index));
  return { index, phase, bar: Math.floor(index / perBar), beatInBar: index % perBar };
}

/** Pulse shape: 1 on the beat, decaying monotonically towards 0 as phase → 1. */
export function pulseEnvelope(phase: number, k = 4): number {
  const p = Math.min(1, Math.max(0, phase));
  return Math.exp(-k * p);
}

/** Media time now, extrapolated from an anchor at the given playback rate. */
export function extrapolateTime(anchor: TimeAnchor, nowPerf: number, rate = 1): number {
  return anchor.media + ((nowPerf - anchor.perf) / 1000) * rate;
}

/**
 * Folds a new media element reading into the anchor. The media element reports its
 * time in coarse, slightly jittery steps, so: time never steps backwards unless the jump passes
 * RESYNC_S (seek, stall), which snaps; small forward drift is eased in.
 */
export function reanchor(anchor: TimeAnchor | null, reported: number, nowPerf: number, rate = 1): TimeAnchor {
  if (!anchor) return { media: reported, perf: nowPerf };
  const predicted = extrapolateTime(anchor, nowPerf, rate);
  const diff = reported - predicted;
  if (diff < 0 && diff > -JITTER_S) return anchor;
  if (Math.abs(diff) > RESYNC_S) return { media: reported, perf: nowPerf };
  // Backward but not a seek: hold the predicted time instead of stepping back.
  if (diff < 0) return { media: predicted, perf: nowPerf };
  return { media: predicted + diff / 2, perf: nowPerf };
}

/** Beats between flashes so a beat-locked flash never exceeds maxHz. */
export function flashEveryNBeats(bpm: number, maxHz = 3): number {
  return Math.max(1, Math.ceil(bpm / 60 / maxHz - EPS));
}

/** Hue rotation (deg) for a bar. */
export function barHue(bar: number): number {
  const n = BAR_HUES.length;
  return BAR_HUES[((Math.floor(bar) % n) + n) % n];
}
