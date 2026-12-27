import test from "node:test";
import assert from "node:assert/strict";
import {
  computeAmplitudeEnvelope,
  encodeWavFromPcm,
  parseWavDurationSec,
  synthesizeAmbientBed,
} from "./wavUtils";

test("encodeWavFromPcm writes valid RIFF WAV header and matches duration", () => {
  const sampleRate = 24000;
  const pcm = new Float32Array(sampleRate * 2); // 2 seconds
  for (let i = 0; i < pcm.length; i++) {
    pcm[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.5;
  }
  const wav = encodeWavFromPcm([pcm], sampleRate);
  assert.equal(wav.byteLength, 44 + sampleRate * 2 * 2);
  assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), "RIFF");
  assert.equal(String.fromCharCode(wav[8], wav[9], wav[10], wav[11]), "WAVE");
  assert.equal(parseWavDurationSec(wav), 2);
});

test("computeAmplitudeEnvelope normalizes speech energy between 0 and 1", () => {
  const sr = 2400;
  const samples = new Float32Array(sr);
  for (let i = 0; i < sr / 2; i++) samples[i] = 0.6;
  const env = computeAmplitudeEnvelope(samples, sr, 10);
  assert.equal(env.length, 10);
  assert.ok(env[0] > 0.7);
  assert.equal(env[9], 0);
});

test("synthesizeAmbientBed produces bounded audio for presets and silence for none", () => {
  const silent = synthesizeAmbientBed("none", 2, 8000, 0.3);
  assert.ok(silent.every((s) => s === 0));

  const music = synthesizeAmbientBed("music_box", 3, 8000, 0.25);
  assert.equal(music.length, 24000);
  const peak = music.reduce((m, s) => Math.max(m, Math.abs(s)), 0);
  assert.ok(peak > 0.01 && peak <= 0.95);
});
