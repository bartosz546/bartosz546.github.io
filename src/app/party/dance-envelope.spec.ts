import { MAX_FLASH_HZ } from '../config/party.config';
import { ENV_TIMES, FLASH_COINCIDE_MS, MAX_DT_S, allowRise, createFlashGuard, decay, follow, hop, spring } from './dance-envelope';

describe('dance-envelope', () => {
  describe('follow', () => {
    const { attack, release } = ENV_TIMES.bass;

    it('attacks faster than it releases', () => {
      const up = follow(0, 1, 0.016, attack, release);
      const down = 1 - follow(1, 0, 0.016, attack, release);
      expect(up).toBeGreaterThan(down * 3);
    });

    it('one 32 ms step equals two 16 ms steps', () => {
      const one = follow(0.2, 0.9, 0.032, 0.08, 0.35);
      const two = follow(follow(0.2, 0.9, 0.016, 0.08, 0.35), 0.9, 0.016, 0.08, 0.35);
      expect(one).toBeCloseTo(two, 10);
    });

    it('never overshoots the target', () => {
      let env = 0;
      for (let i = 0; i < 200; i++) {
        env = follow(env, 0.7, 0.05, 0.01, 0.1);
        expect(env).toBeLessThanOrEqual(0.7);
      }
      for (let i = 0; i < 200; i++) {
        env = follow(env, 0.1, 0.05, 0.01, 0.1);
        expect(env).toBeGreaterThanOrEqual(0.1);
      }
    });

    it('does not move with dt 0 (or a negative / NaN dt)', () => {
      expect(follow(0.3, 1, 0, attack, release)).toBe(0.3);
      expect(follow(0.3, 1, -1, attack, release)).toBe(0.3);
      expect(follow(0.3, 1, NaN, attack, release)).toBe(0.3);
    });

    it('clamps dt to MAX_DT_S (a tab back from the background)', () => {
      expect(follow(0, 1, 5, 0.25, 0.7)).toBeCloseTo(follow(0, 1, MAX_DT_S, 0.25, 0.7), 12);
      expect(follow(0, 1, 5, 0.25, 0.7)).toBeLessThan(0.2);
    });
  });

  describe('hop', () => {
    it.each([
      [-0.1, 0],
      [0, 0],
      [0.25, 0.75],
      [0.5, 1],
      [1, 0],
      [1.2, 0],
    ])('hop(%d) = %d', (u, v) => {
      expect(hop(u)).toBeCloseTo(v, 10);
    });
  });

  describe('spring', () => {
    it('is 1 on the hit, overshoots negative, and settles by 0.6 s', () => {
      expect(spring(0)).toBe(1);
      let min = 1;
      for (let t = 0; t < 0.6; t += 0.005) min = Math.min(min, spring(t));
      expect(min).toBeLessThan(-0.2);
      expect(min).toBeGreaterThan(-0.4);
      for (let t = 0.6; t < 2; t += 0.01) expect(Math.abs(spring(t))).toBeLessThan(0.02);
    });

    it('is 0 before a hit or with none', () => {
      expect(spring(-0.1)).toBe(0);
      expect(spring(Infinity)).toBe(0);
    });
  });

  describe('decay', () => {
    it('falls from 1 by e per τ, 0 before the hit or with none', () => {
      expect(decay(0, 0.12)).toBe(1);
      expect(decay(0.12, 0.12)).toBeCloseTo(Math.exp(-1), 10);
      expect(decay(-0.01, 0.12)).toBe(0);
      expect(decay(Infinity, 0.12)).toBe(0);
    });
  });

  describe('FlashGuard', () => {
    it('lets at most 3 rises through in any 1 s window, even at 8 Hz triggers', () => {
      const guard = createFlashGuard();
      const rises: number[] = [];
      for (let ms = 0; ms < 5000; ms += 125) if (allowRise(guard, ms)) rises.push(ms);
      expect(rises.length).toBeGreaterThan(0);
      for (const start of rises) {
        expect(rises.filter((r) => r >= start && r < start + 1000).length).toBeLessThanOrEqual(MAX_FLASH_HZ);
      }
      rises.slice(1).forEach((r, i) => expect(r - rises[i]).toBeGreaterThanOrEqual(1000 / MAX_FLASH_HZ));
    });
  });

  describe('FlashGuard coincidence', () => {
    it('joins changes within FLASH_COINCIDE_MS to the same flash without extending it', () => {
      const guard = createFlashGuard();
      expect(allowRise(guard, 1000)).toBe(true);
      expect(allowRise(guard, 1000 + FLASH_COINCIDE_MS)).toBe(true);
      expect(guard.lastRiseMs).toBe(1000);
      expect(allowRise(guard, 1000 + FLASH_COINCIDE_MS + 1)).toBe(false);
      expect(allowRise(guard, 1334)).toBe(true);
    });

    it('starts over when the clock steps back', () => {
      const guard = createFlashGuard();
      allowRise(guard, 5000);
      expect(allowRise(guard, 100)).toBe(true);
      expect(guard.lastRiseMs).toBe(100);
    });
  });
});
