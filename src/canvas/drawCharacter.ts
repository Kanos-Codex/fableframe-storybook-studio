import type { StoryCharacter, StoryMood } from "../types";

export interface CharacterRenderParams {
  ctx: CanvasRenderingContext2D;
  character: StoryCharacter;
  x: number;
  y: number; // ground contact center
  scale: number;
  timeSec: number;
  mood: StoryMood;
  mouthOpen?: number; // 0..1 driven by audio amplitude envelope
  facing?: 1 | -1;
  isTalking?: boolean;
  seedOffset?: number;
}

function darkenHex(hex: string, factor = 0.22): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#1f2937";
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * (1 - factor)));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * (1 - factor)));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * (1 - factor)));
  return `rgb(${r},${g},${b})`;
}

function lightenHex(hex: string, factor = 0.22): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#f8fafc";
  const r = Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) + (255 - parseInt(clean.slice(0, 2), 16)) * factor));
  const g = Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) + (255 - parseInt(clean.slice(2, 4), 16)) * factor));
  const b = Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) + (255 - parseInt(clean.slice(4, 6), 16)) * factor));
  return `rgb(${r},${g},${b})`;
}

export function drawStoryCharacter({
  ctx,
  character,
  x,
  y,
  scale,
  timeSec,
  mood,
  mouthOpen = 0,
  facing = 1,
  isTalking = false,
  seedOffset = 0,
}: CharacterRenderParams): void {
  const t = timeSec + seedOffset * 1.7;
  const breath = Math.sin(t * 2.2) * 2.2;
  const bounce = isTalking ? Math.abs(Math.sin(t * 6.5)) * 4.2 : mood === "joyful" ? Math.abs(Math.sin(t * 4.2)) * 3.5 : 0;
  const headTilt =
    mood === "curious"
      ? 0.08 + Math.sin(t * 1.4) * 0.03
      : isTalking
        ? Math.sin(t * 4.8) * 0.035
        : Math.sin(t * 1.2) * 0.02;

  const blinkCycle = (t * 0.72 + seedOffset * 0.3) % 4.3;
  const isBlinking = blinkCycle > 4.12;

  const outline = "#241e1a";
  const lineW = 3.2;

  ctx.save();
  ctx.translate(x, y);

  // Soft contact shadow on ground
  ctx.save();
  const shadowScale = 1 - bounce * 0.025;
  ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
  ctx.beginPath();
  ctx.ellipse(0, 0, 44 * scale * shadowScale, 11 * scale * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.scale(scale * facing, scale);
  ctx.translate(0, -bounce);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // Tail behind body for fox/cat/rabbit
  if (character.species === "fox" || character.species === "cat") {
    const tailWag = Math.sin(t * 2.8) * 0.12;
    ctx.save();
    ctx.translate(-22, -46);
    ctx.rotate(tailWag);
    ctx.beginPath();
    if (character.species === "fox") {
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-56, -24, -64, -58);
      ctx.quadraticCurveTo(-30, -54, -10, -18);
      ctx.closePath();
      ctx.fillStyle = character.skinColor;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = lineW;
      ctx.stroke();
      // White/cream tail tip
      ctx.beginPath();
      ctx.moveTo(-47, -36);
      ctx.quadraticCurveTo(-59, -46, -64, -58);
      ctx.quadraticCurveTo(-48, -56, -39, -44);
      ctx.closePath();
      ctx.fillStyle = character.hairColor || "#f8efe2";
      ctx.fill();
    } else {
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-46, -12, -52, -58, -28, -76);
      ctx.strokeStyle = outline;
      ctx.lineWidth = 14;
      ctx.stroke();
      ctx.strokeStyle = character.skinColor;
      ctx.lineWidth = 8.5;
      ctx.stroke();
    }
    ctx.restore();
  } else if (character.species === "rabbit") {
    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = outline;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.arc(-24, -38, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Backpack / Satchel behind shoulders
  if (character.accessory === "backpack") {
    ctx.fillStyle = "#92400e";
    ctx.strokeStyle = outline;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.roundRect(-42, -104 + breath * 0.5, 28, 52, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = character.accentColor;
    ctx.beginPath();
    ctx.roundRect(-36, -86 + breath * 0.5, 16, 12, 4);
    ctx.fill();
  }

  // Legs & boots
  ctx.fillStyle = darkenHex(character.outfitColor, 0.35);
  ctx.strokeStyle = outline;
  ctx.lineWidth = lineW;
  const footStep = Math.sin(t * 2.2) * (mood === "joyful" ? 2 : 0.6);

  // Back leg
  ctx.beginPath();
  ctx.roundRect(-20, -32, 15, 28, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#3f2e21";
  ctx.beginPath();
  ctx.ellipse(-10, -4 - footStep * 0.3, 12, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Front leg
  ctx.fillStyle = darkenHex(character.outfitColor, 0.25);
  ctx.beginPath();
  ctx.roundRect(6, -32, 15, 28, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#3f2e21";
  ctx.beginPath();
  ctx.ellipse(16, -4 + footStep * 0.3, 12, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Owl wing-cloak behind body
  if (character.species === "owl") {
    const flap = Math.sin(t * 3.1) * 0.08 + (isTalking ? 0.08 : 0);
    ctx.save();
    ctx.translate(-22, -92 + breath * 0.6);
    ctx.rotate(flap);
    ctx.fillStyle = darkenHex(character.skinColor, 0.16);
    ctx.strokeStyle = outline;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.ellipse(-14, 24, 18, 36, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Torso / Outfit
  ctx.save();
  ctx.translate(0, breath * 0.6);

  if (character.outfitStyle === "cloak" || character.outfitStyle === "robe") {
    ctx.fillStyle = character.outfitColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.moveTo(-24, -108);
    ctx.quadraticCurveTo(-40, -56, -42, -20);
    ctx.quadraticCurveTo(0, -10, 42, -20);
    ctx.quadraticCurveTo(38, -60, 24, -108);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner robe trim
    ctx.strokeStyle = character.accentColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -106);
    ctx.lineTo(0, -18);
    ctx.stroke();
  } else {
    ctx.fillStyle = character.outfitColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.roundRect(-28, -108, 56, 80, [20, 20, 14, 14]);
    ctx.fill();
    ctx.stroke();

    if (character.outfitStyle === "overalls") {
      ctx.fillStyle = lightenHex(character.accentColor, 0.72);
      ctx.beginPath();
      ctx.roundRect(-22, -106, 44, 24, 8);
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Straps
      ctx.fillStyle = character.outfitColor;
      ctx.fillRect(-16, -106, 8, 28);
      ctx.fillRect(8, -106, 8, 28);
      ctx.fillStyle = character.accentColor;
      ctx.beginPath();
      ctx.arc(-12, -80, 3.5, 0, Math.PI * 2);
      ctx.arc(12, -80, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (character.outfitStyle === "vest") {
      ctx.fillStyle = lightenHex(character.skinColor, 0.55);
      ctx.beginPath();
      ctx.moveTo(-10, -106);
      ctx.lineTo(10, -106);
      ctx.lineTo(6, -34);
      ctx.lineTo(-6, -34);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = character.accentColor;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = character.accentColor;
      ctx.beginPath();
      ctx.arc(0, -78, 3, 0, Math.PI * 2);
      ctx.arc(0, -60, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (character.outfitStyle === "sweater") {
      ctx.strokeStyle = character.accentColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-26, -68);
      ctx.lineTo(26, -68);
      ctx.moveTo(-26, -54);
      ctx.lineTo(26, -54);
      ctx.stroke();
    } else {
      // Tunic belt
      ctx.fillStyle = "#5c3d28";
      ctx.fillRect(-27, -56, 54, 9);
      ctx.fillStyle = character.accentColor;
      ctx.beginPath();
      ctx.roundRect(-6, -59, 12, 14, 3);
      ctx.fill();
    }
  }

  // Front arm (gentle gesture or wave when talking)
  const armWave =
    isTalking
      ? -0.45 + Math.sin(t * 7.2) * 0.25
      : mood === "joyful" || mood === "brave"
        ? -0.7 + Math.sin(t * 4) * 0.18
        : 0.12 + Math.sin(t * 2) * 0.08;

  ctx.save();
  ctx.translate(22, -94);
  ctx.rotate(armWave);
  ctx.fillStyle =
    character.species === "owl"
      ? darkenHex(character.skinColor, 0.1)
      : character.outfitColor;
  ctx.strokeStyle = outline;
  ctx.lineWidth = lineW;
  ctx.beginPath();
  ctx.roundRect(-7, -4, 15, 38, 8);
  ctx.fill();
  ctx.stroke();
  // Hand / paw
  ctx.fillStyle = character.species === "robot" ? "#cbd5e1" : character.skinColor;
  ctx.beginPath();
  ctx.arc(0.5, 36, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Accessory: Bow tie
  if (character.accessory === "bow_tie") {
    ctx.fillStyle = character.accentColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -104);
    ctx.lineTo(-14, -112);
    ctx.lineTo(-14, -96);
    ctx.closePath();
    ctx.moveTo(0, -104);
    ctx.lineTo(14, -112);
    ctx.lineTo(14, -96);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -104, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Accessory: Scarf
  if (character.accessory === "scarf") {
    const scarfFlutter = Math.sin(t * 3.1) * 5;
    ctx.fillStyle = character.accentColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.moveTo(-20, -102);
    ctx.quadraticCurveTo(-48, -94 + scarfFlutter, -58, -74 + scarfFlutter);
    ctx.lineTo(-44, -68 + scarfFlutter);
    ctx.quadraticCurveTo(-32, -88 + scarfFlutter * 0.6, -12, -94);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.roundRect(-27, -112, 54, 16, 8);
    ctx.fill();
    ctx.stroke();
  }

  // Head assembly
  ctx.save();
  ctx.translate(0, -126 + breath * 0.4);
  ctx.rotate(headTilt);

  // Ears behind head by species
  ctx.strokeStyle = outline;
  ctx.lineWidth = lineW;
  if (character.species === "fox" || character.species === "cat") {
    // Left & Right pointed ears
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(side * 12, -24);
      ctx.lineTo(side * 30, -64);
      ctx.lineTo(side * 38, -16);
      ctx.closePath();
      ctx.fillStyle = character.skinColor;
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(side * 19, -28);
      ctx.lineTo(side * 28, -50);
      ctx.lineTo(side * 31, -24);
      ctx.closePath();
      ctx.fillStyle = character.species === "fox" ? "#f8efe2" : "#fda4af";
      ctx.fill();
      ctx.restore();
    }
  } else if (character.species === "rabbit") {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 18, -30);
      ctx.rotate(side * (0.14 + Math.sin(t * 2.1 + side) * 0.05));
      ctx.beginPath();
      ctx.ellipse(0, -34, 11, 36, 0, 0, Math.PI * 2);
      ctx.fillStyle = character.skinColor;
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, -32, 5.5, 24, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#fbcfe8";
      ctx.fill();
      ctx.restore();
    }
  } else if (character.species === "bear") {
    for (const side of [-1, 1]) {
      ctx.fillStyle = character.skinColor;
      ctx.beginPath();
      ctx.arc(side * 32, -30, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = lightenHex(character.skinColor, 0.35);
      ctx.beginPath();
      ctx.arc(side * 32, -30, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (character.species === "owl") {
    // Ear tufts
    for (const side of [-1, 1]) {
      ctx.fillStyle = darkenHex(character.skinColor, 0.15);
      ctx.beginPath();
      ctx.moveTo(side * 16, -32);
      ctx.lineTo(side * 34, -52);
      ctx.lineTo(side * 34, -22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (character.species === "robot") {
    // Antenna
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.lineTo(0, -64);
    ctx.stroke();
    const glow = 0.75 + Math.sin(t * 5) * 0.25;
    ctx.fillStyle = character.accentColor;
    ctx.globalAlpha = glow;
    ctx.beginPath();
    ctx.arc(0, -67, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(0, -67, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Head silhouette
  ctx.fillStyle = character.skinColor;
  ctx.strokeStyle = outline;
  ctx.lineWidth = lineW;
  ctx.beginPath();
  if (character.species === "robot") {
    ctx.roundRect(-40, -40, 80, 72, 20);
  } else if (character.species === "fox") {
    ctx.ellipse(0, -2, 42, 36, 0, 0, Math.PI * 2);
  } else {
    ctx.ellipse(0, -4, 40, 38, 0, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();

  // Species facial markings
  if (character.species === "fox") {
    ctx.fillStyle = character.hairColor || "#f8efe2";
    ctx.beginPath();
    ctx.ellipse(0, 12, 34, 21, 0, 0, Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-20, 14, 15, 11, -0.2, 0, Math.PI * 2);
    ctx.ellipse(20, 14, 15, 11, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (character.species === "owl") {
    ctx.fillStyle = character.hairColor || "#f1e6d2";
    ctx.beginPath();
    ctx.ellipse(-14, -4, 18, 17, 0, 0, Math.PI * 2);
    ctx.ellipse(16, -4, 18, 17, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (character.species === "bear") {
    ctx.fillStyle = lightenHex(character.skinColor, 0.45);
    ctx.beginPath();
    ctx.ellipse(3, 12, 18, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (character.species === "robot") {
    // Inner dark visor face screen
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.roundRect(-29, -24, 58, 38, 12);
    ctx.fill();
  }

  // Hair / crest
  if (character.species !== "robot" && character.hairStyle !== "none") {
    ctx.fillStyle = character.hairColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.6;
    if (character.hairStyle === "tuft") {
      ctx.beginPath();
      ctx.moveTo(-8, -37);
      ctx.quadraticCurveTo(0, -56, 8, -39);
      ctx.quadraticCurveTo(15, -50, 18, -34);
      ctx.quadraticCurveTo(4, -30, -8, -37);
      ctx.fill();
      ctx.stroke();
    } else if (character.hairStyle === "bob" || character.hairStyle === "long") {
      ctx.beginPath();
      ctx.arc(0, -10, 42, Math.PI * 0.96, Math.PI * 2.04);
      ctx.lineTo(42, character.hairStyle === "long" ? 28 : 12);
      ctx.lineTo(30, character.hairStyle === "long" ? 28 : 6);
      ctx.arc(0, -8, 32, 0, Math.PI, true);
      ctx.lineTo(-32, character.hairStyle === "long" ? 28 : 8);
      ctx.lineTo(-42, character.hairStyle === "long" ? 28 : 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (character.hairStyle === "curly") {
      for (const [cx, cy, r] of [
        [-22, -32, 13],
        [-6, -40, 15],
        [12, -39, 14],
        [26, -30, 12],
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (character.hairStyle === "spiky") {
      ctx.beginPath();
      ctx.moveTo(-34, -18);
      ctx.lineTo(-26, -46);
      ctx.lineTo(-10, -34);
      ctx.lineTo(2, -52);
      ctx.lineTo(14, -34);
      ctx.lineTo(28, -46);
      ctx.lineTo(34, -18);
      ctx.quadraticCurveTo(0, -28, -34, -18);
      ctx.fill();
      ctx.stroke();
    } else if (character.hairStyle === "bun") {
      ctx.beginPath();
      ctx.arc(0, -48, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -14, 38, Math.PI * 1.05, Math.PI * 1.95);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Blush cheeks
  if (character.blush && character.species !== "robot") {
    ctx.fillStyle = "rgba(244, 114, 182, 0.38)";
    ctx.beginPath();
    ctx.ellipse(-21, 8, 8, 4.5, 0, 0, Math.PI * 2);
    ctx.ellipse(23, 8, 8, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyes
  const eyePositions = [-12, 15];
  for (const ex of eyePositions) {
    if (isBlinking) {
      ctx.strokeStyle = character.species === "robot" ? "#60a5fa" : outline;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ex - 6, -4);
      ctx.quadraticCurveTo(ex, 0, ex + 6, -4);
      ctx.stroke();
    } else {
      ctx.fillStyle = character.species === "robot" ? "#38bdf8" : character.eyeColor;
      ctx.beginPath();
      ctx.ellipse(ex, -5, 5.2, mood === "joyful" ? 5.6 : 6.2, 0, 0, Math.PI * 2);
      ctx.fill();
      // Crisp specular highlight
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex + 1.8, -7.2, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Eyebrows for subtle emotion
  if (character.species !== "robot") {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.4;
    const browY = mood === "curious" || mood === "mysterious" ? -16 : -14;
    ctx.beginPath();
    if (mood === "brave") {
      ctx.moveTo(-19, browY - 1);
      ctx.lineTo(-7, browY + 2);
      ctx.moveTo(9, browY + 2);
      ctx.lineTo(21, browY - 1);
    } else if (mood === "curious") {
      ctx.moveTo(-18, browY);
      ctx.lineTo(-7, browY - 1);
      ctx.moveTo(9, browY - 4);
      ctx.lineTo(21, browY - 2);
    } else {
      ctx.moveTo(-18, browY);
      ctx.quadraticCurveTo(-12, browY - 3, -7, browY);
      ctx.moveTo(9, browY);
      ctx.quadraticCurveTo(15, browY - 3, 21, browY);
    }
    ctx.stroke();
  }

  // Nose / beak
  if (character.species === "owl") {
    ctx.fillStyle = "#f59e0b";
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-4, 2);
    ctx.lineTo(8, 2);
    ctx.lineTo(2, 13 + mouthOpen * 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (
    character.species === "fox" ||
    character.species === "rabbit" ||
    character.species === "bear" ||
    character.species === "cat"
  ) {
    ctx.fillStyle = character.species === "rabbit" ? "#fb7185" : "#1f2937";
    ctx.beginPath();
    ctx.ellipse(2, 5, 5.5, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mouth with real-time lip sync
  if (character.species !== "owl") {
    const open = Math.max(0, Math.min(1, mouthOpen));
    if (open > 0.14) {
      ctx.fillStyle = character.species === "robot" ? "#38bdf8" : "#7f1d1d";
      ctx.strokeStyle = character.species === "robot" ? "#38bdf8" : outline;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(2, 16, 7.5 + open * 3, 2.5 + open * 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
      if (character.species !== "robot") ctx.stroke();
    } else {
      ctx.strokeStyle = character.species === "robot" ? "#38bdf8" : outline;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      if (mood === "mysterious") {
        ctx.moveTo(-5, 16);
        ctx.lineTo(9, 15);
      } else {
        ctx.arc(2, 13, 7, 0.2, Math.PI - 0.2);
      }
      ctx.stroke();
    }
  }

  // Accessory: Round glasses
  if (character.accessory === "glasses") {
    ctx.strokeStyle = "#b45309";
    ctx.lineWidth = 2.8;
    ctx.fillStyle = "rgba(224, 242, 254, 0.18)";
    ctx.beginPath();
    ctx.arc(-12, -5, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(15, -5, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-0.5, -5);
    ctx.lineTo(3.5, -5);
    ctx.stroke();
  }

  // Hats & Crowns
  if (character.accessory === "wizard_hat") {
    ctx.fillStyle = "#1e3a8a";
    ctx.strokeStyle = outline;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.ellipse(0, -34, 46, 10, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-26, -34);
    ctx.quadraticCurveTo(-8, -86, 12, -92);
    ctx.lineTo(26, -34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Little gold star
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(2, -58, 5.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (character.accessory === "sun_hat") {
    ctx.fillStyle = "#e8c47d";
    ctx.strokeStyle = outline;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.ellipse(0, -30, 52, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -32, 28, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = character.accentColor;
    ctx.fillRect(-27, -38, 54, 7);
  } else if (character.accessory === "crown") {
    ctx.fillStyle = "#fbbf24";
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-20, -32);
    ctx.lineTo(-22, -56);
    ctx.lineTo(-8, -44);
    ctx.lineTo(0, -60);
    ctx.lineTo(8, -44);
    ctx.lineTo(22, -56);
    ctx.lineTo(20, -32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore(); // head
  ctx.restore(); // torso breath
  ctx.restore(); // character root
}
