import type {
  AccessoryType,
  AmbientMusicPreset,
  BackdropId,
  BookFontFamily,
  BookThemeConfig,
  CameraMotion,
  CharacterSpecies,
  ColorGradePreset,
  CoverConfig,
  CoverLayout,
  FrameStylePreset,
  HairStyle,
  LanguageOption,
  OutfitStyle,
  SceneType,
  StoryCharacter,
  StoryMood,
  StorybookProject,
  SubtitleStylePreset,
  VoiceId,
  WeatherEffect,
} from "../types";

export const BACKDROP_ASSETS: Record<
  BackdropId,
  {
    label: string;
    imageUrl?: string;
    skyTop: string;
    skyBottom: string;
    groundColor: string;
    accentColor: string;
    defaultWeather: WeatherEffect;
    darkBackdrop: boolean;
  }
> = {
  lantern_forest: {
    label: "Lantern Forest",
    imageUrl: "/src/assets/images/scene_lantern_forest_1797791289530.jpg",
    skyTop: "#1e2a4a",
    skyBottom: "#5c6f91",
    groundColor: "#2d4034",
    accentColor: "#f59e0b",
    defaultWeather: "fireflies",
    darkBackdrop: true,
  },
  clockwork_meadow: {
    label: "Sunlit Meadow",
    imageUrl: "/src/assets/images/scene_clockwork_meadow_1797791287400.jpg",
    skyTop: "#a8d4f0",
    skyBottom: "#fde6c4",
    groundColor: "#8ca864",
    accentColor: "#e67e22",
    defaultWeather: "petals",
    darkBackdrop: false,
  },
  starry_observatory: {
    label: "Starry Observatory",
    imageUrl: "/src/assets/images/scene_starry_observatory_1797791290649.jpg",
    skyTop: "#0f2042",
    skyBottom: "#2a4a7f",
    groundColor: "#505a6c",
    accentColor: "#fbbf24",
    defaultWeather: "stars",
    darkBackdrop: true,
  },
  coastal_harbor: {
    label: "Coastal Harbor",
    imageUrl: "/src/assets/images/scene_coastal_harbor_1797791291046.jpg",
    skyTop: "#9ec9e6",
    skyBottom: "#f9d6b3",
    groundColor: "#9c7451",
    accentColor: "#dc2626",
    defaultWeather: "none",
    darkBackdrop: false,
  },
  snowy_village: {
    label: "Snowy Village",
    imageUrl: "/src/assets/images/scene_snowy_village_1797791288380.jpg",
    skyTop: "#1f3254",
    skyBottom: "#6b82a8",
    groundColor: "#d9e3ef",
    accentColor: "#f59e0b",
    defaultWeather: "snow",
    darkBackdrop: true,
  },
  underwater_reef: {
    label: "Coral Reef",
    skyTop: "#0b5c78",
    skyBottom: "#1b8aa3",
    groundColor: "#c8b38a",
    accentColor: "#fb7185",
    defaultWeather: "bubbles",
    darkBackdrop: true,
  },
  desert_oasis: {
    label: "Desert Oasis",
    skyTop: "#6d8fb5",
    skyBottom: "#f5be86",
    groundColor: "#d9a66b",
    accentColor: "#14b8a6",
    defaultWeather: "none",
    darkBackdrop: false,
  },
  library_attic: {
    label: "Attic Library",
    skyTop: "#332620",
    skyBottom: "#5c4232",
    groundColor: "#463125",
    accentColor: "#f59e0b",
    defaultWeather: "fireflies",
    darkBackdrop: true,
  },
  cherry_blossom: {
    label: "Cherry Blossom",
    skyTop: "#a5c8ec",
    skyBottom: "#fce2eb",
    groundColor: "#7c9b64",
    accentColor: "#f472b6",
    defaultWeather: "petals",
    darkBackdrop: false,
  },
  floating_islands: {
    label: "Sky Islands",
    skyTop: "#4f86c6",
    skyBottom: "#dbeafe",
    groundColor: "#659157",
    accentColor: "#fde68a",
    defaultWeather: "stars",
    darkBackdrop: false,
  },
  mushroom_glade: {
    label: "Mushroom Glade",
    skyTop: "#132a2e",
    skyBottom: "#2a5550",
    groundColor: "#234232",
    accentColor: "#fb7185",
    defaultWeather: "fireflies",
    darkBackdrop: true,
  },
  autumn_orchard: {
    label: "Autumn Orchard",
    skyTop: "#5c76a1",
    skyBottom: "#f5c491",
    groundColor: "#a05c2c",
    accentColor: "#ea580c",
    defaultWeather: "petals",
    darkBackdrop: false,
  },
  volcanic_canyon: {
    label: "Amber Canyon",
    skyTop: "#4c1d3d",
    skyBottom: "#e8885c",
    groundColor: "#7c2d23",
    accentColor: "#fb923c",
    defaultWeather: "fireflies",
    darkBackdrop: true,
  },
  crystal_cavern: {
    label: "Crystal Cavern",
    skyTop: "#0f172a",
    skyBottom: "#1e3a5f",
    groundColor: "#1b2845",
    accentColor: "#38bdf8",
    defaultWeather: "stars",
    darkBackdrop: true,
  },
};

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: "en-US", label: "English", nativeLabel: "English" },
  { code: "es-ES", label: "Spanish", nativeLabel: "Español" },
  { code: "fr-FR", label: "French", nativeLabel: "Français" },
  { code: "de-DE", label: "German", nativeLabel: "Deutsch" },
  { code: "hi-IN", label: "Hindi", nativeLabel: "हिन्दी" },
  { code: "ja-JP", label: "Japanese", nativeLabel: "日本語" },
  { code: "ko-KR", label: "Korean", nativeLabel: "한국어" },
  { code: "zh-CN", label: "Mandarin Chinese", nativeLabel: "中文" },
  { code: "pt-BR", label: "Portuguese", nativeLabel: "Português" },
  { code: "it-IT", label: "Italian", nativeLabel: "Italiano" },
  { code: "ar-SA", label: "Arabic", nativeLabel: "العربية" },
  { code: "ta-IN", label: "Tamil", nativeLabel: "தமிழ்" },
];

export const VOICE_OPTIONS: Array<{ id: VoiceId; label: string; tone: string }> = [
  { id: "Kore", label: "Kore", tone: "Warm, clear storyteller" },
  { id: "Puck", label: "Puck", tone: "Playful, lively companion" },
  { id: "Aoede", label: "Aoede", tone: "Gentle, lyrical narrator" },
  { id: "Charon", label: "Charon", tone: "Calm, deep evening voice" },
  { id: "Zephyr", label: "Zephyr", tone: "Bright, curious youth" },
  { id: "Leda", label: "Leda", tone: "Soft, soothing lullaby" },
  { id: "Fenrir", label: "Fenrir", tone: "Bold, adventurous hero" },
  { id: "Orus", label: "Orus", tone: "Steady, thoughtful guide" },
];

export const SPECIES_OPTIONS: Array<{ id: CharacterSpecies; label: string }> = [
  { id: "fox", label: "Fox" },
  { id: "owl", label: "Owl" },
  { id: "human", label: "Child" },
  { id: "rabbit", label: "Rabbit" },
  { id: "bear", label: "Bear" },
  { id: "cat", label: "Cat" },
  { id: "robot", label: "Robot" },
];

export const HAIR_STYLE_OPTIONS: Array<{ id: HairStyle; label: string }> = [
  { id: "none", label: "None" },
  { id: "tuft", label: "Tuft" },
  { id: "bob", label: "Bob" },
  { id: "curly", label: "Curly" },
  { id: "long", label: "Long" },
  { id: "spiky", label: "Spiky" },
  { id: "bun", label: "Bun" },
];

export const OUTFIT_STYLE_OPTIONS: Array<{ id: OutfitStyle; label: string }> = [
  { id: "tunic", label: "Tunic" },
  { id: "cloak", label: "Cloak" },
  { id: "sweater", label: "Sweater" },
  { id: "overalls", label: "Overalls" },
  { id: "vest", label: "Vest" },
  { id: "robe", label: "Robe" },
];

export const ACCESSORY_OPTIONS: Array<{ id: AccessoryType; label: string }> = [
  { id: "none", label: "None" },
  { id: "scarf", label: "Knit Scarf" },
  { id: "glasses", label: "Round Glasses" },
  { id: "wizard_hat", label: "Star Hat" },
  { id: "sun_hat", label: "Sun Hat" },
  { id: "crown", label: "Tiny Crown" },
  { id: "bow_tie", label: "Bow Tie" },
  { id: "backpack", label: "Satchel" },
];

export const MOOD_OPTIONS: Array<{ id: StoryMood; label: string }> = [
  { id: "calm", label: "Calm" },
  { id: "joyful", label: "Joyful" },
  { id: "curious", label: "Curious" },
  { id: "warm", label: "Warm" },
  { id: "mysterious", label: "Mysterious" },
  { id: "brave", label: "Brave" },
];

export const WEATHER_OPTIONS: Array<{ id: WeatherEffect; label: string }> = [
  { id: "none", label: "Clear" },
  { id: "fireflies", label: "Fireflies" },
  { id: "snow", label: "Snowfall" },
  { id: "petals", label: "Petals" },
  { id: "rain", label: "Rain" },
  { id: "stars", label: "Twinkle Stars" },
  { id: "bubbles", label: "Bubbles" },
];

export const MOTION_OPTIONS: Array<{ id: CameraMotion; label: string }> = [
  { id: "zoom_in", label: "Slow Zoom In" },
  { id: "zoom_out", label: "Slow Zoom Out" },
  { id: "pan_left", label: "Pan Left" },
  { id: "pan_right", label: "Pan Right" },
  { id: "gentle_float", label: "Gentle Drift" },
];

export const SCENE_TYPE_OPTIONS: Array<{
  id: SceneType;
  label: string;
  description: string;
}> = [
  { id: "classic", label: "Classic Spread", description: "Full illustration with characters on stage" },
  { id: "split_dialogue", label: "Split Dialogue", description: "Angled two-tone conversation layout" },
  { id: "title_chapter", label: "Chapter Card", description: "Framed bookplate with prominent scene title" },
  { id: "close_up", label: "Portrait Close-Up", description: "Tight waist-up focus on lead character" },
  { id: "panorama", label: "Wide Panorama", description: "Cinematic letterbox vista with wide framing" },
  { id: "vignette", label: "Arch Vignette", description: "Archival paper border with oval art window" },
  { id: "spotlight", label: "Stage Spotlight", description: "Dramatic beam lighting on the speaker" },
  { id: "comic_panels", label: "Comic Panels", description: "Two-panel graphic novel story spread" },
];

export const ART_STYLES = [
  "Watercolor Storybook",
  "Gouache Folk Art",
  "Ink & Wash",
  "Pastel Paper-Cut",
  "Nighttime Lantern",
];

export const MUSIC_PRESETS: Array<{ id: AmbientMusicPreset; label: string; description: string }> = [
  { id: "none", label: "No Music", description: "Voiceover only" },
  { id: "music_box", label: "Music Box", description: "Soft twinkling lullaby chimes" },
  { id: "warm_harp", label: "Warm Harp", description: "Gentle arpeggiated storybook chords" },
  { id: "forest_breeze", label: "Evening Breeze", description: "Airy calm ambient pad" },
];

export const DEFAULT_COVER_CONFIG: CoverConfig = {
  backdrop: "lantern_forest",
  endBackdrop: "starry_observatory",
  layout: "centered",
  showCharacters: false,
  scrimOpacity: 62,
  badgeText: "",
  endTitle: "The End",
  endSubtitle: "",
};

export const COVER_LAYOUT_OPTIONS: Array<{ id: CoverLayout; label: string }> = [
  { id: "centered", label: "Centered Classic" },
  { id: "bottom_banner", label: "Bottom Banner" },
  { id: "framed_poster", label: "Framed Poster" },
  { id: "split_cover", label: "Split Cover" },
];

export const DEFAULT_BOOK_THEME: BookThemeConfig = {
  colorGrade: "none",
  vignette: 18,
  paperGrain: 8,
  frameStyle: "none",
  frameColor: "#F8FAFC",
  fontFamily: "serif",
  subtitleStyle: "scrim",
  subtitleColor: "#FFFFFF",
  showChapterHeader: true,
  characterScale: 1,
  characterOffsetY: 0,
  weatherIntensity: 1,
};

export const COLOR_GRADE_OPTIONS: Array<{ id: ColorGradePreset; label: string }> = [
  { id: "none", label: "Natural" },
  { id: "warm_storybook", label: "Warm Amber" },
  { id: "cool_moonlight", label: "Cool Moonlight" },
  { id: "vintage_sepia", label: "Vintage Sepia" },
  { id: "pastel_dream", label: "Pastel Dream" },
  { id: "crisp_ink", label: "Crisp Ink" },
];

export const FRAME_STYLE_OPTIONS: Array<{ id: FrameStylePreset; label: string }> = [
  { id: "none", label: "Full Bleed" },
  { id: "thin_hairline", label: "Hairline" },
  { id: "double_bookplate", label: "Double Bookplate" },
  { id: "rounded_matte", label: "Rounded Matte" },
  { id: "film_letterbox", label: "Film Letterbox" },
];

export const SUBTITLE_STYLE_OPTIONS: Array<{ id: SubtitleStylePreset; label: string }> = [
  { id: "scrim", label: "Soft Scrim" },
  { id: "band", label: "Solid Ribbon" },
  { id: "box", label: "Caption Box" },
  { id: "outline", label: "Clean Shadow" },
];

export const FONT_FAMILY_OPTIONS: Array<{ id: BookFontFamily; label: string }> = [
  { id: "serif", label: "Editorial Serif (Fraunces)" },
  { id: "sans", label: "Modern Clean (Jakarta Sans)" },
  { id: "classic", label: "Classic Book (Georgia)" },
  { id: "mono", label: "Typewriter (JetBrains Mono)" },
];

export const FRAME_COLOR_SWATCHES = [
  "#F8FAFC",
  "#FDE68A",
  "#E7E5E4",
  "#1E293B",
  "#0F172A",
  "#7C2D12",
];

export const SUBTITLE_COLOR_SWATCHES = [
  "#FFFFFF",
  "#FEF3C7",
  "#E2E8F0",
  "#FDE047",
  "#BAE6FD",
];

export const THEME_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  theme: BookThemeConfig;
}> = [
  {
    id: "classic_picture",
    label: "Classic Picture Book",
    description: "Warm amber wash, double bookplate, editorial serif",
    theme: {
      colorGrade: "warm_storybook",
      vignette: 26,
      paperGrain: 14,
      frameStyle: "double_bookplate",
      frameColor: "#FDE68A",
      fontFamily: "serif",
      subtitleStyle: "scrim",
      subtitleColor: "#FFFBEB",
      showChapterHeader: true,
      characterScale: 1,
      characterOffsetY: 0,
      weatherIntensity: 1,
    },
  },
  {
    id: "bedtime_lantern",
    label: "Bedtime Lantern",
    description: "Moonlit blue tone, soft vignette, hairline border",
    theme: {
      colorGrade: "cool_moonlight",
      vignette: 42,
      paperGrain: 10,
      frameStyle: "thin_hairline",
      frameColor: "#E2E8F0",
      fontFamily: "serif",
      subtitleStyle: "scrim",
      subtitleColor: "#FEF3C7",
      showChapterHeader: true,
      characterScale: 0.96,
      characterOffsetY: 0,
      weatherIntensity: 1.25,
    },
  },
  {
    id: "archival_folk",
    label: "Archival Folk Art",
    description: "Vintage sepia, tactile grain, solid caption ribbon",
    theme: {
      colorGrade: "vintage_sepia",
      vignette: 34,
      paperGrain: 26,
      frameStyle: "rounded_matte",
      frameColor: "#E7E5E4",
      fontFamily: "classic",
      subtitleStyle: "band",
      subtitleColor: "#FEF3C7",
      showChapterHeader: true,
      characterScale: 1.02,
      characterOffsetY: -6,
      weatherIntensity: 0.9,
    },
  },
  {
    id: "modern_minimal",
    label: "Modern Minimal",
    description: "Natural colors, crisp sans font, edge-to-edge frame",
    theme: {
      colorGrade: "none",
      vignette: 0,
      paperGrain: 0,
      frameStyle: "none",
      frameColor: "#F8FAFC",
      fontFamily: "sans",
      subtitleStyle: "outline",
      subtitleColor: "#FFFFFF",
      showChapterHeader: false,
      characterScale: 1.05,
      characterOffsetY: 4,
      weatherIntensity: 0.8,
    },
  },
  {
    id: "graphic_novel",
    label: "Graphic Cinema",
    description: "High-contrast ink look, film letterbox, caption box",
    theme: {
      colorGrade: "crisp_ink",
      vignette: 22,
      paperGrain: 6,
      frameStyle: "film_letterbox",
      frameColor: "#0F172A",
      fontFamily: "sans",
      subtitleStyle: "box",
      subtitleColor: "#FFFFFF",
      showChapterHeader: true,
      characterScale: 1,
      characterOffsetY: -8,
      weatherIntensity: 1.15,
    },
  },
];

export const SWATCH_COLORS = {
  skin: ["#D97736", "#E5B887", "#F2C9A0", "#C68642", "#8D5524", "#94A3B8", "#E2E8F0", "#7C5E48"],
  hair: ["#2C1E18", "#5A3825", "#A15C2F", "#D49B3B", "#1F2937", "#6B4F4F", "#CBD5E1", "#B91C1C"],
  outfit: ["#1D4ED8", "#0F766E", "#B45309", "#BE123C", "#334155", "#4338CA", "#15803D", "#7C2D12"],
  accent: ["#F59E0B", "#E11D48", "#0EA5E9", "#10B981", "#FDE047", "#E2E8F0", "#FB7185", "#93C5FD"],
};

export const DEFAULT_CHARACTERS: StoryCharacter[] = [
  {
    id: "char_milo",
    name: "Milo",
    role: "Curious lantern keeper",
    species: "fox",
    skinColor: "#D97736",
    hairStyle: "tuft",
    hairColor: "#F6E7D4",
    outfitStyle: "cloak",
    outfitColor: "#1D4ED8",
    accentColor: "#F59E0B",
    accessory: "scarf",
    eyeColor: "#1E293B",
    blush: true,
    voice: "Puck",
    voiceStyle: "Playful, warm, curious young fox",
  },
  {
    id: "char_pip",
    name: "Pip",
    role: "Wise star-watching owl",
    species: "owl",
    skinColor: "#7C5E48",
    hairStyle: "tuft",
    hairColor: "#E8D5B7",
    outfitStyle: "vest",
    outfitColor: "#0F766E",
    accentColor: "#FDE047",
    accessory: "glasses",
    eyeColor: "#0F172A",
    blush: true,
    voice: "Kore",
    voiceStyle: "Gentle, thoughtful, reassuring storyteller",
  },
];

export const INITIAL_PROJECT: StorybookProject = {
  id: "proj_lantern_fox",
  title: "The Lantern Fox and the Clockwork Moon",
  subtitle: "A bedtime tale of quiet curiosity and glowing paths",
  author: "Fableframe Studio",
  languageCode: "en-US",
  artStyle: "Watercolor Storybook",
  aspectRatio: "16:9",
  ttsQuality: "lite",
  musicPreset: "music_box",
  musicVolume: 0.22,
  showSubtitles: true,
  includeTitleCard: true,
  includeEndCard: true,
  subtitleSize: "md",
  sourceText: `Every twilight in the lantern forest, a small fox named Milo carried a brass lamp along the mossy stones. The lanterns always hummed gently when the evening breeze passed through the pines.

One golden afternoon, Milo crossed the wooden footbridge in the sunlit meadow and met Pip, an owl with round spectacles. Pip pointed toward the hills where the crescent moon had paused a little early.

Together they climbed to the hilltop observatory above a sea of drifting clouds. Through the brass telescope, they spotted a tiny silver gear resting softly on the edge of the moon's rim.

When morning light painted the harbor boardwalk, the village awoke to find the moon gleaming bright and steady again. Milo hung his lantern on the pier post and smiled at his friend.`,
  characters: DEFAULT_CHARACTERS,
  pages: [
    {
      id: "page_1",
      title: "The Forest of Paper Lanterns",
      narration:
        "Every twilight in the lantern forest, a small fox named Milo carried a warm lamp along the mossy stones, listening to the pines hum softly in the breeze.",
      primaryCharacterId: "char_milo",
      secondaryCharacterId: null,
      dialogueCharacterId: "char_milo",
      dialogueLine: "Let's check every glowing lantern before the stars wake up.",
      backdrop: "lantern_forest",
      sceneType: "classic",
      mood: "calm",
      weather: "fireflies",
      cameraMotion: "zoom_in",
      durationSec: 8,
    },
    {
      id: "page_2",
      title: "A Meeting at the Footbridge",
      narration:
        "The next golden afternoon, Milo crossed the wooden bridge across the meadow and met Pip, a wise owl polishing a pair of round spectacles.",
      primaryCharacterId: "char_milo",
      secondaryCharacterId: "char_pip",
      dialogueCharacterId: "char_pip",
      dialogueLine: "Have you noticed? The evening moon rose ten minutes too early!",
      backdrop: "clockwork_meadow",
      sceneType: "split_dialogue",
      mood: "curious",
      weather: "petals",
      cameraMotion: "pan_right",
      durationSec: 8,
    },
    {
      id: "page_3",
      title: "Above the Sea of Clouds",
      narration:
        "Together they climbed to the hilltop observatory overlooking rolling silver clouds. High in the indigo sky, the crescent moon waited quietly for them.",
      primaryCharacterId: "char_milo",
      secondaryCharacterId: "char_pip",
      dialogueCharacterId: "char_milo",
      dialogueLine: "It just needed someone to wind the little brass star key.",
      backdrop: "starry_observatory",
      sceneType: "spotlight",
      mood: "mysterious",
      weather: "stars",
      cameraMotion: "zoom_in",
      durationSec: 8,
    },
    {
      id: "page_4",
      title: "Sunrise Over the Harbor",
      narration:
        "By morning the coastal harbor shimmered in peach and turquoise light. Milo and Pip stood along the wooden pier, knowing every night sky would stay right on time.",
      primaryCharacterId: "char_milo",
      secondaryCharacterId: "char_pip",
      dialogueCharacterId: null,
      dialogueLine: "",
      backdrop: "coastal_harbor",
      sceneType: "panorama",
      mood: "warm",
      weather: "none",
      cameraMotion: "zoom_out",
      durationSec: 8,
    },
  ],
  updatedAt: Date.now(),
};

export const STORY_TEMPLATES: Array<{ id: string; title: string; summary: string; text: string }> = [
  {
    id: "tpl_paper_boat",
    title: "The Paper Boat",
    summary: "A child folds a letter into a boat that sails past the lighthouse.",
    text: `Maya sat by the sunny meadow stream and folded a crisp sheet of blue paper into a sturdy boat. Inside the bow she tucked a tiny drawing of a smiling sun.

The current carried the paper boat out toward the wide coastal harbor, bobbing past sleepy fishing trawlers and a tall red-and-white lighthouse.

As twilight settled over the pine forest, lantern light flickered across the water, guiding the boat safely past mossy rocks and curious fireflies.

Far downriver in the quiet snowy village, a young rabbit spotted the little blue boat glowing against the frost and smiled at the message waiting inside.`,
  },
  {
    id: "tpl_quiet_robot",
    title: "Barnaby's First Snow",
    summary: "A gentle tin robot discovers winter lights and makes a friend.",
    text: `Barnaby was a small tin robot built inside a dusty attic library. Every evening he read old picture books about places where clouds turned into soft white flakes.

One December dusk, the village streets turned sparkling white. Barnaby stepped onto the cobblestone lane wearing a bright knit scarf to catch his very first snowflake.

Down the lantern path came a friendly bear carrying warm cocoa and a bundle of pine cones. Together they counted the glowing cottage windows across the valley.

By midnight they climbed above the mist to the hilltop terrace, where the crescent moon shone silver across Barnaby's freshly brushed shoulders.`,
  },
  {
    id: "tpl_moon_garden",
    title: "The Starlight Seed",
    summary: "Two woodland friends plant a glowing seed above the clouds.",
    text: `Deep inside the lantern forest, Nora found a seed shaped like a golden teardrop resting beneath a fern. Whenever she hummed, the seed flickered softly.

She brought it to the golden meadow bridge to show her friend Bram. They agreed the seed belonged somewhere high and quiet where the breeze stayed cool.

Up at the starry observatory above the cloud line, they tucked the seed beside a warm brass lantern and whispered three wishes into the night air.

Before sunrise, tiny pale blossoms opened along the stone balustrade, drifting down like bright petals across the waking harbor below.`,
  },
];
