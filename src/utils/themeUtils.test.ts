import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_BOOK_THEME } from "../data/presets";
import { createSeededRng } from "./randomizers";
import { getCanvasFontStack, randomizeBookTheme, randomizeCoverConfig, resolveBookTheme, resolveCoverConfig } from "./themeUtils";

describe("themeUtils", () => {
  it("resolves missing or invalid theme fields to safe defaults and clamps numbers", () => {
    const resolved = resolveBookTheme({
      vignette: 250,
      paperGrain: -10,
      characterScale: 4,
      characterOffsetY: -200,
      weatherIntensity: 9,
      frameColor: "not-a-color",
    });

    assert.equal(resolved.vignette, 100);
    assert.equal(resolved.paperGrain, 0);
    assert.equal(resolved.characterScale, 1.35);
    assert.equal(resolved.characterOffsetY, -60);
    assert.equal(resolved.weatherIntensity, 2);
    assert.equal(resolved.frameColor, DEFAULT_BOOK_THEME.frameColor);
    assert.equal(resolved.fontFamily, DEFAULT_BOOK_THEME.fontFamily);
  });

  it("maps font families to canvas CSS font stacks", () => {
    assert.match(getCanvasFontStack("serif"), /Fraunces/);
    assert.match(getCanvasFontStack("sans"), /Plus Jakarta Sans/);
    assert.match(getCanvasFontStack("classic"), /Georgia/);
    assert.match(getCanvasFontStack("mono"), /JetBrains Mono/);
  });

  it("generates a bounded random theme distinct from the current one", () => {
    const rng = createSeededRng(321);
    const next = randomizeBookTheme(DEFAULT_BOOK_THEME, rng);
    assert.notEqual(next.colorGrade, DEFAULT_BOOK_THEME.colorGrade);
    assert.notEqual(next.frameStyle, DEFAULT_BOOK_THEME.frameStyle);
    assert.ok(next.vignette >= 0 && next.vignette <= 100);
    assert.ok(next.paperGrain >= 0 && next.paperGrain <= 60);
    assert.ok(next.characterScale >= 0.7 && next.characterScale <= 1.35);
    assert.match(next.frameColor, /^#[0-9a-fA-F]{6}$/);
    assert.match(next.subtitleColor, /^#[0-9a-fA-F]{6}$/);
  });

  it("resolves and randomizes cover config safely", () => {
    const resolved = resolveCoverConfig({ scrimOpacity: 120, endTitle: "   " });
    assert.equal(resolved.scrimOpacity, 85);
    assert.equal(resolved.endTitle, "The End");
    assert.equal(resolved.layout, "centered");

    const rng = createSeededRng(555);
    const rand = randomizeCoverConfig(resolved, rng);
    assert.notEqual(rand.backdrop, resolved.backdrop);
    assert.notEqual(rand.layout, resolved.layout);
    assert.equal(rand.customImageDataUrl, undefined);
    assert.ok(rand.scrimOpacity >= 35 && rand.scrimOpacity <= 73);
  });
});
