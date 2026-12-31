import type {
  BackdropId,
  CameraMotion,
  PageAudioAsset,
  StoryMood,
  StoryPage,
  StorybookProject,
  WeatherEffect,
} from "../types";

export const TITLE_CARD_DURATION_SEC = 2.6;
export const END_CARD_DURATION_SEC = 2.6;

export interface TimelineSegment {
  kind: "title" | "page" | "end";
  startSec: number;
  endSec: number;
  durationSec: number;
  pageIndex: number; // -1 for title/end
  pageId: string | null;
}

export function getEffectivePageDuration(
  page: StoryPage,
  audioAsset?: PageAudioAsset | null,
): number {
  if (audioAsset && Number.isFinite(audioAsset.durationSec) && audioAsset.durationSec > 0.5) {
    // Give a brief 0.7s breathing pause after narration finishes.
    return Math.round((audioAsset.durationSec + 0.7) * 10) / 10;
  }
  if (Number.isFinite(page.durationSec) && page.durationSec >= 2) {
    return Math.min(30, page.durationSec);
  }
  return estimateReadingDurationSec(`${page.narration} ${page.dialogueLine || ""}`);
}

export function estimateReadingDurationSec(text: string): number {
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  if (words === 0) return 5;
  // Calm storybook reading pace: ~2.3 words per second + 1.4s cushion
  const raw = words / 2.3 + 1.4;
  return Math.max(4, Math.min(25, Math.round(raw * 10) / 10));
}

export function buildTimeline(
  project: Pick<StorybookProject, "pages" | "includeTitleCard" | "includeEndCard">,
  audioMap: Record<string, PageAudioAsset | undefined> = {},
  optionsOverride?: { includeTitleCard?: boolean; includeEndCard?: boolean },
): { segments: TimelineSegment[]; totalDurationSec: number } {
  const includeTitle = optionsOverride?.includeTitleCard ?? project.includeTitleCard;
  const includeEnd = optionsOverride?.includeEndCard ?? project.includeEndCard;
  const segments: TimelineSegment[] = [];
  let cursor = 0;

  if (includeTitle) {
    segments.push({
      kind: "title",
      startSec: cursor,
      endSec: cursor + TITLE_CARD_DURATION_SEC,
      durationSec: TITLE_CARD_DURATION_SEC,
      pageIndex: -1,
      pageId: null,
    });
    cursor += TITLE_CARD_DURATION_SEC;
  }

  project.pages.forEach((page, idx) => {
    const dur = getEffectivePageDuration(page, audioMap[page.id]);
    segments.push({
      kind: "page",
      startSec: cursor,
      endSec: cursor + dur,
      durationSec: dur,
      pageIndex: idx,
      pageId: page.id,
    });
    cursor += dur;
  });

  if (includeEnd && project.pages.length > 0) {
    segments.push({
      kind: "end",
      startSec: cursor,
      endSec: cursor + END_CARD_DURATION_SEC,
      durationSec: END_CARD_DURATION_SEC,
      pageIndex: -1,
      pageId: null,
    });
    cursor += END_CARD_DURATION_SEC;
  }

  return { segments, totalDurationSec: Math.round(cursor * 100) / 100 };
}

export function findSegmentAtTime(segments: TimelineSegment[], timeSec: number): {
  segment: TimelineSegment | null;
  localTimeSec: number;
  progress: number;
} {
  if (segments.length === 0) {
    return { segment: null, localTimeSec: 0, progress: 0 };
  }
  const clamped = Math.max(0, timeSec);
  for (const seg of segments) {
    if (clamped >= seg.startSec && clamped < seg.endSec) {
      const local = clamped - seg.startSec;
      return {
        segment: seg,
        localTimeSec: local,
        progress: seg.durationSec > 0 ? local / seg.durationSec : 0,
      };
    }
  }
  const last = segments[segments.length - 1];
  return {
    segment: last,
    localTimeSec: last.durationSec,
    progress: 1,
  };
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function wrapSubtitleLines(text: string, maxCharsPerLine: number): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const limit = Math.max(18, maxCharsPerLine);
  const words = cleaned.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= limit) {
      current += " " + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function validateStoryFileExtension(filename: string): boolean {
  const lower = filename.trim().toLowerCase();
  return (
    lower.endsWith(".txt") ||
    lower.endsWith(".md") ||
    lower.endsWith(".pdf") ||
    lower.endsWith(".docx") ||
    lower.endsWith(".json")
  );
}

const BACKDROP_SEQUENCE: BackdropId[] = [
  "lantern_forest",
  "clockwork_meadow",
  "starry_observatory",
  "coastal_harbor",
  "snowy_village",
  "desert_oasis",
  "library_attic",
  "underwater_reef",
  "cherry_blossom",
  "floating_islands",
  "mushroom_glade",
  "autumn_orchard",
  "volcanic_canyon",
  "crystal_cavern",
];

const WEATHER_FOR_BACKDROP: Record<BackdropId, WeatherEffect> = {
  lantern_forest: "fireflies",
  clockwork_meadow: "petals",
  starry_observatory: "stars",
  coastal_harbor: "none",
  snowy_village: "snow",
  desert_oasis: "none",
  library_attic: "fireflies",
  underwater_reef: "bubbles",
  cherry_blossom: "petals",
  floating_islands: "stars",
  mushroom_glade: "fireflies",
  autumn_orchard: "petals",
  volcanic_canyon: "fireflies",
  crystal_cavern: "stars",
};

const SCENE_TYPES_CYCLE = [
  "classic",
  "split_dialogue",
  "spotlight",
  "panorama",
  "vignette",
  "comic_panels",
  "close_up",
  "title_chapter",
] as const;

const MOTIONS: CameraMotion[] = ["zoom_in", "pan_right", "zoom_out", "pan_left", "gentle_float"];
const MOODS: StoryMood[] = ["calm", "curious", "warm", "joyful", "mysterious", "brave"];

export function splitStoryTextIntoPages(
  rawText: string,
  targetPageCount: number,
  primaryCharacterId: string | null,
  secondaryCharacterId: string | null,
): StoryPage[] {
  const paragraphs = rawText
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n/g, " ").trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return [];

  const desired = Math.max(1, Math.min(8, Math.round(targetPageCount || paragraphs.length)));
  let chunks: string[] = [];

  if (paragraphs.length === desired) {
    chunks = paragraphs;
  } else if (paragraphs.length > desired) {
    const perBucket = Math.ceil(paragraphs.length / desired);
    for (let i = 0; i < paragraphs.length; i += perBucket) {
      chunks.push(paragraphs.slice(i, i + perBucket).join(" "));
    }
  } else {
    // Expand by sentence splitting if fewer paragraphs than desired pages
    const sentences = paragraphs.flatMap((p) =>
      p.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) || [p],
    );
    const groupSize = Math.max(1, Math.ceil(sentences.length / desired));
    for (let i = 0; i < sentences.length; i += groupSize) {
      chunks.push(sentences.slice(i, i + groupSize).join(" "));
    }
  }

  return chunks.map((text, index) => {
    const lower = text.toLowerCase();
    let backdrop = BACKDROP_SEQUENCE[index % BACKDROP_SEQUENCE.length];
    if (/snow|winter|frost|ice|mountain/.test(lower)) backdrop = "snowy_village";
    else if (/sea|ocean|harbor|boat|wave|lighthouse|coast/.test(lower)) backdrop = "coastal_harbor";
    else if (/moon|star|telescope|cloud|sky|night/.test(lower)) backdrop = "starry_observatory";
    else if (/meadow|bridge|flower|sun|garden|windmill/.test(lower)) backdrop = "clockwork_meadow";
    else if (/forest|tree|pine|lantern|wood/.test(lower)) backdrop = "lantern_forest";
    else if (/reef|fish|coral|underwater/.test(lower)) backdrop = "underwater_reef";
    else if (/desert|sand|oasis|camel/.test(lower)) backdrop = "desert_oasis";
    else if (/book|library|attic|shelf/.test(lower)) backdrop = "library_attic";
    else if (/sakura|blossom|cherry|petal/.test(lower)) backdrop = "cherry_blossom";
    else if (/island|floating|skyship|waterfall/.test(lower)) backdrop = "floating_islands";
    else if (/mushroom|toadstool|glade|moss/.test(lower)) backdrop = "mushroom_glade";
    else if (/autumn|harvest|apple|orchard|maple/.test(lower)) backdrop = "autumn_orchard";
    else if (/canyon|mesa|volcano|amber/.test(lower)) backdrop = "volcanic_canyon";
    else if (/crystal|cavern|cave|gem/.test(lower)) backdrop = "crystal_cavern";

    return {
      id: `page_${Date.now()}_${index}`,
      title: `Scene ${index + 1}`,
      narration: text,
      primaryCharacterId,
      secondaryCharacterId: index > 0 ? secondaryCharacterId : null,
      dialogueCharacterId: null,
      dialogueLine: "",
      backdrop,
      sceneType: SCENE_TYPES_CYCLE[index % SCENE_TYPES_CYCLE.length],
      mood: MOODS[index % MOODS.length],
      weather: WEATHER_FOR_BACKDROP[backdrop],
      cameraMotion: MOTIONS[index % MOTIONS.length],
      durationSec: estimateReadingDurationSec(text),
    };
  });
}

export function getDimensionsForAspect(
  aspect: "16:9" | "9:16" | "1:1",
  resolution: "720p" | "1080p",
): { width: number; height: number } {
  const isHd = resolution === "1080p";
  if (aspect === "9:16") {
    return isHd ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  if (aspect === "1:1") {
    return isHd ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
  }
  return isHd ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

export function safeJsonParseProject(raw: string | null): StorybookProject | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StorybookProject>;
    if (
      !parsed ||
      typeof parsed.title !== "string" ||
      !Array.isArray(parsed.pages) ||
      !Array.isArray(parsed.characters)
    ) {
      return null;
    }
    return parsed as StorybookProject;
  } catch {
    return null;
  }
}

export function moveArrayItem<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items.slice();
  }
  const next = items.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
