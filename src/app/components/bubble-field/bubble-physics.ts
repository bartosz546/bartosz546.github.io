/**
 * Pure, DOM-free physics for the drifting project bubbles.
 * Units: pixels and seconds; coordinates are relative to the bubble field box.
 */

export interface Vec {
  x: number;
  y: number;
}

export interface Body {
  /** Centre x. */
  x: number;
  /** Centre y. */
  y: number;
  vx: number;
  vy: number;
  /** Radius. */
  r: number;
  /** Per-body phase offset (radians) so wander paths differ. */
  phase: number;
  /** Pinned bodies do not move (e.g. while popped). */
  pinned: boolean;
}

export interface FieldRect {
  w: number;
  h: number;
}

/** Axis-aligned ellipse in field pixels. */
export interface Ellipse {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export const WANDER_ACCEL = 16;
export const DAMPING = 0.6;
export const MIN_SPEED = 16;
export const MAX_SPEED = 40;
export const CRUISE_SPEED = 26;
export const BOUNDS_INSET = 16;
export const BOUNDS_K = 6;
export const PAIR_GAP = 32;
export const PAIR_ACCEL = 90;
export const ELLIPSE_ACCEL = 60;

/** Robot torso ellipse, as fractions of the field box. */
export const TORSO = { cx: 0.5, cy: 0.5, rx: 0.17, ry: 0.44 } as const;

/** Home slot centres, as fractions of the field box. */
export const HOME_SLOTS: readonly (readonly [number, number])[] = [
  [0.12, 0.18],
  [0.28, 0.1],
  [0.09, 0.6],
  [0.28, 0.84],
  [0.84, 0.16],
  [0.71, 0.09],
  [0.9, 0.52],
  [0.73, 0.82],
];

const TAU = Math.PI * 2;

/** Slowly varying unit direction from two sines at 0.05 Hz and 0.11 Hz. */
export function wander(t: number, phase: number): Vec {
  const x = Math.sin(TAU * 0.05 * t + phase) + 0.6 * Math.sin(TAU * 0.11 * t + phase * 1.7 + 1.3);
  const y = Math.cos(TAU * 0.05 * t + phase * 1.3) + 0.6 * Math.cos(TAU * 0.11 * t + phase * 0.7 + 0.4);
  const len = Math.hypot(x, y);
  if (len < 1e-6) return { x: Math.cos(phase), y: Math.sin(phase) };
  return { x: x / len, y: y / len };
}

/** Integrates one step: accelerate, damp, clamp speed to [MIN, MAX], move. */
export function stepBody(b: Body, acc: Vec, dt: number): void {
  if (b.pinned) return;
  b.vx += acc.x * dt;
  b.vy += acc.y * dt;
  const damp = Math.exp(-DAMPING * dt);
  b.vx *= damp;
  b.vy *= damp;
  clampSpeed(b);
  b.x += b.vx * dt;
  b.y += b.vy * dt;
}

export function clampSpeed(b: Body, min = MIN_SPEED, max = MAX_SPEED): void {
  const s = Math.hypot(b.vx, b.vy);
  if (s < 1e-6) {
    b.vx = Math.cos(b.phase) * min;
    b.vy = Math.sin(b.phase) * min;
  } else if (s < min || s > max) {
    const k = Math.min(max, Math.max(min, s)) / s;
    b.vx *= k;
    b.vy *= k;
  }
}

/**
 * Soft spring towards the inside of the inset rectangle, plus a hard clamp
 * at the field edge (the velocity component pointing outwards is dropped).
 */
export function applyBounds(b: Body, rect: FieldRect): Vec {
  const acc = { x: 0, y: 0 };
  const m = BOUNDS_INSET;
  const left = b.x - b.r - m;
  const right = rect.w - m - (b.x + b.r);
  const top = b.y - b.r - m;
  const bottom = rect.h - m - (b.y + b.r);
  if (left < 0) acc.x -= BOUNDS_K * left;
  if (right < 0) acc.x += BOUNDS_K * right;
  if (top < 0) acc.y -= BOUNDS_K * top;
  if (bottom < 0) acc.y += BOUNDS_K * bottom;

  const maxX = Math.max(b.r, rect.w - b.r);
  const maxY = Math.max(b.r, rect.h - b.r);
  if (b.x < b.r) {
    b.x = b.r;
    b.vx = Math.max(0, b.vx);
  } else if (b.x > maxX) {
    b.x = maxX;
    b.vx = Math.min(0, b.vx);
  }
  if (b.y < b.r) {
    b.y = b.r;
    b.vy = Math.max(0, b.vy);
  } else if (b.y > maxY) {
    b.y = maxY;
    b.vy = Math.min(0, b.vy);
  }
  return acc;
}

/**
 * Mutual repulsion when the gap between two bubbles is below PAIR_GAP.
 * Returns accelerations for a and b (equal and opposite, split evenly).
 */
export function repelPair(a: Body, b: Body): [Vec, Vec] {
  let dx = a.x - b.x;
  let dy = a.y - b.y;
  let dist = Math.hypot(dx, dy);
  if (dist < 1e-6) {
    dx = Math.cos(a.phase);
    dy = Math.sin(a.phase);
    dist = 1;
  }
  const gap = dist - a.r - b.r;
  if (gap >= PAIR_GAP) return [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  // Grows from 0 at PAIR_GAP to PAIR_ACCEL at contact, capped at 2x when overlapping.
  const mag = PAIR_ACCEL * Math.min(2, (PAIR_GAP - gap) / PAIR_GAP);
  const nx = dx / dist;
  const ny = dy / dist;
  const shareA = a.pinned ? 0 : b.pinned ? 1 : 0.5;
  const shareB = b.pinned ? 0 : a.pinned ? 1 : 0.5;
  return [
    { x: nx * mag * shareA, y: ny * mag * shareA },
    { x: -nx * mag * shareB, y: -ny * mag * shareB },
  ];
}

/** Normalised ellipse distance of a body inflated by its radius (<1 = intruding). */
export function ellipseDistance(x: number, y: number, r: number, ell: Ellipse): number {
  const ex = (x - ell.cx) / (ell.rx + r);
  const ey = (y - ell.cy) / (ell.ry + r);
  return Math.hypot(ex, ey);
}

/** Pushes a body out of the robot torso ellipse (inflated by the body radius). */
export function repelEllipse(b: Body, ell: Ellipse): Vec {
  const d = ellipseDistance(b.x, b.y, b.r, ell);
  if (d >= 1) return { x: 0, y: 0 };
  // Gradient of the ellipse function points outward.
  let gx = (b.x - ell.cx) / (ell.rx + b.r) ** 2;
  let gy = (b.y - ell.cy) / (ell.ry + b.r) ** 2;
  let len = Math.hypot(gx, gy);
  if (len < 1e-9) {
    gx = Math.cos(b.phase);
    gy = Math.sin(b.phase);
    len = 1;
  }
  const mag = ELLIPSE_ACCEL * (1 + (1 - d));
  return { x: (gx / len) * mag, y: (gy / len) * mag };
}

/** Home slot centres in field pixels. */
export function homeSlots(w: number, h: number): Vec[] {
  return HOME_SLOTS.map(([fx, fy]) => ({ x: fx * w, y: fy * h }));
}

export function torsoEllipse(w: number, h: number): Ellipse {
  return { cx: TORSO.cx * w, cy: TORSO.cy * h, rx: TORSO.rx * w, ry: TORSO.ry * h };
}

/**
 * Picks the best of 24 random candidate centres for a bubble of radius r:
 * the one with the largest clearance from other bodies and the torso.
 */
export function findFreeSpot(
  bodies: readonly Body[],
  rect: FieldRect,
  ell: Ellipse,
  r: number,
  rand: () => number = Math.random,
): Vec {
  const m = BOUNDS_INSET;
  const minX = Math.min(r + m, rect.w / 2);
  const maxX = Math.max(rect.w - r - m, rect.w / 2);
  const minY = Math.min(r + m, rect.h / 2);
  const maxY = Math.max(rect.h - r - m, rect.h / 2);
  let best: Vec = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  let bestScore = -Infinity;
  for (let i = 0; i < 24; i++) {
    const x = minX + rand() * (maxX - minX);
    const y = minY + rand() * (maxY - minY);
    let clearance = Infinity;
    for (const o of bodies) clearance = Math.min(clearance, Math.hypot(x - o.x, y - o.y) - r - o.r);
    // Torso clearance, approximated in pixels along the ellipse's scale.
    const torso = (ellipseDistance(x, y, r, ell) - 1) * Math.min(ell.rx + r, ell.ry + r);
    const score = Math.min(clearance, torso);
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  return best;
}
