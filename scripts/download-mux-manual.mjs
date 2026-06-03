import { mkdir, readFile, rm, writeFile, appendFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "mirror", "public");
const TMP = join(ROOT, "mirror", ".mux-tmp");
const manifest = JSON.parse(await readFile(join(ROOT, "mirror", "manifest.json"), "utf8"));

async function fetchWithRetry(url, attempts = 8) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36",
        },
      });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return res;
    } catch (error) {
      lastError = error;
      if (attempt === attempts) break;
      const delay = 750 * attempt;
      console.warn(`retry ${attempt}/${attempts} ${url}: ${error.cause?.code || error.message}`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

async function fetchText(url) {
  return (await fetchWithRetry(url)).text();
}

async function fetchBytes(url) {
  const res = await fetchWithRetry(url);
  return Buffer.from(await res.arrayBuffer());
}

function parseVariants(master, baseUrl) {
  const lines = master.split(/\r?\n/);
  const variants = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.startsWith("#EXT-X-STREAM-INF")) continue;
    const bandwidth = Number(line.match(/BANDWIDTH=(\d+)/)?.[1] || 0);
    const resolution = line.match(/RESOLUTION=(\d+)x(\d+)/);
    const width = Number(resolution?.[1] || 0);
    const height = Number(resolution?.[2] || 0);
    const uri = lines.slice(i + 1).find((candidate) => candidate && !candidate.startsWith("#"));
    if (uri) variants.push({ bandwidth, width, height, url: new URL(uri, baseUrl).href });
  }
  variants.sort((a, b) => b.bandwidth - a.bandwidth || b.width * b.height - a.width * a.height);
  return variants;
}

function parseSegments(playlist, baseUrl) {
  return playlist
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => new URL(line, baseUrl).href);
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit" });
    child.on("exit", (code) => code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`)));
    child.on("error", reject);
  });
}

async function downloadOne(id) {
  const outPath = join(PUBLIC, "assets", "mux", `${id}.mp4`);
  if (existsSync(outPath)) {
    console.log(`skip ${id}`);
    return true;
  }

  const workDir = join(TMP, id);
  await rm(workDir, { recursive: true, force: true });
  await mkdir(workDir, { recursive: true });
  await mkdir(dirname(outPath), { recursive: true });

  const masterUrl = `https://stream.mux.com/${id}.m3u8`;
  const master = await fetchText(masterUrl);
  const variants = parseVariants(master, masterUrl);
  if (!variants.length) throw new Error(`No variants for ${id}`);

  const variant = variants[0];
  const playlist = await fetchText(variant.url);
  const segments = parseSegments(playlist, variant.url);
  if (!segments.length) throw new Error(`No segments for ${id}`);

  console.log(`mux ${id} ${variant.width}x${variant.height} segments=${segments.length}`);
  const concatPath = join(workDir, "concat.ts");
  await rm(concatPath, { force: true });

  for (let index = 0; index < segments.length; index += 1) {
    const bytes = await fetchBytes(segments[index]);
    await appendFile(concatPath, bytes);
    if ((index + 1) % 10 === 0 || index === segments.length - 1) {
      console.log(`  ${id} ${index + 1}/${segments.length}`);
    }
  }

  await run("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-i",
    concatPath,
    "-c",
    "copy",
    "-bsf:a",
    "aac_adtstoasc",
    "-movflags",
    "+faststart",
    outPath,
  ]);
  await rm(workDir, { recursive: true, force: true });
  return true;
}

let success = 0;
for (const id of manifest.muxIds) {
  try {
    if (await downloadOne(id)) success += 1;
  } catch (error) {
    console.warn(`failed ${id}: ${error.message}`);
  }
}

await rm(TMP, { recursive: true, force: true });
console.log(`manual mux available ${success}/${manifest.muxIds.length}`);
