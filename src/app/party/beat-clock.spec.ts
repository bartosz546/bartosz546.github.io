import {
  JITTER_S,
  barHue,
  beatAt,
  beatDuration,
  extrapolateTime,
  flashEveryNBeats,
  pulseEnvelope,
  reanchor,
} from './beat-clock';

describe('beat clock', () => {
  it('beatDuration(125) is 0.48s', () => {
    expect(beatDuration(125)).toBeCloseTo(0.48, 10);
  });

  it('beatAt maps times to beats, bars and beats in the bar', () => {
    expect(beatAt(0, 125)).toEqual({ index: 0, phase: 0, bar: 0, beatInBar: 0 });
    const almost = beatAt(0.479, 125);
    expect(almost.index).toBe(0);
    expect(almost.phase).toBeGreaterThan(0.99);
    expect(beatAt(0.48, 125)).toMatchObject({ index: 1, bar: 0, beatInBar: 1 });
    expect(beatAt(0.48, 125).phase).toBeCloseTo(0, 6);
    expect(beatAt(1.92, 125)).toMatchObject({ index: 4, bar: 1, beatInBar: 0 });
  });

  it('beatAt returns index -1 before the offset and shifts with it', () => {
    expect(beatAt(0.1, 125, 0.2)).toEqual({ index: -1, phase: 0, bar: -1, beatInBar: -1 });
    expect(beatAt(-1, 125).index).toBe(-1);
    expect(beatAt(0.2, 125, 0.2).index).toBe(0);
    expect(beatAt(0.68, 125, 0.2)).toMatchObject({ index: 1, beatInBar: 1 });
    expect(beatAt(0.6, 125, 0.2).index).toBe(0);
  });

  it('pulseEnvelope starts at 1 and decreases monotonically', () => {
    expect(pulseEnvelope(0)).toBe(1);
    let prev = Infinity;
    for (let p = 0; p <= 1; p += 0.05) {
      const v = pulseEnvelope(p);
      expect(v).toBeLessThan(prev);
      expect(v).toBeGreaterThan(0);
      prev = v;
    }
  });

  it('extrapolateTime advances from the anchor at the playback rate', () => {
    const anchor = { media: 10, perf: 1000 };
    expect(extrapolateTime(anchor, 1500)).toBeCloseTo(10.5);
    expect(extrapolateTime(anchor, 1500, 2)).toBeCloseTo(11);
  });

  it('reanchor ignores small backward jitter and resyncs on seeks', () => {
    const anchor = { media: 10, perf: 1000 };
    // 1s later the prediction is 11; a slightly stale 10.9 is jitter.
    expect(reanchor(anchor, 11 - JITTER_S / 2, 2000)).toBe(anchor);
    // A seek forward or back snaps.
    expect(reanchor(anchor, 40, 2000)).toEqual({ media: 40, perf: 2000 });
    expect(reanchor(anchor, 5, 2000)).toEqual({ media: 5, perf: 2000 });
    // Small forward drift is eased in.
    const eased = reanchor(anchor, 11.2, 2000);
    expect(eased.perf).toBe(2000);
    expect(eased.media).toBeGreaterThan(11);
    expect(eased.media).toBeLessThan(11.2);
    // No anchor yet: take the reading as is.
    expect(reanchor(null, 3, 500)).toEqual({ media: 3, perf: 500 });
  });

  it('flashEveryNBeats keeps beat flashes at or under 3 Hz', () => {
    expect(flashEveryNBeats(125)).toBe(1);
    expect(flashEveryNBeats(200)).toBe(2);
    expect(flashEveryNBeats(360)).toBe(2);
    expect(flashEveryNBeats(400)).toBe(3);
  });

  it('reanchor never steps time backwards short of a seek', () => {
    const anchor = { media: 10, perf: 1000 };
    // Predicted 11; a reading 0.3s behind holds the predicted time instead.
    expect(reanchor(anchor, 10.7, 2000)).toEqual({ media: 11, perf: 2000 });
  });

  it('barHue cycles through four hues', () => {
    expect([0, 1, 2, 3, 4, 5].map(barHue)).toEqual([0, -30, -60, 20, 0, -30]);
  });
});
