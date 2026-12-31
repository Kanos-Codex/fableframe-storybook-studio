import { BACKDROP_ASSETS } from "../data/presets";
import type {
  BackdropId,
  BookThemeConfig,
  CoverConfig,
  StoryCharacter,
  StoryPage,
  StorybookProject,
  WeatherEffect,
} from "../types";
import { findSegmentAtTime, type TimelineSegment, wrapSubtitleLines } from "../utils/storyEngine";
import { getCanvasFontStack, resolveBookTheme, resolveCoverConfig } from "../utils/themeUtils";
import { drawStoryCharacter } from "./drawCharacter";

const imageCache = new Map<string, HTMLImageElement | "loading" | "error">();
let cachedGrainCanvas: HTMLCanvasElement | null = null;

function getGrainCanvas(): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  if (cachedGrainCanvas) return cachedGrainCanvas;
  const c = document.createElement("canvas");
  c.width = 160;
  c.height = 160;
  const gctx = c.getContext("2d");
  if (!gctx) return null;
  const imgData = gctx.createImageData(c.width, c.height);
  let seed = 1337;
  for (let i = 0; i < imgData.data.length; i += 4) {
    seed = (1664525 * seed + 1013904223) >>> 0;
    const v = (seed >>> 24) & 0xff;
    imgData.data[i] = v;
    imgData.data[i + 1] = Math.max(0, v - 8);
    imgData.data[i + 2] = Math.max(0, v - 18);
    imgData.data[i + 3] = 28;
  }
  gctx.putImageData(imgData, 0, 0);
  cachedGrainCanvas = c;
  return c;
}

function applyThemeColorGrade(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: BookThemeConfig,
): void {
  if (theme.colorGrade === "warm_storybook") {
    ctx.fillStyle = "rgba(245, 158, 11, 0.1)";
    ctx.fillRect(0, 0, w, h);
  } else if (theme.colorGrade === "cool_moonlight") {
    ctx.fillStyle = "rgba(30, 58, 138, 0.16)";
    ctx.fillRect(0, 0, w, h);
  } else if (theme.colorGrade === "vintage_sepia") {
    ctx.fillStyle = "rgba(120, 74, 32, 0.22)";
    ctx.fillRect(0, 0, w, h);
  } else if (theme.colorGrade === "pastel_dream") {
    ctx.fillStyle = "rgba(244, 180, 210, 0.12)";
    ctx.fillRect(0, 0, w, h);
  } else if (theme.colorGrade === "crisp_ink") {
    ctx.fillStyle = "rgba(15, 23, 42, 0.12)";
    ctx.fillRect(0, 0, w, h);
  }
}

function applyThemeAtmosphereAndFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: BookThemeConfig,
): void {
  // Vignette
  if (theme.vignette > 0) {
    const strength = Math.min(0.85, (theme.vignette / 100) * 0.78);
    const vig = ctx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      Math.min(w, h) * 0.28,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.72,
    );
    vig.addColorStop(0, "rgba(10, 14, 24, 0)");
    vig.addColorStop(1, `rgba(10, 14, 24, ${strength})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  // Tactile paper grain overlay
  if (theme.paperGrain > 0) {
    const grain = getGrainCanvas();
    if (grain) {
      const pattern = ctx.createPattern(grain, "repeat");
      if (pattern) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.9, (theme.paperGrain / 60) * 0.85);
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
    }
  }

  // Decorative Frame Style
  const unit = Math.min(w, h);
  if (theme.frameStyle === "thin_hairline") {
    const pad = Math.round(unit * 0.032);
    ctx.save();
    ctx.strokeStyle = theme.frameColor;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = Math.max(1.5, unit * 0.0028);
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
    ctx.restore();
  } else if (theme.frameStyle === "double_bookplate") {
    const outer = Math.round(unit * 0.028);
    const inner = Math.round(unit * 0.042);
    ctx.save();
    ctx.strokeStyle = theme.frameColor;
    ctx.globalAlpha = 0.76;
    ctx.lineWidth = Math.max(1.5, unit * 0.003);
    ctx.strokeRect(outer, outer, w - outer * 2, h - outer * 2);
    ctx.globalAlpha = 0.48;
    ctx.lineWidth = Math.max(1, unit * 0.0018);
    ctx.strokeRect(inner, inner, w - inner * 2, h - inner * 2);
    ctx.restore();
  } else if (theme.frameStyle === "rounded_matte") {
    const pad = Math.round(unit * 0.028);
    ctx.save();
    ctx.strokeStyle = theme.frameColor;
    ctx.lineWidth = Math.max(6, unit * 0.022);
    ctx.beginPath();
    ctx.roundRect(pad * 0.4, pad * 0.4, w - pad * 0.8, h - pad * 0.8, Math.round(unit * 0.032));
    ctx.stroke();
    ctx.restore();
  } else if (theme.frameStyle === "film_letterbox") {
    const barH = Math.round(h * 0.09);
    ctx.fillStyle = theme.frameColor;
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);
  }
}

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
  if (project.cover) {
    if (project.cover.customImageDataUrl) urls.add(project.cover.customImageDataUrl);
    if (project.cover.endCustomImageDataUrl) urls.add(project.cover.endCustomImageDataUrl);
    const coverMeta = BACKDROP_ASSETS[project.cover.backdrop];
    if (coverMeta?.imageUrl) urls.add(coverMeta.imageUrl);
    if (project.cover.endBackdrop) {
      const endMeta = BACKDROP_ASSETS[project.cover.endBackdrop];
      if (endMeta?.imageUrl) urls.add(endMeta.imageUrl);
    }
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
  } else if (backdrop === "cherry_blossom") {
    // Soft low spring sun
    const sunGrad = ctx.createRadialGradient(w * 0.68, h * 0.34, 8, w * 0.68, h * 0.34, Math.min(w, h) * 0.24);
    sunGrad.addColorStop(0, "rgba(255, 250, 240, 0.92)");
    sunGrad.addColorStop(1, "rgba(255, 228, 238, 0)");
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(w * 0.68, h * 0.34, Math.min(w, h) * 0.24, 0, Math.PI * 2);
    ctx.fill();

    // Distant lavender hills
    ctx.fillStyle = "#b8a8c8";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.66);
    ctx.quadraticCurveTo(w * 0.25, h * 0.5, w * 0.55, h * 0.64);
    ctx.quadraticCurveTo(w * 0.8, h * 0.52, w, h * 0.62);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Rolling meadow + reflective stream
    ctx.fillStyle = meta.groundColor;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.quadraticCurveTo(w * 0.4, h * 0.64, w, h * 0.73);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(186, 224, 246, 0.68)";
    ctx.beginPath();
    ctx.moveTo(w * 0.32, h * 0.72);
    ctx.quadraticCurveTo(w * 0.48, h * 0.82, w * 0.76, h);
    ctx.lineTo(w * 0.52, h);
    ctx.quadraticCurveTo(w * 0.34, h * 0.82, w * 0.25, h * 0.72);
    ctx.closePath();
    ctx.fill();

    // Delicate arched wooden bridge
    ctx.strokeStyle = "#8c4a3c";
    ctx.lineWidth = Math.max(4, h * 0.015);
    ctx.beginPath();
    ctx.moveTo(w * 0.24, h * 0.75);
    ctx.quadraticCurveTo(w * 0.36, h * 0.68, w * 0.49, h * 0.76);
    ctx.stroke();

    // Sakura trunks & layered blossoms on left and right
    const drawSakuraCluster = (cx: number, cy: number, r: number) => {
      const shades = ["#fbcfe8", "#f9a8d4", "#f472b6", "#fce7f3"];
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = shades[i % shades.length];
        ctx.globalAlpha = 0.88;
        ctx.beginPath();
        ctx.arc(
          cx + Math.cos(i * 1.1) * r * 0.55,
          cy + Math.sin(i * 1.3) * r * 0.36,
          r * (0.48 + (i % 2) * 0.14),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    ctx.fillStyle = "#4b362f";
    ctx.fillRect(w * 0.05, h * 0.28, w * 0.036, h * 0.5);
    ctx.fillRect(w * 0.89, h * 0.22, w * 0.042, h * 0.55);

    ctx.strokeStyle = "#4b362f";
    ctx.lineWidth = Math.max(4, w * 0.011);
    ctx.beginPath();
    ctx.moveTo(w * 0.07, h * 0.36);
    ctx.quadraticCurveTo(w * 0.2, h * 0.22, w * 0.34, h * 0.18);
    ctx.moveTo(w * 0.91, h * 0.32);
    ctx.quadraticCurveTo(w * 0.76, h * 0.2, w * 0.64, h * 0.15);
    ctx.stroke();

    drawSakuraCluster(w * 0.08, h * 0.24, h * 0.13);
    drawSakuraCluster(w * 0.19, h * 0.18, h * 0.11);
    drawSakuraCluster(w * 0.31, h * 0.16, h * 0.095);
    drawSakuraCluster(w * 0.91, h * 0.21, h * 0.14);
    drawSakuraCluster(w * 0.78, h * 0.16, h * 0.11);
    drawSakuraCluster(w * 0.65, h * 0.14, h * 0.09);
  } else if (backdrop === "floating_islands") {
    // Cloud sea
    ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
    for (let i = 0; i < 8; i++) {
      const cx = ((w * i) / 7 + Math.sin(timeSec * 0.18 + i) * 18) % (w + 120) - 60;
      ctx.beginPath();
      ctx.ellipse(cx, h * (0.78 + (i % 3) * 0.05), w * 0.14, h * 0.075, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant floating island left
    const drawIsland = (cx: number, cy: number, iw: number, ih: number, hasHouse: boolean) => {
      // Rocky underside
      ctx.fillStyle = "#6c7a89";
      ctx.beginPath();
      ctx.moveTo(cx - iw * 0.5, cy);
      ctx.quadraticCurveTo(cx - iw * 0.18, cy + ih * 1.15, cx, cy + ih * 1.35);
      ctx.quadraticCurveTo(cx + iw * 0.24, cy + ih * 0.9, cx + iw * 0.5, cy);
      ctx.closePath();
      ctx.fill();

      // Grass top
      ctx.fillStyle = meta.groundColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy, iw * 0.52, ih * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tiny cottage
      if (hasHouse) {
        ctx.fillStyle = "#f8f4ec";
        ctx.fillRect(cx - iw * 0.1, cy - ih * 0.42, iw * 0.2, ih * 0.34);
        ctx.fillStyle = "#c2410c";
        ctx.beginPath();
        ctx.moveTo(cx - iw * 0.13, cy - ih * 0.4);
        ctx.lineTo(cx, cy - ih * 0.68);
        ctx.lineTo(cx + iw * 0.13, cy - ih * 0.4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fde047";
        ctx.fillRect(cx - iw * 0.03, cy - ih * 0.28, iw * 0.06, ih * 0.12);
      }
    };

    const bob1 = Math.sin(timeSec * 0.5) * 6;
    const bob2 = Math.sin(timeSec * 0.4 + 1.8) * 5;
    drawIsland(w * 0.2, h * 0.34 + bob1, w * 0.2, h * 0.12, false);
    drawIsland(w * 0.78, h * 0.29 + bob2, w * 0.24, h * 0.14, true);

    // Waterfall cascading off right island
    ctx.fillStyle = "rgba(186, 230, 253, 0.55)";
    ctx.fillRect(w * 0.75, h * 0.31 + bob2, w * 0.022, h * 0.52);

    // Main foreground sky terrace
    ctx.fillStyle = "#547c4b";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.74);
    ctx.quadraticCurveTo(w * 0.5, h * 0.65, w, h * 0.75);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  } else if (backdrop === "mushroom_glade") {
    // Misty canopy shafts
    ctx.fillStyle = "rgba(110, 231, 183, 0.09)";
    for (let i = 0; i < 3; i++) {
      const rx = w * (0.2 + i * 0.28);
      ctx.beginPath();
      ctx.moveTo(rx - 40, 0);
      ctx.lineTo(rx + 60, 0);
      ctx.lineTo(rx + 180, h);
      ctx.lineTo(rx - 100, h);
      ctx.closePath();
      ctx.fill();
    }

    // Back trees
    ctx.fillStyle = "#0e2124";
    for (let i = 0; i < 7; i++) {
      const tx = w * (0.04 + i * 0.16);
      ctx.fillRect(tx, 0, w * 0.045, h * 0.8);
    }

    // Mossy forest floor
    ctx.fillStyle = meta.groundColor;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.quadraticCurveTo(w * 0.35, h * 0.66, w * 0.7, h * 0.73);
    ctx.quadraticCurveTo(w * 0.88, h * 0.76, w, h * 0.7);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Giant storybook mushrooms
    const drawMushroom = (mx: number, my: number, capR: number, stemH: number, capColor: string) => {
      // Soft underglow
      const glow = ctx.createRadialGradient(mx, my - stemH * 0.7, 4, mx, my - stemH * 0.7, capR * 1.9);
      glow.addColorStop(0, "rgba(253, 224, 71, 0.22)");
      glow.addColorStop(1, "rgba(253, 224, 71, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my - stemH * 0.7, capR * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#e7e5d8";
      ctx.beginPath();
      ctx.roundRect(mx - capR * 0.22, my - stemH, capR * 0.44, stemH, 8);
      ctx.fill();

      ctx.fillStyle = capColor;
      ctx.beginPath();
      ctx.ellipse(mx, my - stemH, capR, capR * 0.52, 0, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "rgba(255, 251, 235, 0.88)";
      const spots = [
        { dx: -capR * 0.42, dy: -stemH - capR * 0.16, r: capR * 0.11 },
        { dx: capR * 0.08, dy: -stemH - capR * 0.3, r: capR * 0.13 },
        { dx: capR * 0.46, dy: -stemH - capR * 0.14, r: capR * 0.095 },
      ];
      for (const s of spots) {
        ctx.beginPath();
        ctx.arc(mx + s.dx, my + s.dy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    drawMushroom(w * 0.14, h * 0.82, h * 0.12, h * 0.25, "#e11d48");
    drawMushroom(w * 0.24, h * 0.8, h * 0.075, h * 0.14, "#f59e0b");
    drawMushroom(w * 0.84, h * 0.82, h * 0.14, h * 0.28, "#db2777");
    drawMushroom(w * 0.72, h * 0.79, h * 0.07, h * 0.13, "#14b8a6");
  } else if (backdrop === "autumn_orchard") {
    // Low harvest sun
    ctx.fillStyle = "#fde68a";
    ctx.beginPath();
    ctx.arc(w * 0.28, h * 0.4, Math.min(w, h) * 0.13, 0, Math.PI * 2);
    ctx.fill();

    // Rolling amber hills
    ctx.fillStyle = "#b46530";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.64);
    ctx.quadraticCurveTo(w * 0.35, h * 0.5, w * 0.68, h * 0.64);
    ctx.quadraticCurveTo(w * 0.86, h * 0.54, w, h * 0.62);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Foreground orchard slope
    ctx.fillStyle = meta.groundColor;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.74);
    ctx.quadraticCurveTo(w * 0.5, h * 0.68, w, h * 0.74);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Wooden fence posts
    ctx.fillStyle = "#5c3422";
    ctx.fillRect(0, h * 0.7, w, h * 0.012);
    ctx.fillRect(0, h * 0.735, w, h * 0.012);
    for (let x = w * 0.04; x < w; x += w * 0.12) {
      ctx.fillRect(x, h * 0.66, w * 0.014, h * 0.11);
    }

    // Autumn trees
    const drawAutumnTree = (tx: number, ty: number, r: number, c1: string, c2: string) => {
      ctx.fillStyle = "#4d2f1e";
      ctx.fillRect(tx - r * 0.12, ty - r * 0.9, r * 0.24, r * 1.15);
      ctx.fillStyle = c1;
      ctx.beginPath();
      ctx.arc(tx, ty - r * 1.1, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = c2;
      ctx.beginPath();
      ctx.arc(tx + r * 0.3, ty - r * 1.28, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    };
    drawAutumnTree(w * 0.12, h * 0.73, h * 0.16, "#c2410c", "#f59e0b");
    drawAutumnTree(w * 0.88, h * 0.74, h * 0.18, "#991b1b", "#ea580c");
    drawAutumnTree(w * 0.68, h * 0.69, h * 0.1, "#b45309", "#fbbf24");
  } else if (backdrop === "volcanic_canyon") {
    // Glowing dusk sun
    const dusk = ctx.createRadialGradient(w * 0.5, h * 0.52, 10, w * 0.5, h * 0.52, Math.min(w, h) * 0.3);
    dusk.addColorStop(0, "rgba(254, 240, 138, 0.9)");
    dusk.addColorStop(0.45, "rgba(251, 146, 60, 0.55)");
    dusk.addColorStop(1, "rgba(251, 146, 60, 0)");
    ctx.fillStyle = dusk;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.52, Math.min(w, h) * 0.3, 0, Math.PI * 2);
    ctx.fill();

    // Distant mesas
    ctx.fillStyle = "#5b2434";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.66);
    ctx.lineTo(w * 0.12, h * 0.42);
    ctx.lineTo(w * 0.28, h * 0.42);
    ctx.lineTo(w * 0.36, h * 0.64);
    ctx.lineTo(w * 0.62, h * 0.64);
    ctx.lineTo(w * 0.7, h * 0.38);
    ctx.lineTo(w * 0.9, h * 0.38);
    ctx.lineTo(w, h * 0.6);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Mid canyon ridge
    ctx.fillStyle = "#7c2d23";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.lineTo(w * 0.18, h * 0.56);
    ctx.lineTo(w * 0.34, h * 0.72);
    ctx.lineTo(w * 0.68, h * 0.72);
    ctx.lineTo(w * 0.84, h * 0.54);
    ctx.lineTo(w, h * 0.68);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Foreground ledge + warm amber river
    ctx.fillStyle = "#4d1a17";
    ctx.fillRect(0, h * 0.78, w, h * 0.22);
    ctx.fillStyle = "rgba(251, 146, 60, 0.5)";
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.84, w * 0.28, h * 0.032, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (backdrop === "crystal_cavern") {
    // Vaulted cavern arch silhouette
    ctx.fillStyle = "#0b1120";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, h * 0.7);
    ctx.quadraticCurveTo(w * 0.82, h * 0.14, w * 0.5, h * 0.1);
    ctx.quadraticCurveTo(w * 0.18, h * 0.14, 0, h * 0.7);
    ctx.closePath();
    ctx.fill();

    // Radiant cyan cavern aura
    const aura = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.45, w * 0.45);
    aura.addColorStop(0, "rgba(56, 189, 248, 0.28)");
    aura.addColorStop(1, "rgba(15, 23, 42, 0)");
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, w, h);

    // Shimmering floor + reflection pool
    ctx.fillStyle = meta.groundColor;
    ctx.fillRect(0, h * 0.74, w, h * 0.26);
    ctx.fillStyle = "rgba(56, 189, 248, 0.2)";
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.84, w * 0.34, h * 0.06, 0, 0, Math.PI * 2);
    ctx.fill();

    // Faceted crystal clusters
    const drawCrystal = (cx: number, cy: number, cw: number, ch: number, angle: number, color: string) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-cw * 0.5, 0);
      ctx.lineTo(0, -ch);
      ctx.lineTo(cw * 0.5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(255, 255, 255, 0.32)";
      ctx.beginPath();
      ctx.moveTo(0, -ch);
      ctx.lineTo(cw * 0.5, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    drawCrystal(w * 0.12, h * 0.82, w * 0.055, h * 0.28, -0.18, "#0ea5e9");
    drawCrystal(w * 0.18, h * 0.84, w * 0.042, h * 0.2, 0.2, "#818cf8");
    drawCrystal(w * 0.88, h * 0.82, w * 0.06, h * 0.3, 0.16, "#38bdf8");
    drawCrystal(w * 0.8, h * 0.84, w * 0.04, h * 0.18, -0.22, "#c084fc");
    drawCrystal(w * 0.5, h * 0.11, w * 0.036, h * 0.12, Math.PI, "#7dd3fc");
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
  intensity = 1,
): void {
  if (weather === "none") return;
  ctx.save();
  const baseCount = weather === "rain" ? 48 : weather === "stars" ? 36 : 26;
  const count = Math.max(6, Math.round(baseCount * intensity));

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

function drawCoverCharacters(
  ctx: CanvasRenderingContext2D,
  characters: StoryCharacter[],
  centerX: number,
  groundY: number,
  spread: number,
  scale: number,
  timeSec: number,
): void {
  const first = characters[0];
  const second = characters[1];
  if (!first) return;
  if (second) {
    drawStoryCharacter({
      ctx,
      character: first,
      x: centerX - spread,
      y: groundY,
      scale,
      timeSec,
      mood: "joyful",
      mouthOpen: 0,
      facing: 1,
      isTalking: false,
      seedOffset: 0.2,
    });
    drawStoryCharacter({
      ctx,
      character: second,
      x: centerX + spread,
      y: groundY + 4,
      scale: scale * 0.94,
      timeSec,
      mood: "curious",
      mouthOpen: 0,
      facing: -1,
      isTalking: false,
      seedOffset: 2.1,
    });
  } else {
    drawStoryCharacter({
      ctx,
      character: first,
      x: centerX,
      y: groundY,
      scale: scale * 1.06,
      timeSec,
      mood: "joyful",
      mouthOpen: 0,
      facing: 1,
      isTalking: false,
      seedOffset: 0.3,
    });
  }
}

function drawPaperGrainOnly(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  paperGrain: number,
): void {
  if (paperGrain <= 0) return;
  const grain = getGrainCanvas();
  if (!grain) return;
  const pattern = ctx.createPattern(grain, "repeat");
  if (!pattern) return;
  ctx.save();
  ctx.globalAlpha = Math.min(0.85, (paperGrain / 60) * 0.8);
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawCoverCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  title: string,
  subtitle: string,
  author: string,
  localTime: number,
  duration: number,
  isEnd: boolean,
  theme: BookThemeConfig,
  cover: CoverConfig,
  characters: StoryCharacter[],
  isPlaying = false,
): void {
  const backdropId = isEnd ? cover.endBackdrop || cover.backdrop : cover.backdrop;
  const customUrl = isEnd ? cover.endCustomImageDataUrl : cover.customImageDataUrl;
  const meta = BACKDROP_ASSETS[backdropId] ?? BACKDROP_ASSETS.lantern_forest;
  const img = getCachedImage(customUrl || meta.imageUrl);
  const fade = isPlaying ? Math.min(1, localTime / 0.45) : 1;
  const outFade = isPlaying ? Math.min(1, (duration - localTime) / 0.4) : 1;
  const alpha = isPlaying ? Math.max(0.2, Math.min(fade, outFade)) : 1;
  const displayFont = getCanvasFontStack(theme.fontFamily);
  const scaleUnit = Math.min(w, h);
  const scrimBase = Math.max(0, Math.min(0.88, cover.scrimOpacity / 100));
  const frameColor = theme.frameColor || "#f8fafc";
  const textColor = theme.subtitleColor || "#ffffff";
  const eyebrow = cover.badgeText.trim() || author || "Fableframe Storybook";

  const drawCoverArt = (zoomBoost = 1, dx = 0, dy = 0) => {
    if (img) {
      drawImageCover(
        ctx,
        img,
        w,
        h,
        (1.04 + (localTime / Math.max(1, duration)) * 0.04) * zoomBoost,
        dx,
        dy,
      );
    } else {
      drawProceduralBackdrop(ctx, backdropId, w, h, localTime);
    }
    applyThemeColorGrade(ctx, w, h, theme);
  };

  // End Card stays calm, classic, and symmetrical with customizable copy & backdrop
  if (isEnd) {
    drawCoverArt();
    const scrim = ctx.createLinearGradient(0, 0, 0, h);
    scrim.addColorStop(0, `rgba(15, 23, 42, ${Math.min(0.9, scrimBase * 0.9)})`);
    scrim.addColorStop(0.5, `rgba(15, 23, 42, ${Math.min(0.92, scrimBase * 1.05)})`);
    scrim.addColorStop(1, `rgba(15, 23, 42, ${Math.min(0.94, scrimBase * 1.18)})`);
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);

    drawPaperGrainOnly(ctx, w, h, theme.paperGrain);

    const pad = Math.round(scaleUnit * 0.06);
    ctx.save();
    ctx.globalAlpha = 0.52 * alpha;
    ctx.strokeStyle = frameColor;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = "#fde68a";
    ctx.font = `500 ${Math.round(scaleUnit * 0.032)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(title, w / 2, h * 0.39);

    ctx.fillStyle = textColor;
    const endPx = Math.round(scaleUnit * 0.105);
    ctx.font = `600 ${endPx}px ${displayFont}`;
    const endLines = wrapSubtitleLines(cover.endTitle || "The End", w < h ? 16 : 24).slice(0, 2);
    endLines.forEach((line, idx) => {
      ctx.fillText(line, w / 2, h * 0.51 + (idx - (endLines.length - 1) / 2) * endPx * 1.12);
    });

    const closingLine = cover.endSubtitle.trim() || `Created with ${author || "Fableframe"}`;
    ctx.fillStyle = "rgba(241, 245, 249, 0.88)";
    ctx.font = `400 ${Math.round(scaleUnit * 0.029)}px "Plus Jakarta Sans", sans-serif`;
    const subLines = wrapSubtitleLines(closingLine, w < h ? 28 : 48).slice(0, 2);
    subLines.forEach((sl, idx) => {
      ctx.fillText(sl, w / 2, h * 0.65 + idx * scaleUnit * 0.044);
    });
    ctx.restore();
    return;
  }

  // Title Card Layout 1: Framed Poster (archival cream matte with inset artwork)
  if (cover.layout === "framed_poster") {
    ctx.fillStyle = "#F5F2EB";
    ctx.fillRect(0, 0, w, h);

    const mx = Math.round(scaleUnit * 0.058);
    const my = Math.round(scaleUnit * 0.052);
    const artW = w - mx * 2;
    const artH = Math.round(h * 0.61);

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(mx, my, artW, artH, 12);
    ctx.clip();
    drawCoverArt(1.04, 0, 0);
    if (scrimBase > 0) {
      ctx.fillStyle = `rgba(15, 23, 42, ${Math.max(0, scrimBase * 0.28)})`;
      ctx.fillRect(mx, my, artW, artH);
    }
    if (cover.showCharacters && characters.length > 0) {
      drawCoverCharacters(
        ctx,
        characters,
        mx + artW * 0.5,
        my + artH * 0.94,
        w < h ? artW * 0.24 : artW * 0.16,
        (scaleUnit / 720) * 0.95,
        localTime,
      );
    }
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = frameColor === "#F8FAFC" || frameColor === "#f8fafc" ? "#1E293B" : frameColor;
    ctx.lineWidth = Math.max(1.8, scaleUnit * 0.003);
    ctx.beginPath();
    ctx.roundRect(mx, my, artW, artH, 12);
    ctx.stroke();
    ctx.restore();

    drawPaperGrainOnly(ctx, w, h, theme.paperGrain);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = "#1D4ED8";
    ctx.font = `600 ${Math.round(scaleUnit * 0.025)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(eyebrow.toUpperCase(), w / 2, my + artH + h * 0.068);

    const titlePx = Math.round(scaleUnit * 0.064);
    ctx.font = `600 ${titlePx}px ${displayFont}`;
    ctx.fillStyle = "#111827";
    const lines = wrapSubtitleLines(title, w < h ? 20 : 32).slice(0, 2);
    const titleCenterY = my + artH + h * 0.145;
    lines.forEach((line, idx) => {
      ctx.fillText(line, w / 2, titleCenterY + (idx - (lines.length - 1) / 2) * titlePx * 1.12);
    });

    if (subtitle) {
      ctx.fillStyle = "#4B5563";
      ctx.font = `400 ${Math.round(scaleUnit * 0.027)}px "Plus Jakarta Sans", sans-serif`;
      const subLines = wrapSubtitleLines(subtitle, w < h ? 32 : 56).slice(0, 2);
      const subY = titleCenterY + lines.length * titlePx * 0.62 + scaleUnit * 0.022;
      subLines.forEach((sl, idx) => {
        ctx.fillText(sl, w / 2, subY + idx * scaleUnit * 0.036);
      });
    }
    ctx.restore();
    return;
  }

  // Title Card Layout 2: Split Editorial Book Cover
  if (cover.layout === "split_cover") {
    const splitX = Math.round(w * (w < h ? 0.5 : 0.48));

    // Left editorial cloth panel
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, splitX, h);
    applyThemeColorGrade(ctx, splitX, h, theme);

    // Right vivid artwork panel
    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, w - splitX, h);
    ctx.clip();
    drawCoverArt(1.12, splitX * 0.35, 0);
    if (scrimBase > 0) {
      ctx.fillStyle = `rgba(15, 23, 42, ${Math.max(0, scrimBase * 0.28)})`;
      ctx.fillRect(splitX, 0, w - splitX, h);
    }
    if (cover.showCharacters && characters.length > 0) {
      const panelW = w - splitX;
      drawCoverCharacters(
        ctx,
        characters,
        splitX + panelW * 0.5,
        h * 0.84,
        panelW * 0.24,
        (scaleUnit / 720) * (w < h ? 0.82 : 1.05),
        localTime,
      );
    }
    ctx.restore();

    // Accent spine rule
    ctx.fillStyle = frameColor;
    ctx.fillRect(splitX - 2, 0, 3, h);

    // Inner hairline on left panel
    const pad = Math.round(scaleUnit * 0.055);
    ctx.save();
    ctx.globalAlpha = 0.45 * alpha;
    ctx.strokeStyle = frameColor;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(pad, pad, splitX - pad * 2, h - pad * 2);
    ctx.restore();

    drawPaperGrainOnly(ctx, w, h, theme.paperGrain);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const textX = pad * 1.65;
    const textMaxChars = w < h ? 13 : 18;

    ctx.fillStyle = "#fde68a";
    ctx.font = `600 ${Math.round(scaleUnit * 0.024)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(eyebrow.toUpperCase(), textX, h * 0.24);

    const titlePx = Math.round(scaleUnit * 0.068);
    ctx.font = `600 ${titlePx}px ${displayFont}`;
    ctx.fillStyle = textColor;
    const lines = wrapSubtitleLines(title, textMaxChars).slice(0, 3);
    const startY = h * 0.45 - ((lines.length - 1) * titlePx * 1.12) / 2;
    lines.forEach((line, idx) => {
      ctx.fillText(line, textX, startY + idx * titlePx * 1.12);
    });

    if (subtitle) {
      ctx.fillStyle = "rgba(241, 245, 249, 0.84)";
      ctx.font = `400 ${Math.round(scaleUnit * 0.026)}px "Plus Jakarta Sans", sans-serif`;
      const subLines = wrapSubtitleLines(subtitle, w < h ? 18 : 28).slice(0, 3);
      subLines.forEach((sl, idx) => {
        ctx.fillText(sl, textX, h * 0.67 + idx * scaleUnit * 0.038);
      });
    }

    if (author && cover.badgeText.trim()) {
      ctx.fillStyle = "rgba(226, 232, 240, 0.72)";
      ctx.font = `500 ${Math.round(scaleUnit * 0.023)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(author, textX, h * 0.84);
    }
    ctx.restore();
    return;
  }

  // Title Card Layout 3: Bottom Banner (panoramic artwork with grounded title band)
  if (cover.layout === "bottom_banner") {
    drawCoverArt();
    if (cover.showCharacters && characters.length > 0) {
      drawCoverCharacters(
        ctx,
        characters,
        w * 0.5,
        h * 0.61,
        w < h ? w * 0.24 : w * 0.19,
        (scaleUnit / 720) * 0.96,
        localTime,
      );
    }
    const scrim = ctx.createLinearGradient(0, h * 0.42, 0, h);
    scrim.addColorStop(0, "rgba(15, 23, 42, 0)");
    scrim.addColorStop(0.45, `rgba(15, 23, 42, ${Math.min(0.92, Math.max(0.62, scrimBase * 1.05))})`);
    scrim.addColorStop(1, `rgba(15, 23, 42, ${Math.min(0.96, Math.max(0.76, scrimBase * 1.32))})`);
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);

    drawPaperGrainOnly(ctx, w, h, theme.paperGrain);

    const pad = Math.round(scaleUnit * 0.05);
    ctx.save();
    ctx.globalAlpha = 0.42 * alpha;
    ctx.strokeStyle = frameColor;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";

    const bottomPad = h * 0.09;
    const subLines = subtitle ? wrapSubtitleLines(subtitle, w < h ? 30 : 54).slice(0, 2) : [];
    const subLineH = scaleUnit * 0.04;
    if (subLines.length > 0) {
      ctx.fillStyle = "rgba(241, 245, 249, 0.9)";
      ctx.font = `400 ${Math.round(scaleUnit * 0.029)}px "Plus Jakarta Sans", sans-serif`;
      subLines.forEach((sl, idx) => {
        ctx.fillText(sl, w / 2, h - bottomPad - (subLines.length - 1 - idx) * subLineH);
      });
    }

    const titlePx = Math.round(scaleUnit * 0.072);
    const titleBaseY = h - bottomPad - subLines.length * subLineH - scaleUnit * 0.028;
    ctx.font = `600 ${titlePx}px ${displayFont}`;
    ctx.fillStyle = textColor;
    const lines = wrapSubtitleLines(title, w < h ? 18 : 30).slice(0, 2);
    lines.forEach((line, idx) => {
      ctx.fillText(line, w / 2, titleBaseY - (lines.length - 1 - idx) * titlePx * 1.1);
    });

    ctx.fillStyle = "#fde68a";
    ctx.font = `600 ${Math.round(scaleUnit * 0.025)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(
      eyebrow.toUpperCase(),
      w / 2,
      titleBaseY - lines.length * titlePx * 1.1 - scaleUnit * 0.015,
    );
    ctx.restore();
    return;
  }

  // Title Card Layout 4: Classic Centered Bookplate
  drawCoverArt();
  const scrim = ctx.createLinearGradient(0, 0, 0, h);
  scrim.addColorStop(0, `rgba(15, 23, 42, ${Math.min(0.9, scrimBase * 0.85)})`);
  scrim.addColorStop(0.5, `rgba(15, 23, 42, ${Math.min(0.92, scrimBase * 1.0)})`);
  scrim.addColorStop(1, `rgba(15, 23, 42, ${Math.min(0.94, scrimBase * 1.18)})`);
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, w, h);

  if (cover.showCharacters && characters.length > 0) {
    ctx.save();
    ctx.globalAlpha = 0.92 * alpha;
    drawCoverCharacters(
      ctx,
      characters,
      w * 0.5,
      h * 0.86,
      w < h ? w * 0.28 : w * 0.34,
      (scaleUnit / 720) * 0.96,
      localTime,
    );
    ctx.restore();
  }

  drawPaperGrainOnly(ctx, w, h, theme.paperGrain);

  const pad = Math.round(scaleUnit * 0.06);
  ctx.save();
  ctx.globalAlpha = 0.5 * alpha;
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = "#fde68a";
  ctx.font = `600 ${Math.round(scaleUnit * 0.026)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(eyebrow.toUpperCase(), w / 2, h * 0.29);

  const titleFontPx = Math.round(scaleUnit * 0.082);
  ctx.font = `600 ${titleFontPx}px ${displayFont}`;
  ctx.fillStyle = textColor;
  const maxChars = w < h ? 18 : 28;
  const lines = wrapSubtitleLines(title, maxChars).slice(0, 3);
  const lineHeight = titleFontPx * 1.15;
  const startY = h * 0.45 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, startY + idx * lineHeight);
  });

  if (subtitle) {
    ctx.fillStyle = "rgba(241, 245, 249, 0.9)";
    ctx.font = `400 ${Math.round(scaleUnit * 0.032)}px "Plus Jakarta Sans", sans-serif`;
    const subLines = wrapSubtitleLines(subtitle, w < h ? 30 : 48).slice(0, 2);
    subLines.forEach((sl, idx) => {
      ctx.fillText(sl, w / 2, h * 0.65 + idx * scaleUnit * 0.044);
    });
  }

  if (author && cover.badgeText.trim()) {
    ctx.fillStyle = "rgba(226, 232, 240, 0.78)";
    ctx.font = `500 ${Math.round(scaleUnit * 0.024)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(author, w / 2, h * 0.8);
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
  theme: BookThemeConfig,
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
  const bottomMargin = Math.round(base * (theme.frameStyle === "film_letterbox" ? 0.035 : 0.055));
  const topLineY = h - bottomMargin - (lines.length - 1) * lineH;
  const fontStack = getCanvasFontStack(theme.fontFamily);

  if (theme.subtitleStyle === "band") {
    const bandTop = topLineY - fontSize * (speaker ? 2.15 : 1.32);
    ctx.fillStyle = "rgba(15, 23, 42, 0.84)";
    ctx.fillRect(0, bandTop, w, h - bandTop);
  } else if (theme.subtitleStyle === "box") {
    ctx.save();
    ctx.font = `500 ${fontSize}px ${fontStack}`;
    const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width), fontSize * 6);
    const padX = Math.round(fontSize * 1.1);
    const boxW = Math.min(w * 0.9, maxLineW + padX * 2);
    const boxTop = topLineY - fontSize * (speaker ? 2.05 : 1.2);
    const boxH = h - bottomMargin + fontSize * 0.42 - boxTop;
    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.beginPath();
    ctx.roundRect((w - boxW) / 2, boxTop, boxW, boxH, Math.round(fontSize * 0.45));
    ctx.fill();
    ctx.restore();
  } else if (theme.subtitleStyle === "scrim") {
    const scrimH = Math.max(h * 0.28, lines.length * lineH + fontSize * 3.2);
    const scrim = ctx.createLinearGradient(0, h - scrimH, 0, h);
    scrim.addColorStop(0, "rgba(10, 14, 24, 0)");
    scrim.addColorStop(0.45, "rgba(10, 14, 24, 0.56)");
    scrim.addColorStop(1, "rgba(10, 14, 24, 0.86)");
    ctx.fillStyle = scrim;
    ctx.fillRect(0, h - scrimH, w, scrimH);
  }

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";

  if (speaker) {
    ctx.font = `600 ${Math.round(fontSize * 0.72)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = "#fde68a";
    ctx.fillText(speaker, w / 2, topLineY - lineH * 0.92);
  }

  ctx.font = `500 ${fontSize}px ${fontStack}`;
  if (theme.subtitleStyle === "outline") {
    ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.16));
    ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
    ctx.lineJoin = "round";
  } else {
    ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 2;
  }
  ctx.fillStyle = theme.subtitleColor || "#ffffff";
  lines.forEach((line, idx) => {
    if (theme.subtitleStyle === "outline") {
      ctx.strokeText(line, w / 2, topLineY + idx * lineH);
    }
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
  theme?: BookThemeConfig;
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
  const theme = resolveBookTheme(params.theme);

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
  const sceneType = page.sceneType ?? "classic";

  const drawBackdropBase = (extraZoom = 1, dx = 0, dy = 0) => {
    if (img) {
      drawImageCover(ctx, img, w, h, zoom * extraZoom, panX + dx, panY + dy);
    } else {
      drawProceduralBackdrop(ctx, page.backdrop, w, h, globalTimeSec);
    }
    if (page.mood === "warm") {
      ctx.fillStyle = "rgba(251, 191, 36, 0.08)";
      ctx.fillRect(0, 0, w, h);
    } else if (page.mood === "mysterious") {
      ctx.fillStyle = "rgba(30, 58, 138, 0.14)";
      ctx.fillRect(0, 0, w, h);
    }
    applyThemeColorGrade(ctx, w, h, theme);
  };

  // Place 1 or 2 customizable 2D characters cleanly on the foreground stage
  const primaryChar = page.primaryCharacterId
    ? characters.find((c) => c.id === page.primaryCharacterId)
    : undefined;
  const secondaryChar =
    page.secondaryCharacterId && page.secondaryCharacterId !== page.primaryCharacterId
      ? characters.find((c) => c.id === page.secondaryCharacterId)
      : undefined;

  const isPortrait = h > w;
  const charScale = (Math.min(w, h) / 720) * (isPortrait ? 1.12 : 1.18) * theme.characterScale;
  const groundY = (showSubtitles ? h * 0.78 : h * 0.84) + (theme.characterOffsetY * h) / 720;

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

  const drawCastStandard = (scaleMul = 1, yOffset = 0, spreadMul = 1) => {
    if (primaryChar && secondaryChar) {
      const spread = (isPortrait ? w * 0.24 : w * 0.19) * spreadMul;
      drawStoryCharacter({
        ctx,
        character: primaryChar,
        x: w * 0.5 - spread + panX * 0.35,
        y: groundY + yOffset,
        scale: charScale * scaleMul,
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
        y: groundY + 4 + yOffset,
        scale: charScale * 0.94 * scaleMul,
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
        y: groundY + yOffset,
        scale: charScale * 1.06 * scaleMul,
        timeSec: globalTimeSec,
        mood: page.mood,
        mouthOpen: primaryTalking ? speechMouth : 0,
        facing: 1,
        isTalking: primaryTalking && speechMouth > 0.12,
        seedOffset: 0.4,
      });
    }
  };

  if (sceneType === "vignette") {
    // Archival warm paper margin with rounded arch artwork window
    ctx.fillStyle = "#F5F2EB";
    ctx.fillRect(0, 0, w, h);

    const mx = w * 0.12;
    const my = h * 0.065;
    const aw = w - mx * 2;
    const ah = showSubtitles ? h * 0.66 : h * 0.8;
    const archR = Math.min(aw * 0.42, ah * 0.48);

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(mx, my, aw, ah, [archR, archR, 14, 14]);
    ctx.clip();
    drawBackdropBase(1.06, 0, 0);
    drawWeatherParticles(ctx, page.weather, w, h, globalTimeSec, theme.weatherIntensity);
    drawCastStandard(0.84, -h * 0.08, 0.9);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = Math.max(1.5, Math.min(w, h) * 0.003);
    ctx.beginPath();
    ctx.roundRect(mx - 6, my - 6, aw + 12, ah + 12, [archR + 6, archR + 6, 18, 18]);
    ctx.stroke();
    ctx.restore();

    if (showSubtitles) {
      const capY = my + ah + h * 0.04;
      const base = Math.min(w, h);
      const fontSize = Math.max(14, Math.round(base * (subtitleSize === "sm" ? 0.028 : subtitleSize === "lg" ? 0.036 : 0.031)));
      const showDialogue = Boolean(page.dialogueLine?.trim()) && progress > 0.62;
      const caption = showDialogue ? `“${page.dialogueLine.trim()}”` : page.narration.trim();
      const lines = wrapSubtitleLines(caption, 72).slice(0, 3);
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.font = `500 ${fontSize}px ${getCanvasFontStack(theme.fontFamily)}`;
      ctx.fillStyle = "#1E293B";
      lines.forEach((line, idx) => {
        ctx.fillText(line, w / 2, capY + idx * fontSize * 1.32);
      });
      ctx.restore();
    }
    return;
  }

  if (sceneType === "comic_panels") {
    // Two-panel graphic novel spread on warm paper gutters
    ctx.fillStyle = "#F4F1EA";
    ctx.fillRect(0, 0, w, h);

    const pad = Math.round(Math.min(w, h) * 0.035);
    const gutter = Math.round(Math.min(w, h) * 0.024);
    const panelH = showSubtitles ? h * 0.67 : h - pad * 2;
    const leftW = Math.round((w - pad * 2 - gutter) * 0.56);
    const rightX = pad + leftW + gutter;
    const rightW = w - pad * 2 - gutter - leftW;

    // Left panel: establishing wide shot
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pad, pad, leftW, panelH, 10);
    ctx.clip();
    drawBackdropBase(1.04, -w * 0.05, 0);
    drawWeatherParticles(ctx, page.weather, w, h, globalTimeSec, theme.weatherIntensity);
    if (primaryChar) {
      drawStoryCharacter({
        ctx,
        character: primaryChar,
        x: pad + leftW * 0.48,
        y: pad + panelH * 0.92,
        scale: charScale * 0.85,
        timeSec: globalTimeSec,
        mood: page.mood,
        mouthOpen: primaryTalking ? speechMouth : 0,
        facing: 1,
        isTalking: primaryTalking && speechMouth > 0.1,
        seedOffset: 0.2,
      });
    }
    ctx.restore();

    // Right panel: close-up reaction / second character
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(rightX, pad, rightW, panelH, 10);
    ctx.clip();
    drawBackdropBase(1.22, w * 0.12, -h * 0.04);
    ctx.fillStyle = "rgba(15, 23, 42, 0.18)";
    ctx.fillRect(rightX, pad, rightW, panelH);
    const rightChar = secondaryChar ?? primaryChar;
    if (rightChar) {
      drawStoryCharacter({
        ctx,
        character: rightChar,
        x: rightX + rightW * 0.52,
        y: pad + panelH * 1.18,
        scale: charScale * 1.32,
        timeSec: globalTimeSec,
        mood: page.dialogueLine ? "curious" : page.mood,
        mouthOpen: (secondaryChar ? secondaryTalking : primaryTalking) ? speechMouth : 0,
        facing: -1,
        isTalking: (secondaryChar ? secondaryTalking : primaryTalking) && speechMouth > 0.1,
        seedOffset: 1.9,
      });
    }
    ctx.restore();

    // Clean ink borders around panels
    ctx.save();
    ctx.strokeStyle = "#1E293B";
    ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.004);
    ctx.beginPath();
    ctx.roundRect(pad, pad, leftW, panelH, 10);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(rightX, pad, rightW, panelH, 10);
    ctx.stroke();
    ctx.restore();

    if (showSubtitles) {
      const capY = pad + panelH + h * 0.038;
      const base = Math.min(w, h);
      const fontSize = Math.max(14, Math.round(base * (subtitleSize === "sm" ? 0.028 : subtitleSize === "lg" ? 0.036 : 0.031)));
      const showDialogue = Boolean(page.dialogueLine?.trim()) && progress > 0.62;
      const caption = showDialogue ? `“${page.dialogueLine.trim()}”` : page.narration.trim();
      const lines = wrapSubtitleLines(caption, 72).slice(0, 3);
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.font = `500 ${fontSize}px ${getCanvasFontStack(theme.fontFamily)}`;
      ctx.fillStyle = "#1E293B";
      lines.forEach((line, idx) => {
        ctx.fillText(line, w / 2, capY + idx * fontSize * 1.32);
      });
      ctx.restore();
    }
    return;
  }

  // Standard full-bleed canvas scenes
  if (sceneType === "close_up") {
    drawBackdropBase(1.26, 0, -h * 0.04);
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.18, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
    vig.addColorStop(0, "rgba(15, 23, 42, 0)");
    vig.addColorStop(1, "rgba(15, 23, 42, 0.48)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
    drawWeatherParticles(ctx, page.weather, w, h, globalTimeSec, theme.weatherIntensity);
    const lead = primaryChar ?? secondaryChar;
    if (lead) {
      drawStoryCharacter({
        ctx,
        character: lead,
        x: w * 0.5 + panX * 0.25,
        y: h * 1.12,
        scale: charScale * 1.72,
        timeSec: globalTimeSec,
        mood: page.mood,
        mouthOpen: primaryTalking ? speechMouth : 0,
        facing: 1,
        isTalking: primaryTalking && speechMouth > 0.1,
        seedOffset: 0.3,
      });
    }
  } else if (sceneType === "split_dialogue") {
    drawBackdropBase(1.06, 0, 0);
    // Diagonal atmospheric contrast split between speakers
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(w * 0.54, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, h);
    ctx.lineTo(w * 0.46, h);
    ctx.closePath();
    ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.004);
    ctx.beginPath();
    ctx.moveTo(w * 0.54, 0);
    ctx.lineTo(w * 0.46, h);
    ctx.stroke();
    ctx.restore();
    drawWeatherParticles(ctx, page.weather, w, h, globalTimeSec, theme.weatherIntensity);
    drawCastStandard(1.02, 0, 1.38);
  } else if (sceneType === "spotlight") {
    drawBackdropBase(1.05, 0, 0);
    drawWeatherParticles(ctx, page.weather, w, h, globalTimeSec, theme.weatherIntensity);
    // Dramatic darkened surround
    ctx.fillStyle = "rgba(10, 14, 24, 0.52)";
    ctx.fillRect(0, 0, w, h);

    // Warm theatrical spotlight beam
    const focusX =
      primaryChar && secondaryChar
        ? isDialogueWindow && page.dialogueCharacterId === secondaryChar.id
          ? w * 0.69
          : w * 0.31
        : w * 0.5;
    const beam = ctx.createRadialGradient(focusX, h * 0.56, Math.min(w, h) * 0.05, focusX, h * 0.56, Math.min(w, h) * 0.44);
    beam.addColorStop(0, "rgba(254, 243, 199, 0.44)");
    beam.addColorStop(0.55, "rgba(251, 191, 36, 0.14)");
    beam.addColorStop(1, "rgba(15, 23, 42, 0)");
    ctx.fillStyle = beam;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.fillStyle = "rgba(254, 243, 199, 0.08)";
    ctx.beginPath();
    ctx.moveTo(focusX - w * 0.06, 0);
    ctx.lineTo(focusX + w * 0.06, 0);
    ctx.lineTo(focusX + w * 0.25, h);
    ctx.lineTo(focusX - w * 0.25, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    drawCastStandard(1.02, 0, 1.04);
  } else if (sceneType === "title_chapter") {
    drawBackdropBase(1.08, 0, 0);
    drawWeatherParticles(ctx, page.weather, w, h, globalTimeSec, theme.weatherIntensity);
    const scrim = ctx.createLinearGradient(0, 0, 0, h);
    scrim.addColorStop(0, "rgba(15, 23, 42, 0.52)");
    scrim.addColorStop(0.5, "rgba(15, 23, 42, 0.64)");
    scrim.addColorStop(1, "rgba(15, 23, 42, 0.72)");
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);

    const pad = Math.round(Math.min(w, h) * 0.055);
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.44)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const unit = Math.min(w, h);
    ctx.fillStyle = "#fde68a";
    ctx.font = `600 ${Math.round(unit * 0.032)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(
      pageNumber ? `Chapter ${pageNumber}` : "Chapter",
      w / 2,
      h * 0.34,
    );

    ctx.fillStyle = "#ffffff";
    const titlePx = Math.round(unit * 0.072);
    ctx.font = `600 ${titlePx}px ${getCanvasFontStack(theme.fontFamily)}`;
    const lines = wrapSubtitleLines(page.title, 26).slice(0, 2);
    lines.forEach((line, idx) => {
      ctx.fillText(line, w / 2, h * 0.48 + (idx - (lines.length - 1) / 2) * titlePx * 1.16);
    });
    ctx.restore();
  } else if (sceneType === "panorama") {
    drawBackdropBase(1.12, panX * 1.4, 0);
    drawWeatherParticles(ctx, page.weather, w, h, globalTimeSec, theme.weatherIntensity);
    drawCastStandard(0.76, -h * 0.08, 1.32);

    // Cinematic 2.39:1 letterbox bars
    const barH = Math.round(h * 0.13);
    ctx.fillStyle = "#0B0F19";
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);
  } else {
    // Classic full spread
    drawBackdropBase(1, 0, 0);
    drawWeatherParticles(ctx, page.weather, w, h, globalTimeSec, theme.weatherIntensity);
    drawCastStandard(1, 0, 1);
  }

  // Apply theme vignette, paper grain, and decorative frame overlay on full-bleed scenes
  applyThemeAtmosphereAndFrame(ctx, w, h, theme);

  // Subtle chapter title & page number at top-left during first few seconds (skip on title_chapter since it is centered)
  if (theme.showChapterHeader && pageNumber && totalPages && sceneType !== "title_chapter") {
    const labelAlpha = Math.min(1, localTimeSec / 0.4) * (localTimeSec < 4.2 ? 1 : Math.max(0.45, 1 - (localTimeSec - 4.2) / 1.5));
    const topPad = sceneType === "panorama" ? Math.round(h * 0.16) : theme.frameStyle === "film_letterbox" ? Math.round(h * 0.12) : Math.round(Math.min(w, h) * 0.045);
    const small = Math.max(12, Math.round(Math.min(w, h) * 0.022));
    ctx.save();
    ctx.globalAlpha = labelAlpha;
    ctx.font = `500 ${small}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 8;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillText(`${pageNumber} / ${totalPages}  ·  ${page.title}`, Math.round(Math.min(w, h) * 0.045), topPad);
    ctx.restore();
  }

  if (showSubtitles) {
    drawSubtitleBlock(ctx, w, h, page, characters, subtitleSize, progress, theme);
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
  const theme = resolveBookTheme(project.theme);

  ctx.clearRect(0, 0, w, h);
  const { segment, localTimeSec } = findSegmentAtTime(segments, timeSec);
  if (!segment) {
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (segment.kind === "title") {
    const firstBackdrop = project.pages[0]?.backdrop ?? "lantern_forest";
    const lastBackdrop = project.pages[project.pages.length - 1]?.backdrop ?? "starry_observatory";
    const cover = resolveCoverConfig(project.cover, firstBackdrop, lastBackdrop);
    drawCoverCard(
      ctx,
      w,
      h,
      project.title,
      project.subtitle,
      project.author,
      localTimeSec,
      segment.durationSec,
      false,
      theme,
      cover,
      project.characters,
      isPlaying,
    );
    return;
  }

  if (segment.kind === "end") {
    const firstBackdrop = project.pages[0]?.backdrop ?? "lantern_forest";
    const lastBackdrop = project.pages[project.pages.length - 1]?.backdrop ?? "starry_observatory";
    const cover = resolveCoverConfig(project.cover, firstBackdrop, lastBackdrop);
    drawCoverCard(
      ctx,
      w,
      h,
      project.title,
      "",
      project.author,
      localTimeSec,
      segment.durationSec,
      true,
      theme,
      cover,
      project.characters,
      isPlaying,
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
    theme,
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
