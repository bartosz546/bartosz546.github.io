/**
 * Audio features for the Party Mode dance, after the HyperFrames audio-reactive method:
 * decode once offline, store per-frame band energies + onsets as JSON, and sample them by
 * song time at runtime (no live analyser, fully deterministic).
 *
 * Pure and import-free (erasable TypeScript only) so scripts/extract-audio-features.mjs can
 * import it straight from Node, and the app can import the same parser/sampler.
 */

export const FEATURES_VERSION = 1;
/** Feature frames per second. */
export const FEATURE_FPS = 50;
/** Decode sample rate used by the extractor. */
export const FEATURE_SR = 22050;
/** FFT size (Hann window centred on each frame time). */
export const FFT_N = 2048;
/** Perceived loudness ≈ amplitude^0.6 (Stevens' power law). */
export const LOUDNESS_EXP = 0.6;
/** log1p(k·v) compression gain for band magnitudes. */
const LOG_K = 10;

export const BAND_HZ = {
  bass: [30, 150],
  mid: [150, 2000],
  high: [2000, 10000],
} as const;

export type SectionKind = 'intro' | 'verse' | 'build' | 'chorus';

export interface Section {
  /** Song time (s) the section starts at. */
  start: number;
  kind: SectionKind;
}

/** Parsed features: every series is uint8 (0-255 = 0-1), one value per frame. */
export interface AudioFeatures {
  version: 1;
  duration: number;
  fps: number;
  bpm: number;
  beatOffset: number;
  bass: Uint8Array;
  mid: Uint8Array;
  high: Uint8Array;
  rms: Uint8Array;
  /** Onset times in ms, ascending. */
  kicks: number[];
  hats: number[];
  sections: Section[];
}

/** JSON shape on disk (series as base64). */
export interface AudioFeaturesJson {
  version: 1;
  duration: number;
  fps: number;
  bpm: number;
  beatOffset: number;
  bass: string;
  mid: string;
  high: string;
  rms: string;
  kicks: number[];
  hats: number[];
  sections: Section[];
}

export interface FeatureSample {
  bass: number;
  mid: number;
  high: number;
  rms: number;
}

export interface BandValues {
  bass: number;
  mid: number;
  high: number;
}

const SECTION_KINDS: readonly string[] = ['intro', 'verse', 'build', 'chorus'];

// ---------------------------------------------------------------- base64

export function encodeU8(u8: Uint8Array): string {
  let s = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < u8.length; i += CHUNK) {
    s += String.fromCharCode.apply(null, Array.from(u8.subarray(i, i + CHUNK)));
  }
  return btoa(s);
}

export function decodeU8(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// ---------------------------------------------------------------- parse / sample

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function numArray(v: unknown): number[] | null {
  if (!Array.isArray(v)) return null;
  for (const n of v) if (!isNum(n)) return null;
  return v as number[];
}

/**
 * Validates the JSON; null on wrong version, bad fps, a tempo other than expectedBpm (when
 * given), a beat offset outside [0, one beat), or a series length mismatch.
 */
export function parseFeatures(json: unknown, expectedBpm?: number): AudioFeatures | null {
  if (!json || typeof json !== 'object') return null;
  const j = json as Record<string, unknown>;
  if (j['version'] !== FEATURES_VERSION) return null;
  const fps = j['fps'];
  const duration = j['duration'];
  const bpm = j['bpm'];
  const beatOffset = j['beatOffset'];
  if (!isNum(fps) || fps <= 0 || !isNum(duration) || duration <= 0 || !isNum(bpm) || bpm <= 0) return null;
  if (expectedBpm !== undefined && bpm !== expectedBpm) return null;
  if (!isNum(beatOffset) || beatOffset < 0 || beatOffset >= 60 / bpm) return null;
  const series: Uint8Array[] = [];
  for (const key of ['bass', 'mid', 'high', 'rms']) {
    const raw = j[key];
    if (typeof raw !== 'string') return null;
    try {
      series.push(decodeU8(raw));
    } catch {
      return null;
    }
  }
  const len = series[0].length;
  if (len === 0 || series.some((s) => s.length !== len)) return null;
  const kicks = numArray(j['kicks']);
  const hats = numArray(j['hats']);
  if (!kicks || !hats) return null;
  const rawSections = j['sections'];
  if (!Array.isArray(rawSections)) return null;
  const sections: Section[] = [];
  for (const s of rawSections) {
    const o = s as Record<string, unknown> | null;
    if (!o || !isNum(o['start']) || typeof o['kind'] !== 'string' || !SECTION_KINDS.includes(o['kind'])) return null;
    sections.push({ start: o['start'], kind: o['kind'] as SectionKind });
  }
  return {
    version: 1,
    duration,
    fps,
    bpm,
    beatOffset,
    bass: series[0],
    mid: series[1],
    high: series[2],
    rms: series[3],
    kicks: [...kicks].sort((a, b) => a - b),
    hats: [...hats].sort((a, b) => a - b),
    sections: sections.sort((a, b) => a.start - b.start),
  };
}

function lerpSeries(s: Uint8Array, i0: number, i1: number, u: number): number {
  return (s[i0] + (s[i1] - s[i0]) * u) / 255;
}

function frameAt(f: AudioFeatures, t: number): number {
  const len = f.bass.length;
  const tc = Math.min(f.duration, Math.max(0, Number.isFinite(t) ? t : 0));
  return Math.min(len - 1, Math.max(0, tc * f.fps));
}

/**
 * Linearly interpolated features (0-1) at song time t (clamped to [0, duration]), written
 * into out when given (no allocation on the per-frame path).
 */
export function sampleFeatures(f: AudioFeatures, t: number, out?: FeatureSample): FeatureSample {
  const x = frameAt(f, t);
  const i0 = Math.floor(x);
  const i1 = Math.min(f.bass.length - 1, i0 + 1);
  const u = x - i0;
  const o = out ?? { bass: 0, mid: 0, high: 0, rms: 0 };
  o.bass = lerpSeries(f.bass, i0, i1, u);
  o.mid = lerpSeries(f.mid, i0, i1, u);
  o.high = lerpSeries(f.high, i0, i1, u);
  o.rms = lerpSeries(f.rms, i0, i1, u);
  return o;
}

/** One series (0-1) at song time t, interpolated like sampleFeatures. */
export function sampleSeries(f: AudioFeatures, series: Uint8Array, t: number): number {
  const x = frameAt(f, t);
  const i0 = Math.floor(x);
  return lerpSeries(series, i0, Math.min(series.length - 1, i0 + 1), x - i0);
}

/** Index of the last onset at or before tMs (binary search), or -1. */
export function lastOnsetAtOrBefore(times: readonly number[], tMs: number): number {
  let lo = 0;
  let hi = times.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= tMs) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

// ---------------------------------------------------------------- DSP

/** In-place iterative radix-2 FFT. Length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

function bandBins(sr: number, n: number, lo: number, hi: number): [number, number] {
  const from = Math.max(1, Math.ceil((lo * n) / sr));
  const to = Math.min(n / 2, Math.floor((hi * n) / sr));
  return [from, to];
}

/** Compressed band magnitude log1p(k·sqrt(Σ|X|²)/(N/4)) for bass, mid and high. */
export function bandEnergies(re: Float64Array, im: Float64Array, sr: number): BandValues {
  const n = re.length;
  const norm = n / 4;
  const band = (lo: number, hi: number) => {
    const [a, b] = bandBins(sr, n, lo, hi);
    let sum = 0;
    for (let k = a; k <= b; k++) sum += re[k] * re[k] + im[k] * im[k];
    return Math.log1p((LOG_K * Math.sqrt(sum)) / norm);
  };
  return {
    bass: band(BAND_HZ.bass[0], BAND_HZ.bass[1]),
    mid: band(BAND_HZ.mid[0], BAND_HZ.mid[1]),
    high: band(BAND_HZ.high[0], BAND_HZ.high[1]),
  };
}

/** Time-domain RMS over pcm[start, start+len) (zero beyond the ends). */
export function frameRms(pcm: Float32Array, start: number, len: number): number {
  if (len <= 0) return 0;
  let sum = 0;
  const end = Math.min(pcm.length, start + len);
  for (let i = Math.max(0, start); i < end; i++) sum += pcm[i] * pcm[i];
  return Math.sqrt(sum / len);
}

function percentile(values: ArrayLike<number>, p: number): number {
  const arr = Array.from(values).filter((v) => Number.isFinite(v));
  if (!arr.length) return 0;
  arr.sort((a, b) => a - b);
  const idx = Math.min(arr.length - 1, Math.max(0, Math.round((p / 100) * (arr.length - 1))));
  return arr[idx];
}

/** Scales by the series' own 98th percentile, clamps to [0,1], quantises to uint8. */
function normaliseU8(values: Float64Array): Uint8Array {
  const p = percentile(values, 98);
  const out = new Uint8Array(values.length);
  if (!(p > 1e-9)) return out;
  for (let i = 0; i < values.length; i++) {
    const v = values[i] / p;
    out[i] = Math.round(Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0)) * 255);
  }
  return out;
}

/**
 * Peak-picks a spectral-flux series: flux above median(±0.25 s)·1.5 + δ that is the local
 * max within ±40 ms; peaks closer than minGapS to the previous kept one are dropped.
 * δ is 8% of the series' 98th percentile, but at least minDelta (so noise never fires).
 * Returns onset times in ms.
 */
export function pickOnsets(flux: ArrayLike<number>, fps: number, minGapS: number, minDelta = 0): number[] {
  const n = flux.length;
  const half = Math.max(1, Math.round(0.25 * fps));
  const near = Math.max(1, Math.round(0.04 * fps));
  const delta = Math.max(minDelta, 0.08 * percentile(flux, 98));
  const out: number[] = [];
  let last = -Infinity;
  const win: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = flux[i];
    if (!(v > 0)) continue;
    win.length = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(n - 1, i + half); j++) win.push(flux[j]);
    win.sort((a, b) => a - b);
    const median = win[win.length >> 1];
    if (v <= median * 1.5 + delta) continue;
    let isMax = true;
    for (let j = Math.max(0, i - near); j <= Math.min(n - 1, i + near); j++) {
      if (flux[j] > v || (flux[j] === v && j < i)) {
        isMax = false;
        break;
      }
    }
    if (!isMax) continue;
    // Parabolic refinement to sub-frame precision.
    const a = i > 0 ? flux[i - 1] : v;
    const c = i < n - 1 ? flux[i + 1] : v;
    const den = a - 2 * v + c;
    const d = den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0;
    const t = Math.max(0, (i + d) / fps);
    if (t - last < minGapS - 1e-9) continue;
    last = t;
    out.push(Math.round(t * 1000));
  }
  return out;
}

function interp(series: ArrayLike<number>, x: number): number {
  if (x < 0 || x > series.length - 1) return 0;
  const i0 = Math.floor(x);
  const i1 = Math.min(series.length - 1, i0 + 1);
  const u = x - i0;
  return series[i0] + (series[i1] - series[i0]) * u;
}

/**
 * Song time (s, 0 ≤ offset < one beat) of the beat grid that best fits the bass flux: scans
 * phases in 5 ms steps, summing the (interpolated) flux on every beat. Frame sampling makes
 * the best score a plateau between frames, so the centre of the (circular) plateau wins.
 */
export function estimateBeatOffset(bassFlux: ArrayLike<number>, fps: number, bpm = 125): number {
  const beat = 60 / bpm;
  const step = 0.005;
  const dur = bassFlux.length / fps;
  const n = Math.max(1, Math.round(beat / step));
  const scores = new Float64Array(n);
  let max = -Infinity;
  for (let s = 0; s < n; s++) {
    let score = 0;
    for (let t = s * step; t < dur; t += beat) score += interp(bassFlux, t * fps);
    scores[s] = score;
    if (score > max) max = score;
  }
  if (!(max > 0)) return 0;
  const near = (i: number) => scores[((i % n) + n) % n] >= max * (1 - 1e-3);
  let best = 0;
  for (let i = 0; i < n; i++) if (scores[i] === max) {
    best = i;
    break;
  }
  let lo = best;
  let hi = best;
  while (hi - lo < n - 1 && near(lo - 1)) lo--;
  while (hi - lo < n - 1 && near(hi + 1)) hi++;
  const centre = (((lo + hi) / 2) * step) % beat;
  return Math.round((((centre % beat) + beat) % beat) * 1000) / 1000;
}

function mean(series: ArrayLike<number>, from: number, to: number): number {
  const a = Math.max(0, Math.floor(from));
  const b = Math.min(series.length, Math.floor(to));
  if (b <= a) return 0;
  let s = 0;
  for (let i = a; i < b; i++) s += series[i];
  return s / (b - a);
}

/**
 * 4-bar phrases on the bar grid, classified by loudness (normalised by the 90th percentile
 * of phrase means): quiet → intro (also breakdowns/outro), loud with bass → chorus, else
 * verse; a verse right before a chorus whose energy or highs rise ≥ 0.1, or a verse/intro
 * phrase before a chorus that ends in a break (pre-drop: last bar under half the phrase's
 * energy, phrase energy ≥ 0.25) → build.
 * Energy is perceptual loudness, rms^0.6 (Stevens), so quiet verses are not read as intro.
 * Neighbouring phrases of the same kind merge.
 */
export function segmentSections(
  rms: ArrayLike<number>,
  bass: ArrayLike<number>,
  high: ArrayLike<number>,
  fps: number,
  bpm: number,
  offset: number,
): Section[] {
  const bar = (4 * 60) / bpm;
  const phraseS = 4 * bar;
  const dur = rms.length / fps;
  if (dur <= 0) return [{ start: 0, kind: 'verse' }];
  interface Phrase {
    start: number;
    end: number;
    e: number;
    b: number;
    h: number;
    eRise: number;
    hRise: number;
    lastE: number;
  }
  const loud = Float64Array.from(rms, (v) => Math.pow(Math.max(0, v), LOUDNESS_EXP));
  const phrases: Phrase[] = [];
  for (let p = 0; ; p++) {
    const start = p === 0 ? 0 : offset + p * phraseS;
    const end = Math.min(dur, offset + (p + 1) * phraseS);
    if (start >= dur) break;
    const fa = start * fps;
    const fb = end * fps;
    const firstBar = [fa, Math.min(fb, (offset + p * phraseS + bar) * fps)];
    const lastBar = [Math.max(fa, (offset + (p + 1) * phraseS - bar) * fps), fb];
    phrases.push({
      start,
      end,
      e: mean(loud, fa, fb),
      b: mean(bass, fa, fb),
      h: mean(high, fa, fb),
      eRise: mean(loud, lastBar[0], lastBar[1]) - mean(loud, firstBar[0], firstBar[1]),
      hRise: mean(high, lastBar[0], lastBar[1]) - mean(high, firstBar[0], firstBar[1]),
      lastE: mean(loud, lastBar[0], lastBar[1]),
    });
    if (end >= dur) break;
  }
  const pe = percentile(phrases.map((p) => p.e), 90) || 1;
  const pb = percentile(phrases.map((p) => p.b), 90) || 1;
  const ph = percentile(phrases.map((p) => p.h), 90) || 1;
  const kinds: SectionKind[] = phrases.map((p) => {
    const e = p.e / pe;
    const b = p.b / pb;
    if (e < 0.45) return 'intro';
    if (e >= 0.8 && b >= 0.55) return 'chorus';
    return 'verse';
  });
  for (let i = 0; i < phrases.length - 1; i++) {
    if (kinds[i + 1] !== 'chorus') continue;
    const p = phrases[i];
    // A pre-drop break may pull a quiet verse under the intro threshold; silence never builds.
    const preDrop = p.end - p.start >= phraseS - 1e-6 && p.lastE < 0.5 * p.e && p.e / pe >= 0.25;
    if (kinds[i] === 'intro' && preDrop) {
      kinds[i] = 'build';
      continue;
    }
    if (kinds[i] !== 'verse') continue;
    const prev = i > 0 ? phrases[i - 1] : null;
    const rise = Math.max(
      p.eRise / pe,
      p.hRise / ph,
      prev ? (p.e - prev.e) / pe : 0,
      prev ? (p.h - prev.h) / ph : 0,
    );
    if (rise >= 0.1 || preDrop) kinds[i] = 'build';
  }
  const out: Section[] = [];
  phrases.forEach((p, i) => {
    if (out.length && out[out.length - 1].kind === kinds[i]) return;
    out.push({ start: Math.round(p.start * 1000) / 1000, kind: kinds[i] });
  });
  return out;
}

/** Absolute flux floors for onsets (summed log-magnitude rise over the band's bins). */
export const KICK_MIN_FLUX = 0.5;
export const HAT_MIN_FLUX = 1;

/** Latency correction applied to detected onsets and the beat grid (ms). */
export const ONSET_LAG_MS = 10;

/** Everything the extractor computes, before JSON encoding. */
export interface ExtractedFeatures extends AudioFeatures {
  bassFlux: Float64Array;
  highFlux: Float64Array;
}

/** Full analysis of mono PCM: bands, RMS, onsets, beat offset and sections. */
export function extractFeatures(pcm: Float32Array, sr: number, bpm = 125): ExtractedFeatures {
  const fps = FEATURE_FPS;
  const hop = Math.round(sr / fps);
  const frames = Math.max(1, Math.ceil(pcm.length / hop));
  const n = FFT_N;
  const window = new Float64Array(n);
  for (let i = 0; i < n; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const bass = new Float64Array(frames);
  const mid = new Float64Array(frames);
  const high = new Float64Array(frames);
  const rms = new Float64Array(frames);
  const bassFlux = new Float64Array(frames);
  const highFlux = new Float64Array(frames);
  const [b0, b1] = bandBins(sr, n, BAND_HZ.bass[0], BAND_HZ.bass[1]);
  const [h0, h1] = bandBins(sr, n, BAND_HZ.high[0], BAND_HZ.high[1]);
  const prevBass = new Float64Array(b1 - b0 + 1);
  const prevHigh = new Float64Array(h1 - h0 + 1);
  const norm = n / 4;
  const logMag = (k: number) => Math.log1p((LOG_K * Math.sqrt(re[k] * re[k] + im[k] * im[k])) / norm);
  for (let f = 0; f < frames; f++) {
    const centre = f * hop;
    const from = centre - n / 2;
    for (let i = 0; i < n; i++) {
      const j = from + i;
      re[i] = j >= 0 && j < pcm.length ? pcm[j] * window[i] : 0;
      im[i] = 0;
    }
    fft(re, im);
    const bands = bandEnergies(re, im, sr);
    bass[f] = bands.bass;
    mid[f] = bands.mid;
    high[f] = bands.high;
    rms[f] = frameRms(pcm, centre - (hop >> 1), hop);
    let fb = 0;
    for (let k = b0; k <= b1; k++) {
      const m = logMag(k);
      if (f > 0) fb += Math.max(0, m - prevBass[k - b0]);
      prevBass[k - b0] = m;
    }
    let fh = 0;
    for (let k = h0; k <= h1; k++) {
      const m = logMag(k);
      if (f > 0) fh += Math.max(0, m - prevHigh[k - h0]);
      prevHigh[k - h0] = m;
    }
    bassFlux[f] = fb;
    highFlux[f] = fh;
  }
  // Flux peaks while a hit is still entering the centred window, ~10 ms early (measured on
  // synthetic kick trains): shift onsets and the beat grid by that lag.
  const kicks = pickOnsets(bassFlux, fps, 0.2, KICK_MIN_FLUX).map((ms) => ms + ONSET_LAG_MS);
  const hats = pickOnsets(highFlux, fps, 0.09, HAT_MIN_FLUX).map((ms) => ms + ONSET_LAG_MS);
  const beat = 60 / bpm;
  const lagged = estimateBeatOffset(bassFlux, fps, bpm) + ONSET_LAG_MS / 1000;
  const beatOffset = Math.round((lagged % beat) * 1000) / 1000;
  const u8 = {
    bass: normaliseU8(bass),
    mid: normaliseU8(mid),
    high: normaliseU8(high),
    rms: normaliseU8(rms),
  };
  const sections = segmentSections(u8.rms, u8.bass, u8.high, fps, bpm, beatOffset);
  return {
    version: 1,
    duration: Math.round((pcm.length / sr) * 1000) / 1000,
    fps,
    bpm,
    beatOffset,
    ...u8,
    kicks,
    hats,
    sections,
    bassFlux,
    highFlux,
  };
}

/** JSON-ready form (drops the flux series). */
export function toFeaturesJson(f: AudioFeatures): AudioFeaturesJson {
  return {
    version: 1,
    duration: f.duration,
    fps: f.fps,
    bpm: f.bpm,
    beatOffset: f.beatOffset,
    bass: encodeU8(f.bass),
    mid: encodeU8(f.mid),
    high: encodeU8(f.high),
    rms: encodeU8(f.rms),
    kicks: f.kicks,
    hats: f.hats,
    sections: f.sections,
  };
}
