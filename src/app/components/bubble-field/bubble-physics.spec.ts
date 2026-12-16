import {
  Body,
  MAX_SPEED,
  MIN_SPEED,
  applyBounds,
  ellipseDistance,
  findFreeSpot,
  homeSlots,
  repelEllipse,
  repelPair,
  stepBody,
  torsoEllipse,
  wander,
} from './bubble-physics';

function body(over: Partial<Body> = {}): Body {
  return { x: 100, y: 100, vx: 10, vy: 0, r: 40, phase: 0, pinned: false, ...over };
}

/** Deterministic LCG for repeatable candidates. */
function seeded(seed = 42): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('bubble physics', () => {
  const rect = { w: 1280, h: 740 };

  it('wander returns a unit vector', () => {
    for (const t of [0, 1.3, 7, 42]) {
      const v = wander(t, 1.1);
      expect(Math.hypot(v.x, v.y)).toBeCloseTo(1, 6);
    }
  });

  it('clamps speed between MIN and MAX', () => {
    expect([MIN_SPEED, MAX_SPEED]).toEqual([16, 40]);
    const fast = body({ vx: 500, vy: 0 });
    stepBody(fast, { x: 0, y: 0 }, 0.016);
    expect(Math.hypot(fast.vx, fast.vy)).toBeCloseTo(MAX_SPEED, 6);

    const slow = body({ vx: 1, vy: 0 });
    stepBody(slow, { x: 0, y: 0 }, 0.016);
    expect(Math.hypot(slow.vx, slow.vy)).toBeCloseTo(MIN_SPEED, 6);
  });

  it('damping decays speed towards the minimum without acceleration', () => {
    const b = body({ vx: 38, vy: 0 });
    stepBody(b, { x: 0, y: 0 }, 0.5);
    const s = Math.hypot(b.vx, b.vy);
    expect(s).toBeLessThan(38);
    expect(s).toBeGreaterThanOrEqual(MIN_SPEED);
  });

  it('does not move pinned bodies', () => {
    const b = body({ pinned: true });
    stepBody(b, { x: 100, y: 100 }, 0.05);
    expect([b.x, b.y]).toEqual([100, 100]);
  });

  it('bounds push back from every edge and hard-clamp at the edge', () => {
    expect(applyBounds(body({ x: 45, y: 370 }), rect).x).toBeGreaterThan(0);
    expect(applyBounds(body({ x: 1235, y: 370 }), rect).x).toBeLessThan(0);
    expect(applyBounds(body({ x: 640, y: 45 }), rect).y).toBeGreaterThan(0);
    expect(applyBounds(body({ x: 640, y: 695 }), rect).y).toBeLessThan(0);

    const inside = applyBounds(body({ x: 640, y: 370 }), rect);
    expect([inside.x, inside.y]).toEqual([0, 0]);

    const out = body({ x: -20, y: 900, vx: -10, vy: 10 });
    applyBounds(out, rect);
    expect(out.x).toBe(out.r);
    expect(out.y).toBe(rect.h - out.r);
    expect(out.vx).toBeGreaterThanOrEqual(0);
    expect(out.vy).toBeLessThanOrEqual(0);
  });

  it('pair repulsion is symmetric and only acts when close', () => {
    const a = body({ x: 100, y: 100 });
    const b = body({ x: 180, y: 100 });
    const [fa, fb] = repelPair(a, b);
    expect(fa.x).toBeLessThan(0);
    expect(fb.x).toBeCloseTo(-fa.x, 9);
    expect(fb.y).toBeCloseTo(-fa.y, 9);

    const far = repelPair(a, body({ x: 400, y: 100 }));
    expect(far[0]).toEqual({ x: 0, y: 0 });
    expect(far[1]).toEqual({ x: 0, y: 0 });
  });

  it('pushes a body inside the torso ellipse outward', () => {
    const ell = torsoEllipse(rect.w, rect.h);
    const b = body({ x: ell.cx + 30, y: ell.cy });
    const f = repelEllipse(b, ell);
    expect(f.x).toBeGreaterThan(0);
    expect(repelEllipse(body({ x: 60, y: 60 }), ell)).toEqual({ x: 0, y: 0 });
  });

  it('places every home slot outside the torso ellipse', () => {
    const ell = torsoEllipse(rect.w, rect.h);
    for (const s of homeSlots(rect.w, rect.h)) {
      expect(ellipseDistance(s.x, s.y, 0, ell)).toBeGreaterThan(1);
    }
  });

  it('findFreeSpot avoids overlapping other bodies and the torso', () => {
    const ell = torsoEllipse(rect.w, rect.h);
    const others = homeSlots(rect.w, rect.h)
      .slice(0, 7)
      .map((h) => body({ x: h.x, y: h.y, r: 70 }));
    const spot = findFreeSpot(others, rect, ell, 70, seeded());
    for (const o of others) {
      expect(Math.hypot(spot.x - o.x, spot.y - o.y)).toBeGreaterThan(o.r + 70);
    }
    expect(ellipseDistance(spot.x, spot.y, 70, ell)).toBeGreaterThan(1);
    expect(spot.x).toBeGreaterThanOrEqual(70);
    expect(spot.x).toBeLessThanOrEqual(rect.w - 70);
  });
});
