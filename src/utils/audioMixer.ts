import type { AmbientMusicPreset, PageAudioAsset } from "../types";
import type { TimelineSegment } from "./storyEngine";
import { computeAmplitudeEnvelope, encodeWavFromPcm, synthesizeAmbientBed } from "./wavUtils";

export interface DecodedAudioEntry {
  dataUrl: string;
  buffer: AudioBuffer;
  envelope: Float32Array;
  binsPerSec: number;
}

const decodedCache = new Map<string, DecodedAudioEntry>();

function getAudioContext(): AudioContext {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new Ctx();
}

export async function decodeAudioDataUrl(dataUrl: string): Promise<DecodedAudioEntry | null> {
  if (!dataUrl) return null;
  const cached = decodedCache.get(dataUrl);
  if (cached) return cached;

  try {
    const res = await fetch(dataUrl);
    const arr = await res.arrayBuffer();
    const ctx = getAudioContext();
    const buffer = await ctx.decodeAudioData(arr);
    await ctx.close().catch(() => {});
    const mono = buffer.getChannelData(0);
    const binsPerSec = 30;
    const envelope = computeAmplitudeEnvelope(mono, buffer.sampleRate, binsPerSec);
    const entry: DecodedAudioEntry = { dataUrl, buffer, envelope, binsPerSec };
    decodedCache.set(dataUrl, entry);
    return entry;
  } catch {
    return null;
  }
}

export function getEnvelopeValueAt(entry: DecodedAudioEntry | null | undefined, localTimeSec: number): number {
  if (!entry || entry.envelope.length === 0 || localTimeSec < 0) return 0;
  const idx = Math.floor(localTimeSec * entry.binsPerSec);
  if (idx < 0 || idx >= entry.envelope.length) return 0;
  return entry.envelope[idx];
}

/**
 * Mixes all page narration WAVs at exact timeline offsets plus the optional ambient music bed
 * into a single 24kHz mono WAV Blob ready for FFmpeg AAC muxing.
 */
export async function buildMixedExportWav(params: {
  segments: TimelineSegment[];
  totalDurationSec: number;
  audioMap: Record<string, PageAudioAsset | undefined>;
  musicPreset: AmbientMusicPreset;
  musicVolume: number;
}): Promise<{ wavBlob: Blob; envelopesByPageId: Record<string, DecodedAudioEntry> }> {
  const sampleRate = 24000;
  const totalSamples = Math.max(sampleRate, Math.ceil(params.totalDurationSec * sampleRate));
  const mix = new Float32Array(totalSamples);
  const envelopesByPageId: Record<string, DecodedAudioEntry> = {};

  // Ambient music bed first
  if (params.musicPreset !== "none" && params.musicVolume > 0) {
    const bed = synthesizeAmbientBed(
      params.musicPreset,
      params.totalDurationSec,
      sampleRate,
      params.musicVolume,
    );
    for (let i = 0; i < Math.min(bed.length, mix.length); i++) {
      mix[i] += bed[i];
    }
  }

  // Layer each page's decoded narration audio with gentle ducking on music underneath
  for (const seg of params.segments) {
    if (seg.kind !== "page" || !seg.pageId) continue;
    const asset = params.audioMap[seg.pageId];
    if (!asset?.dataUrl) continue;
    const decoded = await decodeAudioDataUrl(asset.dataUrl);
    if (!decoded) continue;
    envelopesByPageId[seg.pageId] = decoded;

    const srcData = decoded.buffer.getChannelData(0);
    const srcRate = decoded.buffer.sampleRate;
    const ratio = srcRate / sampleRate;
    const targetLen = Math.floor(srcData.length / ratio);
    const startIdx = Math.floor((seg.startSec + 0.15) * sampleRate);

    for (let i = 0; i < targetLen; i++) {
      const dest = startIdx + i;
      if (dest < 0 || dest >= mix.length) break;
      const srcPos = i * ratio;
      const i0 = Math.floor(srcPos);
      const frac = srcPos - i0;
      const s0 = srcData[i0] ?? 0;
      const s1 = srcData[Math.min(srcData.length - 1, i0 + 1)] ?? s0;
      const voiceSample = s0 + (s1 - s0) * frac;
      // Softly duck music where voiceover plays
      mix[dest] = Math.max(-0.98, Math.min(0.98, mix[dest] * 0.55 + voiceSample * 0.96));
    }
  }

  const wavBytes = encodeWavFromPcm([mix], sampleRate);
  return {
    wavBlob: new Blob([wavBytes.buffer as ArrayBuffer], { type: "audio/wav" }),
    envelopesByPageId,
  };
}
