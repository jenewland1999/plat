import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, stat, rename, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";

const CACHE = path.join(homedir(), "Library", "Caches", "folder-map");

export interface ProbeInfo {
  duration?: number;
  video?: string;
  audio?: string;
  width?: number;
  height?: number;
}

export function run(
  cmd: string,
  args: string[],
  timeoutMs = 60_000,
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    const t = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.on("error", () => resolve({ code: -1, stdout, stderr }));
    p.on("close", (code) => {
      clearTimeout(t);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

export async function probe(file: string): Promise<ProbeInfo> {
  const r = await run("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration:stream=codec_type,codec_name,width,height",
    "-of",
    "json",
    file,
  ]);
  if (r.code !== 0) throw new Error("ffprobe failed. Is ffmpeg installed?");
  const j = JSON.parse(r.stdout) as {
    format?: { duration?: string };
    streams?: { codec_type: string; codec_name: string; width?: number; height?: number }[];
  };
  const v = j.streams?.find((s) => s.codec_type === "video");
  const a = j.streams?.find((s) => s.codec_type === "audio");
  return {
    duration: j.format?.duration ? Number(j.format.duration) : undefined,
    video: v?.codec_name,
    audio: a?.codec_name,
    width: v?.width,
    height: v?.height,
  };
}

const COPY_VIDEO = new Set(["h264", "hevc", "av1", "vp9"]);
const COPY_AUDIO = new Set(["aac", "mp3", "opus", "flac"]);

function cacheKey(file: string, size: number, mtime: number) {
  return createHash("sha1").update(`${file}|${size}|${mtime}`).digest("hex").slice(0, 16);
}

const pending = new Map<string, Promise<string>>();

/**
 * Remuxes a video into a seekable MP4 in the cache when its codecs can be copied.
 * Returns undefined when the video needs a full transcode instead.
 */
export async function remuxToCache(file: string, info: ProbeInfo): Promise<string | undefined> {
  if (!info.video || !COPY_VIDEO.has(info.video)) return undefined;
  const st = await stat(file);
  const out = path.join(CACHE, "video", `${cacheKey(file, st.size, st.mtimeMs)}.mp4`);
  try {
    await stat(out);
    return out;
  } catch {
    // Not cached yet.
  }
  const running = pending.get(out);
  if (running) return running;
  const job = (async () => {
    await mkdir(path.dirname(out), { recursive: true });
    const tmp = path.join(tmpdir(), `folder-map-${process.pid}-${Date.now()}.mp4`);
    const audio = info.audio
      ? COPY_AUDIO.has(info.audio)
        ? ["-c:a", "copy"]
        : ["-c:a", "aac", "-b:a", "160k"]
      : ["-an"];
    const tag = info.video === "hevc" ? ["-tag:v", "hvc1"] : [];
    const r = await run(
      "ffmpeg",
      [
        "-v",
        "error",
        "-y",
        "-i",
        file,
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-c:v",
        "copy",
        ...tag,
        ...audio,
        "-movflags",
        "+faststart",
        "-sn",
        tmp,
      ],
      30 * 60_000,
    );
    if (r.code !== 0) {
      await rm(tmp, { force: true });
      throw new Error(r.stderr.split("\n").filter(Boolean).slice(-1)[0] ?? "ffmpeg failed");
    }
    await rename(tmp, out).catch(async () => {
      // Different volumes: fall back to copy by streaming through ffmpeg again is wasteful; use cp.
      await run("cp", [tmp, out]);
      await rm(tmp, { force: true });
    });
    return out;
  })().finally(() => pending.delete(out));
  pending.set(out, job);
  return job;
}

/** Starts a live transcode to fragmented MP4. Seeking works by restarting at `start` seconds. */
export function transcodeStream(file: string, start: number) {
  const args = ["-v", "error"];
  if (start > 0) args.push("-ss", String(start));
  args.push(
    "-i",
    file,
    "-map",
    "0:v:0?",
    "-map",
    "0:a:0?",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-movflags",
    "frag_keyframe+empty_moov+default_base_moof",
    "-f",
    "mp4",
    "pipe:1",
  );
  return spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "ignore"] });
}

/** Renders a Quick Look thumbnail PNG (macOS). Works for most document and image types. */
export async function quickLook(file: string, sizePx = 1600): Promise<string> {
  const st = await stat(file);
  const dir = path.join(CACHE, "quicklook", cacheKey(file, st.size, st.mtimeMs));
  const out = path.join(dir, `${path.basename(file)}.png`);
  try {
    await stat(out);
    return out;
  } catch {
    // Not cached yet.
  }
  await mkdir(dir, { recursive: true });
  const r = await run("qlmanage", ["-t", "-s", String(sizePx), "-o", dir, file], 60_000);
  try {
    await stat(out);
    return out;
  } catch {
    throw new Error(r.stderr.trim() || "Quick Look could not render this file.");
  }
}
