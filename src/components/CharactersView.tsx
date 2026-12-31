import React, { useEffect, useRef, useState } from "react";
import { Copy, Plus, Shuffle, Trash2, Volume2 } from "lucide-react";
import {
  ACCESSORY_OPTIONS,
  HAIR_STYLE_OPTIONS,
  MOOD_OPTIONS,
  OUTFIT_STYLE_OPTIONS,
  SPECIES_OPTIONS,
  SWATCH_COLORS,
  VOICE_OPTIONS,
} from "../data/presets";
import { drawStoryCharacter } from "../canvas/drawCharacter";
import type {
  AccessoryType,
  CharacterSpecies,
  HairStyle,
  OutfitStyle,
  StoryCharacter,
  StoryMood,
  VoiceId,
} from "../types";
import { generateRandomCharacter, randomizeCharacterLook } from "../utils/randomizers";

interface CharactersViewProps {
  characters: StoryCharacter[];
  onUpdateCharacter: (id: string, patch: Partial<StoryCharacter>) => void;
  onAddCharacter: () => void;
  onAddSpecificCharacter: (char: StoryCharacter) => void;
  onDuplicateCharacter: (id: string) => void;
  onDeleteCharacter: (id: string) => void;
}

export function CharactersView({
  characters,
  onUpdateCharacter,
  onAddCharacter,
  onAddSpecificCharacter,
  onDuplicateCharacter,
  onDeleteCharacter,
}: CharactersViewProps) {
  const [selectedId, setSelectedId] = useState<string>(characters[0]?.id ?? "");
  const [previewMood, setPreviewMood] = useState<StoryMood>("warm");
  const [testTalking, setTestTalking] = useState<boolean>(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!characters.some((c) => c.id === selectedId) && characters[0]) {
      setSelectedId(characters[0].id);
    }
  }, [characters, selectedId]);

  const active = characters.find((c) => c.id === selectedId) ?? characters[0];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const start = performance.now();
    const render = (now: number) => {
      const t = (now - start) / 1000;
      const w = canvas.width;
      const h = canvas.height;

      // Soft warm studio paper backdrop
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.5, w * 0.7);
      grad.addColorStop(0, "#FFFFFF");
      grad.addColorStop(1, "#E8EEF5");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle floor horizon rule
      ctx.strokeStyle = "#CBD5E1";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.14, h * 0.82);
      ctx.lineTo(w * 0.86, h * 0.82);
      ctx.stroke();

      const mouth = testTalking
        ? Math.max(0, Math.sin(t * 11.5) * 0.5 + 0.35) * Math.abs(Math.sin(t * 3.4))
        : 0;

      drawStoryCharacter({
        ctx,
        character: active,
        x: w * 0.5,
        y: h * 0.82,
        scale: 1.75,
        timeSec: t,
        mood: previewMood,
        mouthOpen: mouth,
        facing: 1,
        isTalking: testTalking,
        seedOffset: 0.2,
      });

      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [active, previewMood, testTalking]);

  return (
    <div className="mx-auto max-w-[1380px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E7EB] pb-5 mb-8">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#111827]">
            Character workshop
          </h1>
          <p className="mt-1 text-sm text-[#4B5563]">
            Customize 2D cast appearances and narration voices. Edits update every storybook page immediately.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              const created = generateRandomCharacter(characters.map((c) => c.name));
              onAddSpecificCharacter(created);
              setSelectedId(created.id);
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-medium text-[#111827] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
          >
            <Shuffle className="h-4 w-4 text-[#1D4ED8]" />
            Random Character
          </button>
          <button
            type="button"
            onClick={onAddCharacter}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Add Character
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Roster */}
        <aside className="lg:col-span-3 space-y-2">
          <p className="text-xs font-medium text-[#6B7280] mb-2">
            Cast members ({characters.length})
          </p>
          {characters.map((c) => {
            const selected = c.id === active?.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedId(c.id)}
                className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                  selected
                    ? "border-[#1D4ED8] bg-[#EFF6FF]"
                    : "border-[#E5E7EB] bg-white hover:bg-[#F8FAFC]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#111827] truncate">{c.name}</span>
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-black/10 shrink-0"
                    style={{ backgroundColor: c.outfitColor }}
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-0.5 text-xs text-[#6B7280] truncate">
                  {SPECIES_OPTIONS.find((s) => s.id === c.species)?.label ?? c.species} · {c.voice}
                </p>
              </button>
            );
          })}
        </aside>

        {/* Live Animated Preview */}
        {active && (
          <>
            <section className="lg:col-span-4 flex flex-col gap-4">
              <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
                <canvas
                  ref={canvasRef}
                  width={520}
                  height={560}
                  data-testid="character-preview-canvas"
                  className="h-auto w-full block"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label htmlFor="char-preview-mood" className="text-xs font-medium text-[#4B5563]">
                    Mood
                  </label>
                  <select
                    id="char-preview-mood"
                    value={previewMood}
                    onChange={(e) => setPreviewMood(e.target.value as StoryMood)}
                    className="rounded-lg border border-[#D1D5DB] bg-white px-2.5 py-1.5 text-xs text-[#111827]"
                  >
                    {MOOD_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setTestTalking((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    testTalking
                      ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                      : "border-[#D1D5DB] bg-white text-[#374151] hover:bg-[#F1F5F9]"
                  }`}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  {testTalking ? "Stop Talking" : "Test Lip-Sync"}
                </button>
              </div>
            </section>

            {/* Customization Controls */}
            <section className="lg:col-span-5 rounded-xl border border-[#E5E7EB] bg-white p-6 space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-[#F1F5F9]">
                <h2 className="font-display text-xl font-semibold text-[#111827]">
                  {active.name}
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`Randomize look for ${active.name}`}
                    onClick={() =>
                      onUpdateCharacter(active.id, randomizeCharacterLook(active, true))
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#D1D5DB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#374151] hover:bg-[#F1F5F9] whitespace-nowrap"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    Randomize Look
                  </button>
                  <button
                    type="button"
                    aria-label={`Duplicate ${active.name}`}
                    onClick={() => onDuplicateCharacter(active.id)}
                    className="rounded-md p-2 text-[#4B5563] hover:bg-[#F1F5F9]"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${active.name}`}
                    disabled={characters.length <= 1}
                    onClick={() => onDeleteCharacter(active.id)}
                    className="rounded-md p-2 text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-35"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="char-name" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Name
                  </label>
                  <input
                    id="char-name"
                    type="text"
                    value={active.name}
                    onChange={(e) => onUpdateCharacter(active.id, { name: e.target.value })}
                    className="w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="char-species" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Character type
                  </label>
                  <select
                    id="char-species"
                    value={active.species}
                    onChange={(e) =>
                      onUpdateCharacter(active.id, { species: e.target.value as CharacterSpecies })
                    }
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {SPECIES_OPTIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="char-role" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Role description
                  </label>
                  <input
                    id="char-role"
                    type="text"
                    value={active.role}
                    onChange={(e) => onUpdateCharacter(active.id, { role: e.target.value })}
                    className="w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="char-hair" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Hair / crest
                  </label>
                  <select
                    id="char-hair"
                    value={active.hairStyle}
                    onChange={(e) =>
                      onUpdateCharacter(active.id, { hairStyle: e.target.value as HairStyle })
                    }
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-2.5 py-2 text-sm text-[#111827]"
                  >
                    {HAIR_STYLE_OPTIONS.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="char-outfit" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Outfit
                  </label>
                  <select
                    id="char-outfit"
                    value={active.outfitStyle}
                    onChange={(e) =>
                      onUpdateCharacter(active.id, { outfitStyle: e.target.value as OutfitStyle })
                    }
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-2.5 py-2 text-sm text-[#111827]"
                  >
                    {OUTFIT_STYLE_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="char-accessory" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Accessory
                  </label>
                  <select
                    id="char-accessory"
                    value={active.accessory}
                    onChange={(e) =>
                      onUpdateCharacter(active.id, { accessory: e.target.value as AccessoryType })
                    }
                    className="w-full rounded-lg border border-[#D1D5DB] bg-white px-2.5 py-2 text-sm text-[#111827]"
                  >
                    {ACCESSORY_OPTIONS.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Color Swatches */}
              <div className="space-y-4">
                <ColorRow
                  label="Skin / fur tone"
                  value={active.skinColor}
                  swatches={SWATCH_COLORS.skin}
                  onChange={(color) => onUpdateCharacter(active.id, { skinColor: color })}
                />
                <ColorRow
                  label="Outfit color"
                  value={active.outfitColor}
                  swatches={SWATCH_COLORS.outfit}
                  onChange={(color) => onUpdateCharacter(active.id, { outfitColor: color })}
                />
                <ColorRow
                  label="Accent / scarf"
                  value={active.accentColor}
                  swatches={SWATCH_COLORS.accent}
                  onChange={(color) => onUpdateCharacter(active.id, { accentColor: color })}
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#374151]">
                <input
                  type="checkbox"
                  checked={active.blush}
                  onChange={(e) => onUpdateCharacter(active.id, { blush: e.target.checked })}
                  className="h-4 w-4 rounded border-[#D1D5DB] text-[#1D4ED8] focus:ring-[#1D4ED8]"
                />
                Show rosy cheeks
              </label>

              {/* Voice Assignment */}
              <div className="pt-4 border-t border-[#F1F5F9] space-y-3.5">
                <h3 className="text-sm font-semibold text-[#111827]">Voiceover persona</h3>
                <div className="grid grid-cols-1 gap-3.5">
                  <div>
                    <label htmlFor="char-voice" className="block text-xs font-medium text-[#374151] mb-1.5">
                      Voice
                    </label>
                    <select
                      id="char-voice"
                      value={active.voice}
                      onChange={(e) =>
                        onUpdateCharacter(active.id, { voice: e.target.value as VoiceId })
                      }
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-sm text-[#111827]"
                    >
                      {VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} · {v.tone}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="char-voice-style" className="block text-xs font-medium text-[#374151] mb-1.5">
                      Delivery direction
                    </label>
                    <input
                      id="char-voice-style"
                      type="text"
                      value={active.voiceStyle}
                      onChange={(e) => onUpdateCharacter(active.id, { voiceStyle: e.target.value })}
                      className="w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-sm text-[#111827]"
                    />
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function ColorRow({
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
          value={value}
          aria-label={`Custom ${label}`}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-6 rounded border border-[#D1D5DB] bg-transparent p-0"
        />
      </div>
    </div>
  );
}
