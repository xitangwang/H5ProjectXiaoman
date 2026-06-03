import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "mirror", "public");
const ORIGINAL = join(ROOT, "mirror", "original");
const SANITY_PREFIX = "https://cdn.sanity.io/images/3vte03iz/production/";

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

function localizeHtml(html) {
  let out = html.replaceAll(SANITY_PREFIX, "/assets/sanity/");
  out = out.replace(/<style id="local-mirror-css">[\s\S]*?<\/style>\n?/, "");
  out = out.replace(/<script id="local-mirror-runtime">[\s\S]*?<\/script>\n?/, "");
  out = out.replace("</head>", `${localRuntimeCss()}\n</head>`);
  out = out.replace("</body>", `${localRuntimeScript()}\n</body>`);
  return out;
}

async function writeRoute(route) {
  const source = route === "/" ? "index.html" : `${route.slice(1)}.html`;
  const target = route === "/" ? join(PUBLIC, "index.html") : join(PUBLIC, route.slice(1), "index.html");
  const html = await readFile(join(ORIGINAL, source), "utf8");
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, localizeHtml(html));
  console.log(route);
}

async function listOriginalHtmlFiles(dir, prefix = "") {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listOriginalHtmlFiles(fullPath, relative)));
    } else if (entry.isFile() && entry.name.endsWith(".html")) {
      files.push(relative);
    }
  }

  return files;
}

function routeFromOriginalHtml(file) {
  if (file === "index.html") return "/";
  return `/${file.slice(0, -".html".length)}`;
}

const routes = (await listOriginalHtmlFiles(ORIGINAL)).map(routeFromOriginalHtml).sort();

for (const route of routes) {
  await writeRoute(route);
}
