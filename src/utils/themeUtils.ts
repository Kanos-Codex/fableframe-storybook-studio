import {
  BACKDROP_ASSETS,
  COLOR_GRADE_OPTIONS,
  COVER_LAYOUT_OPTIONS,
  DEFAULT_BOOK_THEME,
  DEFAULT_COVER_CONFIG,
  FONT_FAMILY_OPTIONS,
  FRAME_COLOR_SWATCHES,
  FRAME_STYLE_OPTIONS,
  SUBTITLE_COLOR_SWATCHES,
  SUBTITLE_STYLE_OPTIONS,
} from "../data/presets";
import type {
  BackdropId,
  BookFontFamily,
  BookThemeConfig,
  ColorGradePreset,
  CoverConfig,
  CoverLayout,
  FrameStylePreset,
  SubtitleStylePreset,
} from "../types";
import { pickRandom, type RngFn } from "./randomizers";

const COVER_LAYOUTS = new Set<string>(COVER_LAYOUT_OPTIONS.map((o) => o.id));

const COLOR_GRADES = new Set<string>(COLOR_GRADE_OPTIONS.map((o) => o.id));
const FRAME_STYLES = new Set<string>(FRAME_STYLE_OPTIONS.map((o) => o.id));
const SUBTITLE_STYLES = new Set<string>(SUBTITLE_STYLE_OPTIONS.map((o) => o.id));
const FONT_FAMILIES = new Set<string>(FONT_FAMILY_OPTIONS.map((o) => o.id));

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function resolveBookTheme(theme?: Partial<BookThemeConfig> | null): BookThemeConfig {
  const src = theme ?? {};
  return {
    colorGrade: (src.colorGrade && COLOR_GRADES.has(src.colorGrade)
      ? src.colorGrade
      : DEFAULT_BOOK_THEME.colorGrade) as ColorGradePreset,
    vignette: clamp(Number(src.vignette ?? DEFAULT_BOOK_THEME.vignette), 0, 100, DEFAULT_BOOK_THEME.vignette),
    paperGrain: clamp(
      Number(src.paperGrain ?? DEFAULT_BOOK_THEME.paperGrain),
      0,
      60,
      DEFAULT_BOOK_THEME.paperGrain,
    ),
    frameStyle: (src.frameStyle && FRAME_STYLES.has(src.frameStyle)
      ? src.frameStyle
      : DEFAULT_BOOK_THEME.frameStyle) as FrameStylePreset,
    frameColor:
      typeof src.frameColor === "string" && /^#[0-9a-fA-F]{6}$/.test(src.frameColor)
        ? src.frameColor
        : DEFAULT_BOOK_THEME.frameColor,
    fontFamily: (src.fontFamily && FONT_FAMILIES.has(src.fontFamily)
      ? src.fontFamily
      : DEFAULT_BOOK_THEME.fontFamily) as BookFontFamily,
    subtitleStyle: (src.subtitleStyle && SUBTITLE_STYLES.has(src.subtitleStyle)
      ? src.subtitleStyle
      : DEFAULT_BOOK_THEME.subtitleStyle) as SubtitleStylePreset,
    subtitleColor:
      typeof src.subtitleColor === "string" && /^#[0-9a-fA-F]{6}$/.test(src.subtitleColor)
        ? src.subtitleColor
        : DEFAULT_BOOK_THEME.subtitleColor,
    showChapterHeader:
      typeof src.showChapterHeader === "boolean"
        ? src.showChapterHeader
        : DEFAULT_BOOK_THEME.showChapterHeader,
    characterScale: clamp(
      Number(src.characterScale ?? DEFAULT_BOOK_THEME.characterScale),
      0.7,
      1.35,
      DEFAULT_BOOK_THEME.characterScale,
    ),
    characterOffsetY: clamp(
      Number(src.characterOffsetY ?? DEFAULT_BOOK_THEME.characterOffsetY),
      -60,
      40,
      DEFAULT_BOOK_THEME.characterOffsetY,
    ),
    weatherIntensity: clamp(
      Number(src.weatherIntensity ?? DEFAULT_BOOK_THEME.weatherIntensity),
      0.4,
      2.0,
      DEFAULT_BOOK_THEME.weatherIntensity,
    ),
  };
}

export function getCanvasFontStack(fontFamily: BookFontFamily): string {
  switch (fontFamily) {
    case "sans":
      return '"Plus Jakarta Sans", system-ui, sans-serif';
    case "classic":
      return 'Georgia, "Times New Roman", serif';
    case "mono":
      return '"JetBrains Mono", ui-monospace, monospace';
    case "serif":
    default:
      return '"Fraunces", Georgia, serif';
  }
}

export function randomizeBookTheme(
  current?: BookThemeConfig,
  rng: RngFn = Math.random,
): BookThemeConfig {
  const colorGrade = pickRandom(
    COLOR_GRADE_OPTIONS.map((o) => o.id),
    rng,
    current?.colorGrade,
  );
  const frameStyle = pickRandom(
    FRAME_STYLE_OPTIONS.map((o) => o.id),
    rng,
    current?.frameStyle,
  );
  const subtitleStyle = pickRandom(
    SUBTITLE_STYLE_OPTIONS.map((o) => o.id),
    rng,
    current?.subtitleStyle,
  );
  const fontFamily = pickRandom(
    FONT_FAMILY_OPTIONS.map((o) => o.id),
    rng,
    current?.fontFamily,
  );
  const frameColor = pickRandom(FRAME_COLOR_SWATCHES, rng);
  const subtitleColor = pickRandom(SUBTITLE_COLOR_SWATCHES, rng);

  return {
    colorGrade,
    vignette: Math.round(rng() * 55),
    paperGrain: Math.round(rng() * 32),
    frameStyle,
    frameColor,
    fontFamily,
    subtitleStyle,
    subtitleColor,
    showChapterHeader: rng() > 0.2,
    characterScale: Math.round((0.85 + rng() * 0.35) * 100) / 100,
    characterOffsetY: Math.round((rng() * 40 - 20)),
    weatherIntensity: Math.round((0.6 + rng() * 1.1) * 100) / 100,
  };
}

export function resolveCoverConfig(
  cover?: Partial<CoverConfig> | null,
  fallbackBackdrop: BackdropId = "lantern_forest",
  fallbackEndBackdrop: BackdropId = "starry_observatory",
): CoverConfig {
  const src = cover ?? {};
  const validBackdrops = new Set<string>(Object.keys(BACKDROP_ASSETS));
  const backdrop = (src.backdrop && validBackdrops.has(src.backdrop)
    ? src.backdrop
    : fallbackBackdrop) as BackdropId;
  const endBackdrop = (src.endBackdrop && validBackdrops.has(src.endBackdrop)
    ? src.endBackdrop
    : fallbackEndBackdrop) as BackdropId;

  return {
    backdrop,
    customImageDataUrl: src.customImageDataUrl,
    endBackdrop,
    endCustomImageDataUrl: src.endCustomImageDataUrl,
    layout: (src.layout && COVER_LAYOUTS.has(src.layout)
      ? src.layout
      : DEFAULT_COVER_CONFIG.layout) as CoverLayout,
    showCharacters:
      typeof src.showCharacters === "boolean"
        ? src.showCharacters
        : DEFAULT_COVER_CONFIG.showCharacters,
    scrimOpacity: clamp(
      Number(src.scrimOpacity ?? DEFAULT_COVER_CONFIG.scrimOpacity),
      0,
      85,
      DEFAULT_COVER_CONFIG.scrimOpacity,
    ),
    badgeText: typeof src.badgeText === "string" ? src.badgeText.slice(0, 40) : "",
    endTitle:
      typeof src.endTitle === "string" && src.endTitle.trim()
        ? src.endTitle.slice(0, 60)
        : DEFAULT_COVER_CONFIG.endTitle,
    endSubtitle: typeof src.endSubtitle === "string" ? src.endSubtitle.slice(0, 140) : "",
  };
}

export function randomizeCoverConfig(
  current?: Partial<CoverConfig>,
  rng: RngFn = Math.random,
): CoverConfig {
  const backdropIds = Object.keys(BACKDROP_ASSETS) as BackdropId[];
  const backdrop = pickRandom(backdropIds, rng, current?.backdrop);
  const endBackdrop = pickRandom(backdropIds, rng, backdrop);
  const layout = pickRandom(
    COVER_LAYOUT_OPTIONS.map((o) => o.id),
    rng,
    current?.layout,
  );
  return {
    backdrop,
    customImageDataUrl: undefined,
    endBackdrop,
    endCustomImageDataUrl: undefined,
    layout,
    showCharacters: rng() > 0.3,
    scrimOpacity: Math.round(35 + rng() * 38),
    badgeText: current?.badgeText ?? "",
    endTitle: current?.endTitle ?? DEFAULT_COVER_CONFIG.endTitle,
    endSubtitle: current?.endSubtitle ?? "",
  };
}
