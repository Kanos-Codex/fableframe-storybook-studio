import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const EXPORT_ROOT = path.resolve(os.tmpdir(), "fableframe-exports");
const SESSION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SESSION_AGE_MS = 15 * 60 * 1000;
const MAX_FRAMES = 3600; // e.g., 120s @ 30fps

interface ExportSession {
  id: string;
  dir: string;
  framesDir: string;
  fps: number;
  width: number;
  height: number;
  frameCount: number;
  hasAudio: boolean;
  createdAt: number;
  outputPath: string | null;
}

const sessions = new Map<string, ExportSession>();

let cachedFfmpegAvailable: boolean | null = null;

export function isFfmpegAvailable(): boolean {
  if (cachedFfmpegAvailable !== null) return cachedFfmpegAvailable;
  try {
    const res = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
    cachedFfmpegAvailable = res.status === 0;
  } catch {
    cachedFfmpegAvailable = false;
  }
  return cachedFfmpegAvailable;
}

function ensureExportRoot(): void {
  fs.mkdirSync(EXPORT_ROOT, { recursive: true });
}

function resolveInsideRoot(target: string): string {
  const resolved = path.resolve(target);
  if (!resolved.startsWith(EXPORT_ROOT + path.sep)) {
    throw new Error("Invalid export path boundary.");
  }
  return resolved;
}

export function cleanupExpiredSessions(): void {
  const now = Date.now();
  for (const [id, session] of sessions.entries()) {
    if (now - session.createdAt > MAX_SESSION_AGE_MS) {
      deleteSession(id);
    }
  }
}

export function deleteSession(id: string): void {
  const session = sessions.get(id);
  if (!session) return;
  sessions.delete(id);
  try {
    const safeDir = resolveInsideRoot(session.dir);
    fs.rmSync(safeDir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors on already-removed temp directories.
  }
}

export function createExportSession(params: {
  fps: number;
  width: number;
  height: number;
}): ExportSession {
  cleanupExpiredSessions();
  ensureExportRoot();

  const fps = Math.max(12, Math.min(30, Math.round(params.fps || 24)));
  // Ensure even dimensions for libx264 yuv420p
  const rawW = Math.max(320, Math.min(1920, Math.round(params.width || 1280)));
  const rawH = Math.max(320, Math.min(1920, Math.round(params.height || 720)));
  const width = rawW % 2 === 0 ? rawW : rawW - 1;
  const height = rawH % 2 === 0 ? rawH : rawH - 1;

  const id = crypto.randomUUID();
  const dir = resolveInsideRoot(path.join(EXPORT_ROOT, id));
  const framesDir = resolveInsideRoot(path.join(dir, "frames"));
  fs.mkdirSync(framesDir, { recursive: true });

  const session: ExportSession = {
    id,
    dir,
    framesDir,
    fps,
    width,
    height,
    frameCount: 0,
    hasAudio: false,
    createdAt: Date.now(),
    outputPath: null,
  };
  sessions.set(id, session);
  return session;
}

export function getExportSession(id: string): ExportSession | null {
  if (!SESSION_ID_RE.test(id)) return null;
  return sessions.get(id) ?? null;
}

export function saveFrameBuffer(session: ExportSession, index: number, buffer: Buffer): void {
  if (!Number.isInteger(index) || index < 0 || index >= MAX_FRAMES) {
    throw new Error("Frame index out of allowed range.");
  }
  const padded = String(index).padStart(6, "0");
  const framePath = resolveInsideRoot(path.join(session.framesDir, `frame_${padded}.jpg`));
  fs.writeFileSync(framePath, buffer);
  if (index + 1 > session.frameCount) {
    session.frameCount = index + 1;
  }
}

export function saveAudioBuffer(session: ExportSession, wavBuffer: Buffer): void {
  const audioPath = resolveInsideRoot(path.join(session.dir, "audio.wav"));
  fs.writeFileSync(audioPath, wavBuffer);
  session.hasAudio = true;
}

export async function renderSessionToMp4(session: ExportSession): Promise<string> {
  if (!isFfmpegAvailable()) {
    throw new Error("FFmpeg is not available on this server.");
  }
  if (session.frameCount <= 0) {
    throw new Error("No frames were uploaded for video export.");
  }

  const inputPattern = resolveInsideRoot(path.join(session.framesDir, "frame_%06d.jpg"));
  const audioPath = resolveInsideRoot(path.join(session.dir, "audio.wav"));
  const outputPath = resolveInsideRoot(path.join(session.dir, "storybook.mp4"));

  const args: string[] = [
    "-y",
    "-framerate",
    String(session.fps),
    "-start_number",
    "0",
    "-i",
    inputPattern,
  ];

  if (session.hasAudio && fs.existsSync(audioPath)) {
    args.push("-i", audioPath);
  }

  args.push(
    "-vf",
    `scale=${session.width}:${session.height}:force_original_aspect_ratio=decrease,pad=${session.width}:${session.height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "21",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
  );

  if (session.hasAudio && fs.existsSync(audioPath)) {
    args.push("-c:a", "aac", "-b:a", "192k", "-shortest");
  } else {
    args.push("-an");
  }

  args.push(outputPath);

  await new Promise<void>((resolve, reject) => {
    const proc = spawn("ffmpeg", args, { shell: false });
    let stderr = "";
    proc.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
      if (stderr.length > 8000) {
        stderr = stderr.slice(-4000);
      }
    });
    proc.on("error", (err) => reject(err));
    proc.on("close", (code) => {
      if (code === 0 && fs.existsSync(outputPath)) {
        resolve();
      } else {
        reject(new Error(`FFmpeg encoding failed (exit ${code}). ${stderr.slice(-300)}`));
      }
    });
  });

  session.outputPath = outputPath;
  return outputPath;
}
