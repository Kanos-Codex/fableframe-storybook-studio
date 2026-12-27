import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Subtitles,
} from "lucide-react";
import { LANGUAGE_OPTIONS } from "../data/presets";
import { preloadProjectImages, renderStoryFrameAtTime } from "../canvas/renderScene";
import type { PageAudioAsset, StorybookProject } from "../types";
import {
  decodeAudioDataUrl,
  getEnvelopeValueAt,
  type DecodedAudioEntry,
} from "../utils/audioMixer";
import {
  buildTimeline,
  findSegmentAtTime,
  formatTime,
  getDimensionsForAspect,
} from "../utils/storyEngine";
import { synthesizeAmbientBed } from "../utils/wavUtils";

interface StageViewProps {
  project: StorybookProject;
  audioMap: Record<string, PageAudioAsset | undefined>;
  initialPageIndex?: number | null;
  onUpdateProject: (patch: Partial<StorybookProject>) => void;
  onOpenExport: () => void;
}

export function StageView({
  project,
  audioMap,
  initialPageIndex,
  onUpdateProject,
  onOpenExport,
}: StageViewProps) {
  const { segments, totalDurationSec } = useMemo(
    () => buildTimeline(project, audioMap),
    [project, audioMap],
  );
  const canvasDims = useMemo(
    () => getDimensionsForAspect(project.aspectRatio, "720p"),
    [project.aspectRatio],
  );

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [imagesReady, setImagesReady] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const currentTimeRef = useRef(0);
  const playingRef = useRef(false);
  const speedRef = useRef(1);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activePageAudioIdRef = useRef<string | null>(null);
  const musicCtxRef = useRef<AudioContext | null>(null);
  const musicSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const decodedMapRef = useRef<Record<string, DecodedAudioEntry>>({});

  currentTimeRef.current = currentTime;
  playingRef.current = isPlaying;
  speedRef.current = playbackRate;

  // Preload painted backdrop images & decoded audio lip-sync envelopes
  useEffect(() => {
    let active = true;
    void preloadProjectImages(project).then(() => {
      if (active) setImagesReady(true);
    });
    return () => {
      active = false;
    };
  }, [project]);

  useEffect(() => {
    let cancelled = false;
    const loadEnvelopes = async () => {
      for (const page of project.pages) {
        const asset = audioMap[page.id];
        if (asset?.dataUrl && decodedMapRef.current[page.id]?.dataUrl !== asset.dataUrl) {
          const decoded = await decodeAudioDataUrl(asset.dataUrl);
          if (decoded && !cancelled) {
            decodedMapRef.current[page.id] = decoded;
          }
        }
      }
    };
    void loadEnvelopes();
    return () => {
      cancelled = true;
    };
  }, [project.pages, audioMap]);

  // Jump to requested page when coming from StoryView "Preview Stage"
  useEffect(() => {
    if (typeof initialPageIndex === "number" && initialPageIndex >= 0) {
      const seg = segments.find((s) => s.kind === "page" && s.pageIndex === initialPageIndex);
      if (seg) {
        stopMedia();
        setCurrentTime(seg.startSec + 0.5);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPageIndex]);

  function stopMedia() {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    activePageAudioIdRef.current = null;
    if (musicSrcRef.current) {
      try {
        musicSrcRef.current.stop();
      } catch {
        // Already stopped
      }
      musicSrcRef.current = null;
    }
    if (musicCtxRef.current) {
      void musicCtxRef.current.close().catch(() => {});
      musicCtxRef.current = null;
    }
  }

  function startMusicBed() {
    if (project.musicPreset === "none" || project.musicVolume <= 0) return;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const sr = 24000;
      const loopDur = Math.max(12.8, Math.min(32, totalDurationSec || 16));
      const samples = synthesizeAmbientBed(project.musicPreset, loopDur, sr, project.musicVolume * 0.65);
      const buf = ctx.createBuffer(1, samples.length, sr);
      buf.getChannelData(0).set(samples);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(ctx.destination);
      src.start();
      musicCtxRef.current = ctx;
      musicSrcRef.current = src;
    } catch {
      // AudioContext blocked until gesture or unavailable
    }
  }

  function syncNarrationAudio(timeSec: number) {
    const { segment, localTimeSec } = findSegmentAtTime(segments, timeSec);
    if (!segment || segment.kind !== "page" || !segment.pageId) {
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
        activePageAudioIdRef.current = null;
      }
      return;
    }

    const asset = audioMap[segment.pageId];
    if (!asset?.dataUrl) {
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
        activePageAudioIdRef.current = null;
      }
      return;
    }

    if (activePageAudioIdRef.current !== segment.pageId) {
      if (activeAudioRef.current) activeAudioRef.current.pause();
      const el = new Audio(asset.dataUrl);
      el.playbackRate = speedRef.current;
      el.currentTime = Math.max(0, Math.min(localTimeSec - 0.15, asset.durationSec));
      activeAudioRef.current = el;
      activePageAudioIdRef.current = segment.pageId;
      void el.play().catch(() => {});
    }
  }

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopMedia();
    };
  }, []);

  // Main render loop (drives live animation even while paused for crisp ambient motion!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastTick = performance.now();
    let lastUiUpdate = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTick) / 1000);
      lastTick = now;

      let t = currentTimeRef.current;
      if (playingRef.current && totalDurationSec > 0) {
        t += dt * speedRef.current;
        if (t >= totalDurationSec) {
          t = totalDurationSec;
          playingRef.current = false;
          setIsPlaying(false);
          stopMedia();
        } else {
          syncNarrationAudio(t);
        }
        currentTimeRef.current = t;
        if (now - lastUiUpdate > 100) {
          setCurrentTime(t);
          lastUiUpdate = now;
        }
      }

      const { segment, localTimeSec } = findSegmentAtTime(segments, t);
      let mouthOpen = 0;
      if (playingRef.current && segment?.kind === "page" && segment.pageId) {
        const entry = decodedMapRef.current[segment.pageId];
        mouthOpen = getEnvelopeValueAt(entry, Math.max(0, localTimeSec - 0.15));
      }

      renderStoryFrameAtTime({
        ctx,
        width: canvas.width,
        height: canvas.height,
        project,
        segments,
        timeSec: t,
        showSubtitles: project.showSubtitles,
        mouthOpen,
        isPlaying: playingRef.current,
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, segments, totalDurationSec, imagesReady, audioMap]);

  function handleTogglePlay() {
    if (isPlaying) {
      setIsPlaying(false);
      stopMedia();
      return;
    }
    let startAt = currentTime;
    if (startAt >= totalDurationSec - 0.1) {
      startAt = 0;
      setCurrentTime(0);
      currentTimeRef.current = 0;
    }
    setIsPlaying(true);
    playingRef.current = true;
    startMusicBed();
    syncNarrationAudio(startAt);
  }

  function handleSeek(nextTime: number) {
    const clamped = Math.max(0, Math.min(totalDurationSec, nextTime));
    setCurrentTime(clamped);
    currentTimeRef.current = clamped;
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
      activePageAudioIdRef.current = null;
    }
    if (isPlaying) {
      syncNarrationAudio(clamped);
    }
  }

  function handleJumpPage(delta: -1 | 1) {
    const pageSegments = segments.filter((s) => s.kind === "page");
    if (pageSegments.length === 0) return;
    const { segment } = findSegmentAtTime(segments, currentTime);
    const curIdx = segment?.kind === "page" ? segment.pageIndex : delta > 0 ? -1 : pageSegments.length;
    const nextIdx = Math.max(0, Math.min(pageSegments.length - 1, curIdx + delta));
    handleSeek(pageSegments[nextIdx].startSec + 0.05);
  }

  const activeInfo = findSegmentAtTime(segments, currentTime);
  const langLabel = LANGUAGE_OPTIONS.find((l) => l.code === project.languageCode)?.label ?? project.languageCode;
  const voicedCount = project.pages.filter((p) => Boolean(audioMap[p.id])).length;

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-5 sm:px-6 lg:px-8 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#111827] text-balance">
            {project.title}
          </h1>
          <p className="mt-0.5 text-xs text-[#6B7280] tabular-nums">
            {project.pages.length} scenes · {formatTime(totalDurationSec)} total · {langLabel} · {voicedCount}/{project.pages.length} voiced
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex items-center gap-2 rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Export Options
        </button>
      </div>

      {/* Main Stage Frame */}
      <div className="flex justify-center">
        <div
          className={`overflow-hidden rounded-2xl bg-[#0F172A] shadow-sm ${
            project.aspectRatio === "9:16"
              ? "w-full max-w-[300px] aspect-[9/16]"
              : project.aspectRatio === "1:1"
                ? "w-full max-w-[520px] aspect-square"
                : "w-full max-w-[930px] aspect-video"
          }`}
        >
          <canvas
            ref={canvasRef}
            width={canvasDims.width}
            height={canvasDims.height}
            data-testid="stage-canvas"
            className="h-full w-full block"
          />
        </div>
      </div>

      {/* Transport & Timeline */}
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 space-y-3">
        {/* Segmented Timeline Scrubber */}
        <div className="space-y-2">
          <div className="flex gap-1 h-7 items-stretch">
            {segments.map((seg, i) => {
              const widthPct = totalDurationSec > 0 ? (seg.durationSec / totalDurationSec) * 100 : 0;
              const isCurrent = activeInfo.segment === seg;
              const localPct = isCurrent ? Math.max(0, Math.min(100, activeInfo.progress * 100)) : currentTime >= seg.endSec ? 100 : 0;
              const label =
                seg.kind === "title"
                  ? "Cover"
                  : seg.kind === "end"
                    ? "End"
                    : `P${seg.pageIndex + 1}`;
              return (
                <button
                  key={`${seg.kind}_${i}`}
                  type="button"
                  onClick={() => handleSeek(seg.startSec + 0.05)}
                  style={{ width: `${Math.max(widthPct, 4)}%` }}
                  aria-label={`Jump to ${label}`}
                  className={`relative overflow-hidden rounded-md text-[11px] font-medium tabular-nums transition-colors border ${
                    isCurrent
                      ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                      : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563] hover:bg-[#F1F5F9]"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 bg-[#1D4ED8]/15"
                    style={{ width: `${localPct}%` }}
                  />
                  <span className="relative z-10 px-1 truncate block">{label}</span>
                </button>
              );
            })}
          </div>
          <input
            type="range"
            aria-label="Timeline scrubber"
            min={0}
            max={Math.max(0.1, totalDurationSec)}
            step={0.05}
            value={currentTime}
            onChange={(e) => handleSeek(Number(e.target.value))}
            className="studio-range w-full"
          />
        </div>

        {/* Transport Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Restart playback"
              onClick={() => {
                handleSeek(0);
              }}
              className="rounded-lg border border-[#D1D5DB] bg-white p-2 text-[#374151] hover:bg-[#F1F5F9]"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Previous scene"
              onClick={() => handleJumpPage(-1)}
              className="rounded-lg border border-[#D1D5DB] bg-white p-2 text-[#374151] hover:bg-[#F1F5F9]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleTogglePlay}
              className="inline-flex items-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-sm font-medium text-white hover:bg-[#1F2937] whitespace-nowrap min-w-[100px] justify-center"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
              {isPlaying ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              aria-label="Next scene"
              onClick={() => handleJumpPage(1)}
              className="rounded-lg border border-[#D1D5DB] bg-white p-2 text-[#374151] hover:bg-[#F1F5F9]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <span className="ml-2 font-mono text-xs text-[#4B5563] tabular-nums">
              {formatTime(currentTime)} / {formatTime(totalDurationSec)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#374151]">
            <label className="inline-flex items-center gap-1.5">
              <span>Speed</span>
              <select
                value={playbackRate}
                onChange={(e) => {
                  const r = Number(e.target.value);
                  setPlaybackRate(r);
                  if (activeAudioRef.current) activeAudioRef.current.playbackRate = r;
                }}
                className="rounded-md border border-[#D1D5DB] bg-white px-2 py-1 text-xs tabular-nums"
              >
                <option value={0.75}>0.75×</option>
                <option value={1}>1×</option>
                <option value={1.25}>1.25×</option>
              </select>
            </label>

            <button
              type="button"
              onClick={() => onUpdateProject({ showSubtitles: !project.showSubtitles })}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium transition-colors whitespace-nowrap ${
                project.showSubtitles
                  ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                  : "border-[#D1D5DB] bg-white text-[#4B5563]"
              }`}
            >
              <Subtitles className="h-3.5 w-3.5" />
              Subtitles {project.showSubtitles ? "On" : "Off"}
            </button>

            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={project.includeTitleCard}
                onChange={(e) => onUpdateProject({ includeTitleCard: e.target.checked })}
                className="h-3.5 w-3.5 rounded border-[#D1D5DB] text-[#1D4ED8]"
              />
              Cover
            </label>

            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={project.includeEndCard}
                onChange={(e) => onUpdateProject({ includeEndCard: e.target.checked })}
                className="h-3.5 w-3.5 rounded border-[#D1D5DB] text-[#1D4ED8]"
              />
              End card
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
