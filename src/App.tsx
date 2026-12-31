/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from "react";
import { CharactersView } from "./components/CharactersView";
import { CustomizerView } from "./components/CustomizerView";
import { ExportModal } from "./components/ExportModal";
import { StageView } from "./components/StageView";
import { StoryView } from "./components/StoryView";
import { VoiceoversView } from "./components/VoiceoversView";
import { BACKDROP_ASSETS, INITIAL_PROJECT, SWATCH_COLORS } from "./data/presets";
import type {
  BackdropId,
  PageAudioAsset,
  StoryCharacter,
  StoryPage,
  StorybookProject,
  StudioTab,
} from "./types";
import { safeJsonParseProject } from "./utils/storyEngine";

const STORAGE_KEY = "fableframe_project_v1";

const NAV_TABS: Array<{ id: StudioTab; label: string }> = [
  { id: "story", label: "Story" },
  { id: "characters", label: "Characters" },
  { id: "voiceovers", label: "Voiceovers" },
  { id: "customize", label: "Customize" },
  { id: "stage", label: "Stage" },
];

export default function App() {
  const [project, setProject] = useState<StorybookProject>(() => {
    try {
      const saved = safeJsonParseProject(localStorage.getItem(STORAGE_KEY));
      if (saved && saved.pages.length > 0 && saved.characters.length > 0) {
        return saved;
      }
    } catch {
      // Ignore storage access failures
    }
    return INITIAL_PROJECT;
  });

  const [audioMap, setAudioMap] = useState<Record<string, PageAudioAsset | undefined>>({});
  const [activeTab, setActiveTab] = useState<StudioTab>(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab") as StudioTab | null;
    if (tab && NAV_TABS.some((t) => t.id === tab)) return tab;
    if (params.get("autostart") === "1") return "stage";
    return "story";
  });
  const [stageJumpPageIndex, setStageJumpPageIndex] = useState<number | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [mp4ServerExport, setMp4ServerExport] = useState(true);

  useEffect(() => {
    void fetch("/api/capabilities")
      .then((r) => r.json())
      .then((caps) => {
        if (typeof caps?.geminiConfigured === "boolean") setGeminiConfigured(caps.geminiConfigured);
        if (typeof caps?.mp4ServerExport === "boolean") setMp4ServerExport(caps.mp4ServerExport);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      // Strip giant custom uploaded image data URLs only if storage quota fails
      localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    } catch {
      try {
        const lightweight: StorybookProject = {
          ...project,
          cover: project.cover
            ? {
                ...project.cover,
                customImageDataUrl: undefined,
                endCustomImageDataUrl: undefined,
              }
            : undefined,
          pages: project.pages.map((p) => ({ ...p, customImageDataUrl: undefined })),
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(lightweight));
      } catch {
        // Ignore
      }
    }
  }, [project]);

  function handleUpdateProject(patch: Partial<StorybookProject>) {
    setProject((prev) => ({ ...prev, ...patch, updatedAt: Date.now() }));
  }

  function handleUpdatePage(pageId: string, patch: Partial<StoryPage>) {
    setProject((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => (p.id === pageId ? { ...p, ...patch } : p)),
      updatedAt: Date.now(),
    }));
  }

  function handleAddPage() {
    const backdropKeys = Object.keys(BACKDROP_ASSETS) as BackdropId[];
    const nextBackdrop = backdropKeys[project.pages.length % backdropKeys.length];
    const meta = BACKDROP_ASSETS[nextBackdrop];
    const newPage: StoryPage = {
      id: `page_${Date.now()}`,
      title: `Scene ${project.pages.length + 1}`,
      narration: "A new chapter begins beneath the glowing sky.",
      primaryCharacterId: project.characters[0]?.id ?? null,
      secondaryCharacterId: project.characters[1]?.id ?? null,
      dialogueCharacterId: null,
      dialogueLine: "",
      backdrop: nextBackdrop,
      mood: "calm",
      weather: meta.defaultWeather,
      cameraMotion: "zoom_in",
      durationSec: 7,
    };
    setProject((prev) => ({
      ...prev,
      pages: [...prev.pages, newPage],
      updatedAt: Date.now(),
    }));
  }

  function handleDeletePage(pageId: string) {
    setProject((prev) => {
      if (prev.pages.length <= 1) return prev;
      return {
        ...prev,
        pages: prev.pages.filter((p) => p.id !== pageId),
        updatedAt: Date.now(),
      };
    });
    setAudioMap((prev) => {
      const next = { ...prev };
      delete next[pageId];
      return next;
    });
  }

  function handleReorderPages(nextPages: StoryPage[]) {
    setProject((prev) => ({ ...prev, pages: nextPages, updatedAt: Date.now() }));
  }

  function handleReplacePagesAndCharacters(
    pages: StoryPage[],
    characters: StoryCharacter[],
    title: string,
    subtitle: string,
    languageCode: string,
  ) {
    setProject((prev) => ({
      ...prev,
      pages,
      characters,
      title,
      subtitle,
      languageCode,
      updatedAt: Date.now(),
    }));
    setAudioMap({});
  }

  function handleUpdateCharacter(id: string, patch: Partial<StoryCharacter>) {
    setProject((prev) => ({
      ...prev,
      characters: prev.characters.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      updatedAt: Date.now(),
    }));
  }

  function handleAddCharacter() {
    const idx = project.characters.length;
    const newChar: StoryCharacter = {
      id: `char_${Date.now()}`,
      name: `Companion ${idx + 1}`,
      role: "Friendly explorer",
      species: idx % 3 === 0 ? "rabbit" : idx % 3 === 1 ? "cat" : "robot",
      skinColor: SWATCH_COLORS.skin[idx % SWATCH_COLORS.skin.length],
      hairStyle: "curly",
      hairColor: SWATCH_COLORS.hair[idx % SWATCH_COLORS.hair.length],
      outfitStyle: "sweater",
      outfitColor: SWATCH_COLORS.outfit[idx % SWATCH_COLORS.outfit.length],
      accentColor: SWATCH_COLORS.accent[idx % SWATCH_COLORS.accent.length],
      accessory: "sun_hat",
      eyeColor: "#1E293B",
      blush: true,
      voice: idx % 2 === 0 ? "Zephyr" : "Aoede",
      voiceStyle: "Warm, cheerful storybook voice",
    };
    setProject((prev) => ({
      ...prev,
      characters: [...prev.characters, newChar],
      updatedAt: Date.now(),
    }));
  }

  function handleAddSpecificCharacter(newChar: StoryCharacter) {
    setProject((prev) => ({
      ...prev,
      characters: [...prev.characters, newChar],
      updatedAt: Date.now(),
    }));
  }

  function handleDuplicateCharacter(id: string) {
    const source = project.characters.find((c) => c.id === id);
    if (!source) return;
    const copy: StoryCharacter = {
      ...source,
      id: `char_${Date.now()}`,
      name: `${source.name} Copy`,
    };
    setProject((prev) => ({
      ...prev,
      characters: [...prev.characters, copy],
      updatedAt: Date.now(),
    }));
  }

  function handleDeleteCharacter(id: string) {
    setProject((prev) => {
      if (prev.characters.length <= 1) return prev;
      const remaining = prev.characters.filter((c) => c.id !== id);
      return {
        ...prev,
        characters: remaining,
        pages: prev.pages.map((p) => ({
          ...p,
          primaryCharacterId: p.primaryCharacterId === id ? remaining[0]?.id ?? null : p.primaryCharacterId,
          secondaryCharacterId: p.secondaryCharacterId === id ? null : p.secondaryCharacterId,
          dialogueCharacterId: p.dialogueCharacterId === id ? null : p.dialogueCharacterId,
        })),
        updatedAt: Date.now(),
      };
    });
  }

  function handleApplyTranslation(
    languageCode: string,
    title: string,
    subtitle: string,
    translatedPages: Array<{ id: string; title: string; narration: string; dialogueLine: string }>,
  ) {
    const lookup = new Map(translatedPages.map((p) => [p.id, p]));
    setProject((prev) => ({
      ...prev,
      languageCode,
      title: title || prev.title,
      subtitle: subtitle ?? prev.subtitle,
      pages: prev.pages.map((p) => {
        const hit = lookup.get(p.id);
        return hit
          ? {
              ...p,
              title: hit.title || p.title,
              narration: hit.narration || p.narration,
              dialogueLine: hit.dialogueLine ?? p.dialogueLine,
              languageOverride: undefined,
            }
          : { ...p, languageOverride: undefined };
      }),
      updatedAt: Date.now(),
    }));
  }

  function handleSetPageAudio(pageId: string, asset: PageAudioAsset | undefined) {
    setAudioMap((prev) => ({ ...prev, [pageId]: asset }));
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#111827] flex flex-col">
      {/* Clean 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-4 sm:gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
          {/* Zone 1: Single-element Brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab("story")}
            className="font-display text-xl font-semibold tracking-tight text-[#111827] whitespace-nowrap shrink-0"
          >
            Fableframe
          </button>

          {/* Zone 2: 4 clean single-line navigation tabs */}
          <nav aria-label="Studio workspace" className="flex items-center gap-4 sm:gap-7 overflow-x-auto">
            {NAV_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "text-[#1D4ED8]"
                      : "text-[#4B5563] hover:text-[#111827]"
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-[#1D4ED8]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
          >
            Export MP4
          </button>
        </div>
      </header>

      <main className="flex-1">
        {activeTab === "story" && (
          <StoryView
            project={project}
            audioMap={audioMap}
            geminiConfigured={geminiConfigured}
            onUpdateProject={handleUpdateProject}
            onReplacePagesAndCharacters={handleReplacePagesAndCharacters}
            onUpdatePage={handleUpdatePage}
            onAddPage={handleAddPage}
            onDeletePage={handleDeletePage}
            onReorderPages={handleReorderPages}
            onGoToStage={(pageIndex) => {
              setStageJumpPageIndex(typeof pageIndex === "number" ? pageIndex : null);
              setActiveTab("stage");
            }}
          />
        )}

        {activeTab === "characters" && (
          <CharactersView
            characters={project.characters}
            onUpdateCharacter={handleUpdateCharacter}
            onAddCharacter={handleAddCharacter}
            onAddSpecificCharacter={handleAddSpecificCharacter}
            onDuplicateCharacter={handleDuplicateCharacter}
            onDeleteCharacter={handleDeleteCharacter}
          />
        )}

        {activeTab === "voiceovers" && (
          <VoiceoversView
            project={project}
            audioMap={audioMap}
            geminiConfigured={geminiConfigured}
            onUpdateProject={handleUpdateProject}
            onApplyTranslation={handleApplyTranslation}
            onSetPageAudio={handleSetPageAudio}
            onUpdatePage={handleUpdatePage}
            onReplacePages={handleReorderPages}
          />
        )}

        {activeTab === "customize" && (
          <CustomizerView
            project={project}
            onUpdateProject={handleUpdateProject}
          />
        )}

        {activeTab === "stage" && (
          <StageView
            project={project}
            audioMap={audioMap}
            geminiConfigured={geminiConfigured}
            initialPageIndex={stageJumpPageIndex}
            onUpdateProject={handleUpdateProject}
            onUpdatePage={handleUpdatePage}
            onSetPageAudio={handleSetPageAudio}
            onOpenExport={() => setExportOpen(true)}
          />
        )}
      </main>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        project={project}
        audioMap={audioMap}
        mp4ServerExport={mp4ServerExport}
      />
    </div>
  );
}
