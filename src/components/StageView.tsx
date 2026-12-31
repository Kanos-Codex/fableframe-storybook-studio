import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Subtitles,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import {
  BACKDROP_ASSETS,
  COVER_LAYOUT_OPTIONS,
  LANGUAGE_OPTIONS,
  MOOD_OPTIONS,
  MOTION_OPTIONS,
  SCENE_TYPE_OPTIONS,
  VOICE_OPTIONS,
  WEATHER_OPTIONS,
} from "../data/presets";
import { preloadProjectImages, renderStoryFrameAtTime } from "../canvas/renderScene";
import type {
  BackdropId,
  CameraMotion,
  CoverConfig,
  CoverLayout,
  PageAudioAsset,
  SceneType,
  StoryMood,
  StoryPage,
  StorybookProject,
  VoiceId,
  WeatherEffect,
} from "../types";
import {
  decodeAudioDataUrl,
  getEnvelopeValueAt,
  type DecodedAudioEntry,
} from "../utils/audioMixer";
import {
  getRandomBackdropPatch,
  getRandomSceneType,
  rerollPageVoiceover,
} from "../utils/randomizers";
import {
  buildTimeline,
  findSegmentAtTime,
  formatTime,
  getDimensionsForAspect,
} from "../utils/storyEngine";
import { randomizeCoverConfig, resolveCoverConfig } from "../utils/themeUtils";
import { synthesizeAmbientBed } from "../utils/wavUtils";

interface StageViewProps {
  project: StorybookProject;
  audioMap: Record<string, PageAudioAsset | undefined>;
  geminiConfigured: boolean;
  initialPageIndex?: number | null;
  onUpdateProject: (patch: Partial<StorybookProject>) => void;
  onUpdatePage: (pageId: string, patch: Partial<StoryPage>) => void;
  onSetPageAudio: (pageId: string, asset: PageAudioAsset | undefined) => void;
  onOpenExport: () => void;
}

type InspectorMode = "scene" | "cover";

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

export function StageView({
  project,
  audioMap,
  geminiConfigured,
  initialPageIndex,
  onUpdateProject,
  onUpdatePage,
  onSetPageAudio,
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

  const firstBackdrop = project.pages[0]?.backdrop ?? "lantern_forest";
  const lastBackdrop = project.pages[project.pages.length - 1]?.backdrop ?? "starry_observatory";
  const cover = useMemo(
    () => resolveCoverConfig(project.cover, firstBackdrop, lastBackdrop),
    [project.cover, firstBackdrop, lastBackdrop],
  );

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [imagesReady, setImagesReady] = useState(false);
  const [inspectorMode, setInspectorMode] = useState<InspectorMode>(() =>
    typeof initialPageIndex === "number" && initialPageIndex >= 0
      ? "scene"
      : project.includeTitleCard
        ? "cover"
        : "scene",
  );
  const [sceneHint, setSceneHint] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const currentTimeRef = useRef(0);
  const playingRef = useRef(false);
  const speedRef = useRef(1);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activePageAudioIdRef = useRef<string | null>(null);
  const musicCtxRef = useRef<AudioContext | null>(null);
  const musicSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const decodedMapRef = useRef<Record<string, DecodedAudioEntry>>({});

  const sceneImgInputRef = useRef<HTMLInputElement>(null);
  const sceneAudioInputRef = useRef<HTMLInputElement>(null);
  const coverImgInputRef = useRef<HTMLInputElement>(null);
  const endImgInputRef = useRef<HTMLInputElement>(null);

  currentTimeRef.current = currentTime;
  playingRef.current = isPlaying;
  speedRef.current = playbackRate;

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

  useEffect(() => {
    if (typeof initialPageIndex === "number" && initialPageIndex >= 0) {
      const seg = segments.find((s) => s.kind === "page" && s.pageIndex === initialPageIndex);
      if (seg) {
        stopMedia();
        setCurrentTime(seg.startSec + 0.5);
        setInspectorMode("scene");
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
      const samples = synthesizeAmbientBed(
        project.musicPreset,
        loopDur,
        sr,
        project.musicVolume * 0.65,
      );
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

  useEffect(() => {
    return () => {
      stopMedia();
    };
  }, []);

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

  function handleSeek(nextTime: number, syncInspector = false) {
    const clamped = Math.max(0, Math.min(totalDurationSec, nextTime));
    setCurrentTime(clamped);
    currentTimeRef.current = clamped;
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
      activePageAudioIdRef.current = null;
    }
    if (syncInspector) {
      const seg = findSegmentAtTime(segments, clamped).segment;
      if (seg?.kind === "title" || seg?.kind === "end") {
        setInspectorMode("cover");
      } else if (seg?.kind === "page") {
        setInspectorMode("scene");
      }
    }
    if (isPlaying) {
      syncNarrationAudio(clamped);
    }
  }

  function handleJumpPage(delta: -1 | 1) {
    const pageSegments = segments.filter((s) => s.kind === "page");
    if (pageSegments.length === 0) return;
    const { segment } = findSegmentAtTime(segments, currentTime);
    const curIdx =
      segment?.kind === "page" ? segment.pageIndex : delta > 0 ? -1 : pageSegments.length;
    const nextIdx = Math.max(0, Math.min(pageSegments.length - 1, curIdx + delta));
    handleSeek(pageSegments[nextIdx].startSec + 0.05, true);
  }

  function updateCover(patch: Partial<CoverConfig>) {
    onUpdateProject({
      cover: {
        ...cover,
        ...patch,
      },
    });
  }

  function jumpToSegmentKind(kind: "title" | "end") {
    const seg = segments.find((s) => s.kind === kind);
    if (seg) handleSeek(seg.startSec + 0.08, false);
  }

  function jumpToSceneIfCover(targetPageIndex: number) {
    const seg = segments.find((s) => s.kind === "page" && s.pageIndex === targetPageIndex);
    if (seg) handleSeek(seg.startSec + 0.08, false);
  }

  const activeInfo = findSegmentAtTime(segments, currentTime);
  const activePageIndex =
    activeInfo.segment?.kind === "page" ? activeInfo.segment.pageIndex : 0;
  const activePage = project.pages[activePageIndex] ?? project.pages[0];
  const activePageAudio = activePage ? audioMap[activePage.id] : undefined;
  const langLabel =
    LANGUAGE_OPTIONS.find((l) => l.code === project.languageCode)?.label ?? project.languageCode;
  const voicedCount = project.pages.filter((p) => Boolean(audioMap[p.id])).length;

  function showNotice(kind: "ok" | "error", text: string) {
    setStatusNotice({ kind, text });
  }

  function handleRandomizeScene() {
    if (!activePage) return;
    const backdropPatch = getRandomBackdropPatch(activePage.backdrop);
    const sceneType = getRandomSceneType(activePage.sceneType);
    const voicePatch = rerollPageVoiceover(activePage, false, project.languageCode);
    onUpdatePage(activePage.id, {
      ...backdropPatch,
      sceneType,
      ...voicePatch,
    });
    jumpToSceneIfCover(activePageIndex);
    showNotice("ok", `Shuffled Page ${activePageIndex + 1} look, layout & voice.`);
  }

  async function handleGenerateScene() {
    if (!activePage) return;
    setBusyAction("scene");
    setStatusNotice(null);
    try {
      const res = await fetch("/api/scene/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookTitle: project.title,
          currentTitle: activePage.title,
          currentNarration: activePage.narration,
          promptHint: sceneHint.trim() || undefined,
          languageCode: activePage.languageOverride || project.languageCode,
          characterNames: project.characters.map((c) => c.name),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Scene generation failed.");

      const nextBackdrop =
        data.backdrop && data.backdrop in BACKDROP_ASSETS
          ? (data.backdrop as BackdropId)
          : activePage.backdrop;
      onUpdatePage(activePage.id, {
        title: typeof data.title === "string" && data.title.trim() ? data.title.trim() : activePage.title,
        narration:
          typeof data.narration === "string" && data.narration.trim()
            ? data.narration.trim()
            : activePage.narration,
        dialogueLine: typeof data.dialogueLine === "string" ? data.dialogueLine.trim() : activePage.dialogueLine,
        backdrop: nextBackdrop,
        customImageDataUrl: undefined,
        sceneType: (SCENE_TYPE_OPTIONS.some((s) => s.id === data.sceneType)
          ? data.sceneType
          : activePage.sceneType) as SceneType | undefined,
        mood: (MOOD_OPTIONS.some((m) => m.id === data.mood) ? data.mood : activePage.mood) as StoryMood,
        weather: (WEATHER_OPTIONS.some((w) => w.id === data.weather)
          ? data.weather
          : activePage.weather) as WeatherEffect,
        cameraMotion: (MOTION_OPTIONS.some((m) => m.id === data.cameraMotion)
          ? data.cameraMotion
          : activePage.cameraMotion) as CameraMotion,
        durationSec:
          typeof data.durationSec === "number" && Number.isFinite(data.durationSec)
            ? Math.max(4, Math.min(20, Math.round(data.durationSec)))
            : activePage.durationSec,
      });
      jumpToSceneIfCover(activePageIndex);
      showNotice("ok", `Generated fresh script & staging for Page ${activePageIndex + 1}.`);
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Could not generate scene.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateSceneAudio() {
    if (!activePage || !activePage.narration.trim()) return;
    setBusyAction("audio");
    setStatusNotice(null);
    try {
      const langCode = activePage.languageOverride || project.languageCode;
      const primaryChar = project.characters.find((c) => c.id === activePage.primaryCharacterId);
      const voice = activePage.voiceOverride || primaryChar?.voice || "Kore";
      const res = await fetch("/api/tts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: activePage.narration,
          languageCode: langCode,
          voice,
          style: primaryChar?.voiceStyle || "Warm, gentle storybook narrator",
          quality: project.ttsQuality,
          dialogueLine: activePage.dialogueLine || undefined,
          narratorName: primaryChar?.name || "Narrator",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Voice generation failed.");
      const dataUrl = `data:${data.mimeType || "audio/wav"};base64,${data.base64Wav}`;
      const decoded = await decodeAudioDataUrl(dataUrl);
      const durationSec = decoded?.buffer.duration || Math.max(4, activePage.durationSec);
      onSetPageAudio(activePage.id, {
        dataUrl,
        mimeType: data.mimeType || "audio/wav",
        durationSec,
        languageCode: langCode,
        source: "tts",
        voiceLabel: `${voice} · ${langCode}`,
      });
      onUpdatePage(activePage.id, { durationSec: Math.max(4, Math.ceil(durationSec)) });
      showNotice("ok", `Generated ${voice} voiceover (${formatTime(durationSec)}).`);
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Could not generate audio.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUploadSceneImage(file: File | undefined) {
    if (!file || !activePage) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      onUpdatePage(activePage.id, { customImageDataUrl: dataUrl });
      jumpToSceneIfCover(activePageIndex);
      showNotice("ok", `Uploaded artwork for Page ${activePageIndex + 1}.`);
    } catch {
      showNotice("error", "Could not read that image file.");
    }
  }

  async function handleUploadSceneAudio(file: File | undefined) {
    if (!file || !activePage) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const decoded = await decodeAudioDataUrl(dataUrl);
      const durationSec = decoded?.buffer.duration || Math.max(4, activePage.durationSec);
      onSetPageAudio(activePage.id, {
        dataUrl,
        mimeType: file.type || "audio/mpeg",
        durationSec,
        languageCode: activePage.languageOverride || project.languageCode,
        source: "upload",
        voiceLabel: file.name.slice(0, 28),
      });
      onUpdatePage(activePage.id, { durationSec: Math.max(4, Math.ceil(durationSec)) });
      showNotice("ok", `Uploaded audio (${formatTime(durationSec)}) for Page ${activePageIndex + 1}.`);
    } catch {
      showNotice("error", "Could not load that audio file.");
    }
  }

  function handleRandomizeCover() {
    const nextCover = randomizeCoverConfig(cover);
    onUpdateProject({ cover: nextCover, includeTitleCard: true });
    jumpToSegmentKind("title");
    showNotice("ok", "Shuffled cover layout, art & end backdrop.");
  }

  async function handleGenerateCoverCopy() {
    setBusyAction("cover");
    setStatusNotice(null);
    try {
      const res = await fetch("/api/cover/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceText:
            project.sourceText ||
            project.pages.map((p) => `${p.title}: ${p.narration}`).join("\n"),
          currentTitle: project.title,
          languageCode: project.languageCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Cover generation failed.");
      const nextBackdrop =
        data.backdrop && data.backdrop in BACKDROP_ASSETS
          ? (data.backdrop as BackdropId)
          : cover.backdrop;
      const nextEndBackdrop =
        data.endBackdrop && data.endBackdrop in BACKDROP_ASSETS
          ? (data.endBackdrop as BackdropId)
          : cover.endBackdrop;
      onUpdateProject({
        title: typeof data.title === "string" && data.title.trim() ? data.title.trim() : project.title,
        subtitle: typeof data.subtitle === "string" ? data.subtitle.trim() : project.subtitle,
        includeTitleCard: true,
        cover: {
          ...cover,
          backdrop: nextBackdrop,
          customImageDataUrl: undefined,
          endBackdrop: nextEndBackdrop,
          endCustomImageDataUrl: undefined,
          badgeText: typeof data.badgeText === "string" ? data.badgeText.trim().slice(0, 40) : cover.badgeText,
          endTitle:
            typeof data.endTitle === "string" && data.endTitle.trim()
              ? data.endTitle.trim().slice(0, 60)
              : cover.endTitle,
          endSubtitle:
            typeof data.endSubtitle === "string"
              ? data.endSubtitle.trim().slice(0, 140)
              : cover.endSubtitle,
        },
      });
      jumpToSegmentKind("title");
      showNotice("ok", "Generated fresh cover & end card copy.");
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Could not generate cover copy.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUploadCoverImage(file: File | undefined, target: "cover" | "end") {
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (target === "cover") {
        onUpdateProject({
          includeTitleCard: true,
          cover: { ...cover, customImageDataUrl: dataUrl },
        });
        jumpToSegmentKind("title");
        showNotice("ok", "Uploaded custom cover artwork.");
      } else {
        onUpdateProject({
          includeEndCard: true,
          cover: { ...cover, endCustomImageDataUrl: dataUrl },
        });
        jumpToSegmentKind("end");
        showNotice("ok", "Uploaded custom end card artwork.");
      }
    } catch {
      showNotice("error", "Could not read that image file.");
    }
  }

  return (
    <div className="mx-auto max-w-[1380px] px-4 py-5 sm:px-6 lg:px-8 space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#111827] text-balance">
            {project.title}
          </h1>
          <p className="mt-0.5 text-xs text-[#6B7280] tabular-nums">
            {project.pages.length} scenes · {formatTime(totalDurationSec)} total · {langLabel} ·{" "}
            {voicedCount}/{project.pages.length} voiced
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

      {/* Main 2-column Stage Studio */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* LEFT: Live Canvas + Timeline + Transport */}
        <section className="lg:col-span-8 space-y-4">
          <div className="flex justify-center rounded-2xl border border-[#E5E7EB] bg-[#0F172A] p-3 sm:p-4 shadow-sm">
            <div
              className={`overflow-hidden rounded-lg bg-black ${
                project.aspectRatio === "9:16"
                  ? "w-full max-w-[300px] aspect-[9/16]"
                  : project.aspectRatio === "1:1"
                    ? "w-full max-w-[490px] aspect-square"
                    : "w-full aspect-video"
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
            <div className="space-y-2">
              <div className="flex gap-1 h-7 items-stretch">
                {segments.map((seg, i) => {
                  const widthPct =
                    totalDurationSec > 0 ? (seg.durationSec / totalDurationSec) * 100 : 0;
                  const isCurrent = activeInfo.segment === seg;
                  const localPct = isCurrent
                    ? Math.max(0, Math.min(100, activeInfo.progress * 100))
                    : currentTime >= seg.endSec
                      ? 100
                      : 0;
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
                      onClick={() => handleSeek(seg.startSec + 0.05, true)}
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
                onChange={(e) => handleSeek(Number(e.target.value), true)}
                className="studio-range w-full"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Restart playback"
                  onClick={() => handleSeek(0, true)}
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
                  className="inline-flex items-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-sm font-medium text-white hover:bg-[#1F2937] whitespace-nowrap min-w-[96px] justify-center"
                >
                  {isPlaying ? (
                    <Pause className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" />
                  )}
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
                <span className="ml-1.5 font-mono text-xs text-[#4B5563] tabular-nums">
                  {formatTime(currentTime)} / {formatTime(totalDurationSec)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-[#374151]">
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
        </section>

        {/* RIGHT: Live Stage Inspector (Editing, Random, Generate, Upload) */}
        <aside
          aria-label="Stage inspector"
          className="lg:col-span-4 rounded-xl border border-[#E5E7EB] bg-white p-4 space-y-4 lg:sticky lg:top-[76px]"
        >
          {/* Inspector Mode Toggle */}
          <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
            <div className="flex flex-1 rounded-lg bg-[#F1F5F9] p-1">
              <button
                type="button"
                onClick={() => {
                  setInspectorMode("scene");
                  jumpToSceneIfCover(activePageIndex);
                }}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                  inspectorMode === "scene"
                    ? "bg-white text-[#111827] shadow-sm"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                Scene {activePageIndex + 1}
              </button>
              <button
                type="button"
                onClick={() => {
                  setInspectorMode("cover");
                  if (activeInfo.segment?.kind !== "end") {
                    jumpToSegmentKind("title");
                  }
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  inspectorMode === "cover"
                    ? "bg-white text-[#111827] shadow-sm"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Cover & End
              </button>
            </div>
          </div>

          {statusNotice && (
            <div
              role="status"
              className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                statusNotice.kind === "error"
                  ? "border-red-200 bg-red-50 text-red-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              <span>{statusNotice.text}</span>
              <button
                type="button"
                aria-label="Dismiss notice"
                onClick={() => setStatusNotice(null)}
                className="shrink-0 opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {inspectorMode === "scene" && activePage ? (
            <div className="space-y-3.5 max-h-[68vh] overflow-y-auto pr-0.5">
              {/* Quick Actions: Random / Generate / Voice */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleRandomizeScene}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-2.5 py-2 text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] whitespace-nowrap"
                >
                  <Shuffle className="h-3.5 w-3.5 text-[#1D4ED8]" />
                  Random
                </button>
                <button
                  type="button"
                  disabled={!geminiConfigured || busyAction !== null}
                  onClick={() => void handleGenerateScene()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-2.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap"
                >
                  {busyAction === "scene" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  Generate
                </button>
                <button
                  type="button"
                  disabled={!geminiConfigured || busyAction !== null}
                  onClick={() => void handleGenerateSceneAudio()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-2.5 py-2 text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] disabled:opacity-50 whitespace-nowrap"
                >
                  {busyAction === "audio" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Mic className="h-3.5 w-3.5 text-[#1D4ED8]" />
                  )}
                  Voice
                </button>
              </div>

              {/* Optional Direction Hint */}
              <div>
                <label
                  htmlFor="stage-scene-hint"
                  className="block text-[11px] font-medium text-[#4B5563] mb-1"
                >
                  Generate direction (optional)
                </label>
                <input
                  id="stage-scene-hint"
                  type="text"
                  value={sceneHint}
                  onChange={(e) => setSceneHint(e.target.value)}
                  placeholder="e.g. Cozy lantern discovery in the mist"
                  className="w-full rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-xs text-[#111827]"
                />
              </div>

              {/* Upload Row */}
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <input
                  ref={sceneImgInputRef}
                  type="file"
                  accept="image/*"
                  aria-label="Upload scene image"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadSceneImage(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => sceneImgInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-2 text-xs font-medium text-[#374151] hover:border-[#1D4ED8] hover:text-[#1D4ED8] whitespace-nowrap"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  Upload Image
                </button>
                <input
                  ref={sceneAudioInputRef}
                  type="file"
                  accept="audio/*"
                  aria-label="Upload scene audio"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadSceneAudio(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => sceneAudioInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-2 text-xs font-medium text-[#374151] hover:border-[#1D4ED8] hover:text-[#1D4ED8] whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Audio
                </button>
              </div>

              {(activePage.customImageDataUrl || activePageAudio) && (
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#4B5563]">
                  {activePage.customImageDataUrl && (
                    <button
                      type="button"
                      onClick={() => onUpdatePage(activePage.id, { customImageDataUrl: undefined })}
                      className="text-[#1D4ED8] hover:underline"
                    >
                      Clear custom image
                    </button>
                  )}
                  {activePageAudio && (
                    <button
                      type="button"
                      onClick={() => onSetPageAudio(activePage.id, undefined)}
                      className="text-[#1D4ED8] hover:underline tabular-nums"
                    >
                      Clear audio ({formatTime(activePageAudio.durationSec)})
                    </button>
                  )}
                </div>
              )}

              {/* Editing Fields */}
              <div className="space-y-3 border-t border-[#F1F5F9] pt-3">
                <div>
                  <label
                    htmlFor="stage-scene-title"
                    className="block text-[11px] font-medium text-[#4B5563] mb-1"
                  >
                    Scene title
                  </label>
                  <input
                    id="stage-scene-title"
                    type="text"
                    value={activePage.title}
                    onChange={(e) => onUpdatePage(activePage.id, { title: e.target.value })}
                    className="w-full rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-xs text-[#111827]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="stage-scene-narration"
                    className="block text-[11px] font-medium text-[#4B5563] mb-1"
                  >
                    Narration
                  </label>
                  <textarea
                    id="stage-scene-narration"
                    rows={3}
                    value={activePage.narration}
                    onChange={(e) => onUpdatePage(activePage.id, { narration: e.target.value })}
                    className="w-full rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-xs leading-relaxed text-[#111827] resize-y"
                  />
                </div>
                <div>
                  <label
                    htmlFor="stage-scene-dialogue"
                    className="block text-[11px] font-medium text-[#4B5563] mb-1"
                  >
                    Dialogue line
                  </label>
                  <input
                    id="stage-scene-dialogue"
                    type="text"
                    value={activePage.dialogueLine}
                    onChange={(e) => onUpdatePage(activePage.id, { dialogueLine: e.target.value })}
                    placeholder="Optional character line"
                    className="w-full rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-xs text-[#111827]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="stage-scene-type"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      Scene layout
                    </label>
                    <select
                      id="stage-scene-type"
                      value={activePage.sceneType ?? "classic"}
                      onChange={(e) =>
                        onUpdatePage(activePage.id, { sceneType: e.target.value as SceneType })
                      }
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-2 py-1.5 text-xs text-[#111827]"
                    >
                      {SCENE_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="stage-scene-backdrop"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      Backdrop
                    </label>
                    <select
                      id="stage-scene-backdrop"
                      value={activePage.backdrop}
                      onChange={(e) => {
                        const next = e.target.value as BackdropId;
                        onUpdatePage(activePage.id, {
                          backdrop: next,
                          customImageDataUrl: undefined,
                          weather: BACKDROP_ASSETS[next].defaultWeather,
                        });
                      }}
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-2 py-1.5 text-xs text-[#111827]"
                    >
                      {Object.entries(BACKDROP_ASSETS).map(([id, meta]) => (
                        <option key={id} value={id}>
                          {meta.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="stage-scene-mood"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      Mood
                    </label>
                    <select
                      id="stage-scene-mood"
                      value={activePage.mood}
                      onChange={(e) =>
                        onUpdatePage(activePage.id, { mood: e.target.value as StoryMood })
                      }
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-2 py-1.5 text-xs text-[#111827]"
                    >
                      {MOOD_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="stage-scene-weather"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      Weather
                    </label>
                    <select
                      id="stage-scene-weather"
                      value={activePage.weather}
                      onChange={(e) =>
                        onUpdatePage(activePage.id, { weather: e.target.value as WeatherEffect })
                      }
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-2 py-1.5 text-xs text-[#111827]"
                    >
                      {WEATHER_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="stage-scene-motion"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      Camera motion
                    </label>
                    <select
                      id="stage-scene-motion"
                      value={activePage.cameraMotion}
                      onChange={(e) =>
                        onUpdatePage(activePage.id, {
                          cameraMotion: e.target.value as CameraMotion,
                        })
                      }
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-2 py-1.5 text-xs text-[#111827]"
                    >
                      {MOTION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="stage-scene-duration"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      Duration (sec)
                    </label>
                    <input
                      id="stage-scene-duration"
                      type="number"
                      min={3}
                      max={30}
                      value={activePage.durationSec}
                      onChange={(e) =>
                        onUpdatePage(activePage.id, {
                          durationSec: Math.max(3, Math.min(30, Number(e.target.value) || 6)),
                        })
                      }
                      className="w-full rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-xs tabular-nums text-[#111827]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="stage-scene-lang"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      Language
                    </label>
                    <select
                      id="stage-scene-lang"
                      value={activePage.languageOverride || project.languageCode}
                      onChange={(e) =>
                        onUpdatePage(activePage.id, {
                          languageOverride:
                            e.target.value === project.languageCode ? undefined : e.target.value,
                        })
                      }
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-2 py-1.5 text-xs text-[#111827]"
                    >
                      {LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="stage-scene-voice"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      Voice
                    </label>
                    <select
                      id="stage-scene-voice"
                      value={activePage.voiceOverride || ""}
                      onChange={(e) =>
                        onUpdatePage(activePage.id, {
                          voiceOverride: (e.target.value || undefined) as VoiceId | undefined,
                        })
                      }
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-2 py-1.5 text-xs text-[#111827]"
                    >
                      <option value="">Character default</option>
                      {VOICE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5 max-h-[68vh] overflow-y-auto pr-0.5">
              {/* Quick Switch: Preview Cover vs End Card */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => jumpToSegmentKind("title")}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    activeInfo.segment?.kind !== "end"
                      ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                      : "border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#F8FAFC]"
                  }`}
                >
                  Preview Cover
                </button>
                <button
                  type="button"
                  onClick={() => jumpToSegmentKind("end")}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    activeInfo.segment?.kind === "end"
                      ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                      : "border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#F8FAFC]"
                  }`}
                >
                  Preview End Card
                </button>
              </div>

              {/* Quick Actions: Random Cover / Generate Copy */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleRandomizeCover}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] whitespace-nowrap"
                >
                  <Shuffle className="h-3.5 w-3.5 text-[#1D4ED8]" />
                  Random Cover
                </button>
                <button
                  type="button"
                  disabled={!geminiConfigured || busyAction !== null}
                  onClick={() => void handleGenerateCoverCopy()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap"
                >
                  {busyAction === "cover" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  Generate Copy
                </button>
              </div>

              {/* Upload Cover / End Art */}
              <div className="grid grid-cols-2 gap-2">
                <input
                  ref={coverImgInputRef}
                  type="file"
                  accept="image/*"
                  aria-label="Upload cover art"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadCoverImage(e.target.files?.[0], "cover");
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => coverImgInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-2 text-xs font-medium text-[#374151] hover:border-[#1D4ED8] hover:text-[#1D4ED8] whitespace-nowrap"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  Upload Cover
                </button>
                <input
                  ref={endImgInputRef}
                  type="file"
                  accept="image/*"
                  aria-label="Upload end card art"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadCoverImage(e.target.files?.[0], "end");
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => endImgInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-2 text-xs font-medium text-[#374151] hover:border-[#1D4ED8] hover:text-[#1D4ED8] whitespace-nowrap"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  Upload End Art
                </button>
              </div>

              {(cover.customImageDataUrl || cover.endCustomImageDataUrl) && (
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#4B5563]">
                  {cover.customImageDataUrl && (
                    <button
                      type="button"
                      onClick={() => updateCover({ customImageDataUrl: undefined })}
                      className="text-[#1D4ED8] hover:underline"
                    >
                      Clear cover art
                    </button>
                  )}
                  {cover.endCustomImageDataUrl && (
                    <button
                      type="button"
                      onClick={() => updateCover({ endCustomImageDataUrl: undefined })}
                      className="text-[#1D4ED8] hover:underline"
                    >
                      Clear end art
                    </button>
                  )}
                </div>
              )}

              {/* Cover Editing Fields */}
              <div className="space-y-3 border-t border-[#F1F5F9] pt-3">
                <div>
                  <label
                    htmlFor="stage-cover-title"
                    className="block text-[11px] font-medium text-[#4B5563] mb-1"
                  >
                    Book title
                  </label>
                  <input
                    id="stage-cover-title"
                    type="text"
                    value={project.title}
                    onChange={(e) => onUpdateProject({ title: e.target.value })}
                    className="w-full rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-xs text-[#111827]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="stage-cover-subtitle"
                    className="block text-[11px] font-medium text-[#4B5563] mb-1"
                  >
                    Subtitle
                  </label>
                  <input
                    id="stage-cover-subtitle"
                    type="text"
                    value={project.subtitle}
                    onChange={(e) => onUpdateProject({ subtitle: e.target.value })}
                    className="w-full rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-xs text-[#111827]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="stage-cover-badge"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      Edition badge
                    </label>
                    <input
                      id="stage-cover-badge"
                      type="text"
                      value={cover.badgeText}
                      onChange={(e) => updateCover({ badgeText: e.target.value })}
                      placeholder="e.g. Bedtime Edition"
                      className="w-full rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-xs text-[#111827]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="stage-cover-author"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      Author credit
                    </label>
                    <input
                      id="stage-cover-author"
                      type="text"
                      value={project.author}
                      onChange={(e) => onUpdateProject({ author: e.target.value })}
                      className="w-full rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-xs text-[#111827]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="stage-cover-layout"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      Cover layout
                    </label>
                    <select
                      id="stage-cover-layout"
                      value={cover.layout}
                      onChange={(e) => {
                        updateCover({ layout: e.target.value as CoverLayout });
                        jumpToSegmentKind("title");
                      }}
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-2 py-1.5 text-xs text-[#111827]"
                    >
                      {COVER_LAYOUT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="stage-cover-backdrop"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      Cover backdrop
                    </label>
                    <select
                      id="stage-cover-backdrop"
                      value={cover.backdrop}
                      onChange={(e) => {
                        updateCover({
                          backdrop: e.target.value as BackdropId,
                          customImageDataUrl: undefined,
                        });
                        jumpToSegmentKind("title");
                      }}
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-2 py-1.5 text-xs text-[#111827]"
                    >
                      {Object.entries(BACKDROP_ASSETS).map(([id, meta]) => (
                        <option key={id} value={id}>
                          {meta.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <label htmlFor="stage-cover-scrim" className="font-medium text-[#4B5563]">
                      Scrim darkness
                    </label>
                    <span className="font-mono text-[#6B7280] tabular-nums">
                      {cover.scrimOpacity}%
                    </span>
                  </div>
                  <input
                    id="stage-cover-scrim"
                    type="range"
                    min={0}
                    max={85}
                    step={2}
                    value={cover.scrimOpacity}
                    onChange={(e) => updateCover({ scrimOpacity: Number(e.target.value) })}
                    className="studio-range w-full"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-[#374151]">
                  <input
                    type="checkbox"
                    checked={cover.showCharacters}
                    onChange={(e) => {
                      updateCover({ showCharacters: e.target.checked });
                      jumpToSegmentKind("title");
                    }}
                    className="h-3.5 w-3.5 rounded border-[#D1D5DB] text-[#1D4ED8]"
                  />
                  Show characters on cover
                </label>

                <div className="space-y-2.5 border-t border-[#F1F5F9] pt-3">
                  <div>
                    <label
                      htmlFor="stage-end-backdrop"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      End card backdrop
                    </label>
                    <select
                      id="stage-end-backdrop"
                      value={cover.endBackdrop || lastBackdrop}
                      onChange={(e) => {
                        updateCover({
                          endBackdrop: e.target.value as BackdropId,
                          endCustomImageDataUrl: undefined,
                        });
                        jumpToSegmentKind("end");
                      }}
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-2 py-1.5 text-xs text-[#111827]"
                    >
                      {Object.entries(BACKDROP_ASSETS).map(([id, meta]) => (
                        <option key={id} value={id}>
                          {meta.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="stage-end-title"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      End card heading
                    </label>
                    <input
                      id="stage-end-title"
                      type="text"
                      value={cover.endTitle}
                      onChange={(e) => {
                        updateCover({ endTitle: e.target.value });
                        jumpToSegmentKind("end");
                      }}
                      placeholder="The End"
                      className="w-full rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-xs text-[#111827]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="stage-end-subtitle"
                      className="block text-[11px] font-medium text-[#4B5563] mb-1"
                    >
                      Closing message
                    </label>
                    <input
                      id="stage-end-subtitle"
                      type="text"
                      value={cover.endSubtitle}
                      onChange={(e) => {
                        updateCover({ endSubtitle: e.target.value });
                        jumpToSegmentKind("end");
                      }}
                      placeholder="Sweet dreams until the next tale"
                      className="w-full rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-xs text-[#111827]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
