/** "Bag Raiders - Shooting Stars", served from public/audio (relative to <base href>). */
export const PARTY_AUDIO_SRC = 'audio/shooting-stars.mp3';
export const PARTY_TRACK_TITLE = 'Shooting Stars — Bag Raiders';
/** Pre-extracted audio features (`npm run features`), sampled by song time for the dance. */
export const PARTY_FEATURES_SRC = 'audio/shooting-stars.features.json';
/** Track length (s), for section progress when the features JSON is unavailable. */
export const PARTY_TRACK_DURATION_S = 231.735;

/** The track holds a constant 125 BPM: one beat every 0.48s, one 4/4 bar every 1.92s. */
export const PARTY_BPM = 125;
/**
 * Playback starts (and every loop restarts) at this cue point, 0:23.5, just after the chorus
 * drop (23.37s). Beats stay keyed to absolute song time, so the offset below still applies.
 */
export const PARTY_START_S = 23.5;
export const BEATS_PER_BAR = 4;
/**
 * Song time (s) of the first downbeat, used until the features JSON (whose detected
 * beatOffset replaces it) has loaded. Detected by `npm run features`: 0.33s.
 */
export const FIRST_BEAT_OFFSET_S = 0.33;

/** WCAG 2.3.1: nothing may flash more than three times per second. */
export const MAX_FLASH_HZ = 3;

export type PartySectionKind = 'intro' | 'verse' | 'build' | 'chorus';

/**
 * Song sections from `npm run features` (4-bar phrases on the detected beat grid, starts at
 * 0.33s + n·1.92s). Used only when the features JSON fails to load; empty → constant verse.
 */
export const PARTY_SECTION_MAP: readonly { start: number; kind: PartySectionKind }[] = [
  { start: 0, kind: 'intro' },
  { start: 15.69, kind: 'build' },
  { start: 23.37, kind: 'chorus' },
  { start: 107.85, kind: 'verse' },
  { start: 130.89, kind: 'build' },
  { start: 138.57, kind: 'chorus' },
  { start: 200.01, kind: 'verse' },
  { start: 223.05, kind: 'intro' },
];
