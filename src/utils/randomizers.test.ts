import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BACKDROP_ASSETS,
  INITIAL_PROJECT,
  LANGUAGE_OPTIONS,
  SCENE_TYPE_OPTIONS,
  VOICE_OPTIONS,
} from "../data/presets";
import {
  assignRandomBackdrops,
  assignRandomSceneTypes,
  assignRandomVoiceovers,
  createSeededRng,
  generateRandomCharacter,
  getRandomBackdropPatch,
  randomizeCharacterLook,
  rerollPageVoiceover,
} from "./randomizers";

describe("randomizers", () => {
  it("generates a unique valid random character", () => {
    const rng = createSeededRng(42);
    const char = generateRandomCharacter(["Milo", "Pip", "Finn"], rng);
    assert.ok(char.id.startsWith("char_"));
    assert.notEqual(char.name, "Finn");
    assert.ok(VOICE_OPTIONS.some((v) => v.id === char.voice));
    assert.match(char.outfitColor, /^#[0-9a-fA-F]{6}$/);
    assert.match(char.accentColor, /^#[0-9a-fA-F]{6}$/);
    assert.ok(char.voiceStyle.length > 5);
  });

  it("randomizes an existing character look while keeping name intact", () => {
    const rng = createSeededRng(99);
    const base = INITIAL_PROJECT.characters[0];
    const patch = randomizeCharacterLook(base, true, rng);
    assert.equal("name" in patch, false);
    assert.notEqual(patch.species, base.species);
    assert.notEqual(patch.voice, base.voice);
    assert.ok(patch.voiceStyle && patch.voiceStyle.length > 0);
  });

  it("picks a different backdrop and clears customImageDataUrl", () => {
    const rng = createSeededRng(7);
    const patch = getRandomBackdropPatch("lantern_forest", rng);
    assert.notEqual(patch.backdrop, "lantern_forest");
    assert.ok(patch.backdrop in BACKDROP_ASSETS);
    assert.equal(patch.customImageDataUrl, undefined);
  });

  it("assigns non-repeating adjacent backdrops across all pages", () => {
    const rng = createSeededRng(123);
    const updated = assignRandomBackdrops(INITIAL_PROJECT.pages, rng);
    assert.equal(updated.length, INITIAL_PROJECT.pages.length);
    for (let i = 1; i < updated.length; i++) {
      assert.notEqual(updated[i].backdrop, updated[i - 1].backdrop);
    }
  });

  it("assigns varied scene types across storyboard pages", () => {
    const rng = createSeededRng(2025);
    const allowed = new Set(SCENE_TYPE_OPTIONS.map((s) => s.id));
    const updated = assignRandomSceneTypes(INITIAL_PROJECT.pages, rng);
    for (let i = 0; i < updated.length; i++) {
      assert.ok(updated[i].sceneType && allowed.has(updated[i].sceneType!));
      if (i > 0) {
        assert.notEqual(updated[i].sceneType, updated[i - 1].sceneType);
      }
    }
  });

  it("assigns random multilingual voices and languages per page", () => {
    const rng = createSeededRng(777);
    const voiceSet = new Set(VOICE_OPTIONS.map((v) => v.id));
    const langSet = new Set(LANGUAGE_OPTIONS.map((l) => l.code));
    const updated = assignRandomVoiceovers(INITIAL_PROJECT.pages, "multilingual", "en-US", rng);

    for (let i = 0; i < updated.length; i++) {
      assert.ok(updated[i].voiceOverride && voiceSet.has(updated[i].voiceOverride!));
      assert.ok(updated[i].languageOverride && langSet.has(updated[i].languageOverride!));
      if (i > 0) {
        assert.notEqual(updated[i].voiceOverride, updated[i - 1].voiceOverride);
        assert.notEqual(updated[i].languageOverride, updated[i - 1].languageOverride);
      }
    }

    const reroll = rerollPageVoiceover(updated[0], true, "en-US", rng);
    assert.notEqual(reroll.voiceOverride, updated[0].voiceOverride);
    assert.notEqual(reroll.languageOverride, updated[0].languageOverride);
  });
});
