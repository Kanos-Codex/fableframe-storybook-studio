import React, { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, RotateCcw, Shuffle } from "lucide-react";
import {
  BACKDROP_ASSETS,
  COLOR_GRADE_OPTIONS,
  COVER_LAYOUT_OPTIONS,
  DEFAULT_BOOK_THEME,
  FONT_FAMILY_OPTIONS,
  FRAME_COLOR_SWATCHES,
  FRAME_STYLE_OPTIONS,
  MUSIC_PRESETS,
  SUBTITLE_COLOR_SWATCHES,
  SUBTITLE_STYLE_OPTIONS,
  THEME_PRESETS,
} from "../data/presets";
import { preloadProjectImages, renderStoryFrameAtTime } from "../canvas/renderScene";
import type {
  AmbientMusicPreset,
  AspectRatio,
  BackdropId,
  BookFontFamily,
  BookThemeConfig,
  ColorGradePreset,
  CoverConfig,
  CoverLayout,
  FrameStylePreset,
  StorybookProject,
  SubtitleStylePreset,
} from "../types";
import { buildTimeline, getDimensionsForAspect } from "../utils/storyEngine";
import {
  randomizeBookTheme,
  randomizeCoverConfig,
  resolveBookTheme,
  resolveCoverConfig,
} from "../utils/themeUtils";

interface CustomizerViewProps {
  project: StorybookProject;
  onUpdateProject: (patch: Partial<StorybookProject>) => void;
}

type PreviewTarget =
  | { kind: "title" }
  | { kind: "end" }
  | { kind: "page"; pageIndex: number };

export function CustomizerView({ project, onUpdateProject }: CustomizerViewProps) {
  const theme = useMemo(() => resolveBookTheme(project.theme), [project.theme]);
  const firstBackdrop = project.pages[0]?.backdrop ?? "lantern_forest";
  const lastBackdrop = project.pages[project.pages.length - 1]?.backdrop ?? "starry_observatory";
  const cover = useMemo(
    () => resolveCoverConfig(project.cover, firstBackdrop, lastBackdrop),
    [project.cover, firstBackdrop, lastBackdrop],
  );
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget>({
    kind: "page",
    pageIndex: 0,
  });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const coverFileInputRef = useRef<HTMLInputElement>(null);

  const dims = useMemo(
    () => getDimensionsForAspect(project.aspectRatio, "720p"),
    [project.aspectRatio],
  );

  const { segments } = useMemo(
    () =>
      buildTimeline(project, {}, {
        includeTitleCard: true,
        includeEndCard: true,
      }),
    [project],
  );

  useEffect(() => {
    void preloadProjectImages(project);
  }, [project]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let previewSeg = segments.find((s) => s.kind === "page" && s.pageIndex === 0) ?? segments[0];
    if (previewTarget.kind === "title") {
      previewSeg = segments.find((s) => s.kind === "title") ?? previewSeg;
    } else if (previewTarget.kind === "end") {
      previewSeg = segments.find((s) => s.kind === "end") ?? previewSeg;
    } else {
      previewSeg =
        segments.find((s) => s.kind === "page" && s.pageIndex === previewTarget.pageIndex) ??
        previewSeg;
    }
    const baseTime = previewSeg ? previewSeg.startSec + Math.min(1.2, previewSeg.durationSec * 0.25) : 0;

    let rafId = 0;
    const start = performance.now();
    const loop = (now: number) => {
      const elapsed = (now - start) / 1000;
      const offset = previewSeg ? (elapsed * 0.65) % Math.max(2, previewSeg.durationSec * 0.5) : 0;
      renderStoryFrameAtTime({
        ctx,
        width: canvas.width,
        height: canvas.height,
        project: { ...project, theme },
        segments,
        timeSec: baseTime + offset,
        showSubtitles: project.showSubtitles,
        mouthOpen: 0,
        isPlaying: false,
      });
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [project, theme, segments, previewTarget]);

  function updateTheme(patch: Partial<BookThemeConfig>) {
    onUpdateProject({
      theme: {
        ...theme,
        ...patch,
      },
    });
  }

  function updateCover(patch: Partial<CoverConfig>) {
    onUpdateProject({
      cover: {
        ...cover,
        ...patch,
      },
    });
  }

  function handleCoverUpload(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      updateCover({ customImageDataUrl: String(reader.result || "") });
      setPreviewTarget({ kind: "title" });
    };
    reader.readAsDataURL(file);
  }

  const wrapperClass =
    project.aspectRatio === "9:16"
      ? "max-w-[380px] aspect-[9/16]"
      : project.aspectRatio === "1:1"
        ? "max-w-[540px] aspect-square"
        : "max-w-full aspect-video";

  return (
    <div className="mx-auto max-w-[1380px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E7EB] pb-5 mb-8">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#111827]">
            Book customizer
          </h1>
          <p className="mt-1 text-sm text-[#4B5563]">
            Fine-tune framing, color grade, typography, subtitles, and character staging. Changes apply live and export to MP4.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onUpdateProject({ theme: randomizeBookTheme(theme) })}
            className="inline-flex items-center gap-2 rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-medium text-[#111827] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
          >
            <Shuffle className="h-4 w-4 text-[#1D4ED8]" />
            Randomize Theme
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateProject({
                theme: { ...DEFAULT_BOOK_THEME },
                subtitleSize: "md",
                showSubtitles: true,
                includeTitleCard: true,
                includeEndCard: true,
              })
            }
            className="inline-flex items-center gap-2 rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-medium text-[#374151] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" />
            Reset Defaults
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* LEFT: Live Preview Canvas */}
        <section className="lg:col-span-7 lg:sticky lg:top-20 space-y-4">
          <div className="flex justify-center rounded-xl border border-[#E5E7EB] bg-[#0F172A] p-4 shadow-sm">
            <div className={`w-full overflow-hidden rounded-lg bg-black ${wrapperClass}`}>
              <canvas
                ref={canvasRef}
                width={dims.width}
                height={dims.height}
                data-testid="customizer-preview-canvas"
                className="h-full w-full block"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewTarget({ kind: "title" })}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                previewTarget.kind === "title"
                  ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                  : "border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F8FAFC]"
              }`}
            >
              Title Card
            </button>
            {project.pages.map((p, idx) => {
              const active = previewTarget.kind === "page" && previewTarget.pageIndex === idx;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPreviewTarget({ kind: "page", pageIndex: idx })}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                    active
                      ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                      : "border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F8FAFC]"
                  }`}
                >
                  Page {idx + 1}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setPreviewTarget({ kind: "end" })}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                previewTarget.kind === "end"
                  ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                  : "border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F8FAFC]"
              }`}
            >
              End Card
            </button>
          </div>
        </section>

        {/* RIGHT: Customizer Controls */}
        <section className="lg:col-span-5 space-y-6">
          {/* Theme Editions */}
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#111827]">Theme editions</h2>
            <div className="grid grid-cols-1 gap-2">
              {THEME_PRESETS.map((preset) => {
                const isActive =
                  theme.colorGrade === preset.theme.colorGrade &&
                  theme.frameStyle === preset.theme.frameStyle &&
                  theme.subtitleStyle === preset.theme.subtitleStyle &&
                  theme.fontFamily === preset.theme.fontFamily;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateProject({ theme: { ...preset.theme } })}
                    className={`w-full rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                      isActive
                        ? "border-[#1D4ED8] bg-[#EFF6FF]"
                        : "border-[#E5E7EB] bg-white hover:bg-[#F8FAFC]"
                    }`}
                  >
                    <p className={`text-sm font-medium ${isActive ? "text-[#1D4ED8]" : "text-[#111827]"}`}>
                      {preset.label}
                    </p>
                    <p className="text-xs text-[#6B7280] mt-0.5">{preset.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Color & Atmosphere */}
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#111827]">Color & atmosphere</h2>
            <div>
              <label htmlFor="cust-color-grade" className="block text-xs font-medium text-[#374151] mb-1.5">
                Color grade
              </label>
              <select
                id="cust-color-grade"
                value={theme.colorGrade}
                onChange={(e) => updateTheme({ colorGrade: e.target.value as ColorGradePreset })}
                className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
              >
                {COLOR_GRADE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <SliderRow
              id="cust-vignette"
              label="Edge vignette"
              value={theme.vignette}
              min={0}
              max={100}
              step={2}
              display={`${theme.vignette}%`}
              onChange={(v) => updateTheme({ vignette: v })}
            />
            <SliderRow
              id="cust-grain"
              label="Paper texture grain"
              value={theme.paperGrain}
              min={0}
              max={60}
              step={2}
              display={`${theme.paperGrain}%`}
              onChange={(v) => updateTheme({ paperGrain: v })}
            />
            <SliderRow
              id="cust-weather-density"
              label="Weather particle density"
              value={theme.weatherIntensity}
              min={0.4}
              max={2}
              step={0.1}
              display={`${theme.weatherIntensity.toFixed(1)}×`}
              onChange={(v) => updateTheme({ weatherIntensity: v })}
            />
          </div>

          {/* Frame & Format */}
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#111827]">Frame & format</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cust-aspect" className="block text-xs font-medium text-[#374151] mb-1.5">
                  Aspect ratio
                </label>
                <select
                  id="cust-aspect"
                  value={project.aspectRatio}
                  onChange={(e) => onUpdateProject({ aspectRatio: e.target.value as AspectRatio })}
                  className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                >
                  <option value="16:9">16:9 Landscape</option>
                  <option value="9:16">9:16 Vertical</option>
                  <option value="1:1">1:1 Square</option>
                </select>
              </div>
              <div>
                <label htmlFor="cust-frame-style" className="block text-xs font-medium text-[#374151] mb-1.5">
                  Border frame
                </label>
                <select
                  id="cust-frame-style"
                  value={theme.frameStyle}
                  onChange={(e) => updateTheme({ frameStyle: e.target.value as FrameStylePreset })}
                  className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                >
                  {FRAME_STYLE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <SwatchRow
              label="Frame color"
              value={theme.frameColor}
              swatches={FRAME_COLOR_SWATCHES}
              onChange={(hex) => updateTheme({ frameColor: hex })}
            />
          </div>

          {/* Typography & Subtitles */}
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#111827]">Typography & subtitles</h2>
            <div>
              <label htmlFor="cust-font" className="block text-xs font-medium text-[#374151] mb-1.5">
                Story font
              </label>
              <select
                id="cust-font"
                value={theme.fontFamily}
                onChange={(e) => updateTheme({ fontFamily: e.target.value as BookFontFamily })}
                className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
              >
                {FONT_FAMILY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cust-subtitle-style" className="block text-xs font-medium text-[#374151] mb-1.5">
                  Caption backdrop
                </label>
                <select
                  id="cust-subtitle-style"
                  value={theme.subtitleStyle}
                  onChange={(e) =>
                    updateTheme({ subtitleStyle: e.target.value as SubtitleStylePreset })
                  }
                  className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                >
                  {SUBTITLE_STYLE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <span className="block text-xs font-medium text-[#374151] mb-1.5">
                  Caption size
                </span>
                <div className="flex rounded-lg bg-[#F1F5F9] p-1">
                  {(["sm", "md", "lg"] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => onUpdateProject({ subtitleSize: sz })}
                      className={`flex-1 rounded-md py-1.5 text-xs font-medium uppercase transition-colors ${
                        project.subtitleSize === sz
                          ? "bg-white text-[#111827] shadow-sm"
                          : "text-[#4B5563] hover:text-[#111827]"
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <SwatchRow
              label="Caption color"
              value={theme.subtitleColor}
              swatches={SUBTITLE_COLOR_SWATCHES}
              onChange={(hex) => updateTheme({ subtitleColor: hex })}
            />
            <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs text-[#374151]">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={project.showSubtitles}
                  onChange={(e) => onUpdateProject({ showSubtitles: e.target.checked })}
                  className="h-4 w-4 rounded border-[#D1D5DB] text-[#1D4ED8]"
                />
                Show subtitles
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={theme.showChapterHeader}
                  onChange={(e) => updateTheme({ showChapterHeader: e.target.checked })}
                  className="h-4 w-4 rounded border-[#D1D5DB] text-[#1D4ED8]"
                />
                Chapter header
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={project.includeTitleCard}
                  onChange={(e) => onUpdateProject({ includeTitleCard: e.target.checked })}
                  className="h-4 w-4 rounded border-[#D1D5DB] text-[#1D4ED8]"
                />
                Include title card
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={project.includeEndCard}
                  onChange={(e) => onUpdateProject({ includeEndCard: e.target.checked })}
                  className="h-4 w-4 rounded border-[#D1D5DB] text-[#1D4ED8]"
                />
                Include end card
              </label>
            </div>
          </div>

          {/* Character Staging & Credits */}
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#111827]">Stage & credits</h2>
            <SliderRow
              id="cust-char-scale"
              label="Character scale"
              value={theme.characterScale}
              min={0.7}
              max={1.35}
              step={0.05}
              display={`${Math.round(theme.characterScale * 100)}%`}
              onChange={(v) => updateTheme({ characterScale: v })}
            />
            <SliderRow
              id="cust-char-offset"
              label="Vertical placement"
              value={theme.characterOffsetY}
              min={-60}
              max={40}
              step={2}
              display={`${theme.characterOffsetY > 0 ? "+" : ""}${theme.characterOffsetY}px`}
              onChange={(v) => updateTheme({ characterOffsetY: v })}
            />
            <div>
              <label htmlFor="cust-author" className="block text-xs font-medium text-[#374151] mb-1.5">
                Author / studio credit
              </label>
              <input
                id="cust-author"
                type="text"
                value={project.author}
                onChange={(e) => onUpdateProject({ author: e.target.value })}
                placeholder="Fableframe Studio"
                className="w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label htmlFor="cust-music" className="block text-xs font-medium text-[#374151] mb-1.5">
                  Music bed
                </label>
                <select
                  id="cust-music"
                  value={project.musicPreset}
                  onChange={(e) =>
                    onUpdateProject({ musicPreset: e.target.value as AmbientMusicPreset })
                  }
                  className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                >
                  {MUSIC_PRESETS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col justify-end">
                <SliderRow
                  id="cust-music-vol"
                  label="Volume"
                  value={project.musicVolume}
                  min={0}
                  max={0.6}
                  step={0.02}
                  display={`${Math.round(project.musicVolume * 100)}%`}
                  onChange={(v) => onUpdateProject({ musicVolume: v })}
                />
              </div>
            </div>
          </div>
          {/* Cover & End Card */}
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#111827]">Cover & end card</h2>
              <button
                type="button"
                onClick={() => {
                  onUpdateProject({ cover: randomizeCoverConfig(cover) });
                  setPreviewTarget({ kind: "title" });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-2.5 py-1 text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] whitespace-nowrap"
              >
                <Shuffle className="h-3 w-3 text-[#1D4ED8]" />
                Random Cover
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cust-cover-layout" className="block text-xs font-medium text-[#374151] mb-1.5">
                  Cover layout
                </label>
                <select
                  id="cust-cover-layout"
                  value={cover.layout}
                  onChange={(e) => {
                    updateCover({ layout: e.target.value as CoverLayout });
                    setPreviewTarget({ kind: "title" });
                  }}
                  className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                >
                  {COVER_LAYOUT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cust-cover-backdrop" className="block text-xs font-medium text-[#374151] mb-1.5">
                  Cover backdrop
                </label>
                <select
                  id="cust-cover-backdrop"
                  value={cover.backdrop}
                  onChange={(e) => {
                    updateCover({
                      backdrop: e.target.value as BackdropId,
                      customImageDataUrl: undefined,
                    });
                    setPreviewTarget({ kind: "title" });
                  }}
                  className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                >
                  {Object.entries(BACKDROP_ASSETS).map(([id, meta]) => (
                    <option key={id} value={id}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="cust-cover-badge" className="block text-xs font-medium text-[#374151] mb-1.5">
                Edition badge text
              </label>
              <input
                id="cust-cover-badge"
                type="text"
                value={cover.badgeText}
                onChange={(e) => {
                  updateCover({ badgeText: e.target.value });
                  setPreviewTarget({ kind: "title" });
                }}
                placeholder="e.g. Bedtime Edition"
                className="w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827]"
              />
            </div>
            <SliderRow
              id="cust-cover-scrim"
              label="Cover scrim darkness"
              value={cover.scrimOpacity}
              min={0}
              max={85}
              step={2}
              display={`${cover.scrimOpacity}%`}
              onChange={(v) => {
                updateCover({ scrimOpacity: v });
                setPreviewTarget({ kind: "title" });
              }}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-[#374151]">
                <input
                  type="checkbox"
                  checked={cover.showCharacters}
                  onChange={(e) => {
                    updateCover({ showCharacters: e.target.checked });
                    setPreviewTarget({ kind: "title" });
                  }}
                  className="h-4 w-4 rounded border-[#D1D5DB] text-[#1D4ED8]"
                />
                Show characters on cover
              </label>
              <div className="flex items-center gap-2">
                <input
                  ref={coverFileInputRef}
                  type="file"
                  accept="image/*"
                  aria-label="Upload custom cover artwork"
                  className="hidden"
                  onChange={(e) => {
                    handleCoverUpload(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => coverFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-[#374151] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  Upload Cover Art
                </button>
                {cover.customImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => updateCover({ customImageDataUrl: undefined })}
                    className="text-xs text-[#1D4ED8] hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1 border-t border-[#F1F5F9]">
              <div>
                <label htmlFor="cust-end-backdrop" className="block text-xs font-medium text-[#374151] mb-1.5">
                  End backdrop
                </label>
                <select
                  id="cust-end-backdrop"
                  value={cover.endBackdrop || lastBackdrop}
                  onChange={(e) => {
                    updateCover({
                      endBackdrop: e.target.value as BackdropId,
                      endCustomImageDataUrl: undefined,
                    });
                    setPreviewTarget({ kind: "end" });
                  }}
                  className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                >
                  {Object.entries(BACKDROP_ASSETS).map(([id, meta]) => (
                    <option key={id} value={id}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cust-end-title" className="block text-xs font-medium text-[#374151] mb-1.5">
                  End heading
                </label>
                <input
                  id="cust-end-title"
                  type="text"
                  value={cover.endTitle}
                  onChange={(e) => {
                    updateCover({ endTitle: e.target.value });
                    setPreviewTarget({ kind: "end" });
                  }}
                  placeholder="The End"
                  className="w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="cust-end-subtitle" className="block text-xs font-medium text-[#374151] mb-1.5">
                Closing message
              </label>
              <input
                id="cust-end-subtitle"
                type="text"
                value={cover.endSubtitle}
                onChange={(e) => {
                  updateCover({ endSubtitle: e.target.value });
                  setPreviewTarget({ kind: "end" });
                }}
                placeholder="Sweet dreams until the next tale"
                className="w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827]"
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function SliderRow({
  id,
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <label htmlFor={id} className="font-medium text-[#374151]">
          {label}
        </label>
        <span className="font-mono text-[#6B7280] tabular-nums">{display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-range w-full"
      />
    </div>
  );
}

function SwatchRow({
  label,
  value,
  swatches,
  onChange,
}: {
  label: string;
  value: string;
  swatches: string[];
  onChange: (hex: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs font-medium text-[#374151]">{label}</span>
      <div className="flex items-center gap-1.5">
        {swatches.map((hex) => {
          const selected = hex.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={hex}
              type="button"
              aria-label={`${label} ${hex}`}
              onClick={() => onChange(hex)}
              className={`h-6 w-6 rounded-full border transition-transform ${
                selected ? "border-[#1D4ED8] ring-2 ring-[#1D4ED8]/30 scale-110" : "border-black/15"
              }`}
              style={{ backgroundColor: hex }}
            />
          );
        })}
        <input
          type="color"
          aria-label={`Custom ${label}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-6 rounded border border-[#D1D5DB] bg-transparent p-0"
        />
      </div>
    </div>
  );
}
