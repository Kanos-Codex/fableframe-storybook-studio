import { BACKDROP_ASSETS } from "../data/presets";
import type {
  BackdropId,
  StoryCharacter,
  StoryPage,
  StorybookProject,
  WeatherEffect,
} from "../types";
import { findSegmentAtTime, type TimelineSegment, wrapSubtitleLines } from "../utils/storyEngine";
import { drawStoryCharacter } from "./drawCharacter";

const imageCache = new Map<string, HTMLImageElement | "loading" | "error">();

export function preloadImage(url: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  const existing = imageCache.get(url);
  if (existing instanceof HTMLImageElement) return Promise.resolve(existing);
  if (existing === "error") return Promise.resolve(null);

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    imageCache.set(url, "loading");
    img.onload = () => {
      imageCache.set(url, img);
      resolve(img);
    };
    img.onerror = () => {
      imageCache.set(url, "error");
      resolve(null);
    };
    img.src = url;
  });
}

export async function preloadProjectImages(project: StorybookProject): Promise<void> {
  const urls = new Set<string>();
  for (const page of project.pages) {
    if (page.customImageDataUrl) urls.add(page.customImageDataUrl);
    const meta = BACKDROP_ASSETS[page.backdrop];
    if (meta?.imageUrl) urls.add(meta.imageUrl);
  }
  await Promise.all(Array.from(urls).map((u) => preloadImage(u)));
}

function getCachedImage(url?: string): HTMLImageElement | null {
  if (!url) return null;
  const cached = imageCache.get(url);
  if (cached instanceof HTMLImageElement) return cached;
  if (!cached) {
    // Trigger background load so subsequent frames render it seamlessly
    void preloadImage(url);
  }
  return null;
}

function drawProceduralBackdrop(
  ctx: CanvasRenderingContext2D,
  backdrop: BackdropId,
  w: number,
  h: number,
  timeSec: number,
): void {
  const meta = BACKDROP_ASSETS[backdrop];
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, meta.skyTop);
  grad.addColorStop(1, meta.skyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (backdrop === "underwater_reef") {
    // Soft sun shafts
    ctx.save();
    ctx.fillStyle = "rgba(186, 230, 253, 0.14)";
    for (let i = 0; i < 4; i++) {
      const rx = w * (0.15 + i * 0.24) + Math.sin(timeSec * 0.5 + i) * 20;
      ctx.beginPath();
      ctx.moveTo(rx - 30, 0);
      ctx.lineTo(rx + 45, 0);
      ctx.lineTo(rx + 150, h);
      ctx.lineTo(rx - 90, h);
      ctx.closePath();
      ctx.fill();
    }
    // Sand floor
    ctx.fillStyle = meta.groundColor;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.78);
    ctx.quadraticCurveTo(w * 0.35, h * 0.72, w * 0.65, h * 0.8);
    ctx.quadraticCurveTo(w * 0.85, h * 0.84, w, h * 0.76);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    // Coral silhouettes
    ctx.fillStyle = "#e11d48";
    for (let i = 0; i < 5; i++) {
      const cx = w * (0.08 + i * 0.21);
      ctx.beginPath();
      ctx.ellipse(cx, h * 0.82, 22, 54, (i % 2 === 0 ? -0.2 : 0.2), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (backdrop === "desert_oasis") {
    // Glowing sun
    ctx.fillStyle = "#fde68a";
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.26, Math.min(w, h) * 0.11, 0, Math.PI * 2);
    ctx.fill();
    // Distant dunes
    ctx.fillStyle = "#c98b55";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.66);
    ctx.quadraticCurveTo(w * 0.28, h * 0.52, w * 0.6, h * 0.68);
    ctx.quadraticCurveTo(w * 0.82, h * 0.56, w, h * 0.64);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    // Foreground dune + oasis pool
    ctx.fillStyle = meta.groundColor;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.75);
    ctx.quadraticCurveTo(w * 0.5, h * 0.69, w, h * 0.76);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#0ea5e9";
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.ellipse(w * 0.52, h * 0.83, w * 0.22, h * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (backdrop === "library_attic") {
    // Tall arched window
    ctx.fillStyle = "#1e3a5f";
    ctx.beginPath();
    ctx.roundRect(w * 0.39, h * 0.12, w * 0.22, h * 0.44, [120, 120, 6, 6]);
    ctx.fill();
    // Bookshelf silhouettes left and right
    ctx.fillStyle = "#2b1d16";
    ctx.fillRect(0, 0, w * 0.22, h * 0.78);
    ctx.fillRect(w * 0.78, 0, w * 0.22, h * 0.78);
    const colors = ["#92400e", "#1e40af", "#065f46", "#9f1239", "#b45309"];
    for (let row = 0; row < 5; row++) {
      for (let side = 0; side < 2; side++) {
        const baseX = side === 0 ? 12 : w * 0.8;
        for (let b = 0; b < 6; b++) {
          ctx.fillStyle = colors[(row + b + side) % colors.length];
          ctx.fillRect(baseX + b * (w * 0.028), h * (0.12 + row * 0.13), w * 0.022, h * 0.095);
        }
      }
    }
    // Warm floor
    ctx.fillStyle = meta.groundColor;
    ctx.fillRect(0, h * 0.76, w, h * 0.24);
  } else {
    // Clean stylized fallback hills if image asset hasn't loaded yet
    ctx.fillStyle = meta.groundColor;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.quadraticCurveTo(w * 0.3, h * 0.62, w * 0.65, h * 0.73);
    ctx.quadraticCurveTo(w * 0.85, h * 0.65, w, h * 0.72);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  }
}

function drawWeatherParticles(
  ctx: CanvasRenderingContext2D,
  weather: WeatherEffect,
  w: number,
  h: number,
  timeSec: number,
): void {
  if (weather === "none") return;
  ctx.save();
  const count = weather === "rain" ? 48 : weather === "stars" ? 36 : 26;

  for (let i = 0; i < count; i++) {
    const seed = i * 97.31;
    const fx = ((Math.sin(seed) * 0.5 + 0.5) * w + timeSec * (weather === "rain" ? -40 : 12 * Math.sin(seed * 0.3))) % w;
    const x = fx < 0 ? fx + w : fx;

    if (weather === "fireflies") {
      const y = ((Math.cos(seed * 1.1) * 0.5 + 0.5) * h * 0.82) + Math.sin(timeSec * 1.4 + i) * 18;
      const alpha = 0.25 + 0.65 * Math.pow(Math.sin(timeSec * 2.1 + i * 1.3) * 0.5 + 0.5, 2);
      const r = 3 + (i % 3) * 1.8;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
      glow.addColorStop(0, `rgba(253, 224, 71, ${alpha})`);
      glow.addColorStop(1, "rgba(253, 224, 71, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r * 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (weather === "snow") {
      const speed = 28 + (i % 5) * 9;
      const y = ((seed * 13 + timeSec * speed) % (h + 20)) - 10;
      const swayX = x + Math.sin(timeSec * 1.3 + i) * 14;
      ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
      ctx.beginPath();
      ctx.arc(swayX, y, 2.2 + (i % 3) * 1.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (weather === "petals") {
      const speed = 22 + (i % 4) * 8;
      const y = ((seed * 11 + timeSec * speed) % (h + 20)) - 10;
      const px = x + Math.sin(timeSec * 1.8 + i) * 24;
      ctx.save();
      ctx.translate(px, y);
      ctx.rotate(timeSec * 1.2 + i);
      ctx.fillStyle = i % 2 === 0 ? "rgba(253, 186, 116, 0.78)" : "rgba(254, 240, 138, 0.78)";
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (weather === "rain") {
      const speed = 420 + (i % 5) * 60;
      const y = (seed * 17 + timeSec * speed) % (h + 40);
      ctx.strokeStyle = "rgba(186, 230, 253, 0.45)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6, y + 22);
      ctx.stroke();
    } else if (weather === "stars") {
      const y = (Math.cos(seed * 1.7) * 0.5 + 0.5) * h * 0.55;
      const twinkle = 0.25 + 0.75 * (Math.sin(timeSec * 2.6 + i * 2.1) * 0.5 + 0.5);
      const sz = 2 + (i % 3) * 1.6;
      ctx.fillStyle = `rgba(255, 251, 235, ${twinkle})`;
      ctx.beginPath();
      ctx.moveTo(x, y - sz * 2);
      ctx.lineTo(x + sz * 0.45, y - sz * 0.45);
      ctx.lineTo(x + sz * 2, y);
      ctx.lineTo(x + sz * 0.45, y + sz * 0.45);
      ctx.lineTo(x, y + sz * 2);
      ctx.lineTo(x - sz * 0.45, y + sz * 0.45);
      ctx.lineTo(x - sz * 2, y);
      ctx.lineTo(x - sz * 0.45, y - sz * 0.45);
      ctx.closePath();
      ctx.fill();
    } else if (weather === "bubbles") {
      const speed = 26 + (i % 4) * 10;
      const y = h - ((seed * 13 + timeSec * speed) % (h + 20));
      const bx = x + Math.sin(timeSec * 2 + i) * 12;
      ctx.strokeStyle = "rgba(224, 242, 254, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(bx, y, 4 + (i % 4) * 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawCoverCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  title: string,
  subtitle: string,
  author: string,
  backdrop: BackdropId,
  localTime: number,
  duration: number,
  isEnd: boolean,
): void {
  const meta = BACKDROP_ASSETS[backdrop] ?? BACKDROP_ASSETS.lantern_forest;
  const img = getCachedImage(meta.imageUrl);
  const fade = localTime <= 0.02 ? 1 : Math.min(1, localTime / 0.45);
  const outFade = Math.min(1, (duration - localTime) / 0.4);
  const alpha = Math.max(0.2, Math.min(fade, outFade));

  if (img) {
    drawImageCover(ctx, img, w, h, 1.04 + (localTime / Math.max(1, duration)) * 0.04, 0, 0);
  } else {
    drawProceduralBackdrop(ctx, backdrop, w, h, localTime);
  }

  // Deep atmospheric scrim for crisp editorial typography
  const scrim = ctx.createLinearGradient(0, 0, 0, h);
  scrim.addColorStop(0, "rgba(15, 23, 42, 0.56)");
  scrim.addColorStop(0.5, "rgba(15, 23, 42, 0.68)");
  scrim.addColorStop(1, "rgba(15, 23, 42, 0.78)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, w, h);

  // Delicate double bookplate frame
  const pad = Math.round(Math.min(w, h) * 0.06);
  ctx.save();
  ctx.globalAlpha = 0.42 * alpha;
  ctx.strokeStyle = "#f8fafc";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const scaleUnit = Math.min(w, h);
  if (isEnd) {
    ctx.fillStyle = "#fde68a";
    ctx.font = `500 ${Math.round(scaleUnit * 0.032)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(title, w / 2, h * 0.41);

    ctx.fillStyle = "#ffffff";
    ctx.font = `600 ${Math.round(scaleUnit * 0.11)}px "Fraunces", Georgia, serif`;
    ctx.fillText("The End", w / 2, h * 0.52);

    ctx.fillStyle = "rgba(241, 245, 249, 0.85)";
    ctx.font = `400 ${Math.round(scaleUnit * 0.028)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(`Created with ${author || "Fableframe"}`, w / 2, h * 0.63);
  } else {
    ctx.fillStyle = "#fde68a";
    ctx.font = `500 ${Math.round(scaleUnit * 0.028)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(author || "Fableframe Storybook", w / 2, h * 0.31);

    const titleFontPx = Math.round(scaleUnit * 0.082);
    ctx.font = `600 ${titleFontPx}px "Fraunces", Georgia, serif`;
    ctx.fillStyle = "#ffffff";
    const maxChars = w < h ? 18 : 28;
    const lines = wrapSubtitleLines(title, maxChars).slice(0, 3);
    const lineHeight = titleFontPx * 1.15;
    const startY = h * 0.46 - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, idx) => {
      ctx.fillText(line, w / 2, startY + idx * lineHeight);
    });

    if (subtitle) {
      ctx.fillStyle = "rgba(241, 245, 249, 0.88)";
      ctx.font = `400 ${Math.round(scaleUnit * 0.032)}px "Plus Jakarta Sans", sans-serif`;
      const subLines = wrapSubtitleLines(subtitle, w < h ? 30 : 48).slice(0, 2);
      subLines.forEach((sl, idx) => {
        ctx.fillText(sl, w / 2, h * 0.66 + idx * scaleUnit * 0.045);
      });
    }
  }
  ctx.restore();
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  zoom: number,
  panX: number,
  panY: number,
): void {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const canvasRatio = w / Math.max(1, h);
  let drawW = w;
  let drawH = h;
  if (imgRatio > canvasRatio) {
    drawH = h * zoom;
    drawW = drawH * imgRatio;
  } else {
    drawW = w * zoom;
    drawH = drawW / imgRatio;
  }
  const dx = (w - drawW) / 2 + panX;
  const dy = (h - drawH) / 2 + panY;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function drawSubtitleBlock(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  page: StoryPage,
  characters: StoryCharacter[],
  size: "sm" | "md" | "lg",
  progress: number,
): void {
  const showDialogue =
    Boolean(page.dialogueLine && page.dialogueLine.trim().length > 0) && progress > 0.62;
  const speaker = showDialogue
    ? characters.find((c) => c.id === page.dialogueCharacterId)?.name || ""
    : "";
  const activeText = showDialogue ? `“${page.dialogueLine.trim()}”` : page.narration.trim();
  if (!activeText) return;

  const base = Math.min(w, h);
  const mult = size === "sm" ? 0.031 : size === "lg" ? 0.042 : 0.036;
  const fontSize = Math.max(15, Math.round(base * mult));
  const maxChars = w < h ? Math.floor(28 / (mult / 0.036)) : Math.floor(58 / (mult / 0.036));
  const lines = wrapSubtitleLines(activeText, maxChars).slice(0, 4);
  const lineH = fontSize * 1.38;

  // Measured bottom gradient scrim for guaranteed legibility
  const scrimH = Math.max(h * 0.28, lines.length * lineH + fontSize * 3.2);
  const scrim = ctx.createLinearGradient(0, h - scrimH, 0, h);
  scrim.addColorStop(0, "rgba(10, 14, 24, 0)");
  scrim.addColorStop(0.45, "rgba(10, 14, 24, 0.56)");
  scrim.addColorStop(1, "rgba(10, 14, 24, 0.86)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, h - scrimH, w, scrimH);

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";

  const bottomMargin = Math.round(base * 0.055);
  const topLineY = h - bottomMargin - (lines.length - 1) * lineH;

  if (speaker) {
    ctx.font = `600 ${Math.round(fontSize * 0.72)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = "#fde68a";
    ctx.fillText(speaker, w / 2, topLineY - lineH * 0.92);
  }

  ctx.font = `500 ${fontSize}px "Fraunces", Georgia, serif`;
  ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = "#ffffff";
  lines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, topLineY + idx * lineH);
  });
  ctx.restore();
}

export function renderStoryPageFrame(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  page: StoryPage;
  characters: StoryCharacter[];
  localTimeSec: number;
  durationSec: number;
  globalTimeSec: number;
  mouthOpen?: number;
  isPlaying?: boolean;
  showSubtitles: boolean;
  subtitleSize: "sm" | "md" | "lg";
  pageNumber?: number;
  totalPages?: number;
}): void {
  const {
    ctx,
    width: w,
    height: h,
    page,
    characters,
    localTimeSec,
    durationSec,
    globalTimeSec,
    mouthOpen = 0,
    isPlaying = false,
    showSubtitles,
    subtitleSize,
    pageNumber,
    totalPages,
  } = params;

  const progress = Math.max(0, Math.min(1, localTimeSec / Math.max(0.1, durationSec)));

  // Smooth Ken Burns camera math
  let zoom = 1.05;
  let panX = 0;
  let panY = 0;
  if (page.cameraMotion === "zoom_in") {
    zoom = 1.02 + progress * 0.1;
  } else if (page.cameraMotion === "zoom_out") {
    zoom = 1.12 - progress * 0.1;
  } else if (page.cameraMotion === "pan_right") {
    zoom = 1.1;
    panX = (0.5 - progress) * (w * 0.06);
  } else if (page.cameraMotion === "pan_left") {
    zoom = 1.1;
    panX = (progress - 0.5) * (w * 0.06);
  } else {
    zoom = 1.06 + Math.sin(globalTimeSec * 0.45) * 0.025;
    panY = Math.sin(globalTimeSec * 0.35) * (h * 0.015);
  }

  const meta = BACKDROP_ASSETS[page.backdrop] ?? BACKDROP_ASSETS.lantern_forest;
  const imgUrl = page.customImageDataUrl || meta.imageUrl;
  const img = getCachedImage(imgUrl);

  if (img) {
    drawImageCover(ctx, img, w, h, zoom, panX, panY);
  } else {
    drawProceduralBackdrop(ctx, page.backdrop, w, h, globalTimeSec);
  }

  // Subtle mood color grading wash
  if (page.mood === "warm") {
    ctx.fillStyle = "rgba(251, 191, 36, 0.08)";
    ctx.fillRect(0, 0, w, h);
  } else if (page.mood === "mysterious") {
    ctx.fillStyle = "rgba(30, 58, 138, 0.12)";
    ctx.fillRect(0, 0, w, h);
  }

  // Soft animated weather behind characters
  drawWeatherParticles(ctx, page.weather, w, h, globalTimeSec);

  // Place 1 or 2 customizable 2D characters cleanly on the foreground stage
  const primaryChar = page.primaryCharacterId
    ? characters.find((c) => c.id === page.primaryCharacterId)
    : undefined;
  const secondaryChar =
    page.secondaryCharacterId && page.secondaryCharacterId !== page.primaryCharacterId
      ? characters.find((c) => c.id === page.secondaryCharacterId)
      : undefined;

  const isPortrait = h > w;
  const charScale = (Math.min(w, h) / 720) * (isPortrait ? 1.12 : 1.18);
  const groundY = showSubtitles ? h * 0.78 : h * 0.84;

  const isDialogueWindow =
    Boolean(page.dialogueLine?.trim()) && progress > 0.62;
  const primaryTalking = isPlaying
    ? isDialogueWindow
      ? page.dialogueCharacterId === primaryChar?.id
      : mouthOpen > 0.08 || progress < 0.62
    : false;
  const secondaryTalking = isPlaying && isDialogueWindow && page.dialogueCharacterId === secondaryChar?.id;

  const fallbackWave = isPlaying
    ? Math.abs(Math.sin(globalTimeSec * 9.5)) * 0.44 * Math.abs(Math.sin(globalTimeSec * 3.1))
    : 0;
  const speechMouth = mouthOpen > 0.01 ? mouthOpen : fallbackWave;

  if (primaryChar && secondaryChar) {
    const spread = isPortrait ? w * 0.24 : w * 0.19;
    drawStoryCharacter({
      ctx,
      character: primaryChar,
      x: w * 0.5 - spread + panX * 0.35,
      y: groundY,
      scale: charScale,
      timeSec: globalTimeSec,
      mood: page.mood,
      mouthOpen: primaryTalking ? speechMouth : 0,
      facing: 1,
      isTalking: primaryTalking && speechMouth > 0.1,
      seedOffset: 0,
    });
    drawStoryCharacter({
      ctx,
      character: secondaryChar,
      x: w * 0.5 + spread + panX * 0.35,
      y: groundY + 4,
      scale: charScale * 0.94,
      timeSec: globalTimeSec,
      mood: page.mood,
      mouthOpen: secondaryTalking ? speechMouth : 0,
      facing: -1,
      isTalking: secondaryTalking && speechMouth > 0.1,
      seedOffset: 2.3,
    });
  } else if (primaryChar || secondaryChar) {
    const solo = primaryChar || secondaryChar!;
    drawStoryCharacter({
      ctx,
      character: solo,
      x: w * 0.5 + panX * 0.35,
      y: groundY,
      scale: charScale * 1.06,
      timeSec: globalTimeSec,
      mood: page.mood,
      mouthOpen: speechMouth,
      facing: 1,
      isTalking: speechMouth > 0.12,
      seedOffset: 0.4,
    });
  }

  // Subtle chapter title & page number at top-left during first few seconds
  if (pageNumber && totalPages) {
    const labelAlpha = Math.min(1, localTimeSec / 0.4) * (localTimeSec < 4.2 ? 1 : Math.max(0.45, 1 - (localTimeSec - 4.2) / 1.5));
    const topPad = Math.round(Math.min(w, h) * 0.045);
    const small = Math.max(12, Math.round(Math.min(w, h) * 0.022));
    ctx.save();
    ctx.globalAlpha = labelAlpha;
    ctx.font = `500 ${small}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 8;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillText(`${pageNumber} / ${totalPages}  ·  ${page.title}`, topPad, topPad);
    ctx.restore();
  }

  if (showSubtitles) {
    drawSubtitleBlock(ctx, w, h, page, characters, subtitleSize, progress);
  }
}

export function renderStoryFrameAtTime(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  project: StorybookProject;
  segments: TimelineSegment[];
  timeSec: number;
  showSubtitles: boolean;
  mouthOpen?: number;
  isPlaying?: boolean;
}): void {
  const {
    ctx,
    width: w,
    height: h,
    project,
    segments,
    timeSec,
    showSubtitles,
    mouthOpen = 0,
    isPlaying = false,
  } = params;

  ctx.clearRect(0, 0, w, h);
  const { segment, localTimeSec } = findSegmentAtTime(segments, timeSec);
  if (!segment) {
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (segment.kind === "title") {
    const firstBackdrop = project.pages[0]?.backdrop ?? "lantern_forest";
    drawCoverCard(
      ctx,
      w,
      h,
      project.title,
      project.subtitle,
      project.author,
      firstBackdrop,
      localTimeSec,
      segment.durationSec,
      false,
    );
    return;
  }

  if (segment.kind === "end") {
    const lastBackdrop = project.pages[project.pages.length - 1]?.backdrop ?? "starry_observatory";
    drawCoverCard(
      ctx,
      w,
      h,
      project.title,
      "",
      project.author,
      lastBackdrop,
      localTimeSec,
      segment.durationSec,
      true,
    );
    return;
  }

  const page = project.pages[segment.pageIndex];
  if (!page) return;

  renderStoryPageFrame({
    ctx,
    width: w,
    height: h,
    page,
    characters: project.characters,
    localTimeSec,
    durationSec: segment.durationSec,
    globalTimeSec: timeSec,
    mouthOpen,
    isPlaying,
    showSubtitles,
    subtitleSize: project.subtitleSize,
    pageNumber: segment.pageIndex + 1,
    totalPages: project.pages.length,
  });

  // Gentle fade-in and fade-out at scene boundaries while playing
  if (isPlaying) {
    const fadeDur = 0.35;
    let edgeAlpha = 0;
    if (localTimeSec < fadeDur) {
      edgeAlpha = 1 - localTimeSec / fadeDur;
    } else if (segment.durationSec - localTimeSec < fadeDur) {
      edgeAlpha = 1 - (segment.durationSec - localTimeSec) / fadeDur;
    }
    if (edgeAlpha > 0.01) {
      ctx.fillStyle = `rgba(15, 23, 42, ${edgeAlpha * 0.55})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
}
