import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import mammoth from "mammoth";
import { createServer as createViteServer } from "vite";
import {
  extractGeminiErrorMessage,
  extractTextFromPdfBuffer,
  generateCoverCopy,
  generateSingleScene,
  generateStorybookPlan,
  hasGeminiKey,
  synthesizePageVoiceover,
  translateStoryPages,
} from "./server/gemini.ts";
import {
  createExportSession,
  deleteSession,
  getExportSession,
  isFfmpegAvailable,
  renderSessionToMp4,
  saveAudioBuffer,
  saveFrameBuffer,
} from "./server/mp4Export.ts";

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

app.use(express.json({ limit: "8mb" }));

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB per request
    files: 40,
  },
});

const ALLOWED_LANGUAGES: Record<string, string> = {
  "en-US": "English",
  "es-ES": "Spanish",
  "fr-FR": "French",
  "de-DE": "German",
  "hi-IN": "Hindi",
  "ja-JP": "Japanese",
  "ko-KR": "Korean",
  "zh-CN": "Mandarin Chinese",
  "pt-BR": "Portuguese",
  "it-IT": "Italian",
  "ar-SA": "Arabic",
  "ta-IN": "Tamil",
};

// Capabilities check
app.get("/api/capabilities", (_req, res) => {
  res.json({
    geminiConfigured: hasGeminiKey(),
    mp4ServerExport: isFfmpegAvailable(),
    languages: Object.entries(ALLOWED_LANGUAGES).map(([code, label]) => ({ code, label })),
  });
});

// Upload & extract text from .txt, .md, .docx, .pdf, or .json story files
app.post("/api/extract-document", memoryUpload.single("file"), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "Please attach a story file (.txt, .md, .pdf, or .docx)." });
      return;
    }

    const ext = path.extname(file.originalname || "").toLowerCase();
    let extracted = "";

    if (ext === ".txt" || ext === ".md" || ext === ".csv") {
      extracted = file.buffer.toString("utf-8");
    } else if (ext === ".json") {
      const parsed = JSON.parse(file.buffer.toString("utf-8"));
      if (typeof parsed === "string") {
        extracted = parsed;
      } else if (parsed && typeof parsed.storyText === "string") {
        extracted = parsed.storyText;
      } else if (parsed && Array.isArray(parsed.pages)) {
        extracted = parsed.pages
          .map((p: { narration?: string }) => (typeof p?.narration === "string" ? p.narration : ""))
          .filter(Boolean)
          .join("\n\n");
      } else {
        extracted = JSON.stringify(parsed, null, 2);
      }
    } else if (ext === ".docx") {
      const result = await mammoth.extractRawText({ buffer: file.buffer });
      extracted = result.value || "";
    } else if (ext === ".pdf") {
      if (!hasGeminiKey()) {
        res.status(503).json({
          error: "PDF extraction requires GEMINI_API_KEY configured in Settings > Secrets.",
        });
        return;
      }
      extracted = await extractTextFromPdfBuffer(file.buffer);
    } else {
      res.status(400).json({
        error: "Unsupported file type. Upload a .txt, .md, .pdf, .docx, or .json file.",
      });
      return;
    }

    const trimmed = extracted.replace(/\r\n/g, "\n").trim();
    if (!trimmed) {
      res.status(422).json({ error: "No readable text was found in that file." });
      return;
    }

    res.json({
      filename: path.basename(file.originalname || "story"),
      text: trimmed.slice(0, 30000),
      charCount: trimmed.length,
    });
  } catch (err) {
    const info = extractGeminiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Generate structured storybook scenes from raw story text
app.post("/api/story/generate", async (req, res) => {
  try {
    const { storyText, languageCode, pageCount, artStyle, characterNames } = req.body ?? {};
    if (typeof storyText !== "string" || storyText.trim().length < 15) {
      res.status(400).json({
        error: "Please enter or upload at least a short paragraph (15+ characters) before building your storybook.",
      });
      return;
    }

    const langCode = typeof languageCode === "string" && ALLOWED_LANGUAGES[languageCode] ? languageCode : "en-US";
    const langLabel = ALLOWED_LANGUAGES[langCode];
    const safeStyle = typeof artStyle === "string" ? artStyle.slice(0, 80) : "Watercolor Storybook";
    const safeNames = Array.isArray(characterNames)
      ? characterNames.filter((n): n is string => typeof n === "string").slice(0, 8)
      : [];

    const plan = await generateStorybookPlan({
      storyText: storyText.trim(),
      languageCode: langCode,
      languageLabel: langLabel,
      pageCount: Number(pageCount) || 4,
      artStyle: safeStyle,
      characterNames: safeNames,
    });

    res.json(plan);
  } catch (err) {
    const info = extractGeminiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Translate existing storybook pages into another language
app.post("/api/story/translate", async (req, res) => {
  try {
    const { title, subtitle, pages, targetLanguageCode } = req.body ?? {};
    if (!Array.isArray(pages) || pages.length === 0) {
      res.status(400).json({ error: "No storybook pages provided for translation." });
      return;
    }
    const langCode =
      typeof targetLanguageCode === "string" && ALLOWED_LANGUAGES[targetLanguageCode]
        ? targetLanguageCode
        : null;
    if (!langCode) {
      res.status(400).json({ error: "Unsupported target language." });
      return;
    }

    const safePages = pages
      .slice(0, 20)
      .map((p: { id?: unknown; title?: unknown; narration?: unknown; dialogueLine?: unknown }) => ({
        id: String(p.id || ""),
        title: String(p.title || "").slice(0, 160),
        narration: String(p.narration || "").slice(0, 1200),
        dialogueLine: typeof p.dialogueLine === "string" ? p.dialogueLine.slice(0, 400) : "",
      }));

    const translated = await translateStoryPages({
      title: String(title || "Untitled Storybook").slice(0, 160),
      subtitle: String(subtitle || "").slice(0, 240),
      pages: safePages,
      targetLanguageCode: langCode,
      targetLanguageLabel: ALLOWED_LANGUAGES[langCode],
    });

    res.json({
      languageCode: langCode,
      languageLabel: ALLOWED_LANGUAGES[langCode],
      ...translated,
    });
  } catch (err) {
    const info = extractGeminiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Regenerate a single storyboard scene from Stage
app.post("/api/scene/generate", async (req, res) => {
  try {
    const { bookTitle, currentTitle, currentNarration, promptHint, languageCode, characterNames } =
      req.body ?? {};
    const langCode =
      typeof languageCode === "string" && ALLOWED_LANGUAGES[languageCode] ? languageCode : "en-US";
    const safeNames = Array.isArray(characterNames)
      ? characterNames.filter((n): n is string => typeof n === "string").slice(0, 8)
      : [];

    const scene = await generateSingleScene({
      bookTitle: String(bookTitle || "Storybook").slice(0, 140),
      currentTitle: String(currentTitle || "").slice(0, 140),
      currentNarration: String(currentNarration || "").slice(0, 1400),
      promptHint: typeof promptHint === "string" ? promptHint.slice(0, 320) : undefined,
      languageCode: langCode,
      languageLabel: ALLOWED_LANGUAGES[langCode],
      characterNames: safeNames,
    });
    res.json(scene);
  } catch (err) {
    const info = extractGeminiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Generate cover title, subtitle, badge, and closing card copy
app.post("/api/cover/generate", async (req, res) => {
  try {
    const { sourceText, currentTitle, languageCode } = req.body ?? {};
    const langCode =
      typeof languageCode === "string" && ALLOWED_LANGUAGES[languageCode] ? languageCode : "en-US";
    const result = await generateCoverCopy({
      sourceText: typeof sourceText === "string" ? sourceText.slice(0, 6000) : "",
      currentTitle: String(currentTitle || "Storybook").slice(0, 140),
      languageCode: langCode,
      languageLabel: ALLOWED_LANGUAGES[langCode],
    });
    res.json(result);
  } catch (err) {
    const info = extractGeminiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Synthesize multilingual voiceover audio (WAV) using Gemini 3.8 TTS
app.post("/api/tts/generate", async (req, res) => {
  try {
    const {
      text,
      languageCode,
      voice,
      style,
      quality,
      dialogueSpeaker,
      dialogueLine,
      dialogueVoice,
      dialogueStyle,
      narratorName,
    } = req.body ?? {};

    if (typeof text !== "string" || text.trim().length === 0) {
      res.status(400).json({ error: "Narration text cannot be empty." });
      return;
    }

    const langCode =
      typeof languageCode === "string" && ALLOWED_LANGUAGES[languageCode] ? languageCode : "en-US";
    const safeQuality = quality === "expressive" ? "expressive" : "lite";

    const result = await synthesizePageVoiceover({
      text: text.slice(0, 1500),
      languageCode: langCode,
      voice: typeof voice === "string" ? voice : "Kore",
      style: typeof style === "string" ? style.slice(0, 180) : "Warm, gentle storybook narrator",
      quality: safeQuality,
      dialogueSpeaker: typeof dialogueSpeaker === "string" ? dialogueSpeaker.slice(0, 60) : undefined,
      dialogueLine: typeof dialogueLine === "string" ? dialogueLine.slice(0, 400) : undefined,
      dialogueVoice: typeof dialogueVoice === "string" ? dialogueVoice : undefined,
      dialogueStyle: typeof dialogueStyle === "string" ? dialogueStyle.slice(0, 180) : undefined,
      narratorName: typeof narratorName === "string" ? narratorName.slice(0, 60) : undefined,
    });

    res.json(result);
  } catch (err) {
    const info = extractGeminiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// === Deterministic MP4 Export Session Routes (FFmpeg H.264/AAC) ===

app.post("/api/export/start", (req, res) => {
  try {
    if (!isFfmpegAvailable()) {
      res.status(503).json({
        error: "Server MP4 encoder (FFmpeg) is unavailable in this environment.",
      });
      return;
    }
    const { fps, width, height } = req.body ?? {};
    const session = createExportSession({
      fps: Number(fps) || 24,
      width: Number(width) || 1280,
      height: Number(height) || 720,
    });
    res.json({ sessionId: session.id, fps: session.fps, width: session.width, height: session.height });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Could not start export session." });
  }
});

app.post("/api/export/:sessionId/frames", memoryUpload.array("frames", 30), (req, res) => {
  try {
    const session = getExportSession(req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: "Export session not found or expired." });
      return;
    }
    const files = (req.files as Express.Multer.File[]) || [];
    const startIndex = Number(req.body?.startIndex ?? 0);
    if (!Number.isInteger(startIndex) || startIndex < 0) {
      res.status(400).json({ error: "Invalid startIndex." });
      return;
    }
    for (let i = 0; i < files.length; i++) {
      saveFrameBuffer(session, startIndex + i, files[i].buffer);
    }
    res.json({ received: files.length, frameCount: session.frameCount });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Frame upload failed." });
  }
});

app.post("/api/export/:sessionId/audio", memoryUpload.single("audio"), (req, res) => {
  try {
    const session = getExportSession(req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: "Export session not found or expired." });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: "Missing audio WAV file." });
      return;
    }
    saveAudioBuffer(session, req.file.buffer);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Audio upload failed." });
  }
});

app.post("/api/export/:sessionId/finish", async (req, res) => {
  const session = getExportSession(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Export session not found or expired." });
    return;
  }
  try {
    const outputPath = await renderSessionToMp4(session);
    const stats = fs.statSync(outputPath);
    res.json({
      downloadUrl: `/api/export/${session.id}/download`,
      fileSizeBytes: stats.size,
      frameCount: session.frameCount,
    });
  } catch (err) {
    deleteSession(session.id);
    res.status(500).json({
      error: err instanceof Error ? err.message : "MP4 encoding failed.",
    });
  }
});

app.get("/api/export/:sessionId/download", (req, res) => {
  const session = getExportSession(req.params.sessionId);
  if (!session || !session.outputPath || !fs.existsSync(session.outputPath)) {
    res.status(404).json({ error: "Exported video not found or expired." });
    return;
  }
  const rawName = typeof req.query.name === "string" ? req.query.name : "storybook";
  const safeName = rawName.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) || "storybook";
  res.setHeader("Content-Type", "video/mp4");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}.mp4"`);
  const stream = fs.createReadStream(session.outputPath);
  stream.on("close", () => {
    // Give brief window in case browser retries range/download; cleanup via timer too.
    setTimeout(() => deleteSession(session.id), 30_000);
  });
  stream.pipe(res);
});

app.delete("/api/export/:sessionId", (req, res) => {
  const session = getExportSession(req.params.sessionId);
  if (session) {
    deleteSession(session.id);
  }
  res.json({ ok: true });
});

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Fableframe server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
