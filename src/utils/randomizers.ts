import {
  ACCESSORY_OPTIONS,
  BACKDROP_ASSETS,
  HAIR_STYLE_OPTIONS,
  LANGUAGE_OPTIONS,
  MOOD_OPTIONS,
  MOTION_OPTIONS,
  OUTFIT_STYLE_OPTIONS,
  SCENE_TYPE_OPTIONS,
  SPECIES_OPTIONS,
  SWATCH_COLORS,
  VOICE_OPTIONS,
  WEATHER_OPTIONS,
} from "../data/presets";
import type {
  BackdropId,
  CameraMotion,
  CharacterSpecies,
  SceneType,
  StoryCharacter,
  StoryMood,
  StoryPage,
  VoiceId,
  WeatherEffect,
} from "../types";

export type RngFn = () => number;

export function createSeededRng(seed: number): RngFn {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function pickRandom<T>(
  items: readonly T[],
  rng: RngFn = Math.random,
  exclude?: T,
): T {
  if (items.length === 0) {
    throw new Error("Cannot pick random item from empty array.");
  }
  const pool =
    exclude !== undefined && items.length > 1
      ? items.filter((item) => item !== exclude)
      : items;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * pool.length);
  return pool[idx];
}

const CHARACTER_NAMES = [
  "Finn",
  "Nora",
  "Bram",
  "Juniper",
  "Theo",
  "Hazel",
  "Ren",
  "Pippa",
  "Otis",
  "Mira",
  "Rowan",
  "Cleo",
  "Soren",
  "Wren",
  "Toby",
  "Iris",
  "Luka",
  "Clover",
  "Arlo",
  "Freya",
];

const CHARACTER_ROLES = [
  "Lantern apprentice",
  "Cloud cartographer",
  "Gentle tea maker",
  "Pocket clockmaker",
  "Forest melody keeper",
  "Starlight botanist",
  "Harbor post courier",
  "Bridge storyteller",
  "Paper boat captain",
  "Meadow astronomer",
];

const VOICE_STYLE_HINTS: Record<VoiceId, string> = {
  Kore: "Warm, clear, reassuring storyteller",
  Puck: "Playful, lively, curious companion",
  Aoede: "Gentle, lyrical, melodic narrator",
  Charon: "Calm, deep, cozy evening voice",
  Zephyr: "Bright, eager, youthful explorer",
  Leda: "Soft, soothing bedtime cadence",
  Fenrir: "Bold, cheerful, steady adventurer",
  Orus: "Thoughtful, grounded, kindly guide",
};

const HARMONIOUS_PALETTES: Array<{
  outfitColor: string;
  accentColor: string;
}> = [
  { outfitColor: "#1D4ED8", accentColor: "#F59E0B" },
  { outfitColor: "#0F766E", accentColor: "#FDE047" },
  { outfitColor: "#B45309", accentColor: "#93C5FD" },
  { outfitColor: "#BE123C", accentColor: "#FDE047" },
  { outfitColor: "#334155", accentColor: "#FB7185" },
  { outfitColor: "#4338CA", accentColor: "#10B981" },
  { outfitColor: "#15803D", accentColor: "#F59E0B" },
  { outfitColor: "#7C2D12", accentColor: "#E2E8F0" },
];

const SPECIES_SKIN_TONES: Record<CharacterSpecies, string[]> = {
  fox: ["#D97736", "#C6632B", "#E08B4D", "#B85C38"],
  owl: ["#7C5E48", "#6B4F4F", "#8E725B", "#5B6472"],
  human: ["#F2C9A0", "#E5B887", "#C68642", "#8D5524"],
  rabbit: ["#E2E8F0", "#D6CCC2", "#C9B8A3", "#A89F91"],
  bear: ["#8D5524", "#7C5E48", "#6B4F4F", "#A16B47"],
  cat: ["#D97736", "#94A3B8", "#E2E8F0", "#5B6472"],
  robot: ["#94A3B8", "#CBD5E1", "#64748B", "#A3B18A"],
};

const EYE_COLORS = ["#1E293B", "#0F172A", "#3B2F2F", "#1E3A5F"];

export function generateRandomCharacter(
  existingNames: string[] = [],
  rng: RngFn = Math.random,
): StoryCharacter {
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  const availableNames = CHARACTER_NAMES.filter((n) => !taken.has(n.toLowerCase()));
  const baseName =
    availableNames.length > 0
      ? pickRandom(availableNames, rng)
      : `${pickRandom(CHARACTER_NAMES, rng)} ${Math.floor(rng() * 89) + 10}`;

  const species = pickRandom(
    SPECIES_OPTIONS.map((s) => s.id),
    rng,
  );
  const skinColor = pickRandom(SPECIES_SKIN_TONES[species], rng);
  const hairStyle = pickRandom(
    HAIR_STYLE_OPTIONS.map((h) => h.id),
    rng,
  );
  const hairColor = pickRandom(SWATCH_COLORS.hair, rng);
  const outfitStyle = pickRandom(
    OUTFIT_STYLE_OPTIONS.map((o) => o.id),
    rng,
  );
  const palette = pickRandom(HARMONIOUS_PALETTES, rng);
  const accessory = pickRandom(
    ACCESSORY_OPTIONS.map((a) => a.id),
    rng,
  );
  const voice = pickRandom(
    VOICE_OPTIONS.map((v) => v.id),
    rng,
  );
  const role = pickRandom(CHARACTER_ROLES, rng);
  const eyeColor = pickRandom(EYE_COLORS, rng);

  const suffix = Math.floor(rng() * 100000).toString(36);
  return {
    id: `char_${Date.now()}_${suffix}`,
    name: baseName,
    role,
    species,
    skinColor,
    hairStyle,
    hairColor,
    outfitStyle,
    outfitColor: palette.outfitColor,
    accentColor: palette.accentColor,
    accessory,
    eyeColor,
    blush: rng() > 0.15,
    voice,
    voiceStyle: VOICE_STYLE_HINTS[voice],
  };
}

export function randomizeCharacterLook(
  character: StoryCharacter,
  includeVoice = false,
  rng: RngFn = Math.random,
): Partial<StoryCharacter> {
  const species = pickRandom(
    SPECIES_OPTIONS.map((s) => s.id),
    rng,
    character.species,
  );
  const palette = pickRandom(HARMONIOUS_PALETTES, rng);
  const patch: Partial<StoryCharacter> = {
    species,
    skinColor: pickRandom(SPECIES_SKIN_TONES[species], rng),
    hairStyle: pickRandom(
      HAIR_STYLE_OPTIONS.map((h) => h.id),
      rng,
      character.hairStyle,
    ),
    hairColor: pickRandom(SWATCH_COLORS.hair, rng),
    outfitStyle: pickRandom(
      OUTFIT_STYLE_OPTIONS.map((o) => o.id),
      rng,
      character.outfitStyle,
    ),
    outfitColor: palette.outfitColor,
    accentColor: palette.accentColor,
    accessory: pickRandom(
      ACCESSORY_OPTIONS.map((a) => a.id),
      rng,
      character.accessory,
    ),
    eyeColor: pickRandom(EYE_COLORS, rng),
    blush: rng() > 0.2,
  };

  if (includeVoice) {
    const voice = pickRandom(
      VOICE_OPTIONS.map((v) => v.id),
      rng,
      character.voice,
    );
    patch.voice = voice;
    patch.voiceStyle = VOICE_STYLE_HINTS[voice];
  }

  return patch;
}

export function getRandomBackdropPatch(
  currentBackdrop?: BackdropId,
  rng: RngFn = Math.random,
): Pick<StoryPage, "backdrop" | "weather" | "mood" | "cameraMotion" | "customImageDataUrl"> {
  const backdropIds = Object.keys(BACKDROP_ASSETS) as BackdropId[];
  const backdrop = pickRandom(backdropIds, rng, currentBackdrop);
  const meta = BACKDROP_ASSETS[backdrop];
  const weather: WeatherEffect =
    rng() > 0.25
      ? meta.defaultWeather
      : pickRandom(
          WEATHER_OPTIONS.map((w) => w.id),
          rng,
        );
  const mood: StoryMood = pickRandom(
    MOOD_OPTIONS.map((m) => m.id),
    rng,
  );
  const cameraMotion: CameraMotion = pickRandom(
    MOTION_OPTIONS.map((m) => m.id),
    rng,
  );

  return {
    backdrop,
    weather,
    mood,
    cameraMotion,
    customImageDataUrl: undefined,
  };
}

export function assignRandomBackdrops(
  pages: StoryPage[],
  rng: RngFn = Math.random,
): StoryPage[] {
  let prev: BackdropId | undefined;
  return pages.map((page) => {
    const patch = getRandomBackdropPatch(prev ?? page.backdrop, rng);
    prev = patch.backdrop;
    return {
      ...page,
      ...patch,
    };
  });
}

export function getRandomSceneType(
  current?: SceneType,
  rng: RngFn = Math.random,
): SceneType {
  return pickRandom(
    SCENE_TYPE_OPTIONS.map((s) => s.id),
    rng,
    current,
  );
}

export function assignRandomSceneTypes(
  pages: StoryPage[],
  rng: RngFn = Math.random,
): StoryPage[] {
  let prev: SceneType | undefined;
  return pages.map((page) => {
    const next = getRandomSceneType(prev ?? page.sceneType, rng);
    prev = next;
    return {
      ...page,
      sceneType: next,
    };
  });
}

export function assignRandomVoiceovers(
  pages: StoryPage[],
  mode: "voices" | "multilingual",
  defaultLang: string,
  rng: RngFn = Math.random,
): StoryPage[] {
  const voiceIds = VOICE_OPTIONS.map((v) => v.id);
  const langCodes = LANGUAGE_OPTIONS.map((l) => l.code);
  let prevVoice: VoiceId | undefined;
  let prevLang: string | undefined;

  return pages.map((page) => {
    const nextVoice = pickRandom(voiceIds, rng, prevVoice ?? page.voiceOverride);
    prevVoice = nextVoice;

    if (mode === "multilingual") {
      const nextLang = pickRandom(langCodes, rng, prevLang ?? page.languageOverride);
      prevLang = nextLang;
      return {
        ...page,
        voiceOverride: nextVoice,
        languageOverride: nextLang,
      };
    }

    return {
      ...page,
      voiceOverride: nextVoice,
      languageOverride: page.languageOverride ?? defaultLang,
    };
  });
}

export function rerollPageVoiceover(
  page: StoryPage,
  includeLanguage: boolean,
  defaultLang: string,
  rng: RngFn = Math.random,
): Partial<StoryPage> {
  const voiceIds = VOICE_OPTIONS.map((v) => v.id);
  const voiceOverride = pickRandom(voiceIds, rng, page.voiceOverride);
  if (!includeLanguage) {
    return { voiceOverride };
  }
  const langCodes = LANGUAGE_OPTIONS.map((l) => l.code);
  const languageOverride = pickRandom(langCodes, rng, page.languageOverride ?? defaultLang);
  return { voiceOverride, languageOverride };
}
