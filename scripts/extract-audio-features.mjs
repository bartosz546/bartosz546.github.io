// Pre-extracts Party Mode audio features (HyperFrames audio-reactive method):
//   node scripts/extract-audio-features.mjs <in.mp3> <out.json>
// Decodes with ffmpeg (mono, 22.05 kHz, f32le), analyses with the app's own pure module
// (src/app/party/audio-features.ts, run by Node's type stripping) and writes the JSON the
// app samples at runtime. The MP3 is only read.
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: node scripts/extract-audio-features.mjs <in.mp3> <out.json>');
  process.exit(2);
}

const moduleUrl = pathToFileURL(resolve(import.meta.dirname, '../src/app/party/audio-features.ts')).href;
const { FEATURE_SR, extractFeatures, toFeaturesJson } = await import(moduleUrl);

function decode(file) {
  return new Promise((ok, fail) => {
    const ff = spawn('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(FEATURE_SR), '-f', 'f32le', '-'], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const chunks = [];
    ff.stdout.on('data', (c) => chunks.push(c));
    ff.on('error', fail);
    ff.on('close', (code) => {
      if (code !== 0) return fail(new Error(`ffmpeg exited with ${code}`));
      const buf = Buffer.concat(chunks);
      const bytes = buf.length - (buf.length % 4);
      // Copy into an aligned buffer for the Float32Array view.
      const aligned = new Uint8Array(bytes);
      aligned.set(buf.subarray(0, bytes));
      ok(new Float32Array(aligned.buffer));
    });
  });
}

const pcm = await decode(resolve(input));
const started = performance.now();
const features = extractFeatures(pcm, FEATURE_SR, 125);
const json = JSON.stringify(toFeaturesJson(features));
await writeFile(resolve(output), json + '\n');

const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
console.log(`duration   ${features.duration}s, ${features.bass.length} frames @ ${features.fps} fps`);
console.log(`analysis   ${Math.round(performance.now() - started)} ms`);
console.log(`beatOffset ${features.beatOffset}s`);
console.log(`kicks      ${features.kicks.length}, hats ${features.hats.length}`);
console.log('sections');
for (const s of features.sections) console.log(`  ${fmt(s.start).padStart(8)}  (${s.start}s)  ${s.kind}`);
console.log(`wrote      ${output} (${(Buffer.byteLength(json) / 1024).toFixed(1)} kB)`);
