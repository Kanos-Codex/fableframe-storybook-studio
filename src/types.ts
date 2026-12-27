export type StudioTab = "story" | "characters" | "voiceovers" | "stage";

export type AspectRatio = "16:9" | "9:16" | "1:1";

export type BackdropId =
  | "lantern_forest"
  | "clockwork_meadow"
  | "starry_observatory"
  | "coastal_harbor"
  | "snowy_village"
  | "underwater_reef"
  | "desert_oasis"
  | "library_attic";

export type StoryMood = "calm" | "joyful" | "curious" | "mysterious" | "warm" | "brave";

export type WeatherEffect =
  | "none"
  | "fireflies"
  | "snow"
  | "petals"
  | "rain"
  | "stars"
  | "bubbles";

export type CameraMotion =
  | "zoom_in"
  | "zoom_out"
  | "pan_left"
  | "pan_right"
  | "gentle_float";

export type CharacterSpecies =
  | "human"
  | "fox"
  | "rabbit"
  | "owl"
  | "bear"
  | "robot"
  | "cat";

export type HairStyle = "none" | "bob" | "tuft" | "curly" | "long" | "spiky" | "bun";

export type OutfitStyle = "tunic" | "overalls" | "cloak" | "sweater" | "vest" | "robe";

export type AccessoryType =
  | "none"
  | "glasses"
  | "wizard_hat"
  | "scarf"
  | "sun_hat"
  | "crown"
  | "bow_tie"
  | "backpack";

export type VoiceId =
  | "Kore"
  | "Puck"
  | "Charon"
  | "Fenrir"
  | "Zephyr"
  | "Aoede"
  | "Leda"
  | "Orus";

export type TtsQuality = "lite" | "expressive";

export type AmbientMusicPreset = "none" | "music_box" | "warm_harp" | "forest_breeze";

export interface StoryCharacter {
  id: string;
  name: string;
  role: string;
  species: CharacterSpecies;
  skinColor: string;
  hairStyle: HairStyle;
  hairColor: string;
  outfitStyle: OutfitStyle;
  outfitColor: string;
  accentColor: string;
  accessory: AccessoryType;
  eyeColor: string;
  blush: boolean;
  voice: VoiceId;
  voiceStyle: string;
}

export interface PageAudioAsset {
  /** Base64 encoded audio OR object URL reference; persisted via data URL only when small or kept in memory/IndexedDB. */
  dataUrl: string;
  mimeType: string;
  durationSec: number;
  languageCode: string;
  source: "tts" | "upload";
  voiceLabel: string;
}

export interface StoryPage {
  id: string;
  title: string;
  narration: string;
  primaryCharacterId: string | null;
  secondaryCharacterId: string | null;
  dialogueCharacterId: string | null;
  dialogueLine: string;
  backdrop: BackdropId;
  customImageDataUrl?: string;
  mood: StoryMood;
  weather: WeatherEffect;
  cameraMotion: CameraMotion;
  durationSec: number;
}

export interface StorybookProject {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  languageCode: string;
  artStyle: string;
  aspectRatio: AspectRatio;
  sourceText: string;
  ttsQuality: TtsQuality;
  musicPreset: AmbientMusicPreset;
  musicVolume: number;
  showSubtitles: boolean;
  includeTitleCard: boolean;
  includeEndCard: boolean;
  subtitleSize: "sm" | "md" | "lg";
  characters: StoryCharacter[];
  pages: StoryPage[];
  updatedAt: number;
}

export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
}

export interface ExportOptions {
  resolution: "720p" | "1080p";
  fps: 24 | 30;
  includeSubtitles: boolean;
  includeTitleCard: boolean;
  includeEndCard: boolean;
  includeMusic: boolean;
}
