export type StudioTab = "story" | "characters" | "voiceovers" | "customize" | "stage";

export type AspectRatio = "16:9" | "9:16" | "1:1";

export type BackdropId =
  | "lantern_forest"
  | "clockwork_meadow"
  | "starry_observatory"
  | "coastal_harbor"
  | "snowy_village"
  | "underwater_reef"
  | "desert_oasis"
  | "library_attic"
  | "cherry_blossom"
  | "floating_islands"
  | "mushroom_glade"
  | "autumn_orchard"
  | "volcanic_canyon"
  | "crystal_cavern";

export type SceneType =
  | "classic"
  | "split_dialogue"
  | "title_chapter"
  | "close_up"
  | "panorama"
  | "vignette"
  | "spotlight"
  | "comic_panels";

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
  sceneType?: SceneType;
  customImageDataUrl?: string;
  mood: StoryMood;
  weather: WeatherEffect;
  cameraMotion: CameraMotion;
  durationSec: number;
  voiceOverride?: VoiceId;
  languageOverride?: string;
}

export type ColorGradePreset =
  | "none"
  | "warm_storybook"
  | "cool_moonlight"
  | "vintage_sepia"
  | "pastel_dream"
  | "crisp_ink";

export type FrameStylePreset =
  | "none"
  | "thin_hairline"
  | "double_bookplate"
  | "rounded_matte"
  | "film_letterbox";

export type SubtitleStylePreset = "scrim" | "band" | "outline" | "box";

export type BookFontFamily = "serif" | "sans" | "classic" | "mono";

export interface BookThemeConfig {
  colorGrade: ColorGradePreset;
  vignette: number;
  paperGrain: number;
  frameStyle: FrameStylePreset;
  frameColor: string;
  fontFamily: BookFontFamily;
  subtitleStyle: SubtitleStylePreset;
  subtitleColor: string;
  showChapterHeader: boolean;
  characterScale: number;
  characterOffsetY: number;
  weatherIntensity: number;
}

export type CoverLayout = "centered" | "bottom_banner" | "framed_poster" | "split_cover";

export interface CoverConfig {
  backdrop: BackdropId;
  customImageDataUrl?: string;
  endBackdrop?: BackdropId;
  endCustomImageDataUrl?: string;
  layout: CoverLayout;
  showCharacters: boolean;
  scrimOpacity: number;
  badgeText: string;
  endTitle: string;
  endSubtitle: string;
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
  theme?: BookThemeConfig;
  cover?: CoverConfig;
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
