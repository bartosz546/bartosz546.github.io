import { InjectionToken } from '@angular/core';
import { PARTY_BPM, PARTY_FEATURES_SRC } from '../config/party.config';
import { AudioFeatures, parseFeatures } from './audio-features';

/** Loads the pre-extracted audio features; resolves null when unavailable. */
export type PartyFeaturesLoader = () => Promise<AudioFeatures | null>;

/**
 * Loads the dance features. Defaults to none (specs and non-browser renders never fetch);
 * the app config provides fetchPartyFeatures.
 */
export const PARTY_FEATURES_LOADER = new InjectionToken<PartyFeaturesLoader>('PARTY_FEATURES_LOADER', {
  providedIn: 'root',
  factory: () => () => Promise.resolve(null),
});

/** Fetches and validates the features JSON; null on any network, HTTP, format or tempo failure. */
export async function fetchPartyFeatures(
  fetchFn: typeof fetch | undefined = typeof fetch === 'function' ? fetch : undefined,
  src = PARTY_FEATURES_SRC,
): Promise<AudioFeatures | null> {
  if (!fetchFn) return null;
  try {
    const res = await fetchFn(src);
    if (!res.ok) return null;
    // The beat grid and the driver assume the configured tempo.
    return parseFeatures(await res.json(), PARTY_BPM);
  } catch {
    return null;
  }
}
