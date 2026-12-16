import { MAX_FLASH_HZ } from '../config/party.config';

/** Longest step an envelope or spring integrates in one frame (hidden tabs, hitches). */
export const MAX_DT_S = 0.05;

/** Attack / release time constants (s) per smoothed feature. */
export const ENV_TIMES = {
  bass: { attack: 0.015, release: 0.18 },
  mid: { attack: 0.08, release: 0.35 },
  high: { attack: 0.01, release: 0.12 },
  energy: { attack: 0.25, release: 0.7 },
} as const;

/**
 * One-pole attack/release follower: env moves towards target by (1 − e^(−dt/τ)), with τ the
 * attack time while rising and the release time while falling. Never overshoots.
 */
export function follow(env: number, target: number, dtS: number, attackS: number, releaseS: number): number {
  const dt = Math.min(MAX_DT_S, Math.max(0, Number.isFinite(dtS) ? dtS : 0));
  if (dt === 0) return env;
  const tau = target > env ? attackS : releaseS;
  if (!(tau > 0)) return target;
  return env + (target - env) * (1 - Math.exp(-dt / tau));
}

/** Parabolic hop: 0 at u=0 and 1, peak 1 at u=0.5; 0 outside [0,1]. */
export function hop(u: number): number {
  return u >= 0 && u <= 1 ? 4 * u * (1 - u) : 0;
}

/**
 * Damped spring impulse response, 1 at dt=0, overshooting to ≈ −0.3 and settled (< 0.02) by
 * 0.6 s with the defaults. 0 before the hit (dt < 0) or with no hit at all.
 */
export function spring(dtS: number, hz = 3.2, zeta = 0.35): number {
  if (!(dtS >= 0) || !Number.isFinite(dtS)) return 0;
  const w = 2 * Math.PI * hz;
  const wd = w * Math.sqrt(1 - zeta * zeta);
  return Math.exp(-zeta * w * dtS) * Math.cos(wd * dtS);
}

/** Exponential decay since a hit; 0 before it or with no hit. */
export function decay(dtS: number, tauS: number): number {
  if (!(dtS >= 0) || !Number.isFinite(dtS)) return 0;
  return Math.exp(-dtS / tauS);
}

/**
 * Changes this close to the last allowed one are the same flash (e.g. the bar-hue switch and
 * the downbeat kick's flare landing a frame apart): allowed, without starting a new flash.
 */
export const FLASH_COINCIDE_MS = 50;

/**
 * Remembers the last allowed large-area light change. One guard is shared by every such
 * change (flare/wash/ring rises and the per-bar hue switch), so together they stay ≤ 3/s.
 */
export interface FlashGuard {
  lastRiseMs: number;
}

export function createFlashGuard(): FlashGuard {
  return { lastRiseMs: -Infinity };
}

/**
 * WCAG 2.3.1 guard: allows a change only if the previous flash started at least minGapMs ago
 * (default 1000 / MAX_FLASH_HZ, i.e. ≤ 3 per second), recording it as a new flash; a change
 * within coincideMs of that flash's start joins it instead. A clock that steps back resets.
 */
export function allowRise(
  guard: FlashGuard,
  nowMs: number,
  minGapMs = 1000 / MAX_FLASH_HZ,
  coincideMs = FLASH_COINCIDE_MS,
): boolean {
  const since = nowMs - guard.lastRiseMs;
  // Deliberate coalescing: the bar-hue switch (BeatDriver, on the beat grid) and the downbeat
  // kick's flare/wash (DanceEngine, on the detected onset) land a frame or two apart. Seen as
  // one flash, they join the flash already counted instead of being dropped, and lastRiseMs is
  // not moved, so distinct flashes still start ≥ minGapMs apart (≤ 3 per second).
  if (since >= 0 && since <= coincideMs) return true;
  if (since >= 0 && since < minGapMs) return false;
  guard.lastRiseMs = nowMs;
  return true;
}
