import React, { useMemo, useRef, useState } from "react";
import { CheckCircle2, Download, Film, Loader2, X } from "lucide-react";
import { preloadProjectImages, renderStoryFrameAtTime } from "../canvas/renderScene";
import type { ExportOptions, PageAudioAsset, StorybookProject } from "../types";
import { buildMixedExportWav, getEnvelopeValueAt } from "../utils/audioMixer";
import {
  buildTimeline,
  findSegmentAtTime,
  formatTime,
  getDimensionsForAspect,
} from "../utils/storyEngine";

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  project: StorybookProject;
  audioMap: Record<string, PageAudioAsset | undefined>;
  mp4ServerExport: boolean;
}

export function ExportModal({
  open,
  onClose,
  project,
  audioMap,
  mp4ServerExport,
}: ExportModalProps) {
  const [options, setOptions] = useState<ExportOptions>({
    resolution: "720p",
    fps: 24,
    includeSubtitles: project.showSubtitles,
    includeTitleCard: project.includeTitleCard,
    includeEndCard: project.includeEndCard,
    includeMusic: project.musicPreset !== "none",
  });
  const [status, setStatus] = useState<"idle" | "rendering" | "done" | "error">("idle");
  const [phaseLabel, setPhaseLabel] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [fileSizeBytes, setFileSizeBytes] = useState<number>(0);
  const cancelRef = useRef(false);

  const { segments, totalDurationSec } = useMemo(
    () =>
      buildTimeline(project, audioMap, {
        includeTitleCard: options.includeTitleCard,
        includeEndCard: options.includeEndCard,
      }),
    [project, audioMap, options.includeTitleCard, options.includeEndCard],
  );

  const dims = getDimensionsForAspect(project.aspectRatio, options.resolution);
  const totalFrames = Math.max(1, Math.ceil(totalDurationSec * options.fps));
  const voicedCount = project.pages.filter((p) => Boolean(audioMap[p.id])).length;

  if (!open) return null;

  async function handleStartExport() {
    cancelRef.current = false;
    setStatus("rendering");
    setErrorMsg(null);
    setDownloadUrl(null);
    setProgressPct(2);
    setPhaseLabel("Preparing artwork and audio track...");

    let sessionId: string | null = null;

    try {
      if (!mp4ServerExport) {
        throw new Error(
          "Server MP4 encoder (FFmpeg) is unavailable in this environment. Please try again in a container with FFmpeg enabled.",
        );
      }

      await preloadProjectImages(project);

      const { wavBlob, envelopesByPageId } = await buildMixedExportWav({
        segments,
        totalDurationSec,
        audioMap,
        musicPreset: options.includeMusic ? project.musicPreset : "none",
        musicVolume: project.musicVolume,
      });

      if (cancelRef.current) return;

      // Start FFmpeg session
      setPhaseLabel("Starting MP4 encoder...");
      const startRes = await fetch("/api/export/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fps: options.fps,
          width: dims.width,
          height: dims.height,
        }),
      });
      const startData = await startRes.json();
      if (!startRes.ok) {
        throw new Error(startData.error || "Could not initialize MP4 export.");
      }
      sessionId = startData.sessionId as string;

      // Upload mixed audio WAV
      setProgressPct(8);
      setPhaseLabel("Uploading synchronized narration & music...");
      const audioForm = new FormData();
      audioForm.append("audio", wavBlob, "audio.wav");
      const audioRes = await fetch(`/api/export/${sessionId}/audio`, {
        method: "POST",
        body: audioForm,
      });
      if (!audioRes.ok) {
        const d = await audioRes.json().catch(() => ({}));
        throw new Error(d.error || "Failed to upload audio track.");
      }

      // Render deterministic JPEG frames offscreen in small batches
      const offscreen = document.createElement("canvas");
      offscreen.width = dims.width;
      offscreen.height = dims.height;
      const ctx = offscreen.getContext("2d");
      if (!ctx) throw new Error("Unable to create 2D canvas context.");

      const batchSize = 20;
      let batch: Blob[] = [];
      let batchStartIndex = 0;

      const flushBatch = async () => {
        if (batch.length === 0) return;
        const fd = new FormData();
        fd.append("startIndex", String(batchStartIndex));
        batch.forEach((blob, idx) => {
          fd.append("frames", blob, `frame_${batchStartIndex + idx}.jpg`);
        });
        const res = await fetch(`/api/export/${sessionId}/frames`, {
          method: "POST",
          body: fd,
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || "Failed to upload video frames.");
        }
        batch = [];
      };

      for (let i = 0; i < totalFrames; i++) {
        if (cancelRef.current) {
          if (sessionId) void fetch(`/api/export/${sessionId}`, { method: "DELETE" });
          return;
        }
        const t = i / options.fps;
        const { segment, localTimeSec } = findSegmentAtTime(segments, t);
        let mouthOpen = 0;
        if (segment?.kind === "page" && segment.pageId) {
          mouthOpen = getEnvelopeValueAt(
            envelopesByPageId[segment.pageId],
            Math.max(0, localTimeSec - 0.15),
          );
        }

        renderStoryFrameAtTime({
          ctx,
          width: dims.width,
          height: dims.height,
          project,
          segments,
          timeSec: t,
          showSubtitles: options.includeSubtitles,
          mouthOpen,
          isPlaying: true,
        });

        const blob = await new Promise<Blob>((resolve, reject) => {
          offscreen.toBlob(
            (b) => (b ? resolve(b) : reject(new Error("Frame encoding failed."))),
            "image/jpeg",
            0.86,
          );
        });

        if (batch.length === 0) batchStartIndex = i;
        batch.push(blob);

        if (batch.length >= batchSize || i === totalFrames - 1) {
          await flushBatch();
          const pct = 10 + Math.round(((i + 1) / totalFrames) * 76);
          setProgressPct(pct);
          setPhaseLabel(`Rendering frames (${i + 1} / ${totalFrames})...`);
        }
      }

      // Finalize H.264 / AAC MP4 encoding
      setProgressPct(90);
      setPhaseLabel("Encoding H.264 / AAC MP4 file...");
      const finishRes = await fetch(`/api/export/${sessionId}/finish`, {
        method: "POST",
      });
      const finishData = await finishRes.json();
      if (!finishRes.ok) {
        throw new Error(finishData.error || "MP4 encoding failed.");
      }

      const safeTitle =
        project.title.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48) || "fableframe_storybook";
      setDownloadUrl(`${finishData.downloadUrl}?name=${encodeURIComponent(safeTitle)}`);
      setFileSizeBytes(Number(finishData.fileSizeBytes) || 0);
      setProgressPct(100);
      setPhaseLabel("Your MP4 storybook video is ready.");
      setStatus("done");
    } catch (err) {
      if (sessionId) {
        void fetch(`/api/export/${sessionId}`, { method: "DELETE" });
      }
      setErrorMsg(err instanceof Error ? err.message : "Export failed.");
      setStatus("error");
    }
  }

  function handleClose() {
    if (status === "rendering") {
      cancelRef.current = true;
    }
    setStatus("idle");
    setErrorMsg(null);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#E5E7EB] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Film className="h-5 w-5 text-[#1D4ED8]" />
            <h2 id="export-modal-title" className="font-display text-xl font-semibold text-[#111827]">
              Export MP4 video
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close export modal"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#F1F5F9] hover:text-[#111827]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Summary */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4B5563] tabular-nums border-b border-[#F1F5F9] pb-4">
            <span className="font-semibold text-[#111827]">{project.title}</span>
            <span aria-hidden="true">·</span>
            <span>{formatTime(totalDurationSec)}</span>
            <span aria-hidden="true">·</span>
            <span>{dims.width}×{dims.height}</span>
            <span aria-hidden="true">·</span>
            <span>{voicedCount}/{project.pages.length} voiced</span>
          </div>

          {status === "idle" || status === "error" ? (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="export-res" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Resolution
                  </label>
                  <select
                    id="export-res"
                    value={options.resolution}
                    onChange={(e) =>
                      setOptions((o) => ({ ...o, resolution: e.target.value as "720p" | "1080p" }))
                    }
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                  >
                    <option value="720p">720p HD (Fast)</option>
                    <option value="1080p">1080p Full HD</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="export-fps" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Frame rate
                  </label>
                  <select
                    id="export-fps"
                    value={options.fps}
                    onChange={(e) =>
                      setOptions((o) => ({ ...o, fps: Number(e.target.value) as 24 | 30 }))
                    }
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] tabular-nums"
                  >
                    <option value={24}>24 fps (Storybook)</option>
                    <option value={30}>30 fps (Smooth)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm text-[#374151]">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={options.includeSubtitles}
                    onChange={(e) => setOptions((o) => ({ ...o, includeSubtitles: e.target.checked }))}
                    className="h-4 w-4 rounded border-[#D1D5DB] text-[#1D4ED8]"
                  />
                  Burn in subtitles
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={options.includeMusic}
                    onChange={(e) => setOptions((o) => ({ ...o, includeMusic: e.target.checked }))}
                    className="h-4 w-4 rounded border-[#D1D5DB] text-[#1D4ED8]"
                  />
                  Include music bed
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={options.includeTitleCard}
                    onChange={(e) => setOptions((o) => ({ ...o, includeTitleCard: e.target.checked }))}
                    className="h-4 w-4 rounded border-[#D1D5DB] text-[#1D4ED8]"
                  />
                  Opening title cover
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={options.includeEndCard}
                    onChange={(e) => setOptions((o) => ({ ...o, includeEndCard: e.target.checked }))}
                    className="h-4 w-4 rounded border-[#D1D5DB] text-[#1D4ED8]"
                  />
                  Closing “The End” card
                </label>
              </div>

              {voicedCount === 0 && (
                <p className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-2.5 text-xs text-[#92400E]">
                  No voiceover clips are generated yet. You can still export now with music/animation, or visit Voiceovers first to add multilingual narration.
                </p>
              )}

              {errorMsg && (
                <div role="alert" className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-medium text-[#374151] hover:bg-[#F1F5F9]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleStartExport()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2 text-sm font-medium text-white hover:bg-[#1E40AF]"
                >
                  <Film className="h-4 w-4" />
                  Render & Export MP4
                </button>
              </div>
            </>
          ) : status === "rendering" ? (
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-3 text-sm font-medium text-[#111827]">
                <Loader2 className="h-4 w-4 animate-spin text-[#1D4ED8]" />
                <span>{phaseLabel}</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                <div
                  className="h-full bg-[#1D4ED8] transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-[#6B7280] tabular-nums">
                <span>{totalFrames} total frames · H.264 / AAC</span>
                <span>{progressPct}%</span>
              </div>
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleClose}
                  className="rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-1.5 text-xs font-medium text-[#374151] hover:bg-[#F1F5F9]"
                >
                  Cancel Export
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <div className="flex items-start gap-3 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-4">
                <CheckCircle2 className="h-5 w-5 text-[#15803D] shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold text-[#166534]">Export complete</p>
                  <p className="text-xs text-[#166534]/80 mt-0.5 tabular-nums">
                    MP4 (H.264 / AAC) · {dims.width}×{dims.height} · {(fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleClose}
                  className="rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-medium text-[#374151] hover:bg-[#F1F5F9]"
                >
                  Done
                </button>
                {downloadUrl && (
                  <a
                    href={downloadUrl}
                    download
                    className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2 text-sm font-medium text-white hover:bg-[#1E40AF]"
                  >
                    <Download className="h-4 w-4" />
                    Download MP4
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
