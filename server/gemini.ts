import { GoogleGenAI } from "@google/genai";

const USER_AGENT_HEADERS = { "User-Agent": "aistudio-build" };

// Shared Gemini client for text, multimodal document parsing, and translation.
export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: USER_AGENT_HEADERS },
});

// Dedicated v1beta client for Gemini 3.8 TTS models.
export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: { headers: USER_AGENT_HEADERS },
});

export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function extractGeminiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status)
      : NaN;

  if (/API_KEY_INVALID|PERMISSION_DENIED/i.test(raw) || statusMatch === 401 || statusMatch === 403) {
    return {
      status: 403,
      message:
        "Your Gemini API key could not be verified. Please check it in Settings > Secrets and try again.",
    };
  }
  if (/RESOURCE_EXHAUSTED|quota/i.test(raw) || statusMatch === 429) {
    return {
      status: 429,
      message:
        "Gemini rate limit or quota reached. Please wait a moment or check your plan in Settings > Secrets.",
    };
  }
  if (Number.isFinite(statusMatch) && statusMatch >= 400 && statusMatch < 600) {
    return {
      status: statusMatch,
      message: `Story service returned an error (${statusMatch}). ${raw.slice(0, 200)}`,
    };
  }
  return {
    status: 500,
    message: raw ? raw.slice(0, 240) : "Unexpected error communicating with Gemini.",
  };
}

export const ALLOWED_BACKDROPS = [
  "lantern_forest",
  "clockwork_meadow",
  "starry_observatory",
  "coastal_harbor",
  "snowy_village",
  "underwater_reef",
  "desert_oasis",
  "library_attic",
  "cherry_blossom",
  "floating_islands",
  "mushroom_glade",
  "autumn_orchard",
  "volcanic_canyon",
  "crystal_cavern",
] as const;

export const ALLOWED_SCENE_TYPES = [
  "classic",
  "split_dialogue",
  "title_chapter",
  "close_up",
  "panorama",
  "vignette",
  "spotlight",
  "comic_panels",
] as const;

export const ALLOWED_MOODS = ["calm", "joyful", "curious", "mysterious", "warm", "brave"] as const;
export const ALLOWED_WEATHER = ["none", "fireflies", "snow", "petals", "rain", "stars", "bubbles"] as const;
export const ALLOWED_MOTIONS = ["zoom_in", "zoom_out", "pan_left", "pan_right", "gentle_float"] as const;
export const ALLOWED_VOICES = [
  "Kore",
  "Puck",
  "Charon",
  "Fenrir",
  "Zephyr",
  "Aoede",
  "Leda",
  "Orus",
] as const;

export interface StructuredStoryPage {
  title: string;
  narration: string;
  speakerName: string;
  secondaryCharacterName?: string;
  dialogueSpeakerName?: string;
  dialogueLine?: string;
  backdrop: string;
  sceneType?: string;
  mood: string;
  weather: string;
  cameraMotion: string;
  durationSec: number;
}

export interface StructuredStoryResult {
  title: string;
  subtitle: string;
  language: string;
  pages: StructuredStoryPage[];
  suggestedCharacters: Array<{
    name: string;
    role: string;
    species: string;
    voice: string;
    voiceStyle: string;
  }>;
}

export async function generateStorybookPlan(params: {
  storyText: string;
  languageCode: string;
  languageLabel: string;
  pageCount: number;
  artStyle: string;
  characterNames: string[];
}): Promise<StructuredStoryResult> {
  if (!hasGeminiKey()) {
    throw new Error("GEMINI_API_KEY is not configured in Settings > Secrets.");
  }

  const clampedPages = Math.max(2, Math.min(8, Math.round(params.pageCount || 4)));
  const castHint =
    params.characterNames.length > 0
      ? `Existing customizable characters in the studio: ${params.characterNames.join(", ")}. Reuse these exact names whenever appropriate.`
      : "Invent 1 to 2 memorable, friendly storybook characters.";

  const systemInstruction = [
    "You are an acclaimed children's picture-book director and scriptwriter.",
    `Adapt the user's source story into exactly ${clampedPages} vivid, well-paced 2D storybook scenes written in ${params.languageLabel} (${params.languageCode}).`,
    "Keep each page's narration concise (2 to 3 natural read-aloud sentences, roughly 25 to 48 words) so voiceover pacing feels musical and calm.",
    "Preserve the heart, events, and characters of the user's text — never invent unrelated filler if the user gave detailed content.",
    `Visual art style target: ${params.artStyle}.`,
    castHint,
    `For every page, choose backdrop strictly from: ${ALLOWED_BACKDROPS.join(", ")}.`,
    `Choose sceneType strictly from: ${ALLOWED_SCENE_TYPES.join(", ")} (vary layouts visually across scenes).`,
    `Choose mood strictly from: ${ALLOWED_MOODS.join(", ")}.`,
    `Choose weather strictly from: ${ALLOWED_WEATHER.join(", ")}.`,
    `Choose cameraMotion strictly from: ${ALLOWED_MOTIONS.join(", ")}.`,
    `For suggestedCharacters, pick species from: human, fox, rabbit, owl, bear, robot, cat. Pick voice from: ${ALLOWED_VOICES.join(", ")}.`,
    "If a page benefits from a short character line, populate dialogueSpeakerName and dialogueLine (one short sentence). Otherwise leave them empty strings.",
  ].join("\n");

  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    input: params.storyText.slice(0, 18000),
    system_instruction: systemInstruction,
    generation_config: { thinking_level: "low" },
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          title: { type: "string" },
          subtitle: { type: "string" },
          language: { type: "string" },
          suggestedCharacters: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                role: { type: "string" },
                species: { type: "string" },
                voice: { type: "string" },
                voiceStyle: { type: "string" },
              },
              required: ["name", "role", "species", "voice", "voiceStyle"],
            },
          },
          pages: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                narration: { type: "string" },
                speakerName: { type: "string" },
                secondaryCharacterName: { type: "string" },
                dialogueSpeakerName: { type: "string" },
                dialogueLine: { type: "string" },
                backdrop: { type: "string" },
                sceneType: { type: "string" },
                mood: { type: "string" },
                weather: { type: "string" },
                cameraMotion: { type: "string" },
                durationSec: { type: "number" },
              },
              required: [
                "title",
                "narration",
                "speakerName",
                "backdrop",
                "sceneType",
                "mood",
                "weather",
                "cameraMotion",
                "durationSec",
              ],
            },
          },
        },
        required: ["title", "subtitle", "language", "pages", "suggestedCharacters"],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty storybook plan.");
  }
  return JSON.parse(text) as StructuredStoryResult;
}

export async function translateStoryPages(params: {
  title: string;
  subtitle: string;
  pages: Array<{ id: string; title: string; narration: string; dialogueLine?: string }>;
  targetLanguageCode: string;
  targetLanguageLabel: string;
}): Promise<{
  title: string;
  subtitle: string;
  pages: Array<{ id: string; title: string; narration: string; dialogueLine: string }>;
}> {
  if (!hasGeminiKey()) {
    throw new Error("GEMINI_API_KEY is not configured in Settings > Secrets.");
  }

  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    system_instruction: [
      `You are a literary storybook translator. Translate this children's storybook cleanly and naturally into ${params.targetLanguageLabel} (${params.targetLanguageCode}).`,
      "Keep proper character names recognizable, preserve exact page IDs, and keep the pacing warm and read-aloud friendly.",
      "Do not omit or merge any page.",
    ].join("\n"),
    input: JSON.stringify({
      title: params.title,
      subtitle: params.subtitle,
      pages: params.pages,
    }),
    generation_config: { thinking_level: "low" },
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          title: { type: "string" },
          subtitle: { type: "string" },
          pages: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                title: { type: "string" },
                narration: { type: "string" },
                dialogueLine: { type: "string" },
              },
              required: ["id", "title", "narration", "dialogueLine"],
            },
          },
        },
        required: ["title", "subtitle", "pages"],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty translation.");
  }
  return JSON.parse(text);
}

export async function extractTextFromPdfBuffer(pdfBuffer: Buffer): Promise<string> {
  if (!hasGeminiKey()) {
    throw new Error("GEMINI_API_KEY is not configured in Settings > Secrets.");
  }
  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    input: [
      {
        type: "document",
        mime_type: "application/pdf",
        data: pdfBuffer.toString("base64"),
      },
      {
        type: "text",
        text: "Extract the complete story text cleanly in reading order, preserving paragraph breaks. Output only the extracted text without commentary.",
      },
    ],
    generation_config: { thinking_level: "minimal" },
    store: false,
  });

  return interaction.output_text?.trim() || "";
}

export async function synthesizePageVoiceover(params: {
  text: string;
  languageCode: string;
  voice: string;
  style: string;
  quality: "lite" | "expressive";
  dialogueSpeaker?: string;
  dialogueLine?: string;
  dialogueVoice?: string;
  dialogueStyle?: string;
  narratorName?: string;
}): Promise<{ base64Wav: string; mimeType: string }> {
  if (!hasGeminiKey()) {
    throw new Error("GEMINI_API_KEY is not configured in Settings > Secrets.");
  }

  const safeVoice = ALLOWED_VOICES.includes(params.voice as (typeof ALLOWED_VOICES)[number])
    ? params.voice
    : "Kore";
  const safeDialogueVoice =
    params.dialogueVoice &&
    ALLOWED_VOICES.includes(params.dialogueVoice as (typeof ALLOWED_VOICES)[number])
      ? params.dialogueVoice
      : "Puck";

  const hasDualSpeaker =
    params.quality === "expressive" &&
    Boolean(params.dialogueLine && params.dialogueLine.trim().length > 0);

  if (hasDualSpeaker) {
    const narratorLabel = (params.narratorName || "Narrator").replace(/[:\n]/g, "").trim() || "Narrator";
    const charLabel =
      (params.dialogueSpeaker || "Character").replace(/[:\n]/g, "").trim() || "Character";
    const safeCharLabel = charLabel === narratorLabel ? `${charLabel} Voice` : charLabel;

    const interaction = await audioAi.interactions.create({
      model: "gemini-3.8-flash-tts",
      input: [
        {
          type: "text",
          text: `${narratorLabel}: ${params.text.trim()}`,
          annotations: [
            {
              type: "speech_metadata",
              speaker: narratorLabel,
              style: params.style || "Warm, gentle storybook narrator",
            },
          ],
        },
        {
          type: "text",
          text: `${safeCharLabel}: ${params.dialogueLine!.trim()}`,
          annotations: [
            {
              type: "speech_metadata",
              speaker: safeCharLabel,
              style: params.dialogueStyle || "Expressive, friendly storybook character",
            },
          ],
        },
      ],
      response_format: { type: "audio" },
      generation_config: {
        speech_config: {
          speakers: [
            { speaker: narratorLabel, voice: safeVoice },
            { speaker: safeCharLabel, voice: safeDialogueVoice },
          ],
        },
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      throw new Error("Gemini TTS returned no audio data.");
    }
    return { base64Wav: audio.data, mimeType: audio.mime_type || "audio/wav" };
  }

  const model = params.quality === "expressive" ? "gemini-3.8-flash-tts" : "gemini-3.8-flash-lite-tts";
  const combinedText = params.dialogueLine?.trim()
    ? `${params.text.trim()} ${params.dialogueLine.trim()}`
    : params.text.trim();

  const interaction = await audioAi.interactions.create({
    model,
    input: [
      {
        type: "text",
        text: combinedText,
        annotations: [
          {
            type: "speech_metadata",
            style: params.style || "Warm, expressive storybook narrator reading clearly",
          },
        ],
      },
    ],
    response_format: { type: "audio" },
    generation_config: {
      speech_config: [
        {
          language: params.languageCode || "en-US",
          voice: safeVoice,
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error("Gemini TTS returned no audio data.");
  }
  return { base64Wav: audio.data, mimeType: audio.mime_type || "audio/wav" };
}

export async function generateSingleScene(params: {
  bookTitle: string;
  currentTitle: string;
  currentNarration: string;
  promptHint?: string;
  languageCode: string;
  languageLabel: string;
  characterNames: string[];
}): Promise<StructuredStoryPage> {
  if (!hasGeminiKey()) {
    throw new Error("GEMINI_API_KEY is not configured in Settings > Secrets.");
  }

  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    system_instruction: [
      "You are a children's picture-book director.",
      `Write or refresh ONE cohesive storybook scene in ${params.languageLabel} (${params.languageCode}).`,
      "Keep narration concise (2 to 3 warm read-aloud sentences).",
      `Existing cast names: ${params.characterNames.join(", ") || "Milo, Pip"}.`,
      `Choose backdrop strictly from: ${ALLOWED_BACKDROPS.join(", ")}.`,
      `Choose sceneType strictly from: ${ALLOWED_SCENE_TYPES.join(", ")}.`,
      `Choose mood strictly from: ${ALLOWED_MOODS.join(", ")}.`,
      `Choose weather strictly from: ${ALLOWED_WEATHER.join(", ")}.`,
      `Choose cameraMotion strictly from: ${ALLOWED_MOTIONS.join(", ")}.`,
    ].join("\n"),
    input: JSON.stringify({
      bookTitle: params.bookTitle,
      currentTitle: params.currentTitle,
      currentNarration: params.currentNarration,
      direction: params.promptHint || "Give this scene fresh vivid imagery and warm storytelling.",
    }),
    generation_config: { thinking_level: "low" },
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          title: { type: "string" },
          narration: { type: "string" },
          speakerName: { type: "string" },
          secondaryCharacterName: { type: "string" },
          dialogueSpeakerName: { type: "string" },
          dialogueLine: { type: "string" },
          backdrop: { type: "string" },
          sceneType: { type: "string" },
          mood: { type: "string" },
          weather: { type: "string" },
          cameraMotion: { type: "string" },
          durationSec: { type: "number" },
        },
        required: [
          "title",
          "narration",
          "speakerName",
          "backdrop",
          "sceneType",
          "mood",
          "weather",
          "cameraMotion",
          "durationSec",
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty scene.");
  }
  return JSON.parse(text) as StructuredStoryPage;
}

export async function generateCoverCopy(params: {
  sourceText: string;
  currentTitle: string;
  languageCode: string;
  languageLabel: string;
}): Promise<{
  title: string;
  subtitle: string;
  badgeText: string;
  endTitle: string;
  endSubtitle: string;
  backdrop: string;
  endBackdrop: string;
}> {
  if (!hasGeminiKey()) {
    throw new Error("GEMINI_API_KEY is not configured in Settings > Secrets.");
  }

  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    system_instruction: [
      "You are a picture-book cover editor.",
      `Suggest an enchanting book cover title, subtitle, short edition badge (1 to 3 words), closing card heading, and short closing message in ${params.languageLabel} (${params.languageCode}).`,
      `Choose backdrop and endBackdrop strictly from: ${ALLOWED_BACKDROPS.join(", ")}.`,
    ].join("\n"),
    input: params.sourceText.slice(0, 6000) || params.currentTitle,
    generation_config: { thinking_level: "low" },
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          title: { type: "string" },
          subtitle: { type: "string" },
          badgeText: { type: "string" },
          endTitle: { type: "string" },
          endSubtitle: { type: "string" },
          backdrop: { type: "string" },
          endBackdrop: { type: "string" },
        },
        required: [
          "title",
          "subtitle",
          "badgeText",
          "endTitle",
          "endSubtitle",
          "backdrop",
          "endBackdrop",
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error("Gemini returned empty cover copy.");
  }
  return JSON.parse(text);
}
