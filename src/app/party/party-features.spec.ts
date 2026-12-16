import { TestBed } from '@angular/core/testing';
import { PARTY_FEATURES_SRC } from '../config/party.config';
import { encodeU8, toFeaturesJson } from './audio-features';
import { PARTY_FEATURES_LOADER, fetchPartyFeatures } from './party-features';

function featuresJson() {
  return toFeaturesJson({
    version: 1,
    duration: 0.04,
    fps: 50,
    bpm: 125,
    beatOffset: 0.33,
    bass: Uint8Array.from([1, 2]),
    mid: Uint8Array.from([3, 4]),
    high: Uint8Array.from([5, 6]),
    rms: Uint8Array.from([7, 8]),
    kicks: [10],
    hats: [],
    sections: [{ start: 0, kind: 'chorus' }],
  });
}

const respond = (body: unknown, ok = true) =>
  vi.fn(() => Promise.resolve({ ok, status: ok ? 200 : 404, json: () => Promise.resolve(body) } as Response));

describe('party-features', () => {
  it('fetches the features JSON and parses it', async () => {
    const fetchFn = respond(featuresJson());
    const f = await fetchPartyFeatures(fetchFn as unknown as typeof fetch);
    expect(fetchFn).toHaveBeenCalledWith(PARTY_FEATURES_SRC);
    expect(PARTY_FEATURES_SRC).toBe('audio/shooting-stars.features.json');
    expect(f?.beatOffset).toBe(0.33);
    expect(f?.rms).toEqual(Uint8Array.from([7, 8]));
  });

  it('resolves null on a 404', async () => {
    expect(await fetchPartyFeatures(respond(featuresJson(), false) as unknown as typeof fetch)).toBeNull();
  });

  it('resolves null on bad JSON, an invalid payload or a network error', async () => {
    const badJson = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.reject(new SyntaxError('bad')) } as unknown as Response),
    );
    expect(await fetchPartyFeatures(badJson as unknown as typeof fetch)).toBeNull();
    expect(await fetchPartyFeatures(respond({ ...featuresJson(), rms: encodeU8(new Uint8Array(5)) }) as unknown as typeof fetch)).toBeNull();
    expect(await fetchPartyFeatures(respond({ ...featuresJson(), bpm: 128 }) as unknown as typeof fetch)).toBeNull();
    const offline = vi.fn(() => Promise.reject(new TypeError('offline')));
    expect(await fetchPartyFeatures(offline as unknown as typeof fetch)).toBeNull();
    expect(await fetchPartyFeatures(undefined)).toBeNull();
  });

  it('defaults to a loader that never fetches', async () => {
    const spy = vi.fn();
    vi.stubGlobal('fetch', spy);
    const loader = TestBed.inject(PARTY_FEATURES_LOADER);
    expect(await loader()).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
