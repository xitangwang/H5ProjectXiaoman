import { access, copyFile, mkdir, rm } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { media, xiaomanSourceRoot } from "./xiaoman-content.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "mirror", "public", "assets", "xiaoman");
const MAX_LISTED_MISSING = 5;

export function assetFilename(key, item) {
  const ext = extname(item.src).toLowerCase();
  return `${key}${ext}`;
}

export function assetUrl(key, item = media[key]) {
  return `/assets/xiaoman/${assetFilename(key, item)}`;
}

function configuredSourceRoot() {
  return process.env.XIAOMAN_SOURCE_ROOT?.trim() || xiaomanSourceRoot;
}

async function pathExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function mediaEntries(sourceRoot) {
  return Object.entries(media).map(([key, item]) => ({
    key,
    item,
    source: join(sourceRoot, item.src),
    target: join(OUT, assetFilename(key, item)),
  }));
}

async function missingFiles(paths) {
  const missing = [];
  for (const path of paths) {
    if (!(await pathExists(path))) missing.push(path);
  }
  return missing;
}

function summarizeMissing(label, paths) {
  const listed = paths.slice(0, MAX_LISTED_MISSING).map((path) => `  - ${path}`);
  const remaining = paths.length - listed.length;
  if (remaining > 0) listed.push(`  - ...and ${remaining} more`);
  return [`${label} (${paths.length}):`, ...listed].join("\n");
}

export async function copyXiaomanAssets() {
  const sourceRoot = configuredSourceRoot();
  const entries = mediaEntries(sourceRoot);
  const missingSources = await missingFiles(entries.map((entry) => entry.source));

  if (missingSources.length > 0) {
    const missingOutputs = await missingFiles(entries.map((entry) => entry.target));

    if (missingOutputs.length === 0) {
      console.warn(
        [
          `Xiaoman source media unavailable at ${sourceRoot}; using existing committed assets in ${OUT}.`,
          summarizeMissing("Missing source files", missingSources),
        ].join("\n"),
      );
      return { copied: false, count: entries.length, sourceRoot, outputRoot: OUT };
    }

    throw new Error(
      [
        "Xiaoman source media is unavailable and committed output assets are incomplete.",
        `Source root: ${sourceRoot}`,
        `Output root: ${OUT}`,
        "No output assets were deleted.",
        summarizeMissing("Missing source files", missingSources),
        summarizeMissing("Missing output assets", missingOutputs),
      ].join("\n"),
    );
  }

  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  for (const entry of entries) {
    await copyFile(entry.source, entry.target);
  }

  return { copied: true, count: entries.length, sourceRoot, outputRoot: OUT };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await copyXiaomanAssets();
  if (result.copied) {
    console.log(`Copied ${result.count} Xiaoman assets`);
  } else {
    console.log(`Using ${result.count} existing Xiaoman assets`);
  }
}
