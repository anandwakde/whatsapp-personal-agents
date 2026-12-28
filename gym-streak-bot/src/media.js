// Memes, GIFs and stickers from a photo. Runs on this computer, no AI or paid service.
import sharp from "sharp";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const FONT = "Impact, 'Arial Black', 'Kohinoor Devanagari', 'Devanagari Sangam MN', sans-serif";

export const GYM_CAPTIONS = [
  ["me after one gym session", "checking the mirror for abs"],
  ["skipped leg day", "still posting gym selfies"],
  ["trainer: 3 more reps", "me: in this economy?"],
  ["when the streak hits day 7", "and you start giving fitness advice"],
  ["bas ek aur set", "said no one honestly"],
  ["rest day", "for the 4th day in a row"],
  ["pre-workout kicked in", "now I fear nothing"],
  ["when someone says", "\"gym kal se pakka\""],
];

const escapeXml = (s) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]);

/** Break text into lines that fit roughly `maxChars` per line. */
function wrap(text, maxChars) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > maxChars && line) {
      lines.push(line);
      line = w;
    } else line = (line + " " + w).trim();
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

/** Transparent overlay with classic white-with-black-outline meme text. */
function textLayerSvg(width, height, top, bottom) {
  const size = Math.round(Math.max(28, Math.min(width / 11, 90)));
  const maxChars = Math.max(8, Math.floor(width / (size * 0.58)));
  const block = (text, anchorTop) => {
    const lines = wrap(text.toUpperCase(), maxChars);
    const lh = size * 1.08;
    const startY = anchorTop ? size * 1.05 : height - size * 0.35 - (lines.length - 1) * lh;
    return lines
      .map(
        (l, i) =>
          `<text x="50%" y="${startY + i * lh}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="900" fill="#fff" stroke="#000" stroke-width="${Math.max(3, size / 12)}" paint-order="stroke" stroke-linejoin="round">${escapeXml(l)}</text>`,
      )
      .join("");
  };
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${top ? block(top, true) : ""}${bottom ? block(bottom, false) : ""}</svg>`,
  );
}

/** Photo -> meme JPEG. */
export async function makeMeme(photo, top, bottom) {
  const base = sharp(photo).rotate().resize({ width: 1080, height: 1080, fit: "inside", withoutEnlargement: false });
  const { data, info } = await base.toBuffer({ resolveWithObject: true });
  return sharp(data)
    .composite([{ input: textLayerSvg(info.width, info.height, top, bottom) }])
    .jpeg({ quality: 88 })
    .toBuffer();
}

/** Photo -> 512x512 WebP sticker (with optional text). */
export async function makeSticker(photo, top, bottom) {
  const square = await sharp(photo)
    .rotate()
    .resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  const layers = top || bottom ? [{ input: textLayerSvg(512, 512, top, bottom) }] : [];
  return sharp(square).composite(layers).webp({ quality: 85 }).toBuffer();
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} failed: ${err.slice(-300)}`))));
  });
}

/**
 * Photo -> short looping "GIF" (WhatsApp plays MP4s sent as GIFs).
 * A dramatic slow zoom with a little shake at the end, plus optional text.
 */
export async function makeGif(photo, top, bottom) {
  const dir = await mkdtemp(path.join(tmpdir(), "haste-"));
  try {
    const { data, info } = await sharp(photo)
      .rotate()
      .resize({ width: 640, height: 640, fit: "inside" })
      .toBuffer({ resolveWithObject: true });
    const w = info.width - (info.width % 2);
    const h = info.height - (info.height % 2);
    const img = path.join(dir, "in.png");
    const txt = path.join(dir, "text.png");
    const out = path.join(dir, "out.mp4");
    await sharp(data).resize(w, h, { fit: "cover" }).png().toFile(img);
    await sharp(textLayerSvg(w, h, top, bottom)).png().toFile(txt);
    const frames = 75; // 2.5 s at 30 fps
    const zoom = `zoompan=z='min(1+on*0.006,1.45)':d=${frames}:x='iw/2-(iw/zoom/2)+if(gt(on,55),sin(on*2.5)*8,0)':y='ih/2-(ih/zoom/2)+if(gt(on,55),cos(on*3)*8,0)':s=${w}x${h}:fps=30`;
    await run("ffmpeg", [
      "-y", "-loglevel", "error", "-loop", "1", "-i", img, "-i", txt,
      "-filter_complex", `[0:v]scale=${w * 2}:${h * 2},${zoom}[z];[z][1:v]overlay=0:0,format=yuv420p[v]`,
      "-map", "[v]", "-frames:v", String(frames), "-c:v", "libx264", "-movflags", "+faststart", "-an", out,
    ]);
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** "meme: top | bottom", "meme top / bottom", or just "meme". */
export function parseMediaRequest(body) {
  const m = body.match(/\b(meme|gif|sticker)s?\b[\s:,-]*([\s\S]*)$/i);
  if (!m) return null;
  const kind = m[1].toLowerCase();
  const rest = m[2].trim();
  let top = "";
  let bottom = "";
  if (rest) {
    const parts = rest.split(/\s*[|/]\s*|\n/).filter(Boolean);
    [top, bottom = ""] = parts.length > 1 ? parts : [parts[0], ""];
  }
  return { kind, top, bottom };
}
