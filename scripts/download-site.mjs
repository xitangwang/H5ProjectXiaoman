import { mkdir, readFile, writeFile, copyFile, rm } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { dirname, extname, join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "https://spencergabor.com";
const PUBLIC = join(ROOT, "mirror", "public");
const ORIGINAL = join(ROOT, "mirror", "original");
const SANITY_PREFIX = "https://cdn.sanity.io/images/3vte03iz/production/";

const htmlByRoute = new Map();
const localAssets = new Set();
const sanityFiles = new Set();
const muxIds = new Set();

const routeAllow = /^\/(?:about|about\/(?:brompton|260-collins|shakeshack|caulfield-cup|jaffa)|Nike|shakeshack|jaffa|caulfield-cup|frugo|Whop|Commute|surfs-up|dj|dance|Horse|emails|sk8|Kick|lovely-day|bikers|ballin|brompton|strike|Bike|260-collins|DoGood|subway-surfer|Shred|vr|jump|skate|dream-vault|Graffitti|sax|olympics|goose|Vroom)$/;

async function ensureDir(filePath) {
  await mkdir(dirname(filePath), { recursive: true });
}

async function fetchText(url) {
  const res = await fetchWithRetry(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} ${url}`);
  return res.text();
}

async function downloadBinary(url, outPath) {
  await ensureDir(outPath);
  const res = await fetchWithRetry(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} ${url}`);
  const file = createWriteStream(outPath);
  await new Promise((resolve, reject) => {
    res.body.pipeTo(
      new WritableStream({
        write(chunk) {
          file.write(Buffer.from(chunk));
        },
        close() {
          file.end(resolve);
        },
        abort(error) {
          file.destroy(error);
          reject(error);
        },
      }),
    ).catch(reject);
  });
}

async function fetchWithRetry(url, attempts = 5) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36",
        },
      });
    } catch (error) {
      lastError = error;
      if (attempt === attempts) break;
      const delay = 500 * attempt;
      console.warn(`retry ${attempt}/${attempts} ${url}: ${error.cause?.code || error.message}`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

function decodeEntities(value) {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", "\"")
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
}

function collectFromHtml(html) {
  for (const match of html.matchAll(/\b(?:href|src)=["']([^"']+)["']/g)) {
    const raw = decodeEntities(match[1]);
    if (raw.startsWith("/_nuxt/") || raw.startsWith("/fonts/") || raw.startsWith("/icon/")) {
      localAssets.add(raw.split("#")[0].split("?")[0]);
    }
    if (routeAllow.test(raw)) {
      if (!htmlByRoute.has(raw)) htmlByRoute.set(raw, null);
    }
  }

  for (const match of html.matchAll(/url\((["']?)([^)"']+)\1\)/g)) {
    const raw = decodeEntities(match[2]);
    if (raw.startsWith("/_nuxt/") || raw.startsWith("/fonts/") || raw.startsWith("/icon/")) {
      localAssets.add(raw.split("#")[0].split("?")[0]);
    }
  }

  for (const match of html.matchAll(/https:\/\/cdn\.sanity\.io\/images\/3vte03iz\/production\/([^"' <>?&]+)(?:\?[^"' <>]*)?/g)) {
    sanityFiles.add(match[1]);
  }

  for (const match of html.matchAll(/\bimage-([a-f0-9]+-\d+x\d+-(?:png|jpg|jpeg|gif|webp))\b/g)) {
    sanityFiles.add(match[1].replace(/-([^-]+)$/, ".$1"));
  }

  for (const match of html.matchAll(/\bplayback-id=["']([^"']+)["']/g)) {
    muxIds.add(match[1]);
  }
}

function collectFromAssetText(text) {
  for (const match of text.matchAll(/["'`](\/_nuxt\/[^"'`?#]+)["'`]/g)) {
    localAssets.add(match[1]);
  }
  for (const match of text.matchAll(/["'`](\/fonts\/[^"'`?#]+)["'`]/g)) {
    localAssets.add(match[1]);
  }
  for (const match of text.matchAll(/url\((["']?)([^)"']+)\1\)/g)) {
    const raw = decodeEntities(match[2]);
    if (raw.startsWith("/_nuxt/") || raw.startsWith("/fonts/") || raw.startsWith("/icon/")) {
      localAssets.add(raw.split("#")[0].split("?")[0]);
    }
  }
}

function localizeHtml(html) {
  let out = html.replaceAll(SANITY_PREFIX, "/assets/sanity/");
  out = out.replace("</head>", `${localRuntimeCss()}\n</head>`);
  out = out.replace("</body>", `${localRuntimeScript()}\n</body>`);
  return out;
}

function localRuntimeCss() {
  return `<style id="local-mirror-css">
video[data-local-mux] {
  border-radius: inherit;
  display: block;
  height: auto;
  max-height: 100%;
  max-width: 100%;
  object-fit: cover;
  overflow: clip;
  width: 100%;
}
.carousel__slide video[data-local-mux] {
  transition: 1.4s translate var(--ease-out-elastic), 1.4s scale var(--ease-out-elastic);
  user-select: none;
}
.projects .projects__list:hover video[data-local-mux],
.projects .projects__list:active video[data-local-mux] {
  scale: 1;
  transition: 1s scale var(--ease-out-elastic), 1s rotate var(--ease-out-elastic), 1s visibility;
  transition-delay: calc(var(--idx) * .04s);
  visibility: visible;
}
.projects video[data-local-mux] {
  border-radius: 1rem;
  box-shadow: var(--shadow);
  display: block;
  left: calc(50% - 6rem);
  overflow: clip;
  pointer-events: none;
  position: absolute;
  rotate: calc(var(--rotation) * 1deg);
  scale: 0;
  top: calc(sin((var(--idx) * 3.14) / 2) * -10rem);
  transition: .2s scale var(--ease-in-out-cubic), 1s rotate var(--ease-out-elastic), .2s visibility;
  transition-delay: calc(var(--idx) * .02s);
  translate: calc(var(--offsetX) * 1px) calc(var(--offsetY) * 1px - 4rem);
  user-select: none;
  visibility: hidden;
  width: min(30%, 12rem);
  z-index: 1;
}
</style>`;
}

function localRuntimeScript() {
  return `<script id="local-mirror-runtime">
(() => {
  const startLocalVideos = (node) => {
    const videos = node?.matches?.("video[data-local-mux]") ? [node] : [...node?.querySelectorAll?.("video[data-local-mux]") || []];
    for (const video of videos) {
      video.muted = true;
      video.loop = true;
      video.autoplay = true;
      video.playsInline = true;
      video.play?.().catch(() => {});
    }
  };
  const replaceMux = (node) => {
    if (!node) return;
    const nodes = node.nodeType === 1 && node.matches?.("mux-video") ? [node] : [...node.querySelectorAll?.("mux-video") || []];
    for (const mux of nodes) {
      const id = mux.getAttribute("playback-id");
      if (!id || mux.dataset.localReplaced) continue;
      const video = document.createElement("video");
      video.dataset.localMux = id;
      video.src = "/assets/mux/" + id + ".mp4";
      video.autoplay = mux.hasAttribute("autoplay");
      video.loop = mux.hasAttribute("loop");
      video.muted = mux.hasAttribute("muted");
      video.playsInline = mux.hasAttribute("playsinline") || mux.hasAttribute("playsInline");
      video.controls = mux.hasAttribute("controls");
      video.setAttribute("aria-label", mux.getAttribute("aria-label") || "");
      mux.replaceWith(video);
      video.play?.().catch(() => {});
    }
    startLocalVideos(node);
  };
  const forceLocalPageLoads = () => {
    document.addEventListener("click", (event) => {
      const anchor = event.target?.closest?.("a[href]");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
      if (anchor.target && anchor.target !== "_self") return;

      let url;
      try {
        url = new URL(href, window.location.href);
      } catch {
        return;
      }

      if (url.origin !== window.location.origin) return;
      event.preventDefault();
      window.location.assign(url.pathname + url.search + url.hash);
    }, true);
  };
  const mount = () => {
    replaceMux(document);
    startLocalVideos(document);
    new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        replaceMux(node);
        startLocalVideos(node);
      }
    }
    }).observe(document.documentElement, { childList: true, subtree: true });
  };
  forceLocalPageLoads();
  const scheduleMount = () => setTimeout(mount, 500);
  if (document.readyState === "complete") scheduleMount();
  else window.addEventListener("load", scheduleMount, { once: true });
  setTimeout(mount, 2500);
})();
</script>`;
}

async function writeRoute(route, html) {
  const localized = localizeHtml(html);
  const outPath = route === "/" ? join(PUBLIC, "index.html") : join(PUBLIC, route.slice(1), "index.html");
  await ensureDir(outPath);
  await writeFile(outPath, localized);
}

async function downloadLocalAssets() {
  const queue = [...localAssets].sort();
  const done = new Set();
  while (queue.length) {
    const asset = queue.shift();
    if (done.has(asset)) continue;
    done.add(asset);
    const outPath = join(PUBLIC, asset.slice(1));
    try {
      await downloadBinary(`${ORIGIN}${asset}`, outPath);
      if (/\.(?:js|css|json|webmanifest|svg)$/i.test(asset)) {
        const text = await readFile(outPath, "utf8");
        collectFromAssetText(text);
        for (const next of [...localAssets]) {
          if (!done.has(next) && !queue.includes(next)) queue.push(next);
        }
        if (asset.endsWith(".js") || asset.endsWith(".css")) {
          await writeFile(
            outPath,
            text
              .replaceAll(SANITY_PREFIX, "/assets/sanity/")
              .replaceAll("https://cdn.sanity.io/images", "/assets/sanity")
              .replaceAll("https://cdn.sanity.io", "/assets"),
          );
        }
      }
      console.log(`asset ${asset}`);
    } catch (error) {
      console.warn(`asset failed ${asset}: ${error.message}`);
    }
  }
}

async function downloadSanityAssets() {
  let count = 0;
  for (const file of [...sanityFiles].sort()) {
    const outPath = join(PUBLIC, "assets", "sanity", file);
    try {
      await downloadBinary(`${SANITY_PREFIX}${file}`, outPath);
      count += 1;
      console.log(`sanity ${file}`);
    } catch (error) {
      console.warn(`sanity failed ${file}: ${error.message}`);
    }
  }
  console.log(`sanity downloaded ${count}/${sanityFiles.size}`);
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit" });
    child.on("exit", (code) => code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`)));
    child.on("error", reject);
  });
}

async function downloadMuxVideos() {
  let count = 0;
  for (const id of [...muxIds].sort()) {
    const outPath = join(PUBLIC, "assets", "mux", `${id}.mp4`);
    await ensureDir(outPath);
    try {
      await run("ffmpeg", [
        "-y",
        "-loglevel",
        "error",
        "-i",
        `https://stream.mux.com/${id}.m3u8`,
        "-c",
        "copy",
        "-movflags",
        "+faststart",
        outPath,
      ]);
      count += 1;
      console.log(`mux ${id}`);
    } catch (error) {
      console.warn(`mux failed ${id}: ${error.message}`);
    }
  }
  console.log(`mux downloaded ${count}/${muxIds.size}`);
}

async function main() {
  await rm(PUBLIC, { recursive: true, force: true });
  await mkdir(PUBLIC, { recursive: true });
  await mkdir(ORIGINAL, { recursive: true });

  const indexHtml = await fetchText(ORIGIN);
  await writeFile(join(ORIGINAL, "index.html"), indexHtml);
  htmlByRoute.set("/", indexHtml);
  collectFromHtml(indexHtml);

  for (const route of [...htmlByRoute.keys()].filter((route) => route !== "/").sort()) {
    try {
      const html = await fetchText(`${ORIGIN}${route}`);
      htmlByRoute.set(route, html);
      const originalPath = join(ORIGINAL, `${route.slice(1)}.html`);
      await ensureDir(originalPath);
      await writeFile(originalPath, html);
      collectFromHtml(html);
      console.log(`route ${route}`);
    } catch (error) {
      console.warn(`route failed ${route}: ${error.message}`);
    }
  }

  for (const [route, html] of htmlByRoute) {
    if (html) await writeRoute(route, html);
  }

  await downloadLocalAssets();
  await downloadSanityAssets();
  await downloadMuxVideos();

  const summary = {
    routes: [...htmlByRoute.keys()].sort(),
    localAssets: [...localAssets].sort(),
    sanityFiles: [...sanityFiles].sort(),
    muxIds: [...muxIds].sort(),
  };
  await writeFile(join(ROOT, "mirror", "manifest.json"), JSON.stringify(summary, null, 2));
  try {
    await copyFile(join(ROOT, "output", "playwright", "spencer-home-full.png"), join(PUBLIC, "reference-spencer-home-full.png"));
  } catch {}
  console.log(`done routes=${summary.routes.length} assets=${summary.localAssets.length} sanity=${summary.sanityFiles.length} mux=${summary.muxIds.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
