#!/usr/bin/env node
/*
 * Downloads the openly licensed demo cabin photos listed in manifest.json
 * and converts each into two WebP sizes for the emulator seed:
 *
 *   cache/orig/<id>.<ext>   the downloaded original (or a ≤1920 px rendition)
 *   cache/<id>.thumb.webp   640 px long edge, ≤ 110 000 bytes
 *   cache/<id>.full.webp    1600 px long edge, ≤ 680 000 bytes
 *   cache/index.json        every processed photo with both sizes' dimensions
 *
 * Usage (from the repo root):  node scripts/demo-photos/fetch.mjs [--force]
 *
 * Idempotent: files that already exist are skipped. Failures are logged and
 * skipped, and the script exits non-zero only if a manifest entry ends up
 * without both WebP files. Needs macOS `sips` and Homebrew `cwebp`.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(HERE, "cache");
const ORIG = path.join(CACHE, "orig");
const TMP = path.join(CACHE, "tmp");
const UA = "fjellro-demo-seed/1.0 (local dev)";
const CWEBP = fs.existsSync("/opt/homebrew/bin/cwebp") ? "/opt/homebrew/bin/cwebp" : "cwebp";
const SIPS = "/usr/bin/sips";
const CONCURRENCY = 2;
const FORCE = process.argv.includes("--force");

const SIZES = {
  thumb: { edge: 640, quality: 70, maxBytes: 110_000 },
  full: { edge: 1600, quality: 72, maxBytes: 680_000 },
};

const manifest = JSON.parse(fs.readFileSync(path.join(HERE, "manifest.json"), "utf8"));
for (const dir of [CACHE, ORIG, TMP]) fs.mkdirSync(dir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function dims(file) {
  const out = execFileSync(SIPS, ["-g", "pixelWidth", "-g", "pixelHeight", file], { encoding: "utf8" });
  const w = Number(/pixelWidth: (\d+)/.exec(out)?.[1]);
  const h = Number(/pixelHeight: (\d+)/.exec(out)?.[1]);
  if (!w || !h) throw new Error(`could not read size of ${file}`);
  return { width: w, height: h };
}

function webpDims(file) {
  // cwebp writes a RIFF/VP8(L|X) container; sips can read WebP on current macOS.
  return dims(file);
}

/**
 * upload.wikimedia.org throttles Node's built-in fetch (HTTP 429) far more often than
 * curl from the same machine, even for the standard thumbnail sizes it asks bots to use.
 * When fetch is throttled, try once with the system curl (ships with macOS) before backing off.
 */
function curlDownload(url, dest) {
  try {
    execFileSync("curl", ["-sSfL", "--max-time", "90", "-A", UA, "-o", dest + ".part", url], { stdio: "ignore" });
    if (fs.statSync(dest + ".part").size < 10_000) throw new Error("too small");
    fs.renameSync(dest + ".part", dest);
    return true;
  } catch {
    fs.rmSync(dest + ".part", { force: true });
    return false;
  }
}

async function download(entry) {
  const ext = (path.extname(new URL(entry.url).pathname) || ".jpg").toLowerCase();
  const dest = path.join(ORIG, entry.id + ext);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0 && !FORCE) return dest;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const res = await fetch(entry.url, {
        headers: { "User-Agent": UA, Accept: "image/webp,image/jpeg,image/*;q=0.8" },
        signal: AbortSignal.timeout(90_000), // a stalled connection must not hang the whole run
      });
      if (res.status === 429 && curlDownload(entry.url, dest)) return dest;
      if (res.status === 429 || res.status >= 500) {
        // Wikimedia rate-limits bursts; honour Retry-After before the next attempt.
        const wait = Number(res.headers.get("retry-after")) || 0;
        throw Object.assign(new Error(`HTTP ${res.status}`), { wait: wait * 1000 });
      }
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { fatal: true });
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 10_000) throw new Error(`suspiciously small download (${buf.length} bytes)`);
      fs.writeFileSync(dest + ".part", buf);
      fs.renameSync(dest + ".part", dest);
      return dest;
    } catch (err) {
      if (err.fatal || attempt === 6) throw err;
      console.warn(`retry ${entry.id} (attempt ${attempt}): ${err.message}`);
      await sleep(Math.max(err.wait || 0, 3000 * attempt * attempt));
    }
  }
}

/** Resize `src` so its long edge is `edge` (never upscales), then encode WebP within the byte budget. */
function encode(src, id, kind) {
  const { edge, quality, maxBytes } = SIZES[kind];
  const dest = path.join(CACHE, `${id}.${kind}.webp`);
  if (fs.existsSync(dest) && fs.statSync(dest).size <= maxBytes && !FORCE) return dest;

  const { width, height } = dims(src);
  const long = Math.max(width, height);
  const target = Math.min(edge, long);
  const resizeArgs = width >= height ? ["-resize", String(target), "0"] : ["-resize", "0", String(target)];

  for (let q = quality; q >= 30; q -= 6) {
    execFileSync(CWEBP, ["-quiet", "-mt", "-metadata", "none", "-q", String(q), "-m", "6", ...resizeArgs, src, "-o", dest + ".part"]);
    const size = fs.statSync(dest + ".part").size;
    if (size <= maxBytes) {
      fs.renameSync(dest + ".part", dest);
      return dest;
    }
  }
  fs.rmSync(dest + ".part", { force: true });
  throw new Error(`${kind} for ${id} stays above ${maxBytes} bytes even at low quality`);
}

/** cwebp cannot always read every JPEG flavour (CMYK, progressive oddities); normalise through sips first. */
function normalise(src, id) {
  const out = path.join(TMP, `${id}.png`);
  if (fs.existsSync(out) && !FORCE) return out;
  execFileSync(SIPS, ["-s", "format", "png", "--matchTo", "/System/Library/ColorSync/Profiles/sRGB Profile.icc", src, "--out", out], { stdio: "ignore" });
  return out;
}

async function processEntry(entry) {
  const thumb = path.join(CACHE, `${entry.id}.thumb.webp`);
  const full = path.join(CACHE, `${entry.id}.full.webp`);
  const done = !FORCE && [thumb, full].every((f) => fs.existsSync(f));
  if (!done) {
    const orig = await download(entry);
    const src = normalise(orig, entry.id);
    encode(src, entry.id, "thumb");
    encode(src, entry.id, "full");
    fs.rmSync(src, { force: true });
  }
  const t = webpDims(thumb);
  const f = webpDims(full);
  return {
    id: entry.id,
    categories: entry.categories,
    kind: entry.kind,
    season: entry.season,
    thumb: { file: path.basename(thumb), bytes: fs.statSync(thumb).size, ...t },
    full: { file: path.basename(full), bytes: fs.statSync(full).size, ...f },
    skipped: done,
  };
}

const ids = new Set();
for (const e of manifest) {
  if (ids.has(e.id)) throw new Error(`duplicate id in manifest: ${e.id}`);
  ids.add(e.id);
}

const results = [];
const failures = [];
let next = 0;
async function worker() {
  while (next < manifest.length) {
    const entry = manifest[next++];
    try {
      const r = await processEntry(entry);
      results.push(r);
      if (!r.skipped) console.log(`ok   ${entry.id}  thumb ${r.thumb.bytes} B, full ${r.full.bytes} B`);
      else await Promise.resolve();
      if (!r.skipped) await sleep(800); // be polite to the image host
    } catch (err) {
      failures.push(entry.id);
      console.error(`FAIL ${entry.id}: ${err.message}`);
    }
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
fs.rmSync(TMP, { recursive: true, force: true });

const order = new Map(manifest.map((e, i) => [e.id, i]));
results.sort((a, b) => order.get(a.id) - order.get(b.id));
const index = results.map(({ skipped, ...r }) => r);
fs.writeFileSync(path.join(CACHE, "index.json"), JSON.stringify(index, null, 2) + "\n");

const skipped = results.filter((r) => r.skipped).length;
console.log(`\n${results.length}/${manifest.length} photos ready (${results.length - skipped} new, ${skipped} already cached), ${failures.length} failed.`);
if (failures.length) {
  console.log("Failed: " + failures.join(", "));
  process.exitCode = 1;
}
