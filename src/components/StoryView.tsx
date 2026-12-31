import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ImagePlus,
  LayoutTemplate,
  Loader2,
  Plus,
  Shuffle,
  Trash2,
  Upload,
} from "lucide-react";
import {
  ART_STYLES,
  BACKDROP_ASSETS,
  LANGUAGE_OPTIONS,
  MOTION_OPTIONS,
  MOOD_OPTIONS,
  SCENE_TYPE_OPTIONS,
  STORY_TEMPLATES,
  WEATHER_OPTIONS,
} from "../data/presets";
import { renderStoryPageFrame } from "../canvas/renderScene";
import type {
  AspectRatio,
  BackdropId,
  CameraMotion,
  CharacterSpecies,
  PageAudioAsset,
  SceneType,
  StoryCharacter,
  StoryMood,
  StoryPage,
  StorybookProject,
  VoiceId,
  WeatherEffect,
} from "../types";
import {
  assignRandomBackdrops,
  assignRandomSceneTypes,
  getRandomBackdropPatch,
  getRandomSceneType,
} from "../utils/randomizers";
import {
  estimateReadingDurationSec,
  formatTime,
  moveArrayItem,
  splitStoryTextIntoPages,
  validateStoryFileExtension,
} from "../utils/storyEngine";

interface StoryViewProps {
  project: StorybookProject;
  audioMap: Record<string, PageAudioAsset | undefined>;
  geminiConfigured: boolean;
  onUpdateProject: (patch: Partial<StorybookProject>) => void;
  onReplacePagesAndCharacters: (pages: StoryPage[], characters: StoryCharacter[], title: string, subtitle: string, languageCode: string) => void;
  onUpdatePage: (pageId: string, patch: Partial<StoryPage>) => void;
  onAddPage: () => void;
  onDeletePage: (pageId: string) => void;
  onReorderPages: (nextPages: StoryPage[]) => void;
  onGoToStage: (pageIndex?: number) => void;
}

export function StoryView({
  project,
  audioMap,
  geminiConfigured,
  onUpdateProject,
  onReplacePagesAndCharacters,
  onUpdatePage,
  onAddPage,
  onDeletePage,
  onReorderPages,
  onGoToStage,
}: StoryViewProps) {
  const [selectedPageId, setSelectedPageId] = useState<string>(project.pages[0]?.id ?? "");
  const [targetPageCount, setTargetPageCount] = useState<number>(Math.max(3, Math.min(8, project.pages.length || 4)));
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const selectedPageIndex = Math.max(
    0,
    project.pages.findIndex((p) => p.id === selectedPageId),
  );
  const selectedPage = project.pages[selectedPageIndex] ?? project.pages[0];

  useEffect(() => {
    if (!project.pages.some((p) => p.id === selectedPageId) && project.pages[0]) {
      setSelectedPageId(project.pages[0].id);
    }
  }, [project.pages, selectedPageId]);

  // Animated mini-preview of selected page
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !selectedPage) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const start = performance.now();
    const draw = (now: number) => {
      const elapsed = (now - start) / 1000;
      renderStoryPageFrame({
        ctx,
        width: canvas.width,
        height: canvas.height,
        page: selectedPage,
        characters: project.characters,
        localTimeSec: elapsed % Math.max(4, selectedPage.durationSec),
        durationSec: Math.max(4, selectedPage.durationSec),
        globalTimeSec: elapsed,
        mouthOpen: 0,
        showSubtitles: project.showSubtitles,
        subtitleSize: project.subtitleSize,
        pageNumber: selectedPageIndex + 1,
        totalPages: project.pages.length,
        theme: project.theme,
      });
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [selectedPage, project.characters, project.showSubtitles, project.subtitleSize, project.theme, selectedPageIndex, project.pages.length]);

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);

    if (!validateStoryFileExtension(file.name)) {
      setErrorMsg("Unsupported file type. Upload a .txt, .md, .pdf, .docx, or .json story file.");
      return;
    }

    setUploadingFile(true);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".txt") || lower.endsWith(".md")) {
        const text = await file.text();
        if (!text.trim()) {
          throw new Error("The selected file appears to be empty.");
        }
        onUpdateProject({ sourceText: text.trim() });
        setStatusMsg(`Loaded ${file.name} (${text.trim().length.toLocaleString()} characters).`);
      } else {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/extract-document", { method: "POST", body: formData });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Could not read that document.");
        }
        onUpdateProject({ sourceText: data.text });
        setStatusMsg(`Extracted text from ${data.filename} (${Number(data.charCount).toLocaleString()} characters).`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "File upload failed.");
    } finally {
      setUploadingFile(false);
    }
  }

  async function handleBuildStorybook() {
    setErrorMsg(null);
    setStatusMsg(null);

    const text = project.sourceText.trim();
    if (text.length < 15) {
      setErrorMsg("Please enter a story or upload a file with at least a short paragraph before building your storybook.");
      return;
    }

    setIsGenerating(true);
    try {
      if (!geminiConfigured) {
        // If no key is configured, inform user clearly and offer instant offline paragraph split
        const offlinePages = splitStoryTextIntoPages(
          text,
          targetPageCount,
          project.characters[0]?.id ?? null,
          project.characters[1]?.id ?? null,
        );
        if (offlinePages.length === 0) {
          throw new Error("Could not split story text into scenes.");
        }
        onReplacePagesAndCharacters(offlinePages, project.characters, project.title, project.subtitle, project.languageCode);
        setSelectedPageId(offlinePages[0].id);
        setStatusMsg(`Split story into ${offlinePages.length} scenes locally. Add a Gemini API key in Settings > Secrets for AI directing and translation.`);
        return;
      }

      const res = await fetch("/api/story/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storyText: text,
          languageCode: project.languageCode,
          pageCount: targetPageCount,
          artStyle: project.artStyle,
          characterNames: project.characters.map((c) => c.name),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Story generation failed.");
      }

      // Merge any newly suggested characters while keeping existing customized characters intact
      const nextCharacters = [...project.characters];
      const allowedSpecies = new Set<CharacterSpecies>(["human", "fox", "rabbit", "owl", "bear", "robot", "cat"]);
      const allowedVoices = new Set<VoiceId>(["Kore", "Puck", "Charon", "Fenrir", "Zephyr", "Aoede", "Leda", "Orus"]);
      const palette = ["#1D4ED8", "#0F766E", "#B45309", "#BE123C", "#334155"];

      if (Array.isArray(data.suggestedCharacters)) {
        for (const sc of data.suggestedCharacters.slice(0, 3)) {
          if (!sc?.name) continue;
          const exists = nextCharacters.some(
            (c) => c.name.toLowerCase() === String(sc.name).toLowerCase(),
          );
          if (!exists && nextCharacters.length < 6) {
            const idx = nextCharacters.length;
            nextCharacters.push({
              id: `char_${Date.now()}_${idx}`,
              name: String(sc.name).slice(0, 32),
              role: String(sc.role || "Story companion").slice(0, 60),
              species: allowedSpecies.has(sc.species) ? sc.species : "human",
              skinColor: sc.species === "fox" ? "#D97736" : sc.species === "owl" ? "#7C5E48" : "#E5B887",
              hairStyle: "tuft",
              hairColor: "#2C1E18",
              outfitStyle: "tunic",
              outfitColor: palette[idx % palette.length],
              accentColor: "#F59E0B",
              accessory: idx % 2 === 0 ? "scarf" : "glasses",
              eyeColor: "#1E293B",
              blush: true,
              voice: allowedVoices.has(sc.voice) ? sc.voice : "Kore",
              voiceStyle: String(sc.voiceStyle || "Warm storybook voice").slice(0, 120),
            });
          }
        }
      }

      const findCharId = (name?: string): string | null => {
        if (!name || !name.trim()) return null;
        const lower = name.trim().toLowerCase();
        const found = nextCharacters.find(
          (c) => c.name.toLowerCase() === lower || c.name.toLowerCase().includes(lower),
        );
        return found ? found.id : null;
      };

      const validBackdrops = new Set<string>(Object.keys(BACKDROP_ASSETS));
      const validSceneTypes = new Set<string>(SCENE_TYPE_OPTIONS.map((s) => s.id));
      const validMoods = new Set<string>(MOOD_OPTIONS.map((m) => m.id));
      const validWeather = new Set<string>(WEATHER_OPTIONS.map((w) => w.id));
      const validMotions = new Set<string>(MOTION_OPTIONS.map((m) => m.id));

      const nextPages: StoryPage[] = (data.pages || []).map((p: Record<string, unknown>, idx: number) => {
        const narration = String(p.narration || "").trim();
        const dialogueLine = String(p.dialogueLine || "").trim();
        const primaryId = findCharId(String(p.speakerName || "")) ?? nextCharacters[0]?.id ?? null;
        const secondaryCandidate = findCharId(String(p.secondaryCharacterName || ""));
        const secondaryId = secondaryCandidate && secondaryCandidate !== primaryId ? secondaryCandidate : null;
        const dialogueCharId = dialogueLine
          ? findCharId(String(p.dialogueSpeakerName || "")) ?? primaryId
          : null;
        const backdropStr = String(p.backdrop || "lantern_forest");
        const sceneTypeStr = String(p.sceneType || SCENE_TYPE_OPTIONS[idx % SCENE_TYPE_OPTIONS.length].id);
        const moodStr = String(p.mood || "calm");
        const weatherStr = String(p.weather || "none");
        const motionStr = String(p.cameraMotion || "zoom_in");

        return {
          id: `page_${Date.now()}_${idx}`,
          title: String(p.title || `Scene ${idx + 1}`).slice(0, 90),
          narration,
          primaryCharacterId: primaryId,
          secondaryCharacterId: secondaryId,
          dialogueCharacterId: dialogueCharId,
          dialogueLine,
          backdrop: (validBackdrops.has(backdropStr) ? backdropStr : "lantern_forest") as BackdropId,
          sceneType: (validSceneTypes.has(sceneTypeStr) ? sceneTypeStr : "classic") as SceneType,
          mood: (validMoods.has(moodStr) ? moodStr : "calm") as StoryMood,
          weather: (validWeather.has(weatherStr) ? weatherStr : "none") as WeatherEffect,
          cameraMotion: (validMotions.has(motionStr) ? motionStr : "zoom_in") as CameraMotion,
          durationSec:
            Number.isFinite(Number(p.durationSec)) && Number(p.durationSec) >= 4
              ? Math.min(24, Math.round(Number(p.durationSec)))
              : estimateReadingDurationSec(`${narration} ${dialogueLine}`),
        };
      });

      if (nextPages.length === 0) {
        throw new Error("Gemini did not return any storyboard scenes.");
      }

      onReplacePagesAndCharacters(
        nextPages,
        nextCharacters,
        String(data.title || project.title).slice(0, 120),
        String(data.subtitle || "").slice(0, 180),
        project.languageCode,
      );
      setSelectedPageId(nextPages[0].id);
      setStatusMsg(`Built "${data.title || project.title}" with ${nextPages.length} illustrated scenes.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not build storybook.");
    } finally {
      setIsGenerating(false);
    }
  }

  function handleCustomBackdropUpload(file: File | undefined) {
    if (!file || !selectedPage) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Please choose a valid PNG, JPG, or WebP image for the scene backdrop.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onUpdatePage(selectedPage.id, { customImageDataUrl: reader.result });
        setStatusMsg(`Applied custom artwork to "${selectedPage.title}".`);
      }
    };
    reader.readAsDataURL(file);
  }

  function handleMovePage(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= project.pages.length) return;
    onReorderPages(moveArrayItem(project.pages, index, target));
  }

  const totalSec = project.pages.reduce(
    (sum, p) => sum + (audioMap[p.id]?.durationSec ? audioMap[p.id]!.durationSec + 0.7 : p.durationSec),
    0,
  );

  return (
    <div className="mx-auto max-w-[1380px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* LEFT: Source Story & File Upload */}
        <section className="lg:col-span-5 flex flex-col gap-4">
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[#111827] text-balance">
              Story manuscript
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[#4B5563]">
              Paste any tale or upload a document, then build animated 2D scenes ready for multilingual narration and MP4 export.
            </p>
          </div>

          {/* Title & Subtitle */}
          <div className="grid grid-cols-1 gap-4">
            <div>
              <label htmlFor="book-title" className="block text-xs font-medium text-[#374151] mb-1.5">
                Book title
              </label>
              <input
                id="book-title"
                type="text"
                value={project.title}
                onChange={(e) => onUpdateProject({ title: e.target.value })}
                className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
              />
            </div>
            <div>
              <label htmlFor="book-subtitle" className="block text-xs font-medium text-[#374151] mb-1.5">
                Subtitle
              </label>
              <input
                id="book-subtitle"
                type="text"
                value={project.subtitle}
                onChange={(e) => onUpdateProject({ subtitle: e.target.value })}
                placeholder="A short line for the opening cover"
                className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
              />
            </div>
          </div>

          {/* Upload Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleFileSelect(e.dataTransfer.files?.[0]);
            }}
            className={`rounded-xl border border-dashed p-4 transition-colors ${
              isDragging
                ? "border-[#1D4ED8] bg-[#1D4ED8]/5"
                : "border-[#CBD5E1] bg-white hover:border-[#94A3B8]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#111827]">Upload story file</p>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  TXT · MD · PDF · DOCX · JSON
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.pdf,.docx,.json"
                className="sr-only"
                aria-label="Upload story file"
                onChange={(e) => {
                  void handleFileSelect(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                disabled={uploadingFile}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {uploadingFile ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {uploadingFile ? "Reading..." : "Choose File"}
              </button>
            </div>
          </div>

          {/* Story Textarea */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="story-source" className="text-xs font-medium text-[#374151]">
                Story text
              </label>
              <div className="flex items-center gap-2 text-xs text-[#6B7280] tabular-nums">
                <span>{project.sourceText.trim() ? project.sourceText.trim().split(/\s+/).length : 0} words</span>
                {project.sourceText && (
                  <button
                    type="button"
                    onClick={() => onUpdateProject({ sourceText: "" })}
                    className="text-[#6B7280] hover:text-[#111827] underline underline-offset-2"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <textarea
              id="story-source"
              rows={6}
              value={project.sourceText}
              onChange={(e) => {
                onUpdateProject({ sourceText: e.target.value });
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Write or paste your story here. Separate paragraphs to guide scene changes..."
              className="w-full rounded-xl border border-[#D1D5DB] bg-white p-3.5 text-sm leading-relaxed text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15 resize-y"
            />

            {/* Quick Story Templates */}
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#6B7280]">
              <span>Try a sample:</span>
              {STORY_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    onUpdateProject({ sourceText: tpl.text, title: tpl.title, subtitle: tpl.summary });
                    setErrorMsg(null);
                  }}
                  className="text-[#1D4ED8] hover:text-[#1E40AF] hover:underline underline-offset-2 whitespace-nowrap"
                >
                  {tpl.title}
                </button>
              ))}
            </div>
          </div>

          {/* Direction Options */}
          <div className="grid grid-cols-2 gap-4 pt-1 border-t border-[#E5E7EB]">
            <div>
              <label htmlFor="story-lang" className="block text-xs font-medium text-[#374151] mb-1.5">
                Language
              </label>
              <select
                id="story-lang"
                value={project.languageCode}
                onChange={(e) => onUpdateProject({ languageCode: e.target.value })}
                className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
              >
                {LANGUAGE_OPTIONS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} ({l.nativeLabel})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="story-pages" className="block text-xs font-medium text-[#374151] mb-1.5">
                Scenes to build
              </label>
              <select
                id="story-pages"
                value={targetPageCount}
                onChange={(e) => setTargetPageCount(Number(e.target.value))}
                className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
              >
                {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} scenes
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="story-style" className="block text-xs font-medium text-[#374151] mb-1.5">
                Illustration mood
              </label>
              <select
                id="story-style"
                value={project.artStyle}
                onChange={(e) => onUpdateProject({ artStyle: e.target.value })}
                className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
              >
                {ART_STYLES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="story-aspect" className="block text-xs font-medium text-[#374151] mb-1.5">
                Video format
              </label>
              <select
                id="story-aspect"
                value={project.aspectRatio}
                onChange={(e) => onUpdateProject({ aspectRatio: e.target.value as AspectRatio })}
                className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="16:9">16:9 Landscape</option>
                <option value="9:16">9:16 Vertical Reel</option>
                <option value="1:1">1:1 Square</option>
              </select>
            </div>
          </div>

          {errorMsg && (
            <div role="alert" className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#991B1B]">
              {errorMsg}
            </div>
          )}
          {statusMsg && !errorMsg && (
            <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-sm text-[#166534]">
              {statusMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => void handleBuildStorybook()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E40AF] transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {isGenerating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <BookOpen className="h-4 w-4" />
              )}
              {isGenerating ? "Building Scenes..." : "Build Storybook"}
            </button>
            <button
              type="button"
              onClick={() => {
                const split = splitStoryTextIntoPages(
                  project.sourceText,
                  targetPageCount,
                  project.characters[0]?.id ?? null,
                  project.characters[1]?.id ?? null,
                );
                if (split.length === 0) {
                  setErrorMsg("Enter story text before splitting into scenes.");
                  return;
                }
                onReplacePagesAndCharacters(split, project.characters, project.title, project.subtitle, project.languageCode);
                setSelectedPageId(split[0].id);
                setErrorMsg(null);
                setStatusMsg(`Split text into ${split.length} scenes.`);
              }}
              className="rounded-lg border border-[#D1D5DB] bg-white px-4 py-2.5 text-sm font-medium text-[#374151] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
            >
              Split by Paragraphs
            </button>
          </div>
        </section>

        {/* RIGHT: Live Preview & Scene Storyboard */}
        <section className="lg:col-span-7 flex flex-col gap-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E5E7EB] pb-3">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#111827]">
                Storyboard scenes
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                {project.pages.length} {project.pages.length === 1 ? "page" : "pages"} · {formatTime(totalSec)} estimated runtime · {project.aspectRatio}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onReorderPages(assignRandomBackdrops(project.pages));
                  setStatusMsg("Assigned fresh random backgrounds across all scenes.");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs font-medium text-[#374151] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
              >
                <Shuffle className="h-3.5 w-3.5" />
                Random Backgrounds
              </button>
              <button
                type="button"
                onClick={() => {
                  onReorderPages(assignRandomSceneTypes(project.pages));
                  setStatusMsg("Shuffled storyboard layouts across all scenes.");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs font-medium text-[#374151] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
              >
                <LayoutTemplate className="h-3.5 w-3.5" />
                Random Layouts
              </button>
              <button
                type="button"
                onClick={onAddPage}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Page
              </button>
              <button
                type="button"
                onClick={() => onGoToStage(selectedPageIndex)}
                className="rounded-lg bg-[#111827] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1F2937] transition-colors whitespace-nowrap"
              >
                Preview Stage
              </button>
            </div>
          </div>

          {/* Live Preview Frame */}
          {selectedPage && (
            <div className="overflow-hidden rounded-xl bg-[#0F172A] shadow-sm">
              <div className="relative aspect-video w-full">
                <canvas
                  ref={previewCanvasRef}
                  width={960}
                  height={540}
                  data-testid="story-mini-canvas"
                  className="h-full w-full object-contain"
                />
              </div>
            </div>
          )}

          {/* Horizontal Scene Selector Strip */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {project.pages.map((p, idx) => {
              const active = p.id === selectedPage?.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPageId(p.id)}
                  className={`flex flex-col items-start rounded-lg px-3.5 py-2 text-left transition-colors shrink-0 border ${
                    active
                      ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                      : "border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F8FAFC]"
                  }`}
                >
                  <span className="text-xs font-semibold tabular-nums">
                    Page {idx + 1}
                  </span>
                  <span className="max-w-[140px] truncate text-xs text-[#6B7280] mt-0.5">
                    {p.title}
                  </span>
                  <span className="text-[11px] text-[#94A3B8] mt-0.5">
                    {SCENE_TYPE_OPTIONS.find((s) => s.id === (p.sceneType ?? "classic"))?.label ?? "Classic Spread"}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Page Editor */}
          {selectedPage && (
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F1F5F9]">
                <span className="text-sm font-semibold text-[#111827] tabular-nums">
                  Editing Page {selectedPageIndex + 1} of {project.pages.length}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Move page earlier"
                    disabled={selectedPageIndex === 0}
                    onClick={() => handleMovePage(selectedPageIndex, -1)}
                    className="rounded-md p-1.5 text-[#4B5563] hover:bg-[#F1F5F9] disabled:opacity-35"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move page later"
                    disabled={selectedPageIndex >= project.pages.length - 1}
                    onClick={() => handleMovePage(selectedPageIndex, 1)}
                    className="rounded-md p-1.5 text-[#4B5563] hover:bg-[#F1F5F9] disabled:opacity-35"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete page ${selectedPageIndex + 1}`}
                    disabled={project.pages.length <= 1}
                    onClick={() => onDeletePage(selectedPage.id)}
                    className="rounded-md p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-35"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="page-title" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Scene title
                  </label>
                  <input
                    id="page-title"
                    type="text"
                    value={selectedPage.title}
                    onChange={(e) => onUpdatePage(selectedPage.id, { title: e.target.value })}
                    className="w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="page-duration" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Duration (seconds)
                  </label>
                  <input
                    id="page-duration"
                    type="number"
                    min={3}
                    max={30}
                    step={0.5}
                    value={selectedPage.durationSec}
                    onChange={(e) =>
                      onUpdatePage(selectedPage.id, {
                        durationSec: Math.max(3, Math.min(30, Number(e.target.value) || 6)),
                      })
                    }
                    className="w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="page-narration" className="block text-xs font-medium text-[#374151] mb-1.5">
                  Narration script
                </label>
                <textarea
                  id="page-narration"
                  rows={3}
                  value={selectedPage.narration}
                  onChange={(e) => onUpdatePage(selectedPage.id, { narration: e.target.value })}
                  className="w-full rounded-lg border border-[#D1D5DB] p-3 text-sm leading-relaxed text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="page-dialogue" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Character spoken line (optional)
                  </label>
                  <input
                    id="page-dialogue"
                    type="text"
                    value={selectedPage.dialogueLine}
                    onChange={(e) => onUpdatePage(selectedPage.id, { dialogueLine: e.target.value })}
                    placeholder="Adds dual-voice character line at end of scene"
                    className="w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="page-dialogue-char" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Speaking character
                  </label>
                  <select
                    id="page-dialogue-char"
                    value={selectedPage.dialogueCharacterId ?? ""}
                    onChange={(e) =>
                      onUpdatePage(selectedPage.id, { dialogueCharacterId: e.target.value || null })
                    }
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="">None</option>
                    {project.characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="page-scene-type" className="text-xs font-medium text-[#374151]">
                      Scene type
                    </label>
                    <button
                      type="button"
                      aria-label="Randomize scene type for this page"
                      onClick={() =>
                        onUpdatePage(selectedPage.id, {
                          sceneType: getRandomSceneType(selectedPage.sceneType),
                        })
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                    >
                      <Shuffle className="h-3 w-3" />
                      Random
                    </button>
                  </div>
                  <select
                    id="page-scene-type"
                    value={selectedPage.sceneType ?? "classic"}
                    onChange={(e) =>
                      onUpdatePage(selectedPage.id, {
                        sceneType: e.target.value as SceneType,
                      })
                    }
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {SCENE_TYPE_OPTIONS.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="page-backdrop" className="text-xs font-medium text-[#374151]">
                      Scene backdrop
                    </label>
                    <button
                      type="button"
                      aria-label="Randomize backdrop for this page"
                      onClick={() =>
                        onUpdatePage(
                          selectedPage.id,
                          getRandomBackdropPatch(selectedPage.backdrop),
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                    >
                      <Shuffle className="h-3 w-3" />
                      Random
                    </button>
                  </div>
                  <select
                    id="page-backdrop"
                    value={selectedPage.backdrop}
                    onChange={(e) =>
                      onUpdatePage(selectedPage.id, {
                        backdrop: e.target.value as BackdropId,
                        customImageDataUrl: undefined,
                      })
                    }
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {Object.entries(BACKDROP_ASSETS).map(([id, meta]) => (
                      <option key={id} value={id}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="page-char-1" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Lead character
                  </label>
                  <select
                    id="page-char-1"
                    value={selectedPage.primaryCharacterId ?? ""}
                    onChange={(e) =>
                      onUpdatePage(selectedPage.id, { primaryCharacterId: e.target.value || null })
                    }
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="">None</option>
                    {project.characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="page-char-2" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Second character
                  </label>
                  <select
                    id="page-char-2"
                    value={selectedPage.secondaryCharacterId ?? ""}
                    onChange={(e) =>
                      onUpdatePage(selectedPage.id, { secondaryCharacterId: e.target.value || null })
                    }
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="">None</option>
                    {project.characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="page-mood" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Expression mood
                  </label>
                  <select
                    id="page-mood"
                    value={selectedPage.mood}
                    onChange={(e) => onUpdatePage(selectedPage.id, { mood: e.target.value as StoryMood })}
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {MOOD_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="page-weather" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Atmosphere
                  </label>
                  <select
                    id="page-weather"
                    value={selectedPage.weather}
                    onChange={(e) => onUpdatePage(selectedPage.id, { weather: e.target.value as WeatherEffect })}
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {WEATHER_OPTIONS.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="page-motion" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Camera motion
                  </label>
                  <select
                    id="page-motion"
                    value={selectedPage.cameraMotion}
                    onChange={(e) =>
                      onUpdatePage(selectedPage.id, { cameraMotion: e.target.value as CameraMotion })
                    }
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {MOTION_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F1F5F9]">
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  aria-label="Upload custom backdrop image"
                  onChange={(e) => {
                    handleCustomBackdropUpload(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex items-center gap-2 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                >
                  <ImagePlus className="h-4 w-4" />
                  {selectedPage.customImageDataUrl ? "Replace custom backdrop image" : "Upload custom backdrop image"}
                </button>
                {selectedPage.customImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => onUpdatePage(selectedPage.id, { customImageDataUrl: undefined })}
                    className="text-xs text-[#6B7280] hover:text-[#111827]"
                  >
                    Use painted preset
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
