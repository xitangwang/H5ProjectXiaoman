import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { copyXiaomanAssets, assetUrl } from "./copy-xiaoman-assets.mjs";
import { media, rooms, site } from "./xiaoman-content.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "mirror", "public");
const MANIFEST = join(ROOT, "mirror", "manifest.json");
const ROOM_ROUTES = rooms.map((room) => `/room/${room.slug}`);
const SITE_ROUTES = ["/", "/about", ...ROOM_ROUTES];
const SITE_HTML_FILES = new Set([
  "index.html",
  "about/index.html",
  ...rooms.map((room) => `room/${room.slug}/index.html`),
]);
const LEGACY_PUBLIC_PATHS = [
  "_nuxt",
  "assets/mux",
  "assets/sanity",
  "reference-spencer-home-full.png",
  "spencer-head-animation.json",
  "icon/apple-touch-icon.png",
  "icon/favicon-96x96.png",
  "icon/favicon.ico",
];

const playfulBio =
  "Hi，我是小满。中中混血，华籍美人，国家级身份证持有者。清华北大没考，雅思托福没考，但熟练掌握汉语，长期活跃于 Internet 冲浪一线。";

const recentItems = [
  "继续搭自己的个人网站，把表达空间留在自己手里。",
  "练习 AI 自媒体内容，把学习、创作和记录接起来。",
  "保持体验新东西的好奇心，也把大理义工后的生活慢慢整理成故事。",
];

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function attr(name, value) {
  if (!value) return "";
  return ` ${name}="${escapeHtml(value)}"`;
}

export function mediaTag(key, className = "") {
  const item = media[key];
  if (!item) throw new Error(`Unknown Xiaoman media key: ${key}`);

  const src = assetUrl(key, item);
  const classAttribute = attr("class", className);
  const alt = escapeHtml(item.alt ?? "");

  if (item.type === "video") {
    return `<video${classAttribute} data-xm-video autoplay muted loop playsinline src="${escapeHtml(src)}" aria-label="${alt}"></video>`;
  }

  return `<img${classAttribute} src="${escapeHtml(src)}" alt="${alt}" loading="lazy" decoding="async">`;
}

function mediaCard(key) {
  const item = media[key];
  const videoAttrs = item.type === "video" ? ' data-xm-aspect="video"' : "";
  const typeClass = item.type === "video" ? "xm-media-card--video" : "xm-media-card--portrait";
  return `<div class="xm-media-card ${typeClass}"${videoAttrs}>${mediaTag(key)}</div>`;
}

function siteNavLinks() {
  const roomLinks = rooms
    .map((room) => `<a href="/room/${escapeHtml(room.slug)}">${escapeHtml(room.title)}</a>`)
    .join(" / ");

  return `<a href="/">首页</a> / <a href="/about">关于</a> / ${roomLinks}`;
}

export function pageShell({ title, body }) {
  const pageTitle = title === site.name ? site.name : `${title} - ${site.name}`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(pageTitle)}</title>
  <link rel="icon" href="/icon/favicon.svg" type="image/svg+xml">
  <link rel="manifest" href="/icon/site.webmanifest">
  <link rel="stylesheet" href="/xiaoman-site.css">
  <script src="/xiaoman-site.js" defer></script>
</head>
<body>
  <div class="xm-shell">
    <header class="xm-header">
      <a href="/">${escapeHtml(site.name)}</a>
      <nav aria-label="站点导航">${siteNavLinks()}</nav>
    </header>
${body}
    <footer class="xm-footer">
      <span>${escapeHtml(site.footerNote)}</span>
      <nav aria-label="页脚导航"><a href="/">首页</a> / <a href="/about">关于小满</a></nav>
    </footer>
  </div>
</body>
</html>
`;
}

function roomCard(room, headingLevel = 2) {
  const Heading = `h${headingLevel}`;
  return `<a class="xm-room-card" href="/room/${escapeHtml(room.slug)}">
  <${Heading}>${escapeHtml(room.title)}</${Heading}>
  <p>${escapeHtml(room.subtitle)}</p>
  <p>${escapeHtml(room.shortText)}</p>
</a>`;
}

function homePage() {
  const heroTitle = site.heroTitle.join("");
  const heroTags = site.heroTags.map((tag) => `<li>${escapeHtml(tag)}</li>`).join("");
  const roomCards = rooms.map((room) => roomCard(room)).join("\n");
  const fragments = Object.keys(media)
    .map((key) => mediaCard(key))
    .join("\n");

  return pageShell({
    title: heroTitle,
    body: `    <main>
      <section class="xm-hero" aria-labelledby="home-title">
        <h1 id="home-title" class="xm-hero-title">${escapeHtml(heroTitle)}</h1>
        <div class="xm-float-card">
          <p>${escapeHtml(site.heroSubtitle)}</p>
          <ul>
            ${heroTags}
          </ul>
        </div>
      </section>
      <section aria-labelledby="room-map-title">
        <h2 id="room-map-title" class="xm-section-title">小房间地图</h2>
        <div class="xm-room-carousel">
${roomCards}
        </div>
      </section>
      <section aria-labelledby="fragments-title">
        <h2 id="fragments-title" class="xm-section-title">生活碎片</h2>
        <div class="xm-fragment-grid">
${fragments}
        </div>
      </section>
    </main>
`,
  });
}

function aboutPage() {
  const warmBio =
    rooms.find((room) => room.slug === "bedside")?.body.at(1) ??
    "我正在把生活也当成一个小项目来迭代：记录、体验、试错、整理，然后一点点做成自己喜欢的样子。";

  const recentList = recentItems.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const roomLinks = rooms.map((room) => roomCard(room, 3)).join("\n");

  return pageShell({
    title: "关于小满",
    body: `    <main class="xm-about">
      <section aria-labelledby="about-title">
        <h1 id="about-title" class="xm-section-title">关于小满</h1>
        <p>${escapeHtml(playfulBio)}</p>
        <p>${escapeHtml(warmBio)}</p>
        <h2>最近在做</h2>
        <ul>
          ${recentList}
        </ul>
      </section>
      <aside aria-labelledby="about-rooms-title">
        <h2 id="about-rooms-title">小房间入口</h2>
        <div class="xm-room-carousel">
${roomLinks}
        </div>
      </aside>
    </main>
`,
  });
}

function roomPage(room) {
  const bodyParagraphs = room.body.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("\n");
  const assignedMedia = room.mediaKeys.map((key) => mediaCard(key)).join("\n");

  return pageShell({
    title: room.title,
    body: `    <main class="xm-room-page">
      <section aria-labelledby="room-title">
        <p><a href="/">回到小房间地图</a> / <a href="/about">关于小满</a></p>
        <h1 id="room-title" class="xm-section-title">${escapeHtml(room.title)}</h1>
        <p>${escapeHtml(room.subtitle)}</p>
${bodyParagraphs}
        <p><a href="/">回到首页</a> / <a href="/about">去关于页</a></p>
      </section>
      <section class="xm-fragment-grid" aria-label="${escapeHtml(room.title)}素材">
${assignedMedia}
      </section>
    </main>
`,
  });
}

async function writePublicFile(relativePath, html) {
  const target = join(PUBLIC, relativePath);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, html, "utf8");
}

async function updateManifest() {
  const manifest = JSON.parse(await readFile(MANIFEST, "utf8"));
  manifest.routes = SITE_ROUTES;
  manifest.localAssets = [...new Set([
    "/fonts/FuturaNowHeadline-CnXBd.woff2",
    "/fonts/Inter-Medium.woff2",
    "/icon/favicon.svg",
    "/icon/site.webmanifest",
    "/xiaoman-site.css",
    "/xiaoman-site.js",
    ...Object.keys(media).map((key) => assetUrl(key)),
  ])].sort();
  manifest.sanityFiles = [];
  manifest.muxIds = [];
  await writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

function routeOutputDir(route) {
  if (route === "/") return "";
  if (!route.startsWith("/") || route.includes("..")) {
    throw new Error(`Unsafe route in manifest: ${route}`);
  }
  return join(PUBLIC, route.slice(1));
}

async function listHtmlFiles(dir, prefix = "") {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listHtmlFiles(fullPath, relative)));
    } else if (entry.isFile() && entry.name.endsWith(".html")) {
      files.push(relative);
    }
  }

  return files;
}

function htmlRemovalTarget(file) {
  if (file.endsWith("/index.html")) {
    return join(PUBLIC, dirname(file));
  }
  return join(PUBLIC, file);
}

async function removeLegacyRouteFiles() {
  const manifest = JSON.parse(await readFile(MANIFEST, "utf8"));
  const desiredRoutes = new Set(SITE_ROUTES);
  const routes = Array.isArray(manifest.routes) ? manifest.routes : [];
  const legacyRoutes = routes
    .filter((route) => typeof route === "string" && !desiredRoutes.has(route))
    .sort((a, b) => b.length - a.length);
  const removalTargets = new Set(legacyRoutes.map(routeOutputDir));

  for (const file of await listHtmlFiles(PUBLIC)) {
    if (!SITE_HTML_FILES.has(file)) removalTargets.add(htmlRemovalTarget(file));
  }

  const targets = [...removalTargets].filter(Boolean).sort((a, b) => b.length - a.length);
  for (const target of targets) {
    await rm(target, { recursive: true, force: true });
  }

  return targets.length;
}

async function removeLegacyPublicAssets() {
  for (const path of LEGACY_PUBLIC_PATHS) {
    await rm(join(PUBLIC, path), { recursive: true, force: true });
  }
}

export async function buildXiaomanSite() {
  await removeLegacyPublicAssets();
  const removedRoutes = await removeLegacyRouteFiles();
  if (removedRoutes) console.log(`Removed ${removedRoutes} legacy mirrored routes`);

  const assetResult = await copyXiaomanAssets();
  if (assetResult.copied) {
    console.log(`Copied ${assetResult.count} Xiaoman assets`);
  } else {
    console.log(`Using ${assetResult.count} existing Xiaoman assets`);
  }

  await writePublicFile("index.html", homePage());
  await writePublicFile("about/index.html", aboutPage());

  for (const room of rooms) {
    await writePublicFile(`room/${room.slug}/index.html`, roomPage(room));
  }

  await updateManifest();
  console.log(`Wrote Xiaoman pages: /, /about, ${rooms.length} room routes`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await buildXiaomanSite();
}
