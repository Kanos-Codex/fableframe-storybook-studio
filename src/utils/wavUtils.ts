import type { AmbientMusicPreset } from "../types";

/**
 * Encodes floating-point mono or stereo PCM samples (-1..1) into a standard 16-bit RIFF WAV Uint8Array.
 */
export function encodeWavFromPcm(
  channels: Float32Array[],
  sampleRate: number,
): Uint8Array {
  const numChannels = Math.max(1, channels.length);
  const numSamples = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numSamples * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] ?? 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Uint8Array(buffer);
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Computes approximate duration in seconds from a RIFF WAV byte buffer header.
 */
export function parseWavDurationSec(bytes: Uint8Array): number {
  if (bytes.byteLength < 44) return 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (riff !== "RIFF") return 0;
  const byteRate = view.getUint32(28, true);
  if (!byteRate) return 0;
  const dataSize = Math.max(0, bytes.byteLength - 44);
  return Math.round((dataSize / byteRate) * 100) / 100;
}

/**
 * Computes normalized RMS speech envelope samples (e.g., 30 bins per second) for animated character lip-sync.
 */
export function computeAmplitudeEnvelope(
  samples: Float32Array,
  sampleRate: number,
  binsPerSec = 30,
): Float32Array {
  if (samples.length === 0 || sampleRate <= 0) return new Float32Array(0);
  const windowSize = Math.max(1, Math.floor(sampleRate / binsPerSec));
  const numBins = Math.ceil(samples.length / windowSize);
  const env = new Float32Array(numBins);
  let maxVal = 0.001;

  for (let b = 0; b < numBins; b++) {
    const start = b * windowSize;
    const end = Math.min(samples.length, start + windowSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = samples[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    env[b] = rms;
    if (rms > maxVal) maxVal = rms;
  }

  for (let b = 0; b < numBins; b++) {
    env[b] = Math.min(1, env[b] / Math.max(0.08, maxVal * 0.85));
  }
  return env;
}

/**
 * Synthesizes a calm procedural ambient music bed (mono Float32Array) for both live playback and MP4 export.
 */
export function synthesizeAmbientBed(
  preset: AmbientMusicPreset,
  durationSec: number,
  sampleRate: number,
  volume = 0.22,
): Float32Array {
  const length = Math.max(0, Math.floor(durationSec * sampleRate));
  const out = new Float32Array(length);
  if (preset === "none" || length === 0 || volume <= 0) return out;

  // Gentle pentatonic progression (C major / A minor warm storybook feel)
  const chords = [
    [261.63, 329.63, 392.0, 523.25], // C
    [220.0, 261.63, 329.63, 392.0], // Am7
    [174.61, 220.0, 261.63, 349.23], // F
    [196.0, 246.94, 293.66, 392.0], // G
  ];

  const fadeSamples = Math.min(Math.floor(sampleRate * 1.5), Math.floor(length / 4));

  if (preset === "music_box") {
    const stepSec = 0.72;
    const totalSteps = Math.ceil(durationSec / stepSec);
    for (let step = 0; step < totalSteps; step++) {
      const chord = chords[Math.floor(step / 4) % chords.length];
      const freq = chord[step % chord.length] * 2;
      const startSample = Math.floor(step * stepSec * sampleRate);
      const noteLen = Math.floor(1.4 * sampleRate);
      for (let i = 0; i < noteLen && startSample + i < length; i++) {
        const t = i / sampleRate;
        const env = Math.min(1, t / 0.015) * Math.exp(-t * 3.1);
        const wave =
          Math.sin(2 * Math.PI * freq * t) * 0.7 +
          Math.sin(2 * Math.PI * freq * 2.002 * t) * 0.2;
        out[startSample + i] += wave * env * 0.22;
      }
    }
  } else if (preset === "warm_harp") {
    const barSec = 3.2;
    const totalBars = Math.ceil(durationSec / barSec);
    for (let bar = 0; bar < totalBars; bar++) {
      const chord = chords[bar % chords.length];
      for (let n = 0; n < chord.length; n++) {
        const startSec = bar * barSec + n * 0.28;
        const startSample = Math.floor(startSec * sampleRate);
        const noteLen = Math.floor(2.8 * sampleRate);
        const freq = chord[n];
        for (let i = 0; i < noteLen && startSample + i < length; i++) {
          const t = i / sampleRate;
          const env = Math.min(1, t / 0.04) * Math.exp(-t * 1.45);
          const wave =
            Math.sin(2 * Math.PI * freq * t) * 0.75 +
            Math.sin(2 * Math.PI * freq * 2 * t) * 0.18;
          out[startSample + i] += wave * env * 0.18;
        }
      }
    }
  } else if (preset === "forest_breeze") {
    const barSec = 4.0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const chord = chords[Math.floor(t / barSec) % chords.length];
      const swell = 0.55 + 0.45 * Math.sin((2 * Math.PI * t) / barSec - Math.PI / 2);
      const pad =
        (Math.sin(2 * Math.PI * (chord[0] / 2) * t) +
          Math.sin(2 * Math.PI * (chord[1] / 2) * t) * 0.7 +
          Math.sin(2 * Math.PI * chord[2] * t) * 0.35) *
        0.11 *
        swell;
      out[i] += pad;
    }
  }

  // Apply master volume + smooth fade in/out
  for (let i = 0; i < length; i++) {
    let gain = volume;
    if (fadeSamples > 0) {
      if (i < fadeSamples) gain *= i / fadeSamples;
      else if (i > length - fadeSamples) gain *= (length - i) / fadeSamples;
    }
    out[i] = Math.max(-0.95, Math.min(0.95, out[i] * gain));
  }

  return out;
}
