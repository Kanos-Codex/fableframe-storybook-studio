import React, { useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  Globe,
  Loader2,
  Music,
  Play,
  Shuffle,
  Square,
  Upload,
  Volume2,
} from "lucide-react";
import { LANGUAGE_OPTIONS, MUSIC_PRESETS, VOICE_OPTIONS } from "../data/presets";
import type {
  AmbientMusicPreset,
  PageAudioAsset,
  StoryPage,
  StorybookProject,
  TtsQuality,
  VoiceId,
} from "../types";
import { decodeAudioDataUrl } from "../utils/audioMixer";
import { assignRandomVoiceovers, rerollPageVoiceover } from "../utils/randomizers";
import { formatTime } from "../utils/storyEngine";

interface VoiceoversViewProps {
  project: StorybookProject;
  audioMap: Record<string, PageAudioAsset | undefined>;
  geminiConfigured: boolean;
  onUpdateProject: (patch: Partial<StorybookProject>) => void;
  onApplyTranslation: (
    languageCode: string,
    title: string,
    subtitle: string,
    translatedPages: Array<{ id: string; title: string; narration: string; dialogueLine: string }>,
  ) => void;
  onSetPageAudio: (pageId: string, asset: PageAudioAsset | undefined) => void;
  onUpdatePage: (pageId: string, patch: Partial<StoryPage>) => void;
  onReplacePages: (nextPages: StoryPage[]) => void;
}

export function VoiceoversView({
  project,
  audioMap,
  geminiConfigured,
  onUpdateProject,
  onApplyTranslation,
  onSetPageAudio,
  onUpdatePage,
  onReplacePages,
}: VoiceoversViewProps) {
  const [targetLang, setTargetLang] = useState<string>(project.languageCode);
  const [isTranslating, setIsTranslating] = useState(false);
  const [generatingPageId, setGeneratingPageId] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const [playingPageId, setPlayingPageId] = useState<string | null>(null);
  const [speakingDraftId, setSpeakingDraftId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  const selectedLangMeta =
    LANGUAGE_OPTIONS.find((l) => l.code === project.languageCode) ?? LANGUAGE_OPTIONS[0];
  const generatedCount = project.pages.filter((p) => Boolean(audioMap[p.id])).length;
  const hasMixedLanguages = project.pages.some(
    (p) => Boolean(p.languageOverride && p.languageOverride !== project.languageCode),
  );

  async function handleTranslateScript() {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!geminiConfigured) {
      setErrorMsg("Translation requires GEMINI_API_KEY configured in Settings > Secrets.");
      return;
    }

    setIsTranslating(true);
    try {
      const res = await fetch("/api/story/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: project.title,
          subtitle: project.subtitle,
          targetLanguageCode: targetLang,
          pages: project.pages.map((p) => ({
            id: p.id,
            title: p.title,
            narration: p.narration,
            dialogueLine: p.dialogueLine,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Translation failed.");
      }
      onApplyTranslation(targetLang, data.title, data.subtitle, data.pages || []);
      setStatusMsg(
        `Translated script to ${data.languageLabel}. Generate voiceovers below to hear the new language.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Translation failed.");
    } finally {
      setIsTranslating(false);
    }
  }

  async function handleTranslateMixedLanguages() {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!geminiConfigured) {
      setErrorMsg("Translation requires GEMINI_API_KEY configured in Settings > Secrets.");
      return;
    }

    setIsTranslating(true);
    try {
      const grouped = new Map<string, StoryPage[]>();
      for (const page of project.pages) {
        const lang = page.languageOverride || project.languageCode;
        const list = grouped.get(lang) ?? [];
        list.push(page);
        grouped.set(lang, list);
      }

      const translatedMap = new Map<string, { title: string; narration: string; dialogueLine: string }>();
      for (const [langCode, pages] of grouped.entries()) {
        const res = await fetch("/api/story/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: project.title,
            subtitle: project.subtitle,
            targetLanguageCode: langCode,
            pages: pages.map((p) => ({
              id: p.id,
              title: p.title,
              narration: p.narration,
              dialogueLine: p.dialogueLine,
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `Translation failed for ${langCode}.`);
        }
        for (const tp of data.pages || []) {
          translatedMap.set(tp.id, {
            title: tp.title,
            narration: tp.narration,
            dialogueLine: tp.dialogueLine,
          });
        }
      }

      onReplacePages(
        project.pages.map((p) => {
          const hit = translatedMap.get(p.id);
          return hit
            ? {
                ...p,
                title: hit.title || p.title,
                narration: hit.narration || p.narration,
                dialogueLine: hit.dialogueLine ?? p.dialogueLine,
              }
            : p;
        }),
      );
      setStatusMsg(`Translated scenes across ${grouped.size} assigned languages.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Mixed-language translation failed.");
    } finally {
      setIsTranslating(false);
    }
  }

  async function generateSingleAudio(page: StoryPage): Promise<boolean> {
    const primaryChar = project.characters.find((c) => c.id === page.primaryCharacterId) ?? project.characters[0];
    const dialogueChar = page.dialogueCharacterId
      ? project.characters.find((c) => c.id === page.dialogueCharacterId)
      : undefined;
    const effectiveLang = page.languageOverride || project.languageCode;
    const effectiveVoice = page.voiceOverride || primaryChar?.voice || "Kore";

    const res = await fetch("/api/tts/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: page.narration,
        languageCode: effectiveLang,
        voice: effectiveVoice,
        style: primaryChar?.voiceStyle ?? "Warm, gentle storybook narrator",
        quality: project.ttsQuality,
        narratorName: "Narrator",
        dialogueSpeaker: dialogueChar?.name,
        dialogueLine: page.dialogueLine,
        dialogueVoice: dialogueChar?.voice,
        dialogueStyle: dialogueChar?.voiceStyle,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `Failed to generate voiceover for "${page.title}".`);
    }

    const mime = data.mimeType || "audio/wav";
    const dataUrl = `data:${mime};base64,${data.base64Wav}`;
    const decoded = await decodeAudioDataUrl(dataUrl);
    const durationSec = decoded?.buffer.duration
      ? Math.round(decoded.buffer.duration * 100) / 100
      : page.durationSec;

    onSetPageAudio(page.id, {
      dataUrl,
      mimeType: mime,
      durationSec,
      languageCode: effectiveLang,
      source: "tts",
      voiceLabel:
        project.ttsQuality === "expressive" && page.dialogueLine
          ? `${effectiveVoice} + ${dialogueChar?.voice ?? "Puck"}`
          : effectiveVoice,
    });
    onUpdatePage(page.id, { durationSec: Math.max(4, Math.round((durationSec + 0.7) * 10) / 10) });
    return true;
  }

  async function handleGenerateOne(page: StoryPage) {
    setErrorMsg(null);
    setStatusMsg(null);
    setGeneratingPageId(page.id);
    try {
      await generateSingleAudio(page);
      setStatusMsg(`Generated narration audio for "${page.title}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Audio generation failed.");
    } finally {
      setGeneratingPageId(null);
    }
  }

  async function handleGenerateAll() {
    setErrorMsg(null);
    setStatusMsg(null);
    setBatchProgress({ current: 0, total: project.pages.length });
    try {
      for (let i = 0; i < project.pages.length; i++) {
        const page = project.pages[i];
        setGeneratingPageId(page.id);
        setBatchProgress({ current: i + 1, total: project.pages.length });
        await generateSingleAudio(page);
      }
      setStatusMsg(`Generated voiceovers for all ${project.pages.length} scenes in ${selectedLangMeta.label}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Batch voiceover generation interrupted.");
    } finally {
      setGeneratingPageId(null);
      setBatchProgress(null);
    }
  }

  function handlePlayAudio(pageId: string, asset: PageAudioAsset) {
    if (playingPageId === pageId) {
      audioElRef.current?.pause();
      setPlayingPageId(null);
      return;
    }
    stopDraftSpeech();
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    const el = new Audio(asset.dataUrl);
    audioElRef.current = el;
    el.onended = () => setPlayingPageId(null);
    el.onerror = () => setPlayingPageId(null);
    setPlayingPageId(pageId);
    void el.play().catch(() => setPlayingPageId(null));
  }

  function stopDraftSpeech() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingDraftId(null);
  }

  function handleBrowserDraftPreview(page: StoryPage) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setErrorMsg("Your browser does not support draft speech preview.");
      return;
    }
    if (speakingDraftId === page.id) {
      stopDraftSpeech();
      return;
    }
    audioElRef.current?.pause();
    setPlayingPageId(null);
    stopDraftSpeech();

    const utter = new SpeechSynthesisUtterance(
      page.dialogueLine ? `${page.narration} ${page.dialogueLine}` : page.narration,
    );
    utter.lang = page.languageOverride || project.languageCode;
    utter.rate = 0.94;
    utter.onend = () => setSpeakingDraftId(null);
    utter.onerror = () => setSpeakingDraftId(null);
    setSpeakingDraftId(page.id);
    window.speechSynthesis.speak(utter);
  }

  function handleUploadAudio(page: StoryPage, file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("audio/")) {
      setErrorMsg("Please select a valid audio file (.mp3, .wav, .m4a, or .ogg).");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== "string") return;
      const decoded = await decodeAudioDataUrl(reader.result);
      const dur = decoded?.buffer.duration
        ? Math.round(decoded.buffer.duration * 100) / 100
        : page.durationSec;
      onSetPageAudio(page.id, {
        dataUrl: reader.result,
        mimeType: file.type || "audio/wav",
        durationSec: dur,
        languageCode: project.languageCode,
        source: "upload",
        voiceLabel: file.name.slice(0, 28),
      });
      onUpdatePage(page.id, { durationSec: Math.max(4, Math.round((dur + 0.7) * 10) / 10) });
      setStatusMsg(`Attached custom audio "${file.name}" to "${page.title}".`);
    };
    reader.readAsDataURL(file);
  }

  function handleDownloadWav(page: StoryPage, asset: PageAudioAsset) {
    const a = document.createElement("a");
    a.href = asset.dataUrl;
    const safeTitle = page.title.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40) || "scene";
    a.download = `${safeTitle}_${asset.languageCode}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  return (
    <div className="mx-auto max-w-[1380px] px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#111827]">
            Multilingual voiceovers
          </h1>
          <p className="mt-1 text-sm text-[#4B5563]">
            Translate your script across 12 languages, synthesize expressive character audio, or upload your own recordings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              onReplacePages(assignRandomVoiceovers(project.pages, "voices", project.languageCode));
              setStatusMsg("Assigned random narrator voices across all scenes.");
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2.5 text-sm font-medium text-[#111827] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
          >
            <Shuffle className="h-4 w-4 text-[#1D4ED8]" />
            Random Voices
          </button>
          <button
            type="button"
            onClick={() => {
              onReplacePages(assignRandomVoiceovers(project.pages, "multilingual", project.languageCode));
              setStatusMsg("Assigned random languages and voices across scenes. Translate or generate audio below.");
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2.5 text-sm font-medium text-[#111827] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
          >
            <Globe className="h-4 w-4 text-[#1D4ED8]" />
            Random Multilingual
          </button>
          <button
            type="button"
            disabled={Boolean(batchProgress) || project.pages.length === 0}
            onClick={() => void handleGenerateAll()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E40AF] transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {batchProgress ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
            {batchProgress
              ? `Generating ${batchProgress.current} of ${batchProgress.total}...`
              : "Generate All Audio"}
          </button>
        </div>
      </div>

      {/* Controls Strip: Translation + Quality + Music */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 rounded-xl border border-[#E5E7EB] bg-white p-5">
        <div className="lg:col-span-5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#111827]">
            <Globe className="h-4 w-4 text-[#1D4ED8]" />
            <span>Language & translation</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Target narration language"
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="flex-1 min-w-[180px] rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} ({l.nativeLabel})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isTranslating}
              onClick={() => void handleTranslateScript()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-medium text-[#111827] hover:bg-[#F1F5F9] disabled:opacity-60 whitespace-nowrap"
            >
              {isTranslating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isTranslating ? "Translating..." : "Translate Script"}
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
            <span>
              Active script language: {selectedLangMeta.label} · {generatedCount} of {project.pages.length} scenes have audio
            </span>
            {hasMixedLanguages && (
              <button
                type="button"
                disabled={isTranslating}
                onClick={() => void handleTranslateMixedLanguages()}
                className="font-medium text-[#1D4ED8] hover:text-[#1E40AF] underline underline-offset-2 disabled:opacity-50"
              >
                Translate mixed languages
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-3 space-y-2.5 lg:border-l lg:border-[#E5E7EB] lg:pl-6">
          <p className="text-xs font-semibold text-[#111827]">Voice synthesis mode</p>
          <div className="flex rounded-lg bg-[#F1F5F9] p-1">
            {(
              [
                { id: "lite", label: "Standard" },
                { id: "expressive", label: "Dual-Voice" },
              ] as Array<{ id: TtsQuality; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateProject({ ttsQuality: opt.id })}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  project.ttsQuality === opt.id
                    ? "bg-white text-[#111827] shadow-sm"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-[#6B7280]">
            {project.ttsQuality === "expressive"
              ? "Performs narrator + character dialogue separately."
              : "Fast single-narrator read-aloud per scene."}
          </p>
        </div>

        <div className="lg:col-span-4 space-y-2.5 lg:border-l lg:border-[#E5E7EB] lg:pl-6">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#111827]">
            <Music className="h-4 w-4 text-[#1D4ED8]" />
            <span>Background music bed</span>
          </div>
          <div className="flex items-center gap-3">
            <select
              aria-label="Background music preset"
              value={project.musicPreset}
              onChange={(e) =>
                onUpdateProject({ musicPreset: e.target.value as AmbientMusicPreset })
              }
              className="flex-1 rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
            >
              {MUSIC_PRESETS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2 w-28">
              <input
                type="range"
                aria-label="Background music volume"
                min={0}
                max={0.6}
                step={0.02}
                value={project.musicVolume}
                onChange={(e) => onUpdateProject({ musicVolume: Number(e.target.value) })}
                className="studio-range w-full"
              />
              <span className="text-xs text-[#6B7280] tabular-nums w-8 text-right">
                {Math.round(project.musicVolume * 100)}%
              </span>
            </div>
          </div>
          <p className="text-xs text-[#6B7280]">
            {MUSIC_PRESETS.find((m) => m.id === project.musicPreset)?.description}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
          {errorMsg}
        </div>
      )}
      {statusMsg && !errorMsg && (
        <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-sm text-[#166534]">
          {statusMsg}
        </div>
      )}

      {/* Per-Page Audio Tracks */}
      <div className="divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-white">
        {project.pages.map((page, idx) => {
          const asset = audioMap[page.id];
          const primaryChar = project.characters.find((c) => c.id === page.primaryCharacterId);
          const effectiveLang = page.languageOverride || project.languageCode;
          const effectiveVoice = page.voiceOverride || primaryChar?.voice || "Kore";
          const isBusy = generatingPageId === page.id;
          const isPlaying = playingPageId === page.id;
          const isDrafting = speakingDraftId === page.id;
          const staleLang = asset && asset.languageCode !== effectiveLang;

          return (
            <div key={page.id} className="p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280] tabular-nums">
                  <span className="font-semibold text-[#111827]">
                    {idx + 1}. {page.title}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Voice: {effectiveVoice}</span>
                  {asset ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {formatTime(asset.durationSec)} ({asset.source === "upload" ? "Uploaded" : asset.languageCode})
                      </span>
                      {staleLang && (
                        <span className="text-[#B45309] font-medium">· Needs regenerate</span>
                      )}
                    </>
                  ) : (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>No audio yet</span>
                    </>
                  )}
                </div>
                <p className="text-sm text-[#374151] leading-relaxed max-w-3xl">
                  {page.narration}
                </p>
                {page.dialogueLine && (
                  <p className="text-xs text-[#6B7280] italic">
                    “{page.dialogueLine}”
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <select
                    aria-label={`Language for page ${idx + 1}`}
                    value={effectiveLang}
                    onChange={(e) =>
                      onUpdatePage(page.id, { languageOverride: e.target.value })
                    }
                    className="rounded-md border border-[#D1D5DB] bg-[#F8FAFC] px-2.5 py-1 text-xs text-[#111827]"
                  >
                    {LANGUAGE_OPTIONS.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label} ({l.nativeLabel})
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`Voice for page ${idx + 1}`}
                    value={effectiveVoice}
                    onChange={(e) =>
                      onUpdatePage(page.id, { voiceOverride: e.target.value as VoiceId })
                    }
                    className="rounded-md border border-[#D1D5DB] bg-[#F8FAFC] px-2.5 py-1 text-xs text-[#111827]"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label={`Randomize language and voice for page ${idx + 1}`}
                    onClick={() =>
                      onUpdatePage(page.id, rerollPageVoiceover(page, true, project.languageCode))
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-[#D1D5DB] bg-white px-2 py-1 text-xs text-[#374151] hover:bg-[#F1F5F9]"
                  >
                    <Shuffle className="h-3 w-3" />
                    Shuffle
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {asset && (
                  <>
                    <button
                      type="button"
                      onClick={() => handlePlayAudio(page.id, asset)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#1D4ED8] bg-[#EFF6FF] px-3 py-2 text-xs font-medium text-[#1D4ED8] hover:bg-[#DBEAFE] whitespace-nowrap"
                    >
                      {isPlaying ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3 fill-current" />}
                      {isPlaying ? "Stop" : "Play Audio"}
                    </button>
                    <button
                      type="button"
                      aria-label={`Download WAV for page ${idx + 1}`}
                      onClick={() => handleDownloadWav(page, asset)}
                      className="rounded-lg border border-[#D1D5DB] bg-white p-2 text-[#4B5563] hover:bg-[#F1F5F9]"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleGenerateOne(page)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#111827] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1F2937] disabled:opacity-60 whitespace-nowrap"
                >
                  {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Volume2 className="h-3.5 w-3.5" />}
                  {isBusy ? "Generating..." : asset ? "Regenerate" : "Generate Audio"}
                </button>

                <button
                  type="button"
                  onClick={() => handleBrowserDraftPreview(page)}
                  className="rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-xs font-medium text-[#374151] hover:bg-[#F1F5F9] whitespace-nowrap"
                >
                  {isDrafting ? "Stop Draft" : "Draft Voice"}
                </button>

                <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-xs font-medium text-[#374151] hover:bg-[#F1F5F9] cursor-pointer whitespace-nowrap">
                  <Upload className="h-3.5 w-3.5" />
                  Upload
                  <input
                    type="file"
                    accept="audio/*"
                    className="sr-only"
                    aria-label={`Upload custom audio for page ${idx + 1}`}
                    onChange={(e) => {
                      handleUploadAudio(page, e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
