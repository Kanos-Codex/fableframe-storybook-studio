import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTimeline,
  estimateReadingDurationSec,
  findSegmentAtTime,
  formatTime,
  getDimensionsForAspect,
  moveArrayItem,
  splitStoryTextIntoPages,
  validateStoryFileExtension,
  wrapSubtitleLines,
} from "./storyEngine";
import type { StoryPage } from "../types";

const samplePages: StoryPage[] = [
  {
    id: "p1",
    title: "One",
    narration: "Hello world.",
    primaryCharacterId: "c1",
    secondaryCharacterId: null,
    dialogueCharacterId: null,
    dialogueLine: "",
    backdrop: "lantern_forest",
    mood: "calm",
    weather: "fireflies",
    cameraMotion: "zoom_in",
    durationSec: 6,
  },
  {
    id: "p2",
    title: "Two",
    narration: "Second page.",
    primaryCharacterId: "c1",
    secondaryCharacterId: "c2",
    dialogueCharacterId: null,
    dialogueLine: "",
    backdrop: "coastal_harbor",
    mood: "warm",
    weather: "none",
    cameraMotion: "zoom_out",
    durationSec: 8,
  },
];

test("formatTime formats MM:SS cleanly and clamps negatives", () => {
  assert.equal(formatTime(0), "00:00");
  assert.equal(formatTime(65), "01:05");
  assert.equal(formatTime(-12), "00:00");
  assert.equal(formatTime(125.9), "02:05");
});

test("buildTimeline accounts for title/end cards and audio duration overrides", () => {
  const { segments, totalDurationSec } = buildTimeline(
    { pages: samplePages, includeTitleCard: true, includeEndCard: true },
    {
      p1: {
        dataUrl: "data:audio/wav;base64,AA==",
        mimeType: "audio/wav",
        durationSec: 5.0,
        languageCode: "en-US",
        source: "tts",
        voiceLabel: "Kore",
      },
    },
  );
  assert.equal(segments.length, 4);
  assert.equal(segments[0].kind, "title");
  assert.equal(segments[1].durationSec, 5.7); // 5.0 + 0.7 cushion
  assert.equal(segments[2].durationSec, 8);
  assert.equal(segments[3].kind, "end");
  assert.equal(totalDurationSec, 18.9);

  const hit = findSegmentAtTime(segments, 4.0);
  assert.equal(hit.segment?.pageId, "p1");
});

test("wrapSubtitleLines respects line length limits", () => {
  const lines = wrapSubtitleLines("Every twilight in the lantern forest a fox walked softly", 22);
  assert.ok(lines.length >= 2);
  for (const line of lines) {
    assert.ok(line.length <= 22, `line too long: "${line}"`);
  }
});

test("splitStoryTextIntoPages splits paragraphs and detects backdrops", () => {
  const pages = splitStoryTextIntoPages(
    "A fox walked through the quiet lantern forest.\n\nA boat sailed toward the coastal harbor lighthouse.",
    2,
    "c1",
    "c2",
  );
  assert.equal(pages.length, 2);
  assert.equal(pages[0].backdrop, "lantern_forest");
  assert.equal(pages[1].backdrop, "coastal_harbor");
});

test("validateStoryFileExtension allows supported storybook files only", () => {
  assert.equal(validateStoryFileExtension("my_tale.txt"), true);
  assert.equal(validateStoryFileExtension("chapter.PDF"), true);
  assert.equal(validateStoryFileExtension("draft.docx"), true);
  assert.equal(validateStoryFileExtension("script.exe"), false);
});

test("moveArrayItem reorders pages immutably", () => {
  const original = ["a", "b", "c"];
  const moved = moveArrayItem(original, 0, 2);
  assert.deepEqual(moved, ["b", "c", "a"]);
  assert.deepEqual(original, ["a", "b", "c"]);
});

test("getDimensionsForAspect returns even HD dimensions", () => {
  assert.deepEqual(getDimensionsForAspect("16:9", "720p"), { width: 1280, height: 720 });
  assert.deepEqual(getDimensionsForAspect("9:16", "1080p"), { width: 1080, height: 1920 });
  assert.deepEqual(getDimensionsForAspect("1:1", "720p"), { width: 720, height: 720 });
});

test("estimateReadingDurationSec bounds reading durations", () => {
  assert.ok(estimateReadingDurationSec("Short") >= 4);
  assert.ok(estimateReadingDurationSec("word ".repeat(300)) <= 25);
});
