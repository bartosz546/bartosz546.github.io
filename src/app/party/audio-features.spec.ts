import {
  AudioFeatures,
  FEATURE_SR,
  FFT_N,
  bandEnergies,
  decodeU8,
  encodeU8,
  estimateBeatOffset,
  extractFeatures,
  fft,
  frameRms,
  lastOnsetAtOrBefore,
  parseFeatures,
  sampleFeatures,
  segmentSections,
  toFeaturesJson,
} from './audio-features';

/** Seeded LCG in [0,1): deterministic noise. */
function lcg(seed = 7): () => number {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

const SR = FEATURE_SR;

function sineFrame(hz: number, amp = 0.5): { re: Float64Array; im: Float64Array } {
  const re = new Float64Array(FFT_N);
  const im = new Float64Array(FFT_N);
  for (let i = 0; i < FFT_N; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT_N);
    re[i] = amp * Math.sin((2 * Math.PI * hz * i) / SR) * w;
  }
  fft(re, im);
  return { re, im };
}

function noise(seconds: number, amp: number, rnd = lcg()): Float32Array {
  const pcm = new Float32Array(Math.round(seconds * SR));
  for (let i = 0; i < pcm.length; i++) pcm[i] = (rnd() - 0.5) * 2 * amp;
  return pcm;
}

/** Adds a decaying sine burst at time t. */
function burst(pcm: Float32Array, t: number, hz: number, amp: number, tau: number, len: number): void {
  const s = Math.round(t * SR);
  for (let i = 0; i < len * SR && s + i < pcm.length; i++) {
    pcm[s + i] += amp * Math.exp(-i / SR / tau) * Math.sin((2 * Math.PI * hz * i) / SR);
  }
}

function feature(overrides: Partial<AudioFeatures> = {}): AudioFeatures {
  return {
    version: 1,
    duration: 0.08,
    fps: 50,
    bpm: 125,
    beatOffset: 0.1,
    bass: Uint8Array.from([0, 255, 51, 0]),
    mid: Uint8Array.from([0, 0, 0, 0]),
    high: Uint8Array.from([255, 255, 255, 255]),
    rms: Uint8Array.from([10, 20, 30, 40]),
    kicks: [20],
    hats: [],
    sections: [{ start: 0, kind: 'verse' }],
    ...overrides,
  };
}

describe('audio-features', () => {
  describe('fft', () => {
    it('puts a 440 Hz sine (22.05 kHz, N 2048) in bin 41', () => {
      const { re, im } = sineFrame(440);
      let best = 0;
      let bestMag = -1;
      for (let k = 1; k < FFT_N / 2; k++) {
        const mag = Math.hypot(re[k], im[k]);
        if (mag > bestMag) {
          bestMag = mag;
          best = k;
        }
      }
      expect(best).toBe(41);
    });
  });

  describe('bandEnergies', () => {
    it.each([
      [60, 'bass'],
      [1000, 'mid'],
      [5000, 'high'],
    ] as const)('%d Hz lands in %s', (hz, band) => {
      const { re, im } = sineFrame(hz);
      const e = bandEnergies(re, im, SR);
      const others = (['bass', 'mid', 'high'] as const).filter((b) => b !== band);
      for (const o of others) expect(e[band]).toBeGreaterThan(e[o] * 5);
    });
  });

  describe('frameRms', () => {
    it('is a/√2 for a sine of amplitude a', () => {
      const pcm = new Float32Array(4410);
      for (let i = 0; i < pcm.length; i++) pcm[i] = 0.6 * Math.sin((2 * Math.PI * 100 * i) / SR);
      expect(frameRms(pcm, 0, pcm.length)).toBeCloseTo(0.6 / Math.SQRT2, 3);
    });

    it('treats samples beyond the ends as silence', () => {
      expect(frameRms(new Float32Array(10), -5, 20)).toBe(0);
      expect(frameRms(new Float32Array(0), 0, 0)).toBe(0);
    });
  });

  describe('extractFeatures', () => {
    it('turns silence into zeros, never NaN', () => {
      const f = extractFeatures(new Float32Array(SR * 2), SR);
      for (const s of [f.bass, f.mid, f.high, f.rms]) expect(s.every((v) => v === 0)).toBe(true);
      expect(f.kicks).toEqual([]);
      expect(f.hats).toEqual([]);
      expect(Number.isFinite(f.beatOffset)).toBe(true);
      expect(f.sections.length).toBeGreaterThan(0);
    });

    it('gives 400 uint8 frames of consistent length for 8 s', () => {
      const f = extractFeatures(noise(8, 0.2), SR);
      for (const s of [f.bass, f.mid, f.high, f.rms]) {
        expect(s).toBeInstanceOf(Uint8Array);
        expect(s.length).toBe(400);
      }
      expect(f.fps).toBe(50);
      expect(f.duration).toBe(8);
      expect(Math.max(...f.rms)).toBe(255);
    });

    it('detects every kick of a 60 Hz train within ±20 ms, once each', () => {
      const pcm = noise(8, 0.01);
      const truth: number[] = [];
      for (let t = 0.13; t < 7.7; t += 0.48) {
        truth.push(t * 1000);
        burst(pcm, t, 60, 0.8, 0.08, 0.25);
      }
      const f = extractFeatures(pcm, SR);
      expect(f.kicks.length).toBe(truth.length);
      f.kicks.forEach((k, i) => expect(Math.abs(k - truth[i])).toBeLessThanOrEqual(20));
      f.kicks.slice(1).forEach((k, i) => expect(k - f.kicks[i]).toBeGreaterThanOrEqual(200));
      expect(Math.abs(f.beatOffset - 0.13)).toBeLessThanOrEqual(0.01);
    });

    it('hears 6 kHz 8th-note bursts as hats, not kicks', () => {
      const pcm = noise(6, 0.005);
      const truth: number[] = [];
      for (let t = 0.12; t < 5.8; t += 0.24) {
        truth.push(t * 1000);
        burst(pcm, t, 6000, 0.4, 0.015, 0.05);
      }
      const f = extractFeatures(pcm, SR);
      expect(f.kicks).toEqual([]);
      expect(f.hats.length).toBe(truth.length);
      f.hats.forEach((h, i) => expect(Math.abs(h - truth[i])).toBeLessThanOrEqual(20));
    });
  });

  describe('estimateBeatOffset', () => {
    /** Bass flux with a Gaussian bump on every beat from phase. */
    function flux(phase: number, seconds = 20): Float64Array {
      const out = new Float64Array(seconds * 50);
      for (let t = phase; t < seconds; t += 0.48) {
        for (let i = 0; i < out.length; i++) out[i] += Math.exp(-(((i / 50 - t) / 0.015) ** 2));
      }
      return out;
    }

    it('finds the grid phase', () => {
      expect(Math.abs(estimateBeatOffset(flux(0.13), 50, 125) - 0.13)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(estimateBeatOffset(flux(0.33), 50, 125) - 0.33)).toBeLessThanOrEqual(0.01);
    });

    it('stays under one beat, wrapping near the end of it', () => {
      expect(Math.abs(estimateBeatOffset(flux(0.47), 50, 125) - 0.47)).toBeLessThanOrEqual(0.01);
      // Bumps at 0.475 s: the answer is that phase or (wrapped) ~0.
      const o = estimateBeatOffset(flux(0.475), 50, 125);
      expect(o).toBeLessThan(0.48);
      expect(Math.min(Math.abs(o - 0.475), Math.abs(o + 0.48 - 0.475))).toBeLessThanOrEqual(0.01);
    });
  });

  describe('segmentSections', () => {
    const FPB = 96; // frames per bar at 125 BPM, 50 fps

    function build(bars: { rms: number | [number, number]; bass: number; high: number | [number, number] }[]) {
      const rms: number[] = [];
      const bass: number[] = [];
      const high: number[] = [];
      const val = (v: number | [number, number], u: number) => (typeof v === 'number' ? v : v[0] + (v[1] - v[0]) * u);
      for (const b of bars) {
        for (let i = 0; i < FPB; i++) {
          rms.push(val(b.rms, i / FPB));
          bass.push(b.bass);
          high.push(val(b.high, i / FPB));
        }
      }
      return { rms, bass, high };
    }

    it('reads intro / verse / build / chorus at phrase boundaries', () => {
      const low = { rms: 0.05, bass: 0.1, high: 0.2 };
      const mid = { rms: 0.35, bass: 0.5, high: 0.4 };
      const loud = { rms: 1, bass: 1, high: 0.9 };
      const rising = Array.from({ length: 4 }, (_, i) => ({
        rms: [0.3 + 0.15 * i, 0.45 + 0.15 * i] as [number, number],
        bass: 0.5 + 0.1 * i,
        high: [0.4 + 0.125 * i, 0.525 + 0.125 * i] as [number, number],
      }));
      const { rms, bass, high } = build([
        ...Array(8).fill(low),
        ...Array(8).fill(mid),
        ...rising,
        ...Array(8).fill(loud),
      ]);
      expect(segmentSections(rms, bass, high, 50, 125, 0)).toEqual([
        { start: 0, kind: 'intro' },
        { start: 15.36, kind: 'verse' },
        { start: 30.72, kind: 'build' },
        { start: 38.4, kind: 'chorus' },
      ]);
    });

    it('does not open a section for a single loud bar', () => {
      const low = { rms: 0.05, bass: 0.1, high: 0.2 };
      const loud = { rms: 1, bass: 1, high: 0.9 };
      const bars = [...Array(8).fill(low), ...Array(8).fill(loud)];
      bars[3] = loud;
      const { rms, bass, high } = build(bars);
      expect(segmentSections(rms, bass, high, 50, 125, 0)).toEqual([
        { start: 0, kind: 'intro' },
        { start: 15.36, kind: 'chorus' },
      ]);
    });

    it('marks a phrase ending in a pre-drop break before a chorus as build', () => {
      const mid = { rms: 0.35, bass: 0.5, high: 0.4 };
      const gap = { rms: 0, bass: 0, high: 0 };
      const loud = { rms: 1, bass: 1, high: 0.9 };
      const { rms, bass, high } = build([...Array(4).fill(mid), mid, mid, mid, gap, ...Array(8).fill(loud)]);
      expect(segmentSections(rms, bass, high, 50, 125, 0).map((s) => s.kind)).toEqual(['verse', 'build', 'chorus']);
    });
  });

  describe('encodeU8 / decodeU8', () => {
    it('round-trips every byte value', () => {
      const u8 = Uint8Array.from({ length: 70000 }, (_, i) => (i * 37) % 256);
      expect(decodeU8(encodeU8(u8))).toEqual(u8);
    });
  });

  describe('parseFeatures', () => {
    const good = () => toFeaturesJson(feature()) as unknown as Record<string, unknown>;

    it('parses valid JSON', () => {
      const f = parseFeatures(JSON.parse(JSON.stringify(good())));
      expect(f?.bass).toEqual(Uint8Array.from([0, 255, 51, 0]));
      expect(f?.kicks).toEqual([20]);
      expect(f?.sections).toEqual([{ start: 0, kind: 'verse' }]);
    });

    it.each([
      ['null', () => null],
      ['a string', () => 'nope'],
      ['the wrong version', () => ({ ...good(), version: 2 })],
      ['fps 0', () => ({ ...good(), fps: 0 })],
      ['negative fps', () => ({ ...good(), fps: -50 })],
      ['a length mismatch', () => ({ ...good(), rms: encodeU8(new Uint8Array(3)) })],
      ['bad base64', () => ({ ...good(), mid: '%%%' })],
      ['non-numeric kicks', () => ({ ...good(), kicks: ['a'] })],
      ['an unknown section kind', () => ({ ...good(), sections: [{ start: 0, kind: 'drop' }] })],
      ['a negative beat offset', () => ({ ...good(), beatOffset: -0.01 })],
      ['a beat offset of a whole beat', () => ({ ...good(), beatOffset: 0.48 })],
    ])('returns null for %s', (_, make) => {
      expect(parseFeatures(make())).toBeNull();
    });

    it('rejects a tempo other than the expected one', () => {
      expect(parseFeatures(good(), 125)).not.toBeNull();
      expect(parseFeatures({ ...good(), bpm: 128 }, 125)).toBeNull();
      expect(parseFeatures({ ...good(), bpm: 128 })).not.toBeNull();
    });
  });

  describe('sampleFeatures', () => {
    it('interpolates linearly between frames', () => {
      const s = sampleFeatures(feature(), 0.01);
      expect(s.bass).toBeCloseTo(0.5, 5);
      expect(s.rms).toBeCloseTo(15 / 255, 5);
      expect(s.high).toBe(1);
    });

    it('clamps to the track', () => {
      const f = feature();
      expect(sampleFeatures(f, -3).rms).toBeCloseTo(10 / 255, 5);
      expect(sampleFeatures(f, 99).rms).toBeCloseTo(40 / 255, 5);
      expect(sampleFeatures(f, NaN).rms).toBeCloseTo(10 / 255, 5);
    });
  });

  describe('lastOnsetAtOrBefore', () => {
    const times = [100, 200, 300];
    it.each([
      [50, -1],
      [100, 0],
      [199, 0],
      [200, 1],
      [300, 2],
      [9999, 2],
    ])('at %d ms → %d', (t, idx) => {
      expect(lastOnsetAtOrBefore(times, t)).toBe(idx);
    });

    it('is -1 for no onsets', () => {
      expect(lastOnsetAtOrBefore([], 100)).toBe(-1);
    });
  });
});
